// O backup da plataforma (09/12/2026, FUN-1296): a regra da tela, sem banco.
//
// O backup é do Connect inteiro — todos os escritórios —, feito por um serviço
// à parte no EasyPanel (infra/backup, restic cifrado no Cloudflare R2). O
// Connect não roda o backup e nunca tem a senha do restic nem a chave do R2:
// o serviço manda um relatório no fim de cada rodada e pergunta a cada 5
// minutos se há pedido (ver `relatorio.ts` e `backupServidor.ts`). Esta tela
// mostra e organiza; o alarme de silêncio continua de fora, no Healthchecks.
//
// Escolhas do Kauan na página de opções (.local/paginas/backup-tech-0912):
// desenho B (frase de situação, quatro números, a tira dos 14 dias e as abas),
// pedidos só do Super Admin, baixar e restaurar fora da tela (com o comando
// pronto), retenção só para ver, o backup manual pelo .json do script e os
// passos à mão com o aviso de atrasado.
//
// Puro: roda na página (servidor) e nos componentes do navegador.

/** O que o serviço sabe fazer a pedido. */
export const TIPOS_DE_PEDIDO = ["backup", "teste"] as const;
export type TipoDePedido = (typeof TIPOS_DE_PEDIDO)[number];

export function ehTipoDePedido(valor: unknown): valor is TipoDePedido {
  return valor === "backup" || valor === "teste";
}

export const ROTULO_DO_PEDIDO: Record<TipoDePedido, string> = {
  backup: "Cópia agora",
  teste: "Teste de restauração agora",
};

export const SITUACOES_DO_PEDIDO = ["PENDENTE", "EM_ANDAMENTO", "FEITO", "FALHOU", "CANCELADO", "PERDIDO"] as const;
export type SituacaoDoPedido = (typeof SITUACOES_DO_PEDIDO)[number];

export const ROTULO_DA_SITUACAO_DO_PEDIDO: Record<SituacaoDoPedido, string> = {
  PENDENTE: "Esperando o serviço",
  EM_ANDAMENTO: "Em andamento",
  FEITO: "Feito",
  FALHOU: "Falhou",
  CANCELADO: "Cancelado",
  PERDIDO: "Sem resposta do serviço",
};

/** O serviço pergunta a cada 5 minutos: é o tempo máximo até um pedido começar. */
export const INTERVALO_DOS_PEDIDOS_MIN = 5;

/**
 * Pedido pego e sem relatório depois disto é dado como perdido (o serviço
 * reiniciou no meio, faltou variável e o script saiu antes do relatório). Uma
 * cópia leva uns 11 minutos e um teste uns 18; três horas é folga de sobra
 * para o banco crescer, e libera o pedido seguinte.
 */
export const PRAZO_DO_PEDIDO_MS = 3 * 60 * 60 * 1000;

export function pedidoPerdido(p: { situacao: string; pegoEm: Date | null }, agora: Date): boolean {
  return p.situacao === "EM_ANDAMENTO" && p.pegoEm !== null && agora.getTime() - p.pegoEm.getTime() > PRAZO_DO_PEDIDO_MS;
}

/** Sem cópia boa há mais que isto, o backup está parado (a rodada é diária, às 03:15). */
export const COPIA_ATRASADA_HORAS = 26;

/** O teste automático é mensal (dia 1); sem teste bom há mais que isto, algo parou. */
export const TESTE_ATRASADO_DIAS = 35;

/** A retenção de fábrica do serviço (RETER_DIARIOS, RETER_SEMANAIS, RETER_MENSAIS). */
export const RETENCAO_PADRAO = { diarios: 14, semanais: 8, mensais: 12 } as const;
export type Retencao = { diarios: number; semanais: number; mensais: number };

/**
 * As pastas que o backup precisa copiar: os volumes do serviço do Connect,
 * montados só para leitura em /volumes/<nome>. A `documents` entrou em
 * 09/12/2026 (FUN-1296): o volume documents-uploads estava fora da lista.
 */
export const PASTAS_ESPERADAS = ["storage", "documents", "avatars", "companies", "workspaces", "manual-covers"] as const;

/** O nome da pasta no fim do caminho ("/volumes/manual-covers/" → "manual-covers"), sem expressão regular. */
export function nomeDaPasta(caminho: string): string {
  let fim = caminho.length;
  while (fim > 0 && (caminho[fim - 1] === "/" || caminho[fim - 1] === "\\")) fim--;
  let inicio = fim;
  while (inicio > 0 && caminho[inicio - 1] !== "/" && caminho[inicio - 1] !== "\\") inicio--;
  return caminho.slice(inicio, fim);
}

/** As pastas esperadas que não estão na lista que o serviço copiou. */
export function pastasQueFaltam(copiadas: readonly string[]): string[] {
  const nomes = new Set(copiadas.map(nomeDaPasta));
  return PASTAS_ESPERADAS.filter((p) => !nomes.has(p));
}

// ─── Datas em Brasília ───────────────────────────────────────────────────────
//
// O Brasil não tem horário de verão desde 2019: Brasília é sempre -03:00, como
// nas outras regras de dia do Connect (ops/regras.ts).

const FUSO = "-03:00";

/** "2026-12-09": o dia de Brasília de um instante. */
export function diaEmBrasilia(instante: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(instante);
}

function somarDias(dia: string, dias: number): string {
  const d = new Date(`${dia}T12:00:00${FUSO}`);
  d.setUTCDate(d.getUTCDate() + dias);
  return diaEmBrasilia(d);
}

/** "03:15" bem formado (HH:MM), conferido caractere a caractere. */
export function horaValida(hora: string): boolean {
  if (hora.length !== 5 || hora[2] !== ":") return false;
  const digitos = hora.slice(0, 2) + hora.slice(3);
  for (const c of digitos) if (c < "0" || c > "9") return false;
  return Number(hora.slice(0, 2)) <= 23 && Number(hora.slice(3)) <= 59;
}

/** A próxima rodada diária: hoje na hora, ou amanhã se a hora já passou. */
export function proximaCopia(agora: Date, hora: string = "03:15"): Date {
  const h = horaValida(hora) ? hora : "03:15";
  const hoje = new Date(`${diaEmBrasilia(agora)}T${h}:00${FUSO}`);
  return hoje.getTime() > agora.getTime() ? hoje : new Date(`${somarDias(diaEmBrasilia(agora), 1)}T${h}:00${FUSO}`);
}

/** O próximo teste automático: no dia do mês, depois da cópia (o agendador roda os dois em seguida). */
export function proximoTeste(agora: Date, diaDoMes: number = 1, hora: string = "03:15"): Date {
  const h = horaValida(hora) ? hora : "03:15";
  const dia = Number.isInteger(diaDoMes) && diaDoMes >= 1 && diaDoMes <= 28 ? diaDoMes : 1;
  const [ano, mes] = diaEmBrasilia(agora).split("-").map(Number) as [number, number];
  const noMes = (a: number, m: number) => new Date(`${a}-${String(m).padStart(2, "0")}-${String(dia).padStart(2, "0")}T${h}:00${FUSO}`);
  const desteMes = noMes(ano, mes);
  if (desteMes.getTime() > agora.getTime()) return desteMes;
  return mes === 12 ? noMes(ano + 1, 1) : noMes(ano, mes + 1);
}

/** "Hoje, 03:26", "Ontem, 03:26", "Amanhã, 03:15" ou "08/12, 03:26" — em Brasília. */
export function quandoCurto(d: Date, agora: Date): string {
  const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(d);
  const dia = diaEmBrasilia(d);
  const hoje = diaEmBrasilia(agora);
  if (dia === hoje) return `Hoje, ${hora}`;
  if (dia === somarDias(hoje, -1)) return `Ontem, ${hora}`;
  if (dia === somarDias(hoje, 1)) return `Amanhã, ${hora}`;
  const [ano, mes, d2] = dia.split("-");
  return `${d2}/${mes}${ano === hoje.slice(0, 4) ? "" : `/${ano}`}, ${hora}`;
}

// ─── A situação, numa frase ─────────────────────────────────────────────────

export type TomDaSituacao = "sucesso" | "atencao" | "perigo" | "neutro";

export type RodadaResumida = { tipo: "backup" | "teste"; ok: boolean; terminadaEm: Date; motivo: string | null };

export type EntradaDaSituacao = {
  agora: Date;
  /** As rodadas, em qualquer ordem — a regra procura a última de cada tipo. */
  rodadas: readonly RodadaResumida[];
  /** Quantos passos à mão estão atrasados (`passosAtrasados`). */
  passosAtrasados: number;
};

export type Situacao = { tom: TomDaSituacao; titulo: string; frase: string };

const quando = (d: Date) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(d);
const soDia = (d: Date) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" }).format(d);
const soHora = (d: Date) => new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(d);

function ultima(rodadas: readonly RodadaResumida[], filtro: (r: RodadaResumida) => boolean): RodadaResumida | null {
  let achada: RodadaResumida | null = null;
  for (const r of rodadas) if (filtro(r) && (!achada || r.terminadaEm.getTime() > achada.terminadaEm.getTime())) achada = r;
  return achada;
}

/**
 * A frase do alto da tela: "Tudo em dia" ou o problema mais grave, nesta
 * ordem — a cópia que falhou, a cópia parada, o teste que falhou, o teste
 * velho e, por fim, os passos à mão atrasados.
 */
export function situacaoDoBackup({ agora, rodadas, passosAtrasados }: EntradaDaSituacao): Situacao {
  const ultimaCopia = ultima(rodadas, (r) => r.tipo === "backup");
  const ultimaBoa = ultima(rodadas, (r) => r.tipo === "backup" && r.ok);
  const ultimoTeste = ultima(rodadas, (r) => r.tipo === "teste");
  const ultimoTesteBom = ultima(rodadas, (r) => r.tipo === "teste" && r.ok);
  const desdeABoa = ultimaBoa ? `A última cópia boa é de ${quando(ultimaBoa.terminadaEm)}.` : "Ainda não há cópia boa.";

  if (!ultimaCopia && !ultimoTeste) {
    return {
      tom: "neutro",
      titulo: "Nenhum relatório do serviço de backup ainda.",
      frase: "A tela se preenche quando o serviço mandar o primeiro relatório. Até lá, registre aqui o backup manual.",
    };
  }
  if (ultimaCopia && !ultimaCopia.ok) {
    return {
      tom: "perigo",
      titulo: `A cópia de ${quando(ultimaCopia.terminadaEm)} falhou.`,
      frase: `${ultimaCopia.motivo ? `Motivo: ${ultimaCopia.motivo}. ` : ""}${desdeABoa}`,
    };
  }
  const horasSemCopia = ultimaBoa ? (agora.getTime() - ultimaBoa.terminadaEm.getTime()) / 3_600_000 : Infinity;
  if (horasSemCopia > COPIA_ATRASADA_HORAS) {
    return {
      tom: "perigo",
      titulo: ultimaBoa ? `Sem cópia nova há ${Math.floor(horasSemCopia)} horas.` : "Ainda não há cópia boa.",
      frase: "O serviço pode estar parado. Confira o serviço de backup no EasyPanel e o monitor no Healthchecks.",
    };
  }
  if (ultimoTeste && !ultimoTeste.ok) {
    return {
      tom: "perigo",
      titulo: `O teste de restauração de ${soDia(ultimoTeste.terminadaEm)} falhou.`,
      frase: `${ultimoTeste.motivo ? `Motivo: ${ultimoTeste.motivo}. ` : ""}As cópias seguem sendo feitas, mas não está provado que abrem.`,
    };
  }
  const copiaDeHoje = ultimaBoa && diaEmBrasilia(ultimaBoa.terminadaEm) === diaEmBrasilia(agora);
  const resumoDaCopia = ultimaBoa
    ? copiaDeHoje
      ? `A cópia de hoje terminou às ${soHora(ultimaBoa.terminadaEm)}`
      : `A última cópia terminou em ${quando(ultimaBoa.terminadaEm)}`
    : "";
  if (!ultimoTesteBom || agora.getTime() - ultimoTesteBom.terminadaEm.getTime() > TESTE_ATRASADO_DIAS * 86_400_000) {
    return {
      tom: "atencao",
      titulo: "Cópias em dia, teste de restauração atrasado.",
      frase: `${resumoDaCopia}, mas não há teste de restauração bom nos últimos ${TESTE_ATRASADO_DIAS} dias. Peça um em “Mais ações”.`,
    };
  }
  const resumoDoTeste = `o teste de restauração de ${soDia(ultimoTesteBom.terminadaEm)} passou`;
  if (passosAtrasados > 0) {
    return {
      tom: "atencao",
      titulo: passosAtrasados === 1 ? "O automático está em dia; um passo à mão está atrasado." : `O automático está em dia; ${passosAtrasados} passos à mão estão atrasados.`,
      frase: `${resumoDaCopia} e ${resumoDoTeste}. Veja a aba “Passos à mão”.`,
    };
  }
  return { tom: "sucesso", titulo: "Tudo em dia.", frase: `${resumoDaCopia} e ${resumoDoTeste}.` };
}

// ─── A tira dos 14 dias ─────────────────────────────────────────────────────

export type EstadoDoDia = "certa" | "falhou" | "faltou" | "hoje";

export type DiaDaTira = { dia: string; estado: EstadoDoDia; rotulo: string };

const ROTULO_DO_ESTADO: Record<EstadoDoDia, string> = {
  certa: "cópia certa",
  falhou: "a cópia falhou",
  faltou: "sem cópia",
  hoje: "ainda não rodou",
};

/**
 * Os últimos `dias` dias, do mais antigo ao de hoje: cada noite é certa (ao
 * menos uma cópia boa no dia, em Brasília), falhou (só cópias que falharam),
 * faltou (nenhum relatório) ou, no dia de hoje sem relatório, "hoje".
 */
export function tiraDosDias(rodadas: readonly { tipo: string; ok: boolean; terminadaEm: Date }[], agora: Date, dias = 14): DiaDaTira[] {
  const porDia = new Map<string, { ok: boolean; falha: boolean }>();
  for (const r of rodadas) {
    if (r.tipo !== "backup") continue;
    const dia = diaEmBrasilia(r.terminadaEm);
    const atual = porDia.get(dia) ?? { ok: false, falha: false };
    if (r.ok) atual.ok = true;
    else atual.falha = true;
    porDia.set(dia, atual);
  }
  const hoje = diaEmBrasilia(agora);
  const lista: DiaDaTira[] = [];
  for (let i = dias - 1; i >= 0; i--) {
    const dia = somarDias(hoje, -i);
    const visto = porDia.get(dia);
    const estado: EstadoDoDia = visto?.ok ? "certa" : visto?.falha ? "falhou" : dia === hoje ? "hoje" : "faltou";
    const [, mes, d] = dia.split("-");
    lista.push({ dia, estado, rotulo: `${d}/${mes}: ${ROTULO_DO_ESTADO[estado]}` });
  }
  return lista;
}

/** O resumo da tira ao lado dela: "28/11 falhou" ou "14 de 14 certas". */
export function resumoDaTira(tira: readonly DiaDaTira[]): string {
  const problemas = tira.filter((d) => d.estado === "falhou" || d.estado === "faltou");
  const certas = tira.filter((d) => d.estado === "certa").length;
  const contadas = tira.filter((d) => d.estado !== "hoje").length;
  if (problemas.length === 0) return `${certas} de ${contadas} certas`;
  if (problemas.length === 1) {
    const [, mes, d] = problemas[0]!.dia.split("-");
    return `${d}/${mes} ${problemas[0]!.estado === "falhou" ? "falhou" : "sem cópia"}`;
  }
  return `${problemas.length} noites com problema`;
}

// ─── Retenção: diária, semanal, mensal ──────────────────────────────────────

export type MotivoDaRetencao = "diaria" | "semanal" | "mensal";

export const ROTULO_DA_RETENCAO: Record<MotivoDaRetencao, string> = { diaria: "Diária", semanal: "Semanal", mensal: "Mensal" };

/** Ano e semana ISO ("2026-W50") de um dia "AAAA-MM-DD". */
function semanaIso(dia: string): string {
  const d = new Date(`${dia}T00:00:00Z`);
  const diaDaSemana = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - diaDaSemana);
  const inicioDoAno = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const semana = Math.ceil(((d.getTime() - inicioDoAno.getTime()) / 86_400_000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(semana).padStart(2, "0")}`;
}

/**
 * Por que cada cópia ficou guardada, pela mesma conta do `restic forget`
 * (--keep-daily/--keep-weekly/--keep-monthly): da mais nova para a mais velha,
 * a primeira de cada dia, de cada semana ISO e de cada mês fica, até a
 * quantidade de cada regra. Uma cópia pode ficar por mais de um motivo (a de
 * domingo é diária e semanal). Os dias são os de Brasília, o fuso do serviço.
 */
export function motivosDaRetencao(copias: readonly { id: string; tiradaEm: Date }[], reter: Retencao = RETENCAO_PADRAO): Map<string, MotivoDaRetencao[]> {
  const ordenadas = [...copias].sort((a, b) => b.tiradaEm.getTime() - a.tiradaEm.getTime());
  const regras: { motivo: MotivoDaRetencao; restam: number; balde: (dia: string) => string; ultimo: string | null }[] = [
    { motivo: "diaria", restam: reter.diarios, balde: (dia) => dia, ultimo: null },
    { motivo: "semanal", restam: reter.semanais, balde: semanaIso, ultimo: null },
    { motivo: "mensal", restam: reter.mensais, balde: (dia) => dia.slice(0, 7), ultimo: null },
  ];
  const motivos = new Map<string, MotivoDaRetencao[]>();
  for (const c of ordenadas) {
    const dia = diaEmBrasilia(c.tiradaEm);
    const daCopia: MotivoDaRetencao[] = [];
    for (const r of regras) {
      if (r.restam <= 0) continue;
      const balde = r.balde(dia);
      if (balde !== r.ultimo) {
        daCopia.push(r.motivo);
        r.ultimo = balde;
        r.restam--;
      }
    }
    motivos.set(c.id, daCopia);
  }
  return motivos;
}

// ─── Custo no R2 ────────────────────────────────────────────────────────────

/** Os primeiros 10 GB guardados no R2 são grátis; depois, US$ 0,015 por GB ao mês. Baixar não custa. */
export const R2_GRATIS_GB = 10;
export const R2_DOLAR_POR_GB_MES = 0.015;

/** O custo estimado ao mês, em dólar, do tamanho guardado. */
export function custoNoR2(bytes: number): number {
  const gb = bytes / 1024 ** 3;
  return Math.max(0, gb - R2_GRATIS_GB) * R2_DOLAR_POR_GB_MES;
}

export function frasesDoCusto(bytes: number): string {
  const custo = custoNoR2(bytes);
  if (custo === 0) return `US$ 0,00/mês (até ${R2_GRATIS_GB} GB é grátis)`;
  return `US$ ${custo.toFixed(2).replace(".", ",")}/mês, estimado`;
}

// ─── Passos à mão ───────────────────────────────────────────────────────────

export type PassoAMao = {
  chave: string;
  titulo: string;
  /** Como fazer, numa frase, com os nomes de botão como estão na tela de lá. */
  como: string;
  /** De quantos em quantos meses. */
  cadaMeses: number;
};

/**
 * O que só uma pessoa faz, fora do serviço (docs/BACKUP.md). A frequência é a
 * escolhida pelo Kauan em 09/12/2026: o snapshot da VPS e a cópia cifrada fora
 * todo mês, o teste de "dia ruim" a cada 3 meses e a conferência da senha do
 * restic com duas pessoas a cada 6 meses.
 */
export const PASSOS_A_MAO: readonly PassoAMao[] = [
  {
    chave: "snapshot_vps",
    titulo: "Snapshot da VPS do banco no hPanel",
    como: "hPanel › VPS › Gerenciar › Backups e monitoramento › “Criar snapshot”. Também antes de cada migrate deploy.",
    cadaMeses: 1,
  },
  {
    chave: "copia_cifrada_fora",
    titulo: "Cópia cifrada fora do notebook e da VPS",
    como: "O backup manual cifrado com o 7-Zip (com senha) num drive da empresa de acesso restrito.",
    cadaMeses: 1,
  },
  {
    chave: "teste_dia_ruim",
    titulo: "Teste de “dia ruim” no notebook",
    como: "Restaurar a cópia mais nova num banco local, abrir Empresas, Acervo fiscal e Arquivos e restaurar um arquivo das pastas (docs/BACKUP.md).",
    cadaMeses: 3,
  },
  {
    chave: "senha_com_duas_pessoas",
    titulo: "A senha do restic com duas pessoas",
    como: "Conferir que a senha do repositório e as chaves de cifra do Connect estão no gerenciador de senhas e que duas pessoas conseguem abrir.",
    cadaMeses: 6,
  },
];

export function ehPassoAMao(chave: unknown): chave is string {
  return typeof chave === "string" && PASSOS_A_MAO.some((p) => p.chave === chave);
}

function somarMeses(d: Date, meses: number): Date {
  const r = new Date(d.getTime());
  r.setUTCMonth(r.getUTCMonth() + meses);
  return r;
}

export type SituacaoDoPasso = PassoAMao & {
  ultimaVez: Date | null;
  quem: string | null;
  /** Quando vence a próxima; `null` se nunca foi feito. */
  venceEm: Date | null;
  atrasado: boolean;
};

/** Cada passo com a última vez, quem fez e se passou do prazo. Nunca feito é atrasado. */
export function situacaoDosPassos(feitos: readonly { passo: string; feitoEm: Date; feitoPorNome: string }[], agora: Date): SituacaoDoPasso[] {
  return PASSOS_A_MAO.map((p) => {
    let ultimo: (typeof feitos)[number] | null = null;
    for (const f of feitos) if (f.passo === p.chave && (!ultimo || f.feitoEm.getTime() > ultimo.feitoEm.getTime())) ultimo = f;
    const venceEm = ultimo ? somarMeses(ultimo.feitoEm, p.cadaMeses) : null;
    return { ...p, ultimaVez: ultimo?.feitoEm ?? null, quem: ultimo?.feitoPorNome ?? null, venceEm, atrasado: !venceEm || venceEm.getTime() < agora.getTime() };
  });
}

export function passosAtrasados(passos: readonly SituacaoDoPasso[]): number {
  return passos.filter((p) => p.atrasado).length;
}

export function frequenciaDoPasso(cadaMeses: number): string {
  if (cadaMeses === 1) return "todo mês";
  return `a cada ${cadaMeses} meses`;
}

// ─── Baixar e restaurar: só pelo notebook ───────────────────────────────────

/** A imagem do restic, na mesma versão do serviço (infra/backup/Dockerfile). */
export const IMAGEM_DO_RESTIC = "restic/restic:0.18.0";

/** Código de cópia que pode ir num comando: 8 a 64 letras hexadecimais, conferidas uma a uma. */
export function codigoDeCopiaValido(codigo: string): boolean {
  if (codigo.length < 8 || codigo.length > 64) return false;
  for (const c of codigo) if (!((c >= "0" && c <= "9") || (c >= "a" && c <= "f"))) return false;
  return true;
}

// A pasta atual do PowerShell é `${PWD}`, montado aqui sem template de JS.
const PASTA_DO_POWERSHELL = "$" + "{PWD}";
const DOCKER_COM_AS_CHAVES = `docker run --rm -e RESTIC_REPOSITORY -e RESTIC_PASSWORD -e AWS_ACCESS_KEY_ID -e AWS_SECRET_ACCESS_KEY -v "${PASTA_DO_POWERSHELL}:/out" --entrypoint sh ${IMAGEM_DO_RESTIC}`;

/**
 * Os comandos prontos para o notebook (PowerShell, com o Docker Desktop), com
 * o código da cópia preenchido. As chaves vêm do gerenciador de senhas para
 * as variáveis da própria janela — a tela nunca as tem. O arquivo sai na pasta
 * em que o PowerShell está.
 */
export function comandosDaCopia(c: { banco: string | null; pastas: string | null }): { rotulo: string; codigo: string }[] {
  const lista: { rotulo: string; codigo: string }[] = [
    {
      rotulo: "Ponha as chaves só nesta janela do PowerShell (os valores vêm do gerenciador de senhas)",
      codigo: '$env:RESTIC_REPOSITORY = "…"; $env:RESTIC_PASSWORD = "…"; $env:AWS_ACCESS_KEY_ID = "…"; $env:AWS_SECRET_ACCESS_KEY = "…"',
    },
  ];
  if (c.banco && codigoDeCopiaValido(c.banco)) {
    lista.push({
      rotulo: "Baixe o dump do banco desta cópia",
      codigo: `${DOCKER_COM_AS_CHAVES} -c "restic dump ${c.banco} connect41.sql > /out/connect41_${c.banco}.sql"`,
    });
  }
  if (c.pastas && codigoDeCopiaValido(c.pastas)) {
    lista.push({
      rotulo: "Baixe as pastas de arquivos desta rodada",
      codigo: `${DOCKER_COM_AS_CHAVES} -c "restic restore ${c.pastas} --target /out/arquivos_${c.pastas}"`,
    });
  }
  return lista;
}

/**
 * O roteiro do incidente (docs/BACKUP.md, "Restaurar de verdade"), com a
 * cópia escolhida. Restaurar é trocar o banco que o próprio Connect usa: por
 * isso não é um botão.
 */
export function roteiroDoIncidente(banco: string | null): string[] {
  const copia = banco && codigoDeCopiaValido(banco) ? `a cópia ${banco}` : "a cópia escolhida na aba Cópias";
  return [
    "Pare o serviço do Connect no EasyPanel, para ninguém gravar no banco que vai ser trocado.",
    `Baixe ${copia} com os comandos de “Baixar pelo notebook”.`,
    "Restaure num MySQL à parte, num banco novo (connect41_restaurado), e confira as contagens com o manifesto desta cópia.",
    "Só então troque a DATABASE_URL do Connect e suba o serviço.",
    "Pastas de arquivos: restaure com o serviço do Connect parado e devolva cada pasta ao volume dela.",
  ];
}

/**
 * O que não pode passar despercebido no incidente (10/12/2026, BUG-1321): vai
 * no aviso acima do roteiro, não perdido no meio dos passos.
 */
export const AVISOS_DO_INCIDENTE = [
  "O dump traz o CREATE DATABASE connect41: nunca restaure por cima do banco da produção sem antes copiá-lo.",
  "Tenha em mãos a SECRETS_ENCRYPTION_KEY e a OAUTH_TOKENS_ENCRYPTION_KEY da produção: sem elas, as integrações e os tokens cifrados no banco não abrem.",
] as const;
