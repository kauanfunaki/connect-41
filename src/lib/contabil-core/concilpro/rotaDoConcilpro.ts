import "server-only";
import { NextResponse } from "next/server";
import type { Prisma } from "@/generated/prisma/client";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { logAudit } from "@/lib/audit";
import { idValido } from "../conciliacao/rotaDaRevisao";
import type { AuditoriaDoConcilpro, CodigoErroConcilpro } from "../servidor/concilpro";

// O que as rotas do ConcilPro têm em comum (Bloco D, Fase D3b, 30/11/2026): porte de `src/api/v1/concilpro.py`.
// Ler (`concilpro.read`: as consultas e as exportações) pede "ver" no módulo; enviar o Razão
// (`concilpro.execute`) pede "agir". A empresa chega na consulta ou no formulário e é conferida aqui (UUID); o
// serviço confere tenant, empresa e o registro desta empresa.

export type Pessoa = { tenantId: string; userId: string };

/** Quem chama e se pode: `ver` para ler, `agir` para enviar. A resposta pronta quando não pode. */
export async function autorizarConcilpro(nivel: "ver" | "agir"): Promise<{ ctx: Pessoa; recusa?: never } | { ctx?: never; recusa: NextResponse }> {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return { recusa: NextResponse.json({ error: "Não autenticado" }, { status: 401 }) };
  if (!(await podeNoModulo(ctx, "contabil_core", nivel))) {
    const error = nivel === "ver" ? "Sem acesso ao Contábil Core." : "Enviar o Razão de fornecedores é de quem opera o Contábil Core.";
    return { recusa: NextResponse.json({ error }, { status: 403 }) };
  }
  return { ctx: { tenantId: ctx.tenantId, userId: ctx.userId } };
}

/** O id do caminho: UUID ou nulo (a rota responde "não encontrado"). */
export const idDoCaminho = (v: string | undefined): string | null => idValido(v);

export const naoEncontrado = (error: string) => NextResponse.json({ error, codigo: "NAO_ENCONTRADA" }, { status: 404 });
export const semEmpresa = () => NextResponse.json({ error: "Empresa não informada." }, { status: 400 });

/** 404 (o `HTTPException(404)`), 400 (o arquivo já importado, como o original) e 422 (o parâmetro inválido). */
export function statusDoConcilpro(codigo: CodigoErroConcilpro): number {
  if (codigo === "NAO_ENCONTRADA") return 404;
  if (codigo === "JA_IMPORTADO") return 400;
  return 422;
}

export const recusaDoConcilpro = (r: { erro: string; codigo: CodigoErroConcilpro }) => NextResponse.json({ error: r.erro, codigo: r.codigo }, { status: statusDoConcilpro(r.codigo) });

const SEM_CACHE = { "Cache-Control": "no-store" };
export const respostaSemCache = (corpo: Record<string, unknown>, status = 200) => NextResponse.json(corpo, { status, headers: SEM_CACHE });

/** Erro inesperado: sem a mensagem nem a pilha, que podem citar o conteúdo do arquivo. */
export function erroDoConcilpro(onde: string, err: unknown, error = "Não deu para concluir. Tente de novo."): NextResponse {
  console.error(`[contabil-core] concilpro: ${onde}`, err instanceof Error ? err.name : "erro");
  return NextResponse.json({ error }, { status: 500 });
}

/**
 * As ações que o serviço devolve (`ACOES_DO_CONCILPRO`), escritas aqui por extenso porque a varredura da
 * auditoria só lê o mapa do arquivo que chama `logAudit`. O teste das rotas confere que as listas são iguais.
 */
const ACOES_NA_ROTA: Record<string, string> = {
  "contabil.core.concilpro.arquivo.enviado": "contabil.core.concilpro.arquivo.enviado",
  "contabil.core.concilpro.arquivo.reprocessado": "contabil.core.concilpro.arquivo.reprocessado",
};

export const ACOES_AUDITADAS_NA_ROTA = Object.keys(ACOES_NA_ROTA);

export async function auditarConcilpro(ctx: Pessoa, a: AuditoriaDoConcilpro | null): Promise<void> {
  if (!a) return;
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: ACOES_NA_ROTA[a.acao] ?? a.acao,
    entityType: a.entidade,
    entityId: a.entidadeId,
    metadata: a.dados as Prisma.InputJsonValue,
  });
}

type Leitura<T> = { ok: true; valor: T } | { ok: false; erro: string; codigo: CodigoErroConcilpro };

/** Uma consulta: autoriza "ver", confere a empresa (na consulta) e devolve `{ ok: true, [chave]: valor }`. */
export async function consultaDoConcilpro<T>(
  req: Request,
  chave: string,
  onde: string,
  servico: (c: { tenantId: string; empresaId: string }, consulta: URLSearchParams) => Promise<Leitura<T> | NextResponse>,
): Promise<NextResponse> {
  const a = await autorizarConcilpro("ver");
  if (a.recusa) return a.recusa;
  const consulta = new URL(req.url).searchParams;
  const empresaId = idValido(consulta.get("empresa"));
  if (!empresaId) return semEmpresa();
  try {
    const r = await servico({ tenantId: a.ctx.tenantId, empresaId }, consulta);
    if (r instanceof NextResponse) return r;
    if (!r.ok) return recusaDoConcilpro(r);
    return respostaSemCache({ ok: true, [chave]: r.valor });
  } catch (err) {
    return erroDoConcilpro(onde, err);
  }
}

/** Um arquivo para baixar (as exportações): anexo, `nosniff` e sem cache. */
export function arquivoParaBaixar(a: { bytes: Uint8Array; tipoDeMidia: string; nome: string }): NextResponse {
  return new NextResponse(new Uint8Array(a.bytes), {
    headers: {
      "Content-Type": a.tipoDeMidia,
      "Content-Disposition": `attachment; filename=${a.nome}`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    },
  });
}

/** `skip` e `limit` da lista de fornecedores: inteiros não negativos (o PostgreSQL recusava o negativo com 500). */
export function inteiroDaConsulta(v: string | null, padrao: number): number | null {
  if (v === null || v === "") return padrao;
  if (!/^\d{1,9}$/.test(v.trim())) return null; // nosemgrep: ajinabraham.njsscan.dos.regex_dos.regex_dos — regex sem quantificador aninhado, sem retrocesso exponencial (MEL-1032)
  return Number(v.trim());
}
