import "server-only";

// Banco e arquivos do preço por item (17/12/2026, FUN-1434): as simulações que
// a equipe guarda, sempre presas ao escritório, e a planilha que sai e entra.
// Salvar e excluir exigem a revisão que a tela leu: outra sessão no meio é
// recusada, sem gravar por cima. A permissão é conferida por quem chama.

import { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import {
  PlanilhaDePrecosInvalida,
  TAMANHO_MAXIMO_DA_PLANILHA_DE_PRECOS,
  gerarModeloDePrecos,
  gerarPlanilhaDePrecos,
  lerPlanilhaDePrecos,
  type PlanilhaDePrecosLida,
} from "./planilhaDoPreco";
import { simulacaoSchema, type SimulacaoDePreco } from "./precoPorItem";

export const LIMITE_DE_SIMULACOES = 500;
const MUDOU = "A simulação mudou em outra sessão. Recarregue a página e confira antes de salvar.";
const NAO_ENCONTRADA = "Simulação não encontrada. Ela pode ter sido excluída.";

export type SimulacaoDaLista = {
  id: string;
  nome: string;
  itens: number;
  revisao: number;
  updatedAt: Date;
  empresa: { id: string; nome: string } | null;
  atualizadoPor: string | null;
};

const nomeDaEmpresa = (c: { name: string; displayName: string | null }) => c.displayName?.trim() || c.name;

export async function listarSimulacoesDePreco(tenantId: string, busca: string | null): Promise<SimulacaoDaLista[]> {
  const linhas = await getPrisma().simulacaoDePreco.findMany({
    where: {
      tenantId,
      ...(busca ? { OR: [{ nome: { contains: busca } }, { company: { OR: [{ name: { contains: busca } }, { displayName: { contains: busca } }] } }] } : {}),
    },
    orderBy: { updatedAt: "desc" },
    take: LIMITE_DE_SIMULACOES,
    select: {
      id: true, nome: true, itens: true, revisao: true, updatedAt: true,
      company: { select: { id: true, name: true, displayName: true } },
      atualizadoPor: { select: { name: true } },
    },
  });
  return linhas.map((l) => ({
    id: l.id,
    nome: l.nome,
    itens: l.itens,
    revisao: l.revisao,
    updatedAt: l.updatedAt,
    empresa: l.company ? { id: l.company.id, nome: nomeDaEmpresa(l.company) } : null,
    atualizadoPor: l.atualizadoPor?.name ?? null,
  }));
}

export type SimulacaoAberta = { id: string; nome: string; companyId: string | null; revisao: number; dados: SimulacaoDePreco };

export async function lerSimulacaoDePreco(tenantId: string, id: string): Promise<SimulacaoAberta | null> {
  const s = await getPrisma().simulacaoDePreco.findFirst({
    where: { id, tenantId },
    select: { id: true, nome: true, companyId: true, revisao: true, dados: true },
  });
  if (!s) return null;
  const dados = simulacaoSchema.safeParse(s.dados);
  return dados.success ? { ...s, dados: dados.data } : null;
}

export type EntradaDaGravacao = { id: string | null; revisao: number; nome: string; companyId: string | null; dados: SimulacaoDePreco };
export type Gravacao = { ok: true; id: string; revisao: number } | { ok: false; error: string };

async function motivo(tenantId: string, id: string): Promise<Gravacao> {
  const existe = await getPrisma().simulacaoDePreco.findFirst({ where: { id, tenantId }, select: { id: true } });
  return { ok: false, error: existe ? MUDOU : NAO_ENCONTRADA };
}

export async function gravarSimulacaoDePreco(tenantId: string, userId: string, e: EntradaDaGravacao): Promise<Gravacao> {
  const prisma = getPrisma();
  // O id da empresa vem da tela: tem de ser deste escritório.
  if (e.companyId && !(await prisma.company.findFirst({ where: { id: e.companyId, tenantId }, select: { id: true } }))) {
    return { ok: false, error: "Empresa não encontrada." };
  }
  const campos = {
    nome: e.nome,
    companyId: e.companyId,
    itens: e.dados.itens.length,
    dados: e.dados as unknown as Prisma.InputJsonValue,
    atualizadoPorId: userId || null,
  };
  if (!e.id) {
    const nova = await prisma.simulacaoDePreco.create({ data: { tenantId, ...campos, criadoPorId: userId || null }, select: { id: true, revisao: true } });
    return { ok: true, ...nova };
  }
  const r = await prisma.simulacaoDePreco.updateMany({ where: { id: e.id, tenantId, revisao: e.revisao }, data: { ...campos, revisao: e.revisao + 1 } });
  return r.count === 1 ? { ok: true, id: e.id, revisao: e.revisao + 1 } : motivo(tenantId, e.id);
}

export async function apagarSimulacaoDePreco(tenantId: string, id: string, revisao: number): Promise<{ ok: true; nome: string } | { ok: false; error: string }> {
  const prisma = getPrisma();
  const s = await prisma.simulacaoDePreco.findFirst({ where: { id, tenantId }, select: { nome: true } });
  if (!s) return { ok: false, error: NAO_ENCONTRADA };
  const r = await prisma.simulacaoDePreco.deleteMany({ where: { id, tenantId, revisao } });
  return r.count === 1 ? { ok: true, nome: s.nome } : { ok: false, error: MUDOU };
}

// ─── A planilha, igual na equipe e no portal ────────────────────────────────

export type ArquivoDoPreco = { ok: true; nome: string; conteudo: Uint8Array } | { error: string };
export type LeituraDaPlanilha = ({ ok: true } & PlanilhaDePrecosLida) | { error: string };

/** Sem `dados`, o modelo para preencher; com eles, o resultado calculado aqui. */
export async function montarPlanilhaDoPreco(dados: unknown): Promise<ArquivoDoPreco> {
  if (dados === null) return { ok: true, nome: "modelo_de_precos.xlsx", conteudo: new Uint8Array(await gerarModeloDePrecos()) };
  const s = simulacaoSchema.safeParse(dados);
  if (!s.success || s.data.itens.length === 0) return { error: "Adicione ao menos um item e confira os campos antes de baixar." };
  return { ok: true, nome: "precos_da_reforma_2027_a_2033.xlsx", conteudo: new Uint8Array(await gerarPlanilhaDePrecos(s.data)) };
}

export async function lerArquivoDePrecos(form: FormData): Promise<LeituraDaPlanilha> {
  const arquivo = form.get("planilha");
  if (!(arquivo instanceof File) || arquivo.size === 0) return { error: "Escolha a planilha." };
  if (arquivo.size > TAMANHO_MAXIMO_DA_PLANILHA_DE_PRECOS) return { error: "A planilha passa de 2 MB." };
  try {
    return { ok: true, ...(await lerPlanilhaDePrecos(new Uint8Array(await arquivo.arrayBuffer()))) };
  } catch (e) {
    if (e instanceof PlanilhaDePrecosInvalida) return { error: e.message };
    console.error("[preco-por-item] leitura da planilha", e);
    return { error: "Não deu para ler a planilha. Confira o arquivo e tente de novo." };
  }
}
