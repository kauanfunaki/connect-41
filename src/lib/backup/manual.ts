// O backup manual feito no notebook (scripts/banco/backup-manual.ps1), registrado
// na tela pelo .json que o script grava ao lado do arquivo (09/12/2026,
// FUN-1296, escolha 2.6). Só os metadados sobem — quem fez, quando, o nome do
// arquivo, o SHA-256, o tamanho e o resultado —, nunca o dump.
//
// O mesmo leitor roda no navegador (preenche a janela ao soltar o arquivo) e na
// Server Action (que lê o texto de novo: o que o navegador mostrou não vale
// como prova). Puro.

/** O .json do script tem alguns centos de bytes; acima disto, não é ele. */
export const TAMANHO_MAXIMO_DO_JSON = 64 * 1024;

/** "BACKUP OK", a restauração falhou, a restauração foi pulada ou o script parou antes do fim. */
export const RESULTADOS_DO_MANUAL = ["ok", "falhou", "sem_restauracao", "incompleto", "desconhecido"] as const;
export type ResultadoDoManual = (typeof RESULTADOS_DO_MANUAL)[number];

export const ROTULO_DO_RESULTADO: Record<ResultadoDoManual, string> = {
  ok: "BACKUP OK",
  falhou: "Conferência falhou",
  sem_restauracao: "Sem restauração",
  incompleto: "Não terminou",
  desconhecido: "Não informado",
};

/** O que a pessoa escolhe quando o .json é de antes de 09/12/2026 e não diz o resultado. */
export const RESULTADOS_INFORMAVEIS: readonly ResultadoDoManual[] = ["ok", "falhou", "sem_restauracao"];

/** O texto que o script grava no campo `resultado`. */
const DO_SCRIPT: Record<string, ResultadoDoManual> = {
  "BACKUP OK": "ok",
  FALHOU: "falhou",
  "SEM RESTAURACAO": "sem_restauracao",
  INCOMPLETO: "incompleto",
};

export type BackupManualLido = {
  arquivo: string;
  sha256: string;
  tamanho: number | null;
  resultado: ResultadoDoManual;
  feitoEm: Date;
  mysqlVersao: string | null;
  ultimaMigration: string | null;
  contagens: Record<string, number>;
};

export type LeituraDoManual = { ok: true; dados: BackupManualLido } | { ok: false; erro: string };

/** Nome de tabela do MySQL: letras ASCII, números e "_", sem regex. */
function ehNomeDeTabela(nome: string): boolean {
  if (!nome) return false;
  for (const c of nome) {
    const ok = (c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || (c >= "0" && c <= "9") || c === "_";
    if (!ok) return false;
  }
  return true;
}

function semControle(texto: string, tamanho: number): string {
  let limpo = "";
  for (const c of texto) {
    const codigo = c.codePointAt(0) ?? 0;
    if (codigo >= 32 && codigo !== 127) limpo += c;
  }
  return limpo.trim().slice(0, tamanho);
}

/** Só o nome, sem pasta ("C:\x\connect41.sql.gz" → "connect41.sql.gz"). */
function soONome(caminho: string): string {
  let inicio = caminho.length;
  while (inicio > 0 && caminho[inicio - 1] !== "/" && caminho[inicio - 1] !== "\\") inicio--;
  return caminho.slice(inicio);
}

function ehSha256(texto: string): boolean {
  if (texto.length !== 64) return false;
  for (const c of texto) if (!((c >= "0" && c <= "9") || (c >= "a" && c <= "f"))) return false;
  return true;
}

function soDigitos(texto: string): boolean {
  if (texto.length === 0) return false;
  for (const c of texto) if (c < "0" || c > "9") return false;
  return true;
}

/**
 * "2026-12-09T08:52:10", como o `(Get-Date).ToString("s")` do script grava:
 * hora do notebook, sem fuso — lida como a de Brasília. Aceita também com
 * "Z" ou com o fuso no fim. Conferida posição a posição.
 */
export function lerDataDoScript(texto: string): Date | null {
  if (texto.length < 19 || texto.length > 40) return null;
  const base = texto.slice(0, 19);
  const separadores: Record<number, string> = { 4: "-", 7: "-", 10: "T", 13: ":", 16: ":" };
  for (let i = 0; i < 19; i++) {
    const esperado = separadores[i];
    if (esperado ? base[i] !== esperado : !soDigitos(base[i]!)) return null;
  }
  let resto = texto.slice(19);
  // Frações de segundo, se vierem.
  if (resto.startsWith(".")) {
    let i = 1;
    while (i < resto.length && resto[i]! >= "0" && resto[i]! <= "9") i++;
    resto = resto.slice(i);
  }
  let fuso: string;
  if (resto === "") fuso = "-03:00";
  else if (resto === "Z") fuso = "Z";
  else if (resto.length === 6 && (resto[0] === "+" || resto[0] === "-") && resto[3] === ":" && soDigitos(resto.slice(1, 3) + resto.slice(4))) fuso = resto;
  else return null;
  const d = new Date(`${base}${fuso}`);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Lê o texto do .json do `backup-manual.ps1`. `agora` limita a data: um backup
 * "feito" mais de um dia no futuro é relógio errado ou arquivo trocado.
 */
export function lerJsonDoBackupManual(texto: string, agora: Date = new Date()): LeituraDoManual {
  if (texto.length > TAMANHO_MAXIMO_DO_JSON) return { ok: false, erro: "Este arquivo é grande demais para ser o .json do backup manual." };
  // O PowerShell 5.1 grava UTF-8 com BOM.
  const semBom = texto.startsWith("\uFEFF") ? texto.slice(1) : texto;
  let bruto: unknown;
  try {
    bruto = JSON.parse(semBom);
  } catch {
    return { ok: false, erro: "Não é um arquivo JSON. Escolha o .json que o backup-manual.ps1 grava ao lado do .sql.gz." };
  }
  if (!bruto || typeof bruto !== "object" || Array.isArray(bruto)) return { ok: false, erro: "O .json não tem a forma do backup manual." };
  const j = bruto as Record<string, unknown>;

  const arquivo = typeof j.arquivo === "string" ? semControle(soONome(j.arquivo), 200) : "";
  if (!arquivo) return { ok: false, erro: "O .json não diz o nome do arquivo (campo “arquivo”)." };
  const sha256 = typeof j.sha256 === "string" ? j.sha256.trim().toLowerCase() : "";
  if (!ehSha256(sha256)) return { ok: false, erro: "O SHA-256 do .json não tem 64 letras hexadecimais." };
  const feitoEm = typeof j.feito_em === "string" ? lerDataDoScript(j.feito_em.trim()) : null;
  if (!feitoEm) return { ok: false, erro: "O .json não diz quando o backup foi feito (campo “feito_em”)." };
  if (feitoEm.getTime() > agora.getTime() + 86_400_000) return { ok: false, erro: "A data do .json está no futuro. Confira o relógio do notebook." };
  if (feitoEm.getTime() < Date.UTC(2026, 0, 1)) return { ok: false, erro: "A data do .json é anterior ao script de backup manual." };

  let tamanho: number | null = null;
  if (j.tamanho_bytes !== undefined && j.tamanho_bytes !== null) {
    if (typeof j.tamanho_bytes !== "number" || !Number.isSafeInteger(j.tamanho_bytes) || j.tamanho_bytes < 0) return { ok: false, erro: "O tamanho do .json não é um número de bytes." };
    tamanho = j.tamanho_bytes;
  }

  let resultado: ResultadoDoManual = "desconhecido";
  if (j.resultado !== undefined && j.resultado !== null) {
    const lido = typeof j.resultado === "string" ? DO_SCRIPT[j.resultado.trim().toUpperCase()] : undefined;
    if (!lido) return { ok: false, erro: "O resultado do .json não é um dos que o script grava." };
    resultado = lido;
  }

  // O nome da tabela vem do .json: guardado num Map e só com letras, números e "_"
  // (nome de tabela do MySQL), nunca escrito direto como propriedade de um objeto.
  const lidas = new Map<string, number>();
  const brutas = j.contagens_producao;
  if (brutas && typeof brutas === "object" && !Array.isArray(brutas)) {
    let n = 0;
    for (const [tabela, valor] of Object.entries(brutas as Record<string, unknown>)) {
      if (++n > 50) break;
      const nome = semControle(tabela, 64);
      if (ehNomeDeTabela(nome) && typeof valor === "number" && Number.isSafeInteger(valor) && valor >= 0) lidas.set(nome, valor);
    }
  }
  const contagens: Record<string, number> = Object.fromEntries(lidas);

  return {
    ok: true,
    dados: {
      arquivo,
      sha256,
      tamanho,
      resultado,
      feitoEm,
      mysqlVersao: typeof j.mysql === "string" ? semControle(j.mysql, 60) || null : null,
      ultimaMigration: typeof j.ultima_migration === "string" ? semControle(j.ultima_migration, 191) || null : null,
      contagens,
    },
  };
}

export function ehResultadoInformavel(valor: unknown): valor is ResultadoDoManual {
  return typeof valor === "string" && (RESULTADOS_INFORMAVEIS as readonly string[]).includes(valor);
}

/** "Onde a cópia cifrada ficou": só a descrição ("drive da empresa, pasta de backups"), nunca a senha. */
export const TAMANHO_DE_ONDE_GUARDOU = 300;

export function lerOndeGuardou(texto: unknown): string | null {
  if (typeof texto !== "string") return null;
  const limpo = semControle(texto, TAMANHO_DE_ONDE_GUARDOU);
  return limpo.length >= 3 ? limpo : null;
}
