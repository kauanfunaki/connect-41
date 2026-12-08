import { createHash } from "node:crypto";
import { z } from "zod";
import { ErroApi } from "../erros";

// As regras da escrita pela chave do escritório (08/12/2026, fase 2 da API,
// FUN-1217), sem banco: o cabeçalho Idempotency-Key, a impressão do pedido (o
// que diz se a repetição é o mesmo pedido), o corpo conferido pelo esquema e o
// ETag da tarefa para o If-Match.

/** Por quanto tempo a Idempotency-Key vale: a repetição depois disso é um pedido novo. */
export const HORAS_DA_IDEMPOTENCIA = 24;

/** O teto do arquivo enviado pela API, como o do proxy e da tela. */
export const TAMANHO_MAXIMO_DO_ARQUIVO = 10 * 1024 * 1024;

const VALOR_DA_CHAVE = /^[\x21-\x7e]{1,255}$/;

/**
 * A Idempotency-Key do pedido. Obrigatória na escrita que cria (POST): sem ela,
 * a integração que repete por falha de rede abriria o chamado duas vezes.
 */
export function lerChaveDeIdempotencia(headers: { get(nome: string): string | null }): string {
  const valor = headers.get("idempotency-key")?.trim();
  if (!valor) {
    throw new ErroApi("precondition_required", "Envie o cabeçalho Idempotency-Key com um valor único por pedido (um uuid serve). Repetir o pedido com o mesmo valor não grava de novo.");
  }
  if (!VALOR_DA_CHAVE.test(valor)) {
    throw new ErroApi("validation_error", "Idempotency-Key: use de 1 a 255 caracteres visíveis, sem espaço (um uuid serve).", [{ path: ["Idempotency-Key"], message: "Valor inválido." }]);
  }
  return valor;
}

/** O JSON com as chaves em ordem: o mesmo corpo com os campos em outra ordem é o mesmo pedido. */
export function jsonCanonico(valor: unknown): string {
  if (Array.isArray(valor)) return `[${valor.map(jsonCanonico).join(",")}]`;
  if (valor && typeof valor === "object") {
    const obj = valor as Record<string, unknown>;
    return `{${Object.keys(obj).filter((k) => obj[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${jsonCanonico(obj[k])}`).join(",")}}`;
  }
  return JSON.stringify(valor) ?? "null";
}

/** A impressão do pedido: SHA-256 das partes (método, rota com o id, corpo). */
export function impressaoDoPedido(...partes: (string | Uint8Array)[]): string {
  const h = createHash("sha256");
  for (const p of partes) {
    h.update(typeof p === "string" ? Buffer.from(p, "utf8") : p);
    h.update("\0");
  }
  return h.digest("hex");
}

export const sha256 = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest("hex");

/** O corpo JSON conferido pelo esquema: campo desconhecido ou inválido é 422 com o campo, como na consulta. */
export function lerCorpo<T extends z.ZodRawShape>(forma: T, bruto: unknown): z.infer<z.ZodObject<T>> {
  const r = z.object(forma).strict().safeParse(bruto);
  if (!r.success) {
    const primeiro = r.error.issues[0];
    const campo = primeiro.path.join(".");
    const mensagem = primeiro.code === "unrecognized_keys" ? `Campo desconhecido: ${primeiro.keys.join(", ")}.` : `${campo ? `${campo}: ` : ""}${primeiro.message}`;
    throw new ErroApi("validation_error", mensagem, r.error.issues.map((i) => ({ path: i.path, message: i.message })));
  }
  return r.data;
}

// ── O ETag da tarefa ─────────────────────────────────────────────────────────
//
// A tarefa dos Quadros não tem `version`: o ETag sai do `updatedAt`, que muda a
// cada gravação. O If-Match diferente do atual é 412 — outra pessoa (ou outra
// integração) mexeu na tarefa depois da leitura.

export const etagDaTarefa = (t: { updatedAt: Date }) => `"t${t.updatedAt.getTime().toString(36)}"`;

/**
 * O If-Match confere com o ETag atual? Aceita a lista separada por vírgula e o
 * prefixo fraco `W/`. O `*` não vale: a tarefa pede a versão lida.
 */
export function ifMatchConfere(ifMatch: string, atual: string): boolean {
  const limpo = (v: string) => v.trim().replace(/^W\//, "");
  return ifMatch.split(",").map(limpo).some((v) => v === limpo(atual));
}

/** O If-Match do pedido; sem ele, 428. */
export function lerIfMatch(headers: { get(nome: string): string | null }): string {
  const v = headers.get("if-match")?.trim();
  if (!v) throw new ErroApi("precondition_required", "Envie o cabeçalho If-Match com o ETag da tarefa (o que veio na leitura dela). Assim a mudança não grava por cima de outra.");
  return v;
}
