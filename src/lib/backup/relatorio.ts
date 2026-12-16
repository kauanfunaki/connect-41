// O relatório que o serviço de backup manda ao Connect (09/12/2026, FUN-1296),
// e a chave com que ele se apresenta. Puro, sem banco e sem node:crypto.
//
// O serviço (infra/backup) monta o JSON em shell, sem jq: embute a saída do
// `restic snapshots --json`, do `restic stats --json` e a linha de resumo do
// `restic backup --json`, mais o manifesto da rodada. O Connect lê só os campos
// abaixo e descarta o resto — nada de dado de cliente: datas, tamanhos,
// códigos de cópia, nomes de pasta e de tabela e contagens.

import { z } from "zod";

/** O corpo do relatório não passa disto (a lista de cópias com a retenção cheia fica por volta de 100 KB). */
export const TAMANHO_MAXIMO_DO_RELATORIO = 512 * 1024;

/** A mensagem de erro vai cortada (como nas integrações): erro de MySQL às vezes traz o endereço do banco. */
export const TAMANHO_DO_MOTIVO = 500;

// ─── A chave do serviço ─────────────────────────────────────────────────────

/** "bkp_" e 64 letras hexadecimais. */
export const PREFIXO_DA_CHAVE = "bkp_";
const TAMANHO_DA_CHAVE = PREFIXO_DA_CHAVE.length + 64;

function hexMinusculo(texto: string): boolean {
  for (const c of texto) if (!((c >= "0" && c <= "9") || (c >= "a" && c <= "f"))) return false;
  return true;
}

/** A chave tem a forma certa? Conferida letra a letra, sem expressão regular. */
export function chaveBemFormada(chave: string): boolean {
  return chave.length === TAMANHO_DA_CHAVE && chave.startsWith(PREFIXO_DA_CHAVE) && hexMinusculo(chave.slice(PREFIXO_DA_CHAVE.length));
}

/** A chave do cabeçalho `Authorization: Bearer bkp_…`; `null` quando não há ou não tem a forma. */
export function chaveDoCabecalho(cabecalho: string | null): string | null {
  if (!cabecalho || cabecalho.length > 200 || !cabecalho.startsWith("Bearer ")) return null;
  const chave = cabecalho.slice("Bearer ".length).trim();
  return chaveBemFormada(chave) ? chave : null;
}

/** O começo e o fim da chave ("bkp_ab12…f9e0"), para conferir qual está no serviço sem mostrá-la. */
export function pistaDaChave(chave: string): string {
  return `${chave.slice(0, PREFIXO_DA_CHAVE.length + 4)}…${chave.slice(-4)}`;
}

export { ROTA_DO_RELATORIO, ROTA_DOS_PEDIDOS, ehRotaDoServicoDeBackup } from "./rotas";

// ─── O relatório ────────────────────────────────────────────────────────────

/** Texto sem caracteres de controle, cortado no tamanho. */
export function textoLimpo(texto: string, tamanho: number): string {
  let limpo = "";
  for (const c of texto) {
    const codigo = c.codePointAt(0) ?? 0;
    limpo += codigo < 32 || codigo === 127 ? " " : c;
  }
  limpo = limpo.trim();
  return limpo.length > tamanho ? `${limpo.slice(0, tamanho - 1).trimEnd()}…` : limpo;
}

/** O carimbo da rodada (20261209T061502Z): só letras, números, "-" e ":". */
function rodadaValida(rodada: string): boolean {
  if (rodada.length < 1 || rodada.length > 40) return false;
  for (const c of rodada) if (!((c >= "0" && c <= "9") || (c >= "A" && c <= "Z") || (c >= "a" && c <= "z") || c === "-" || c === ":")) return false;
  return true;
}

const numeroDeBytes = z.number().finite().nonnegative().max(Number.MAX_SAFE_INTEGER);
const nomeCurto = z.string().min(1).max(64);

/** A linha de resumo do `restic backup --json` (message_type "summary"). */
const resumoDoBackupSchema = z.object({
  snapshot_id: z.string().max(64).optional(),
  data_added: numeroDeBytes.optional(),
  data_added_packed: numeroDeBytes.optional(),
  total_bytes_processed: numeroDeBytes.optional(),
  total_files_processed: numeroDeBytes.optional(),
  total_duration: z.number().finite().nonnegative().optional(),
});

/** Um item do `restic snapshots --json`. */
const copiaSchema = z.object({
  id: z.string().length(64).refine(hexMinusculo, "Código de cópia inválido."),
  short_id: z.string().max(16).optional(),
  time: z.string().min(10).max(64),
  tags: z.array(z.string().max(80)).max(20).optional(),
  paths: z.array(z.string().max(300)).max(50).optional(),
  summary: resumoDoBackupSchema.optional(),
});

const manifestoSchema = z.object({
  versao: z.string().max(120).optional(),
  ultima_migration: z.string().max(191).optional(),
  contagens: z.record(nomeCurto, z.number().int()).optional(),
});

const configuracaoSchema = z.object({
  hora: z.string().max(10).optional(),
  dia_do_teste: z.number().int().min(1).max(31).optional(),
  reter: z.object({ diarios: z.number().int().min(0).max(1000), semanais: z.number().int().min(0).max(1000), mensais: z.number().int().min(0).max(1000) }).optional(),
  destino: z.string().max(200).optional(),
  aviso_externo: z.boolean().optional(),
  versao_restic: z.string().max(60).optional(),
  fuso: z.string().max(40).optional(),
});

const testeSchema = z.object({
  /** A rodada da cópia testada. */
  copia: z.string().max(40).optional(),
  /** O código (curto) do dump restaurado. */
  snapshot: z.string().max(64).optional(),
  tabelas: z.number().int().nonnegative().optional(),
  contagens: z.record(nomeCurto, z.object({ esperado: z.number().int(), obtido: z.number().int().nullable() })).optional(),
  problemas: z.array(z.string().max(500)).max(50).optional(),
});

/**
 * A cópia do bucket dos Arquivos (MIG-1120, infra/backup/copiar-arquivos.sh):
 * `ok` true com os números do espelho; false quando falhou nesta rodada (o
 * motivo vem no `motivo` da rodada); null quando está ligada mas a rodada parou
 * antes. O campo inteiro null: a cópia está desligada. Ausente: serviço antigo.
 */
const copiaDoBucketSchema = z.object({
  ok: z.boolean().nullable(),
  arquivos: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).nullish(),
  bytes: numeroDeBytes.nullish(),
  apagadosHoje: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER).nullish(),
  bucket: z.string().max(100).nullish(),
});

export type CopiaDoBucket = { ok: boolean | null; arquivos: number | null; bytes: number | null; apagadosHoje: number | null; bucket: string | null };

/**
 * A cópia do bucket dos XMLs do SPED (MEL-890, infra/backup/copiar-sped.sh). Ela
 * roda depois do backup e leva horas, então o relatório traz o resultado da
 * última que terminou, com a hora (`em`, em segundos) e o motivo dela. `ok` null:
 * ligada, sem nenhuma terminada ainda.
 */
const copiaDoSpedSchema = copiaDoBucketSchema.extend({
  em: z.number().int().positive().max(8_640_000_000_000).nullish(),
  motivo: z.string().max(10_000).nullish(),
});

/** `em` em texto (ISO), porque mora no JSON `detalhes`. */
export type CopiaDoSped = CopiaDoBucket & { em: string | null; motivo: string | null };

export const relatorioSchema = z.object({
  versao: z.literal(1),
  tipo: z.enum(["backup", "teste"]),
  rodada: z.string().refine(rodadaValida, "Rodada inválida."),
  /** Início e fim, em segundos desde 1970 (date +%s). */
  inicio: z.number().int().positive(),
  fim: z.number().int().positive(),
  ok: z.boolean(),
  motivo: z.string().max(10_000).nullish(),
  /** O pedido do Connect que esta rodada atendeu. */
  pedido: z.string().uuid().nullish(),
  manifesto: manifestoSchema.nullish(),
  resumos: z.object({ mysql: resumoDoBackupSchema.nullish(), volumes: resumoDoBackupSchema.nullish() }).nullish(),
  volumes: z.array(z.string().max(200)).max(30).nullish(),
  snapshots: z.array(copiaSchema).max(2000).nullish(),
  estatisticas: z.object({ total_size: numeroDeBytes.optional(), total_uncompressed_size: numeroDeBytes.optional(), snapshots_count: numeroDeBytes.optional() }).nullish(),
  configuracao: configuracaoSchema.nullish(),
  teste: testeSchema.nullish(),
  arquivos: copiaDoBucketSchema.nullish(),
  sped: copiaDoSpedSchema.nullish(),
});

export type RelatorioRecebido = z.infer<typeof relatorioSchema>;

/** A parte da cópia, pela etiqueta que o serviço põe (mysql, manifesto, volumes). */
export type ParteDaCopia = "mysql" | "manifesto" | "volumes" | "outra";

export function parteDaCopia(etiquetas: readonly string[] | undefined): ParteDaCopia {
  for (const t of etiquetas ?? []) if (t === "mysql" || t === "manifesto" || t === "volumes") return t;
  return "outra";
}

/** A rodada da etiqueta "rodada:20261209T061502Z". */
export function rodadaDaCopia(etiquetas: readonly string[] | undefined): string | null {
  for (const t of etiquetas ?? []) if (t.startsWith("rodada:") && rodadaValida(t.slice(7))) return t.slice(7);
  return null;
}

/** Uma cópia como o Connect guarda. */
export type CopiaLida = {
  id: string;
  codigo: string;
  rodada: string | null;
  parte: ParteDaCopia;
  tiradaEm: Date;
  tamanho: number | null;
  novo: number | null;
  caminhos: string[];
};

export type RelatorioLido = {
  tipo: "backup" | "teste";
  rodada: string;
  iniciadaEm: Date;
  terminadaEm: Date;
  ok: boolean;
  motivo: string | null;
  pedidoId: string | null;
  tamanhoNoDestino: number | null;
  novoNoDestino: number | null;
  /** O resto, guardado como veio (só os campos conhecidos), para a tela. */
  detalhes: {
    manifesto: RelatorioRecebido["manifesto"] | null;
    volumes: string[];
    configuracao: RelatorioRecebido["configuracao"] | null;
    teste: RelatorioRecebido["teste"] | null;
    duracaoSeg: number;
    /** A cópia do bucket dos Arquivos; `null` desligada, `undefined` quando o serviço ainda não relata. */
    arquivos?: CopiaDoBucket | null;
    /** A última cópia do bucket do SPED; `null` desligada, `undefined` no serviço de antes dela. */
    sped?: CopiaDoSped | null;
  };
  /** A lista de cópias que o repositório tem agora; `null` quando o relatório não trouxe. */
  copias: CopiaLida[] | null;
};

export type LeituraDoRelatorio = { ok: true; relatorio: RelatorioLido } | { ok: false; erro: string };

function copiaDoBucketLida(a: z.infer<typeof copiaDoBucketSchema>): CopiaDoBucket {
  return {
    ok: a.ok,
    arquivos: a.arquivos ?? null,
    bytes: a.bytes ?? null,
    apagadosHoje: a.apagadosHoje ?? null,
    bucket: a.bucket ? textoLimpo(a.bucket, 100) || null : null,
  };
}

/**
 * Lê o corpo (já em JSON) e devolve o que o Connect guarda. Recusa o que não
 * tem a forma — com a primeira mensagem do zod, que não traz o valor enviado.
 */
export function lerRelatorio(corpo: unknown): LeituraDoRelatorio {
  const r = relatorioSchema.safeParse(corpo);
  if (!r.success) {
    const primeiro = r.error.issues[0];
    return { ok: false, erro: `Relatório inválido: ${primeiro ? `${primeiro.path.join(".") || "corpo"} — ${primeiro.message}` : "forma desconhecida"}.` };
  }
  const d = r.data;
  if (d.fim < d.inicio) return { ok: false, erro: "Relatório inválido: o fim vem antes do início." };
  const novo = [d.resumos?.mysql, d.resumos?.volumes].reduce<number | null>((soma, s) => {
    const v = s?.data_added_packed ?? s?.data_added;
    return v === undefined ? soma : (soma ?? 0) + v;
  }, null);
  const copias = d.snapshots
    ? d.snapshots.flatMap((s): CopiaLida[] => {
        const tiradaEm = new Date(s.time);
        if (Number.isNaN(tiradaEm.getTime())) return [];
        return [
          {
            id: s.id,
            codigo: s.short_id && hexMinusculo(s.short_id) ? s.short_id : s.id.slice(0, 8),
            rodada: rodadaDaCopia(s.tags),
            parte: parteDaCopia(s.tags),
            tiradaEm,
            tamanho: s.summary?.total_bytes_processed ?? null,
            novo: s.summary?.data_added_packed ?? s.summary?.data_added ?? null,
            caminhos: s.paths ?? [],
          },
        ];
      })
    : null;
  return {
    ok: true,
    relatorio: {
      tipo: d.tipo,
      rodada: d.rodada,
      iniciadaEm: new Date(d.inicio * 1000),
      terminadaEm: new Date(d.fim * 1000),
      ok: d.ok,
      motivo: d.motivo ? textoLimpo(d.motivo, TAMANHO_DO_MOTIVO) || null : null,
      pedidoId: d.pedido ?? null,
      tamanhoNoDestino: d.estatisticas?.total_size ?? null,
      novoNoDestino: novo,
      detalhes: {
        manifesto: d.manifesto ?? null,
        volumes: d.volumes ?? [],
        configuracao: d.configuracao ?? null,
        teste: d.teste ? { ...d.teste, problemas: d.teste.problemas?.map((p) => textoLimpo(p, 300)) } : null,
        duracaoSeg: d.fim - d.inicio,
        ...(d.arquivos === undefined
          ? {}
          : {
              arquivos: d.arquivos ? copiaDoBucketLida(d.arquivos) : null,
            }),
        ...(d.sped === undefined
          ? {}
          : {
              sped: d.sped
                ? {
                    ...copiaDoBucketLida(d.sped),
                    em: d.sped.em ? new Date(d.sped.em * 1000).toISOString() : null,
                    motivo: d.sped.motivo ? textoLimpo(d.sped.motivo, TAMANHO_DO_MOTIVO) || null : null,
                  }
                : null,
            }),
      },
      copias,
    },
  };
}

/**
 * O corpo da requisição, lido até o limite: o `Content-Length` pode faltar ou
 * mentir, então a contagem é do que chega. Passou do limite, `grande`.
 */
export async function lerCorpoComLimite(request: Request, limite: number): Promise<{ ok: true; texto: string } | { ok: false; motivo: "grande" | "vazio" }> {
  const declarado = Number(request.headers.get("content-length") ?? "");
  if (Number.isFinite(declarado) && declarado > limite) return { ok: false, motivo: "grande" };
  const leitor = request.body?.getReader();
  if (!leitor) return { ok: false, motivo: "vazio" };
  const pedacos: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await leitor.read();
      if (done) break;
      total += value.byteLength;
      if (total > limite) {
        await leitor.cancel();
        return { ok: false, motivo: "grande" };
      }
      pedacos.push(value);
    }
  } finally {
    leitor.releaseLock();
  }
  if (total === 0) return { ok: false, motivo: "vazio" };
  const junto = new Uint8Array(total);
  let posicao = 0;
  for (const p of pedacos) {
    junto.set(p, posicao);
    posicao += p.byteLength;
  }
  return { ok: true, texto: new TextDecoder("utf-8").decode(junto) };
}
