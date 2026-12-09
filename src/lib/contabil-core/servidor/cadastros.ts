import "server-only";

// Cadastros do Contábil Core (Fase 2, 09/11/2026): empresas ligadas ao cadastro do Connect, plano de
// contas, contas bancárias (agências), contrapartes e regras. Porte das regras de negócio de
// `src/domain/{empresas,plano_contas,agencias,contrapartes,regras}/service.py`.
//
// Toda gravação calcula as colunas de unicidade por `motor/chaves.ts`, e a duplicidade é recusada pelo
// próprio banco (P2002): não há janela entre "conferi que não existe" e "gravei".

import { getPrisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { agenciaChave, codigoAtivo, contraparteChaveAtiva, historicoNormalizado, regraChaveAtiva } from "../motor/chaves";
import type { EntradaAgencia, EntradaConta, EntradaContraparte, EntradaRegra } from "../entradas";
import { descricaoDaAgencia, reapontar, type BancoDoReapontamento, type ItemDoReapontamento } from "../cadastro/reapontamento";
import type { Distribuicoes } from "../cartoes/servico";
import { ordemDeExclusao, validarFaixas } from "../cadastro/faixas";
import type { FaixaDoPlano } from "../cadastro/loteDoPlano";
import { ehDuplicado, empresaDoTenant, falha, NAO_ENCONTRADA, ok, type Resultado } from "./base";
import { lerPagina, rotuloDaAgencia } from "../tela";
import { cancelarPedidosDaRegra } from "./regraRetroativa";
import { POR_PAGINA } from "./consultas";

export { descricaoDaAgencia };

const REGIMES = ["simples_nacional", "lucro_presumido", "lucro_real"] as const;
export type Regime = (typeof REGIMES)[number];

/** O regime do cadastro do Connect, quando ele diz um dos três que o Contábil Core conhece. */
export function regimeDoCadastro(kind: string | null | undefined): Regime | null {
  if (kind === "SIMPLES_NACIONAL" || kind === "MEI") return "simples_nacional";
  if (kind === "LUCRO_PRESUMIDO") return "lucro_presumido";
  if (kind === "LUCRO_REAL") return "lucro_real";
  return null;
}

// ─── Empresas ─────────────────────────────────────────────────────────────

export async function listarEmpresas(tenantId: string) {
  return getPrisma().coreEmpresa.findMany({
    where: { tenantId, deletedAt: null },
    select: { id: true, razaoSocial: true, cnpj: true, regimeTributario: true, ativa: true, company: { select: { id: true, name: true, displayName: true } } },
    orderBy: { razaoSocial: "asc" },
  });
}

/** Empresas do cadastro com CNPJ que ainda não estão no Contábil Core. */
export async function empresasParaLigar(tenantId: string) {
  return getPrisma().company.findMany({
    where: { tenantId, cnpj: { not: null }, coreEmpresa: null },
    select: { id: true, name: true, displayName: true, cnpj: true, taxRegimeKind: true },
    orderBy: { name: "asc" },
    take: 2000,
  });
}

/** Põe uma empresa do cadastro no Contábil Core. O CNPJ é o do cadastro: é por ele que a carga liga as duas. */
export async function ligarEmpresa(tenantId: string, companyId: string, regime: string): Promise<Resultado<{ id: string; nome: string }>> {
  if (!(REGIMES as readonly string[]).includes(regime)) return falha("Escolha o regime tributário.");
  const prisma = getPrisma();
  const company = await prisma.company.findFirst({ where: { id: companyId, tenantId }, select: { id: true, name: true, cnpj: true } });
  if (!company?.cnpj) return falha("Escolha uma empresa do cadastro com CNPJ.");
  try {
    const e = await prisma.coreEmpresa.create({
      data: { tenantId, companyId: company.id, cnpj: company.cnpj, razaoSocial: company.name.slice(0, 300), regimeTributario: regime },
      select: { id: true },
    });
    return ok({ id: e.id, nome: company.name });
  } catch (e) {
    if (ehDuplicado(e)) return falha("Esta empresa (ou outra com o mesmo CNPJ) já está no Contábil Core.");
    throw e;
  }
}

// ─── Plano de contas ──────────────────────────────────────────────────────

export async function listarContas(tenantId: string, empresaId: string) {
  if (!(await empresaDoTenant(tenantId, empresaId))) return [];
  return getPrisma().corePlanoConta.findMany({
    where: { tenantId, empresaId, deletedAt: null },
    select: { id: true, contaNumero: true, codigo: true, descricao: true, tipo: true, tipoSa: true, paiId: true },
    orderBy: { codigo: "asc" },
  });
}

async function contaDaEmpresa(tx: Prisma.TransactionClient, tenantId: string, empresaId: string, contaId: string) {
  return tx.corePlanoConta.findFirst({ where: { id: contaId, tenantId, empresaId, deletedAt: null }, select: { id: true, codigo: true, tipoSa: true } });
}

export async function criarConta(tenantId: string, empresaId: string, d: EntradaConta): Promise<Resultado<{ id: string; nome: string }>> {
  if (!(await empresaDoTenant(tenantId, empresaId))) return falha(NAO_ENCONTRADA);
  const prisma = getPrisma();
  if (d.paiId && !(await contaDaEmpresa(prisma, tenantId, empresaId, d.paiId))) return falha("Conta pai não encontrada nesta empresa.");
  try {
    const c = await prisma.corePlanoConta.create({
      data: {
        tenantId, empresaId, contaNumero: d.contaNumero, codigo: d.codigo, descricao: d.descricao, tipo: d.tipo, tipoSa: d.tipoSa,
        paiId: d.paiId, codigoAtivo: codigoAtivo({ codigo: d.codigo, deletedAt: null }),
      },
      select: { id: true },
    });
    return ok({ id: c.id, nome: `${d.codigo} ${d.descricao}` });
  } catch (e) {
    if (ehDuplicado(e)) return falha(`Já existe a conta ${d.codigo} nesta empresa.`);
    throw e;
  }
}

/** O código é imutável depois de criado (como no original): muda descrição, tipo e código reduzido. */
export async function editarConta(tenantId: string, empresaId: string, contaId: string, d: EntradaConta): Promise<Resultado<{ nome: string }>> {
  if (!(await empresaDoTenant(tenantId, empresaId))) return falha(NAO_ENCONTRADA);
  const prisma = getPrisma();
  const atual = await contaDaEmpresa(prisma, tenantId, empresaId, contaId);
  if (!atual) return falha("Conta não encontrada nesta empresa.");
  if (atual.codigo !== d.codigo) return falha("O código da conta não muda depois de criado. Crie uma conta nova.");
  await prisma.corePlanoConta.update({
    where: { id: contaId },
    data: { contaNumero: d.contaNumero, descricao: d.descricao, tipo: d.tipo, tipoSa: d.tipoSa },
  });
  return ok({ nome: `${d.codigo} ${d.descricao}` });
}

/**
 * Exclui (soft delete) a conta. Recusa conta em uso por regra ou contraparte (ativas ou inativas), conta bancária,
 * lançamento vivo ou gasto de cartão vivo (C3, o `_tem_movimentacao` do original), e conta com filhas: o
 * original deixava isso para a tela; aqui o servidor garante.
 */
export async function excluirConta(tenantId: string, empresaId: string, contaId: string): Promise<Resultado<{ nome: string }>> {
  if (!(await empresaDoTenant(tenantId, empresaId))) return falha(NAO_ENCONTRADA);
  return excluirContaDaEmpresa(tenantId, empresaId, contaId);
}

function excluirContaDaEmpresa(tenantId: string, empresaId: string, contaId: string): Promise<Resultado<{ nome: string }>> {
  return getPrisma().$transaction(async (tx) => {
    const conta = await tx.corePlanoConta.findFirst({ where: { id: contaId, tenantId, empresaId, deletedAt: null }, select: { id: true, codigo: true, descricao: true } });
    if (!conta) return falha<{ nome: string }>("Conta não encontrada nesta empresa.");
    // Regras e contrapartes inativas contam (09/12/2026): reativadas, apontariam para a conta excluída e
    // classificariam nela. O original olhava só as ativas.
    const [filhas, regras, regrasInativas, contrapartes, contrapartesInativas, agencias, registros, gastosDeCartao] = await Promise.all([
      tx.corePlanoConta.count({ where: { paiId: contaId, deletedAt: null } }),
      tx.coreRegra.count({ where: { contaId, deletedAt: null, ativa: true } }),
      tx.coreRegra.count({ where: { contaId, deletedAt: null, ativa: false } }),
      tx.coreContraparte.count({ where: { contaContabilId: contaId, deletedAt: null, ativa: true } }),
      tx.coreContraparte.count({ where: { contaContabilId: contaId, deletedAt: null, ativa: false } }),
      tx.coreAgencia.count({ where: { contaContabilId: contaId, deletedAt: null } }),
      tx.coreRegistro.count({ where: { contaId, deletedAt: null } }),
      tx.coreLancamentoCartao.count({ where: { contaId, empresaId, deletedAt: null } }),
    ]);
    const usos = [
      filhas && `${filhas} conta(s) filha(s)`,
      regras && `${regras} regra(s)`,
      regrasInativas && `${regrasInativas} regra(s) inativa(s)`,
      contrapartes && `${contrapartes} contraparte(s)`,
      contrapartesInativas && `${contrapartesInativas} contraparte(s) inativa(s)`,
      agencias && "a conta bancária",
      registros && `${registros} lançamento(s)`,
      gastosDeCartao && `${gastosDeCartao} gasto(s) de cartão`,
    ].filter(Boolean);
    if (usos.length) return falha<{ nome: string }>(`A conta ${conta.codigo} está em uso (${usos.join(", ")}). Troque antes de excluir.`);
    const agora = new Date();
    await tx.corePlanoConta.update({ where: { id: contaId }, data: { deletedAt: agora, codigoAtivo: null } });
    return ok({ nome: `${conta.codigo} ${conta.descricao}` });
  });
}

export type ResultadoDaExclusaoEmLote = { removidas: number; bloqueadas: { codigo: string; erro: string }[] };

/**
 * Exclui várias contas, ou o plano inteiro (`todas`), o `remover_lote` do original (01/12/2026). Cada
 * conta passa pelas mesmas recusas de `excluirConta`, cada uma na sua transação: a bloqueada não
 * impede as outras, e as filhas vêm antes das mães, para a mãe marcada junto com as filhas sair na
 * mesma chamada.
 */
export async function excluirContasEmLote(
  tenantId: string,
  empresaId: string,
  pedido: { ids: string[] } | { todas: true },
): Promise<Resultado<ResultadoDaExclusaoEmLote>> {
  if (!(await empresaDoTenant(tenantId, empresaId))) return falha(NAO_ENCONTRADA);
  if (!("todas" in pedido) && pedido.ids.length === 0) return falha("Marque ao menos uma conta.");
  const alvo = await getPrisma().corePlanoConta.findMany({
    where: { tenantId, empresaId, deletedAt: null, ...("todas" in pedido ? {} : { id: { in: pedido.ids } }) },
    select: { id: true, codigo: true },
  });
  const resultado: ResultadoDaExclusaoEmLote = { removidas: 0, bloqueadas: [] };
  for (const conta of ordemDeExclusao(alvo)) {
    const r = await excluirContaDaEmpresa(tenantId, empresaId, conta.id);
    if (r.ok) resultado.removidas++;
    else resultado.bloqueadas.push({ codigo: conta.codigo, erro: r.erro });
  }
  return ok(resultado);
}

// ─── Faixas de código por tipo (a "Configurar Plano de Contas" do original) ─

export async function listarFaixas(tenantId: string, empresaId: string): Promise<FaixaDoPlano[]> {
  if (!(await empresaDoTenant(tenantId, empresaId))) return [];
  return getPrisma().corePlanoFaixa.findMany({
    where: { tenantId, empresaId, deletedAt: null },
    select: { tipo: true, codigoDe: true, codigoAte: true },
    orderBy: [{ tipo: "asc" }, { codigoDe: "asc" }],
  });
}

/** Substitui o conjunto inteiro de faixas da empresa (o `salvar_faixas_tipo`): as antigas saem por soft delete. */
export async function salvarFaixas(tenantId: string, empresaId: string, entrada: unknown): Promise<Resultado<{ total: number }>> {
  if (!(await empresaDoTenant(tenantId, empresaId))) return falha(NAO_ENCONTRADA);
  const v = validarFaixas(entrada);
  if (!v.ok) return falha(v.erro);
  await getPrisma().$transaction(async (tx) => {
    await tx.corePlanoFaixa.updateMany({ where: { tenantId, empresaId, deletedAt: null }, data: { deletedAt: new Date() } });
    if (v.faixas.length) await tx.corePlanoFaixa.createMany({ data: v.faixas.map((f) => ({ tenantId, empresaId, ...f })) });
  });
  return ok({ total: v.faixas.length });
}

// ─── Contas bancárias (agências) ──────────────────────────────────────────

export async function listarAgencias(tenantId: string, empresaId: string) {
  if (!(await empresaDoTenant(tenantId, empresaId))) return [];
  return getPrisma().coreAgencia.findMany({
    where: { tenantId, empresaId, deletedAt: null },
    select: {
      id: true, bancoSigla: true, agencia: true, numero: true, digito: true, ativa: true, contaContabilId: true,
      contaContabil: { select: { codigo: true, descricao: true, contaNumero: true } },
    },
    orderBy: [{ bancoSigla: "asc" }, { agencia: "asc" }, { numero: "asc" }],
  });
}

export async function salvarAgencia(tenantId: string, empresaId: string, agenciaId: string | null, d: EntradaAgencia): Promise<Resultado<{ id: string; nome: string }>> {
  if (!(await empresaDoTenant(tenantId, empresaId))) return falha(NAO_ENCONTRADA);
  const prisma = getPrisma();
  if (d.contaContabilId && !(await contaDaEmpresa(prisma, tenantId, empresaId, d.contaContabilId))) {
    return falha("Conta do Plano de Contas não encontrada nesta empresa.");
  }
  const dados = {
    bancoSigla: d.bancoSigla, agencia: d.agencia, numero: d.numero, digito: d.digito, contaContabilId: d.contaContabilId,
    chave: agenciaChave(d),
  };
  try {
    let id = agenciaId;
    if (agenciaId) {
      const r = await prisma.coreAgencia.updateMany({ where: { id: agenciaId, tenantId, empresaId, deletedAt: null }, data: dados });
      if (r.count === 0) return falha("Conta bancária não encontrada nesta empresa.");
    } else {
      id = (await prisma.coreAgencia.create({ data: { tenantId, empresaId, ...dados }, select: { id: true } })).id;
    }
    return ok({ id: id!, nome: descricaoDaAgencia(d) });
  } catch (e) {
    if (!ehDuplicado(e)) throw e;
    const conta = d.contaContabilId && (await prisma.coreAgencia.findFirst({ where: { contaContabilId: d.contaContabilId, NOT: { id: agenciaId ?? "" } }, select: { id: true } }));
    if (conta) return falha("Esta conta do Plano de Contas já está vinculada a outra conta bancária.");
    return falha(`Já existe a conta ${rotuloDaAgencia({ ...d, digito: null })} nesta empresa.`);
  }
}

/** Inativar não apaga: o histórico de transações continua, e a exportação pode incluir a conta. */
export async function mudarAtivaDaAgencia(tenantId: string, empresaId: string, agenciaId: string, ativa: boolean): Promise<Resultado<{ nome: string }>> {
  if (!(await empresaDoTenant(tenantId, empresaId))) return falha(NAO_ENCONTRADA);
  const prisma = getPrisma();
  const a = await prisma.coreAgencia.findFirst({ where: { id: agenciaId, tenantId, empresaId, deletedAt: null } });
  if (!a) return falha("Conta bancária não encontrada nesta empresa.");
  await prisma.coreAgencia.update({ where: { id: agenciaId }, data: { ativa } });
  return ok({ nome: descricaoDaAgencia(a) });
}

// ─── Reapontamento da conta sintética (Fase D0) ───────────────────────────

/** A ação da auditoria do reapontamento (no original, só o log `agencias.reapontamento`). */
export const ACAO_DO_REAPONTAMENTO = "contabil.core.contas_sinteticas.reapontadas";

export type ResultadoDoReapontamento = {
  relatorio: ItemDoReapontamento[];
  /** Nula quando não havia nada a corrigir. */
  auditoria: { acao: string; dados: Record<string, unknown> } | null;
};

/** O componente salvo numa distribuição de fatura aponta para a conta? */
function distribuicaoUsaConta(distribuicoes: unknown, contaId: string): boolean {
  if (!distribuicoes || typeof distribuicoes !== "object" || Array.isArray(distribuicoes)) return false;
  return Object.values(distribuicoes as Distribuicoes).some((partes) => Array.isArray(partes) && partes.some((c) => c && typeof c === "object" && c.conta_id === contaId));
}

/** As leituras e gravações do reapontamento, na transação, presas ao tenant e à empresa. */
function bancoDoReapontamento(tx: Prisma.TransactionClient, tenantId: string, empresaId: string): BancoDoReapontamento {
  const daEmpresa = { tenantId, empresaId };
  return {
    agenciasVinculadas: async () => {
      const linhas = await tx.coreAgencia.findMany({
        where: { ...daEmpresa, deletedAt: null, contaContabilId: { not: null } },
        select: { id: true, bancoSigla: true, agencia: true, numero: true, digito: true, contaContabilId: true },
        orderBy: [{ bancoSigla: "asc" }, { agencia: "asc" }, { numero: "asc" }, { id: "asc" }],
      });
      return linhas.map((a) => ({ ...a, contaContabilId: a.contaContabilId! }));
    },
    // Pelo `codigoAtivo` (o SHA-256 do código): a collation do MySQL acharia também "1.1.b.ABC…".
    sinteticaViva: (codigo) =>
      tx.corePlanoConta.findFirst({ where: { ...daEmpresa, deletedAt: null, codigoAtivo: codigoAtivo({ codigo, deletedAt: null }) }, select: { id: true, codigo: true } }),
    mover: async (de, para) => {
      const registros = await tx.coreRegistro.updateMany({ where: { ...daEmpresa, contaId: de }, data: { contaId: para } });
      const decisoes = await tx.coreNeoDecisao.updateMany({ where: { ...daEmpresa, contaId: de }, data: { contaId: para } });
      const contrapartes = await tx.coreNeoDecisao.updateMany({ where: { ...daEmpresa, contaContraparteId: de }, data: { contaContraparteId: para } });
      return { registros: registros.count, decisoes: decisoes.count + contrapartes.count };
    },
    contarReferencias: async (contaId) => {
      // As três do original contam também as linhas apagadas, como lá (`select count(...) where coluna == conta`).
      const [regras, contrapartes, lancamentosCartao, agencias, contasFilhas, distribuicoes] = await Promise.all([
        tx.coreRegra.count({ where: { ...daEmpresa, contaId } }),
        tx.coreContraparte.count({ where: { ...daEmpresa, contaContabilId: contaId } }),
        tx.coreLancamentoCartao.count({ where: { ...daEmpresa, contaId } }),
        tx.coreAgencia.count({ where: { ...daEmpresa, contaContabilId: contaId, deletedAt: null } }),
        tx.corePlanoConta.count({ where: { ...daEmpresa, paiId: contaId, deletedAt: null } }),
        tx.coreFaturaDistribuicao.findMany({ where: { ...daEmpresa, fatura: { deletedAt: null } }, select: { distribuicoes: true } }),
      ]);
      const distribuicoesFatura = distribuicoes.filter((d) => distribuicaoUsaConta(d.distribuicoes, contaId)).length;
      return { regras, contrapartes, lancamentosCartao, agencias, contasFilhas, distribuicoesFatura };
    },
    desativar: async (contaId) => {
      await tx.corePlanoConta.updateMany({ where: { ...daEmpresa, id: contaId, deletedAt: null }, data: { deletedAt: new Date(), codigoAtivo: null } });
    },
  };
}

/**
 * `ReapontamentoService.reapontar` (o `POST /empresas/{id}/agencias/reapontar-contas-sinteticas` do original):
 * move as partidas e as decisões do NEO da conta sintética de cada conta bancária para a conta vinculada e
 * desativa a sintética quando nada mais aponta para ela. Tudo numa transação, com as contas bancárias
 * vinculadas travadas (`FOR UPDATE`), para ninguém trocar o vínculo no meio. O laço é o de
 * `cadastro/reapontamento.ts`.
 */
export async function reapontarContasSinteticas(tenantId: string, empresaId: string): Promise<Resultado<ResultadoDoReapontamento>> {
  const empresa = await empresaDoTenant(tenantId, empresaId);
  if (!empresa) return falha(NAO_ENCONTRADA);
  const { relatorio, passos } = await getPrisma().$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM core_agencias WHERE tenantId = ${tenantId} AND empresaId = ${empresaId} AND deletedAt IS NULL AND contaContabilId IS NOT NULL FOR UPDATE`;
      return reapontar(bancoDoReapontamento(tx, tenantId, empresaId));
    },
    { timeout: 60_000 },
  );
  const auditoria = relatorio.length
    ? { acao: ACAO_DO_REAPONTAMENTO, dados: { nome: empresa.razaoSocial, contas: relatorio.map((r, k) => ({ ...passos[k], ...r })) } }
    : null;
  return ok({ relatorio, auditoria });
}

// ─── Contrapartes ─────────────────────────────────────────────────────────

/** A aba Contrapartes, uma página por vez (27/11/2026, melhoria-571: eram as 500 primeiras, sem aviso). */
export async function listarContrapartes(tenantId: string, empresaId: string, filtro: { busca?: string; pagina?: number } = {}) {
  if (!(await empresaDoTenant(tenantId, empresaId))) return { itens: [], total: 0, pagina: 1 };
  const termo = filtro.busca?.trim();
  const digitos = termo?.replace(/\D/g, "");
  const where: Prisma.CoreContraparteWhereInput = {
    tenantId, empresaId, deletedAt: null,
    ...(termo ? { OR: [{ razaoSocial: { contains: termo } }, { nomeFantasia: { contains: termo } }, ...(digitos ? [{ documento: { contains: digitos } }] : [])] } : {}),
  };
  const prisma = getPrisma();
  return lerPagina(
    filtro.pagina ?? 1,
    POR_PAGINA,
    () => prisma.coreContraparte.count({ where }),
    (skip, take) =>
      prisma.coreContraparte.findMany({
        where,
        select: {
          id: true, tipo: true, documento: true, razaoSocial: true, nomeFantasia: true, origem: true, ativa: true, contaContabilId: true,
          contaContabil: { select: { codigo: true, descricao: true } },
        },
        // O id desempata: com razão social repetida, a mesma linha não aparece em duas páginas.
        orderBy: [{ razaoSocial: "asc" }, { id: "asc" }],
        skip,
        take,
      }),
  );
}

/**
 * O mesmo documento pode ser fornecedor e cliente, cada um com a sua conta (ADR-016). `ambos` é uma
 * conta só para os dois lados e não convive com os vínculos específicos.
 */
async function documentoLivre(tx: Prisma.TransactionClient, empresaId: string, documento: string, tipo: string, excluirId: string | null) {
  const incompativeis = tipo === "ambos" ? ["fornecedor", "cliente", "ambos"] : [tipo, "ambos"];
  const existe = await tx.coreContraparte.findFirst({
    where: { empresaId, documento, tipo: { in: incompativeis }, ativa: true, deletedAt: null, ...(excluirId ? { NOT: { id: excluirId } } : {}) },
    select: { id: true },
  });
  return !existe;
}

export async function salvarContraparte(
  tenantId: string,
  userId: string,
  empresaId: string,
  contraparteId: string | null,
  d: EntradaContraparte,
  ativa = true,
): Promise<Resultado<{ id: string; nome: string }>> {
  if (!(await empresaDoTenant(tenantId, empresaId))) return falha(NAO_ENCONTRADA);
  const prisma = getPrisma();
  try {
    return await prisma.$transaction(async (tx) => {
      if (!(await contaDaEmpresa(tx, tenantId, empresaId, d.contaContabilId))) return falha<{ id: string; nome: string }>("Conta contábil não encontrada nesta empresa.");
      if (ativa && !(await documentoLivre(tx, empresaId, d.documento, d.tipo, contraparteId))) {
        return falha<{ id: string; nome: string }>("Já existe uma contraparte ativa com este documento e tipo compatível.");
      }
      const chaveAtiva = contraparteChaveAtiva({ ativa, deletedAt: null, documento: d.documento, tipo: d.tipo });
      if (contraparteId) {
        // O documento não muda: é a identidade da contraparte.
        const r = await tx.coreContraparte.updateMany({
          where: { id: contraparteId, tenantId, empresaId, deletedAt: null, documento: d.documento },
          data: { tipo: d.tipo, razaoSocial: d.razaoSocial, nomeFantasia: d.nomeFantasia, contaContabilId: d.contaContabilId, ativa, chaveAtiva },
        });
        if (r.count === 0) return falha<{ id: string; nome: string }>("Contraparte não encontrada nesta empresa (o documento não muda depois de criado).");
        return ok({ id: contraparteId, nome: d.razaoSocial });
      }
      const c = await tx.coreContraparte.create({
        data: {
          tenantId, empresaId, tipo: d.tipo, documento: d.documento, razaoSocial: d.razaoSocial, nomeFantasia: d.nomeFantasia,
          contaContabilId: d.contaContabilId, origem: "manual", confirmadoEm: new Date(), confirmadoPorId: userId, ativa, chaveAtiva,
        },
        select: { id: true },
      });
      return ok({ id: c.id, nome: d.razaoSocial });
    });
  } catch (e) {
    if (ehDuplicado(e)) return falha("Já existe uma contraparte ativa com este documento e tipo.");
    throw e;
  }
}

// ─── Regras ───────────────────────────────────────────────────────────────

/** A aba Regras, uma página por vez (27/11/2026, melhoria-571: eram as 1.000 primeiras, sem aviso). */
export async function listarRegras(
  tenantId: string,
  empresaId: string,
  filtro: { busca?: string; agenciaId?: string | null; apenasAtivas?: boolean; pagina?: number } = {},
) {
  if (!(await empresaDoTenant(tenantId, empresaId))) return { itens: [], total: 0, pagina: 1 };
  const termo = filtro.busca?.trim();
  const where: Prisma.CoreRegraWhereInput = {
    tenantId, empresaId, deletedAt: null,
    ...(filtro.apenasAtivas ? { ativa: true } : {}),
    // A global vale para a agência: sem ela no filtro, o contador concluiria que a regra sumiu.
    ...(filtro.agenciaId ? { OR: [{ agenciaId: filtro.agenciaId }, { agenciaId: null }] } : {}),
    ...(termo
      ? { AND: [{ OR: [{ descricao: { contains: termo } }, { historico: { contains: termo } }, { conta: { codigo: { contains: termo } } }, { conta: { descricao: { contains: termo } } }] }] }
      : {}),
  };
  const prisma = getPrisma();
  return lerPagina(
    filtro.pagina ?? 1,
    POR_PAGINA,
    () => prisma.coreRegra.count({ where }),
    (skip, take) =>
      prisma.coreRegra.findMany({
        where,
        select: {
          id: true, descricao: true, historico: true, dc: true, tipo: true, manterHistorico: true, ativa: true, agenciaId: true, contaId: true,
          conta: { select: { codigo: true, descricao: true, deletedAt: true } },
          agencia: { select: { bancoSigla: true, agencia: true, numero: true, digito: true } },
        },
        // O id desempata: o mesmo texto pode estar numa regra global e numa de banco.
        orderBy: [{ historico: "asc" }, { id: "asc" }],
        skip,
        take,
      }),
  );
}

export async function salvarRegra(tenantId: string, empresaId: string, regraId: string | null, d: EntradaRegra, ativa = true): Promise<Resultado<{ id: string; nome: string }>> {
  if (!(await empresaDoTenant(tenantId, empresaId))) return falha(NAO_ENCONTRADA);
  const prisma = getPrisma();
  if (!(await contaDaEmpresa(prisma, tenantId, empresaId, d.contaId))) return falha("Conta contábil não encontrada nesta empresa.");
  if (d.agenciaId && !(await prisma.coreAgencia.findFirst({ where: { id: d.agenciaId, tenantId, empresaId, deletedAt: null }, select: { id: true } }))) {
    return falha("Conta bancária não encontrada nesta empresa.");
  }
  const hn = historicoNormalizado(d.historico);
  const dados = {
    contaId: d.contaId, agenciaId: d.agenciaId, descricao: d.descricao, historico: d.historico, historicoNormalizado: hn,
    dc: d.dc, tipo: d.tipo, manterHistorico: d.manterHistorico, ativa,
    chaveAtiva: regraChaveAtiva({ ativa, deletedAt: null, agenciaId: d.agenciaId, historicoNormalizado: hn }),
  };
  try {
    if (regraId) {
      const r = await prisma.coreRegra.updateMany({ where: { id: regraId, tenantId, empresaId, deletedAt: null }, data: dados });
      if (r.count === 0) return falha("Regra não encontrada nesta empresa.");
      return ok({ id: regraId, nome: d.historico });
    }
    const r = await prisma.coreRegra.create({ data: { tenantId, empresaId, ...dados }, select: { id: true } });
    return ok({ id: r.id, nome: d.historico });
  } catch (e) {
    if (ehDuplicado(e)) return falha("Já existe uma regra ativa com este padrão no banco selecionado.");
    throw e;
  }
}

/**
 * Exclui a regra (exclusão lógica; porte de `RegraService.excluir`, `4ce6abd`, 07/12/2026). A regra sai
 * da lista, o NEO deixa de usá-la e o mesmo padrão pode ser cadastrado de novo (`chaveAtiva` nula). A
 * linha fica no banco porque as decisões do NEO apontam para ela: apagar quebraria a trilha que explica
 * por que um lançamento antigo foi classificado como foi. Os lançamentos já classificados não mudam.
 */
export async function excluirRegra(tenantId: string, empresaId: string, regraId: string): Promise<Resultado<{ nome: string; ativa: boolean }>> {
  if (!(await empresaDoTenant(tenantId, empresaId))) return falha(NAO_ENCONTRADA);
  const prisma = getPrisma();
  const r = await prisma.coreRegra.findFirst({ where: { id: regraId, tenantId, empresaId, deletedAt: null }, select: { id: true, historico: true, ativa: true } });
  if (!r) return falha("Regra não encontrada nesta empresa.");
  // `updateMany` condicionado à regra ainda viva: duas exclusões ao mesmo tempo não contam duas vezes. O pedido de
  // aplicar a regra aos lançamentos anteriores que estiver pendente é cancelado junto (como no original).
  const feito = await prisma.$transaction(async (tx) => {
    const n = await tx.coreRegra.updateMany({
      where: { id: r.id, tenantId, empresaId, deletedAt: null },
      data: { ativa: false, deletedAt: new Date(), chaveAtiva: null },
    });
    if (n.count) await cancelarPedidosDaRegra(tx, r.id);
    return n.count;
  });
  if (!feito) return falha("Regra não encontrada nesta empresa.");
  return ok({ nome: r.historico, ativa: r.ativa });
}

/** Desativar é preferível a apagar: a regra inativa não é aplicada pelo NEO, e as decisões antigas continuam apontando para ela. */
export async function mudarAtivaDaRegra(tenantId: string, empresaId: string, regraId: string, ativa: boolean): Promise<Resultado<{ nome: string }>> {
  if (!(await empresaDoTenant(tenantId, empresaId))) return falha(NAO_ENCONTRADA);
  const prisma = getPrisma();
  const r = await prisma.coreRegra.findFirst({ where: { id: regraId, tenantId, empresaId, deletedAt: null } });
  if (!r) return falha("Regra não encontrada nesta empresa.");
  // A conta pode ter sido excluída enquanto a regra estava inativa (a exclusão só olha as regras ativas):
  // reativar assim faria o NEO lançar numa conta excluída (01/12/2026).
  if (ativa && !(await contaDaEmpresa(prisma, tenantId, empresaId, r.contaId))) {
    return falha("A conta contábil desta regra foi excluída do plano. Cadastre uma regra nova com outra conta.");
  }
  try {
    await prisma.coreRegra.update({
      where: { id: regraId },
      data: { ativa, chaveAtiva: regraChaveAtiva({ ativa, deletedAt: null, agenciaId: r.agenciaId, historicoNormalizado: r.historicoNormalizado }) },
    });
  } catch (e) {
    if (ehDuplicado(e)) return falha("Já existe outra regra ativa com este padrão no banco selecionado. Desative-a antes.");
    throw e;
  }
  return ok({ nome: r.historico });
}
