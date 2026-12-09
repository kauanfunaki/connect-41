"use server";

// As ações das contas a pagar e a receber que gravam no Omie (08/12/2026,
// MEL-1150 fase 2, módulo 4): incluir, editar, dar baixa (uma e em lote) e
// desfazer a baixa de conta de empresa ainda lida do Omie. Cada uma tem a
// prévia (o que muda no Omie, campo a campo) e a confirmação, que devolve a
// versão ou os códigos da prévia. O fluxo está em
// `integracoes/omie/contasNoOmieFluxo.ts`; quem pode, na base de gravação
// (o setor que opera o módulo grava; o administrador do setor desfaz).

import { revalidatePath } from "next/cache";
import { getAuthContext, type AuthContext } from "@/lib/auth/context";
import { getPrisma } from "@/lib/prisma";
import { nomeDaContaBancaria } from "./contaPrevista";
import { ondeDaEmpresa } from "./planoDeContas";
import { centavosDeDecimal } from "./contas";
import { saoPauloParts } from "@/lib/agenda";
import {
  alterarNoOmie,
  baixarLoteNoOmie,
  baixarNoOmie,
  desfazerNoOmie,
  incluirNoOmie,
  prepararAlteracaoNoOmie,
  prepararBaixaNoOmie,
  prepararDesfazerNoOmie,
  prepararInclusaoNoOmie,
  prepararLoteNoOmie,
  type GravacaoParaATela,
  type LinhaDeDepartamento,
  type PedidoDeAlteracao,
  type PedidoDeBaixa,
  type PedidoDeInclusao,
  type PedidoDoLote,
  type PreviaParaATela,
  type ResultadoDaInclusao,
  type ResultadoDoLoteNoOmie,
} from "@/lib/integracoes/omie/contasNoOmieFluxo";
import { dependenciasDasContas } from "@/lib/integracoes/omie/contasNoOmieServidor";
import { acessoDoModulo } from "@/lib/integracoes/omie/gravacaoServidor";
import { SERVICO_DAS_CONTAS, type LadoDaConta } from "@/lib/integracoes/omie/contasNoOmie";
import { empresaLidaDoOmie } from "@/lib/integracoes/omie/viradaServidor";

function revalidar() {
  revalidatePath("/pagar");
  revalidatePath("/receber");
  revalidatePath("/cobranca", "layout");
}

async function quem(): Promise<AuthContext | null> {
  const ctx = await getAuthContext();
  return ctx.tenantId && ctx.userId ? ctx : null;
}

const NAO_AUTENTICADO = { ok: false as const, erro: "Não autenticado." };
const texto = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

function pedidoDeBaixa(f: FormData): PedidoDeBaixa {
  return {
    entryId: texto(f, "entryId"),
    data: texto(f, "data"),
    valor: texto(f, "valor"),
    juros: texto(f, "juros"),
    multa: texto(f, "multa"),
    desconto: texto(f, "desconto"),
    contaBancariaId: texto(f, "contaBancariaId"),
    observacao: texto(f, "observacao"),
  };
}

function pedidoDoLote(f: FormData): PedidoDoLote {
  const contas: Record<string, string> = {};
  for (const [k, v] of f.entries()) if (k.startsWith("conta:")) contas[k.slice(6)] = String(v);
  return {
    entryIds: [...new Set(f.getAll("entryIdsDoOmie").map(String).filter(Boolean))].slice(0, 200),
    data: texto(f, "data"),
    contas,
    observacao: texto(f, "observacao"),
  };
}

// ─── Baixa ──────────────────────────────────────────────────────────────────

export async function previaDaBaixaNoOmie(f: FormData): Promise<PreviaParaATela> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  return prepararBaixaNoOmie(dependenciasDasContas(), ctx, pedidoDeBaixa(f));
}

export async function confirmarBaixaNoOmie(f: FormData): Promise<GravacaoParaATela> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  const r = await baixarNoOmie(dependenciasDasContas(), ctx, pedidoDeBaixa(f), texto(f, "versao"));
  revalidar();
  return r;
}

export async function previaDoLoteNoOmie(f: FormData): Promise<PreviaParaATela> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  return prepararLoteNoOmie(dependenciasDasContas(), ctx, pedidoDoLote(f));
}

export async function confirmarLoteNoOmie(f: FormData): Promise<ResultadoDoLoteNoOmie> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  const r = await baixarLoteNoOmie(dependenciasDasContas(), ctx, pedidoDoLote(f), texto(f, "versao"));
  revalidar();
  return r;
}

// ─── Desfazer a baixa ───────────────────────────────────────────────────────

export async function previaDoDesfazerNoOmie(paymentId: string): Promise<PreviaParaATela> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  return prepararDesfazerNoOmie(dependenciasDasContas(), ctx, String(paymentId ?? ""));
}

export async function confirmarDesfazerNoOmie(paymentId: string, versao: string): Promise<GravacaoParaATela> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  const r = await desfazerNoOmie(dependenciasDasContas(), ctx, String(paymentId ?? ""), String(versao ?? ""));
  revalidar();
  return r;
}

// ─── Editar ─────────────────────────────────────────────────────────────────

const linhas = (v: unknown): LinhaDeDepartamento[] =>
  (Array.isArray(v) ? v : [])
    .slice(0, 20)
    .map((l) => ({ centroId: String((l as LinhaDeDepartamento)?.centroId ?? ""), valor: String((l as LinhaDeDepartamento)?.valor ?? "") }));

function pedidoDeAlteracao(p: PedidoDeAlteracao): PedidoDeAlteracao {
  return {
    entryId: String(p?.entryId ?? ""),
    vencimento: String(p?.vencimento ?? ""),
    valor: String(p?.valor ?? ""),
    categoriaId: p?.categoriaId ? String(p.categoriaId) : null,
    projetoId: p?.projetoId ? String(p.projetoId) : null,
    departamentos: linhas(p?.departamentos),
  };
}

export async function previaDaAlteracaoNoOmie(p: PedidoDeAlteracao): Promise<PreviaParaATela> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  return prepararAlteracaoNoOmie(dependenciasDasContas(), ctx, pedidoDeAlteracao(p));
}

export async function confirmarAlteracaoNoOmie(p: PedidoDeAlteracao, versao: string): Promise<GravacaoParaATela> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  const r = await alterarNoOmie(dependenciasDasContas(), ctx, pedidoDeAlteracao(p), String(versao ?? ""));
  revalidar();
  return r;
}

// ─── Incluir ────────────────────────────────────────────────────────────────

function pedidoDeInclusao(p: PedidoDeInclusao): PedidoDeInclusao {
  const kind: LadoDaConta = p?.kind === "RECEBER" ? "RECEBER" : "PAGAR";
  const opcional = (v: unknown) => (v ? String(v) : null);
  return {
    companyId: String(p?.companyId ?? ""),
    kind,
    contraparteId: String(p?.contraparteId ?? ""),
    vencimento: String(p?.vencimento ?? ""),
    valor: String(p?.valor ?? ""),
    categoriaId: String(p?.categoriaId ?? ""),
    projetoId: opcional(p?.projetoId),
    departamentos: linhas(p?.departamentos),
    emissao: opcional(p?.emissao),
    previsao: opcional(p?.previsao),
    contaBancariaId: opcional(p?.contaBancariaId),
    numeroDocumento: opcional(p?.numeroDocumento),
    observacao: opcional(p?.observacao),
    parcelas: Math.max(1, Math.min(60, Math.floor(Number(p?.parcelas) || 1))),
  };
}

export async function previaDaInclusaoNoOmie(p: PedidoDeInclusao): Promise<PreviaParaATela> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  return prepararInclusaoNoOmie(dependenciasDasContas(), ctx, pedidoDeInclusao(p));
}

export async function confirmarInclusaoNoOmie(p: PedidoDeInclusao, codigos: string[]): Promise<ResultadoDaInclusao> {
  const ctx = await quem();
  if (!ctx) return { ...NAO_AUTENTICADO, incluidas: 0 };
  const r = await incluirNoOmie(dependenciasDasContas(), ctx, pedidoDeInclusao(p), (Array.isArray(codigos) ? codigos : []).map(String).slice(0, 60));
  if (r.incluidas > 0) revalidar();
  return r;
}

// ─── O que as janelas pedem ao abrir ────────────────────────────────────────

export type OpcaoComOmie = { id: string; nome: string };

export type OpcoesDoOmie =
  | {
      ok: true;
      empresaNome: string;
      categorias: OpcaoComOmie[];
      centros: OpcaoComOmie[];
      projetos: OpcaoComOmie[];
      contas: OpcaoComOmie[];
      contrapartes: (OpcaoComOmie & { documento: string | null; doOmie: boolean })[];
    }
  | { ok: false; erro: string };

/**
 * Os cadastros que o Omie da empresa conhece (com o código do Omie): só eles
 * podem ir numa conta gravada lá. As contas bancárias são as ligadas a uma
 * conta corrente do Omie; os fornecedores e clientes, os do cadastro do Omie
 * (com o código de lá, que a leitura das contas espelha desde 09/12/2026,
 * BUG-1294) e os com CNPJ/CPF (é por ele que o Connect acha o código no Omie).
 */
async function opcoesDaEmpresa(ctx: AuthContext, companyId: string, kind: LadoDaConta, comContrapartes: boolean): Promise<OpcoesDoOmie> {
  const acesso = await acessoDoModulo(ctx, SERVICO_DAS_CONTAS[kind].moduloDoConnect);
  if (!acesso.acesso.gravar) return { ok: false, erro: "Só quem é do setor que opera este módulo grava no Omie." };
  const prisma = getPrisma();
  const empresa = await prisma.company.findFirst({ where: { id: companyId, tenantId: ctx.tenantId }, select: { name: true, displayName: true } });
  if (!empresa) return { ok: false, erro: "Empresa não encontrada." };
  const [categorias, centros, projetos, contas, contrapartes] = await Promise.all([
    prisma.financeCategory.findMany({
      where: { ...ondeDaEmpresa(ctx.tenantId, companyId, { kind }), omieCode: { not: null } },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.costCenter.findMany({ where: { tenantId: ctx.tenantId, companyId, active: true, omieCode: { not: null } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.financeProject.findMany({ where: { tenantId: ctx.tenantId, companyId, active: true, omieCode: { not: null } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    prisma.bankAccount.findMany({
      where: { tenantId: ctx.tenantId, companyId, active: true, omieAccountId: { not: null } },
      select: { id: true, nickname: true, accountNumber: true, type: true },
      orderBy: { nickname: "asc" },
    }),
    comContrapartes
      ? prisma.financeCounterparty.findMany({
          where: { tenantId: ctx.tenantId, companyId, active: true, OR: [{ document: { not: null } }, { omieCode: { not: null } }] },
          select: { id: true, name: true, document: true, omieCode: true },
          orderBy: { name: "asc" },
          // O cadastro do Omie vem inteiro (até 5.000, o teto da leitura).
          take: 6000,
        })
      : [],
  ]);
  return {
    ok: true,
    empresaNome: empresa.displayName || empresa.name,
    categorias: categorias.map((c) => ({ id: c.id, nome: c.name })),
    centros: centros.map((c) => ({ id: c.id, nome: c.name })),
    projetos: projetos.map((p) => ({ id: p.id, nome: p.name })),
    contas: contas.map((c) => ({ id: c.id, nome: nomeDaContaBancaria(c) })),
    contrapartes: contrapartes.map((c) => ({ id: c.id, nome: c.name, documento: c.document, doOmie: Boolean(c.omieCode) })),
  };
}

export async function opcoesDaInclusaoNoOmie(companyId: string, kind: LadoDaConta): Promise<OpcoesDoOmie> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  const lado: LadoDaConta = kind === "RECEBER" ? "RECEBER" : "PAGAR";
  if (!(await empresaLidaDoOmie(ctx.tenantId, String(companyId ?? "")))) return { ok: false, erro: "Esta empresa não é lida do Omie." };
  return opcoesDaEmpresa(ctx, String(companyId), lado, true);
}

export type DadosDoEditarNoOmie =
  | {
      ok: true;
      opcoes: Extract<OpcoesDoOmie, { ok: true }>;
      kind: LadoDaConta;
      contraparte: string;
      vencimentoKey: string;
      valorCentavos: number;
      baixadoCentavos: number;
      categoriaId: string | null;
      projetoId: string | null;
      /** Os centros de hoje, com o valor de cada um (o rateio, ou o centro da conta inteira). */
      departamentos: { centroId: string; centavos: number }[];
    }
  | { ok: false; erro: string };

export async function dadosDoEditarNoOmie(entryId: string): Promise<DadosDoEditarNoOmie> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  const e = await getPrisma().financeEntry.findFirst({
    where: { id: String(entryId ?? ""), tenantId: ctx.tenantId },
    select: {
      companyId: true,
      kind: true,
      status: true,
      omieTitleId: true,
      amount: true,
      paidPrincipal: true,
      dueDate: true,
      categoryId: true,
      projectId: true,
      costCenterId: true,
      counterparty: { select: { name: true } },
      company: { select: { omieCutoverAt: true } },
      allocations: { orderBy: { position: "asc" }, select: { costCenterId: true, amount: true } },
    },
  });
  if (!e) return { ok: false, erro: "Lançamento não encontrado." };
  if (!e.omieTitleId || e.company.omieCutoverAt) return { ok: false, erro: "Esta conta não é lida do Omie — use o Editar de sempre." };
  if (e.status === "CANCELADO") return { ok: false, erro: "Conta cancelada não se edita." };
  if (e.status === "PAGO") return { ok: false, erro: "Título quitado: o Omie não altera título baixado. Desfaça a baixa antes, se precisar." };
  const opcoes = await opcoesDaEmpresa(ctx, e.companyId, e.kind, false);
  if (!opcoes.ok) return opcoes;
  const porCentro = new Map<string, number>();
  if (e.allocations.length) {
    for (const a of e.allocations) if (a.costCenterId) porCentro.set(a.costCenterId, (porCentro.get(a.costCenterId) ?? 0) + centavosDeDecimal(a.amount));
  } else if (e.costCenterId) porCentro.set(e.costCenterId, centavosDeDecimal(e.amount));
  return {
    ok: true,
    opcoes,
    kind: e.kind,
    contraparte: e.counterparty.name,
    vencimentoKey: saoPauloParts(e.dueDate).dateKey,
    valorCentavos: centavosDeDecimal(e.amount),
    baixadoCentavos: centavosDeDecimal(e.paidPrincipal),
    categoriaId: e.categoryId,
    projetoId: e.projectId,
    departamentos: [...porCentro].map(([centroId, centavos]) => ({ centroId, centavos })),
  };
}
