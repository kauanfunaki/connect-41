"use server";

// Contratos de serviço do Omie (08/12/2026, FUN-1262; módulo 8 do plano do
// BPO, MEL-1150): as ações da tela.
//
// - "Atualizar do Omie": lê os contratos de novo, em segundo plano (só
//   leitura no Omie). Quem vê a tela pode pedir, como no Estoque e na Produção.
// - Incluir, alterar, ativar, suspender e reativar no Omie, cada uma com a
//   prévia e a confirmação (que devolve a versão ou o código da prévia). O
//   fluxo está em `integracoes/omie/contratosNoOmieFluxo.ts`; quem pode, na
//   base de gravação (quem é do setor que opera o módulo grava).
// - "Faturar agora" e o faturamento do mês em lote: atrás de
//   `FATURAR_CONTRATOS_NO_OMIE` (a NFS-e está em pausa, decisão C5).

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { getAuthContext, type AuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { MODULO_CONTRATOS_OMIE, type AcaoDeSituacao, type FormularioDoContrato } from "@/lib/integracoes/omie/contratos";
import {
  alterarContratoNoOmie,
  faturarContratoNoOmie,
  faturarLoteNoOmie,
  incluirContratoNoOmie,
  mudarSituacaoNoOmie,
  prepararAlteracaoDoContrato,
  prepararFaturamentoDoContrato,
  prepararInclusaoDoContrato,
  prepararLoteDosContratos,
  prepararSituacaoDoContrato,
  type GravacaoParaATela,
  type PreviaParaATela,
  type ResultadoDoLote,
} from "@/lib/integracoes/omie/contratosNoOmieFluxo";
import { dependenciasDosContratos, opcoesDoFormulario, pedirLeituraDosContratos, type OpcoesDoContrato } from "@/lib/integracoes/omie/contratosServidor";
import { acessoDoModulo } from "@/lib/integracoes/omie/gravacaoServidor";

const ENDERECO = "/contratos-de-servico";
const NAO_AUTENTICADO = { ok: false as const, erro: "Não autenticado." };

async function quem(): Promise<AuthContext | null> {
  const ctx = await getAuthContext();
  return ctx.tenantId && ctx.userId ? ctx : null;
}

const s = (v: unknown, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : "");
const ouNulo = (v: unknown, max = 200) => s(v, max) || null;

/** O formulário como veio do navegador, conferido campo a campo (nada além do que o fluxo espera). */
function formulario(bruto: unknown): FormularioDoContrato {
  const f = (bruto && typeof bruto === "object" ? bruto : {}) as Record<string, unknown>;
  const email = (f.email && typeof f.email === "object" ? f.email : {}) as Record<string, unknown>;
  const itens = Array.isArray(f.itens) ? f.itens.slice(0, 31) : [];
  return {
    companyId: s(f.companyId, 60),
    contratoId: ouNulo(f.contratoId, 20),
    contraparteId: ouNulo(f.contraparteId, 60),
    numero: s(f.numero, 60),
    diaDoFaturamento: s(f.diaDoFaturamento, 3),
    frequencia: s(f.frequencia, 2),
    vigenciaInicio: s(f.vigenciaInicio, 10),
    vigenciaFim: s(f.vigenciaFim, 10),
    vencimentoTipo: f.vencimentoTipo === "fixo" ? "fixo" : "dias",
    vencimentoDias: s(f.vencimentoDias, 4),
    categoriaId: s(f.categoriaId, 60),
    projetoId: ouNulo(f.projetoId, 60),
    centroId: ouNulo(f.centroId, 60),
    contaBancariaId: ouNulo(f.contaBancariaId, 60),
    itens: itens.map((i) => {
      const it = (i && typeof i === "object" ? i : {}) as Record<string, unknown>;
      return { codigo: ouNulo(it.codigo, 20), servico: s(it.servico, 20), descricao: s(it.descricao, 300), quantidade: s(it.quantidade, 20), valorUnitario: s(it.valorUnitario, 30) };
    }),
    email: { boleto: email.boleto === true, pix: email.pix === true, linkNfse: email.linkNfse === true, recibo: email.recibo === true, enderecos: s(email.enderecos, 500) },
    observacao: s(f.observacao, 1000),
  };
}

function revalidar() {
  revalidatePath(ENDERECO);
}

// ─── Ler ────────────────────────────────────────────────────────────────────

export async function lerContratosDeNovo(companyId: string): Promise<{ success: true; jaLendo: boolean } | { error: string }> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: "Não autenticado." };
  if (!(await podeNoModulo(ctx, MODULO_CONTRATOS_OMIE, "ver"))) return { error: "O módulo Contratos de serviço não está ligado para você." };
  if (!companyId || typeof companyId !== "string") return { error: "Escolha a empresa." };
  // A conta do Omie é procurada no tenant de quem pede (`contaDaEmpresa`): empresa de outro tenant não tem conta aqui.
  const r = await pedirLeituraDosContratos(ctx.tenantId, companyId, "botao");
  if (!r.ok) return { error: r.erro };
  after(() => r.leitura);
  revalidar();
  return { success: true, jaLendo: r.jaLendo };
}

/** As opções do formulário: só para quem grava no Omie por este módulo. */
export async function opcoesDoContratoNoOmie(companyId: string): Promise<OpcoesDoContrato> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  const acesso = await acessoDoModulo(ctx, MODULO_CONTRATOS_OMIE);
  if (!acesso.acesso.gravar) return { ok: false, erro: "Só quem é do setor que opera este módulo grava no Omie." };
  return opcoesDoFormulario(ctx.tenantId, s(companyId, 60));
}

// ─── Incluir e alterar ──────────────────────────────────────────────────────

export async function previaDaInclusaoDoContrato(f: unknown): Promise<PreviaParaATela> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  return prepararInclusaoDoContrato(dependenciasDosContratos(), ctx, { ...formulario(f), contratoId: null });
}

export async function confirmarInclusaoDoContrato(f: unknown, codigo: string): Promise<GravacaoParaATela> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  const r = await incluirContratoNoOmie(dependenciasDosContratos(), ctx, { ...formulario(f), contratoId: null }, s(codigo, 20));
  revalidar();
  return r;
}

export async function previaDaAlteracaoDoContrato(f: unknown): Promise<PreviaParaATela> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  return prepararAlteracaoDoContrato(dependenciasDosContratos(), ctx, { ...formulario(f), contraparteId: null });
}

export async function confirmarAlteracaoDoContrato(f: unknown, versao: string): Promise<GravacaoParaATela> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  const r = await alterarContratoNoOmie(dependenciasDosContratos(), ctx, { ...formulario(f), contraparteId: null }, s(versao, 64));
  revalidar();
  return r;
}

// ─── Ativar, suspender, reativar ────────────────────────────────────────────

const ACOES: readonly AcaoDeSituacao[] = ["ativar", "suspender", "reativar"];

function pedidoDeSituacao(companyId: unknown, contratoId: unknown, acao: unknown) {
  return { companyId: s(companyId, 60), contratoId: s(contratoId, 20), acao: (ACOES.includes(acao as AcaoDeSituacao) ? acao : "ativar") as AcaoDeSituacao };
}

export async function previaDaSituacaoDoContrato(companyId: string, contratoId: string, acao: AcaoDeSituacao): Promise<PreviaParaATela> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  if (!ACOES.includes(acao)) return { ok: false, erro: "Ação desconhecida." };
  return prepararSituacaoDoContrato(dependenciasDosContratos(), ctx, pedidoDeSituacao(companyId, contratoId, acao));
}

export async function confirmarSituacaoDoContrato(companyId: string, contratoId: string, acao: AcaoDeSituacao, versao: string): Promise<GravacaoParaATela> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  if (!ACOES.includes(acao)) return { ok: false, erro: "Ação desconhecida." };
  const r = await mudarSituacaoNoOmie(dependenciasDosContratos(), ctx, pedidoDeSituacao(companyId, contratoId, acao), s(versao, 64));
  revalidar();
  return r;
}

// ─── Faturar ────────────────────────────────────────────────────────────────

export async function previaDoFaturamentoDoContrato(companyId: string, contratoId: string): Promise<PreviaParaATela> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  return prepararFaturamentoDoContrato(dependenciasDosContratos(), ctx, { companyId: s(companyId, 60), contratoId: s(contratoId, 20) });
}

export async function confirmarFaturamentoDoContrato(companyId: string, contratoId: string, versao: string): Promise<GravacaoParaATela> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  const r = await faturarContratoNoOmie(dependenciasDosContratos(), ctx, { companyId: s(companyId, 60), contratoId: s(contratoId, 20) }, s(versao, 64));
  revalidar();
  return r;
}

export async function previaDoFaturamentoDoMes(companyId: string): Promise<PreviaParaATela> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  return prepararLoteDosContratos(dependenciasDosContratos(), ctx, s(companyId, 60));
}

export async function confirmarFaturamentoDoMes(companyId: string, versao: string): Promise<ResultadoDoLote> {
  const ctx = await quem();
  if (!ctx) return NAO_AUTENTICADO;
  const r = await faturarLoteNoOmie(dependenciasDosContratos(), ctx, s(companyId, 60), s(versao, 4000));
  revalidar();
  return r;
}
