import { z } from "zod";
import { inicioDoDia } from "@/lib/auditoria/dias";
import { ErroApi } from "./erros";

// A paginação por cursor das rotas da chave do escritório (07/12/2026, FUN-1161):
// `limit` até 200, `next_cursor` opaco na resposta e `updated_since` para a
// sincronização incremental. A ordem é (updatedAt, id) crescente, no índice
// (tenantId, updatedAt, id) de cada tabela: o cursor não pula registro quando
// a lista muda no meio da leitura, e o que mudou depois volta no fim — é o que
// o Power BI e o ERP precisam para buscar só o que mudou.
//
// Puro, sem banco: devolve o pedaço do `where` e o `orderBy` do Prisma.

export const LIMITE_PADRAO = 50;
export const LIMITE_MAXIMO = 200;

/** Os parâmetros comuns das listas, no contrato (OpenAPI) e na conferência. */
export const consultaDaPaginacao = {
  limit: z.coerce.number().int().min(1).max(LIMITE_MAXIMO).optional().describe(`Quantos por página, de 1 a ${LIMITE_MAXIMO} (padrão ${LIMITE_PADRAO}).`),
  cursor: z.string().max(200).optional().describe("O `next_cursor` da página anterior. Sem ele, a primeira página."),
  updated_since: z
    .string()
    .max(40)
    .optional()
    .describe("Só o que mudou desde este instante (ISO 8601, como 2026-12-01T00:00:00-03:00; só a data vale 00:00 de Brasília)."),
};

const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;
const INSTANTE_ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/;

/** O `updated_since` como instante. Sem fuso não vale: o mesmo texto seria outra hora no servidor. */
export function lerInstante(texto: string): Date | null {
  const s = texto.trim();
  if (DATA_ISO.test(s)) {
    const d = inicioDoDia(s);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  if (!INSTANTE_ISO.test(s)) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

export type Posicao = { updatedAt: Date; id: string };

export function codificarCursor(p: Posicao): string {
  return Buffer.from(JSON.stringify([p.updatedAt.toISOString(), p.id]), "utf8").toString("base64url");
}

export function decodificarCursor(cursor: string): Posicao | null {
  try {
    const v = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")) as unknown;
    if (!Array.isArray(v) || v.length !== 2 || typeof v[0] !== "string" || typeof v[1] !== "string" || v[1].length > 64) return null;
    const updatedAt = new Date(v[0]);
    return Number.isNaN(updatedAt.getTime()) ? null : { updatedAt, id: v[1] };
  } catch {
    return null;
  }
}

export type Paginacao = { limite: number; apos: Posicao | null; desde: Date | null };

/** Confere `limit`, `cursor` e `updated_since`; o que não vale é 422 com o campo. */
export function lerPaginacao(p: { limit?: number; cursor?: string; updated_since?: string }): Paginacao {
  const apos = p.cursor ? decodificarCursor(p.cursor) : null;
  if (p.cursor && !apos) throw new ErroApi("validation_error", "O cursor não é válido. Use o next_cursor da página anterior, sem mudar nada.", [{ path: ["cursor"], message: "Cursor inválido." }]);
  const desde = p.updated_since ? lerInstante(p.updated_since) : null;
  if (p.updated_since && !desde) {
    throw new ErroApi("validation_error", "updated_since precisa ser uma data ISO 8601 com fuso, como 2026-12-01T00:00:00-03:00.", [{ path: ["updated_since"], message: "Data inválida." }]);
  }
  return { limite: p.limit ?? LIMITE_PADRAO, apos, desde };
}

/** O pedaço do `where` da página: o `updated_since` e o que vem depois do cursor. */
export function ondeDaPagina(p: Paginacao): Record<string, unknown>[] {
  const partes: Record<string, unknown>[] = [];
  if (p.desde) partes.push({ updatedAt: { gte: p.desde } });
  if (p.apos) partes.push({ OR: [{ updatedAt: { gt: p.apos.updatedAt } }, { updatedAt: p.apos.updatedAt, id: { gt: p.apos.id } }] });
  return partes;
}

export const ORDEM_DA_PAGINA = [{ updatedAt: "asc" }, { id: "asc" }] as const;

/** A resposta de uma lista: `take` foi `limite + 1`, e o que sobrou diz se há próxima página. */
export function montarPagina<L extends Posicao, S>(linhas: readonly L[], limite: number, serializar: (l: L) => S): { data: S[]; next_cursor: string | null } {
  const pagina = linhas.slice(0, limite);
  const ultima = pagina[pagina.length - 1];
  return { data: pagina.map(serializar), next_cursor: linhas.length > limite && ultima ? codificarCursor(ultima) : null };
}

/** A consulta da URL conferida pelo esquema: 422 com o campo, como as outras rotas da v1. */
export function lerConsulta<T extends z.ZodRawShape>(forma: T, params: Record<string, string>): z.infer<z.ZodObject<T>> {
  const r = z.object(forma).strict().safeParse(params);
  if (!r.success) {
    const primeiro = r.error.issues[0];
    const campo = primeiro.path.join(".");
    const mensagem = primeiro.code === "unrecognized_keys" ? `Parâmetro desconhecido: ${primeiro.keys.join(", ")}.` : `${campo ? `${campo}: ` : ""}${primeiro.message}`;
    throw new ErroApi("validation_error", mensagem, r.error.issues.map((i) => ({ path: i.path, message: i.message })));
  }
  return r.data;
}
