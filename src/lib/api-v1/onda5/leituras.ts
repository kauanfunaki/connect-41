import type { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import { idCurto } from "@/lib/enderecoCurto";
import type { AtorDaChave } from "@/lib/chaves-api/servidor";
import type { Prisma } from "@/generated/prisma/client";
import { naoEncontrado, type SaidaDaRota } from "../comChave";
import { ORDEM_DA_PAGINA, lerConsulta, lerPaginacao, montarPagina, ondeDaPagina } from "../paginacao";
import { cpfNaApi, temDadosPessoais } from "../dadosPessoais";
import { etagDaTarefa } from "../onda2/regras";
import { hojeIso } from "@/lib/datas/calendario";
import { situacaoDoDia, type SituacaoNoDp } from "@/lib/dp/ciclo";
import { situacoesNoDiaDoDp } from "@/lib/dp/cicloServidor";
import { tarefaNaApi } from "../onda2/tarefas";
import {
  consultaDeColaboradores, consultaDeGuias, consultaDePendencias, consultaDeTarefas,
  type saidaDaGuia, type saidaDaPendencia, type saidaDaTarefaLida, type saidaDoColaborador,
} from "./contrato";

// A leitura da fase 5 (08/12/2026, FUN-1220): tarefas, pendências ao cliente,
// guias e os colaboradores do DP, pela chave do escritório, com cursor e
// updated_since no índice (tenantId, updatedAt, id) da migration desta fase.
// Toda consulta filtra pelo escritório da chave; o id de outro escritório é 404.
// O DP sai com os campos mínimos: sem salário nem conta bancária; o CPF
// mascarado e sem a data de nascimento, a não ser com dados-pessoais:ler.

const soData = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : null);

// ── Tarefas ────────────────────────────────────────────────────────────────

const camposDaTarefa = {
  id: true, number: true, title: true, pipelineId: true, stageId: true, priority: true, startDate: true, dueDate: true, parentItemId: true,
  entityType: true, entityId: true, createdAt: true, updatedAt: true, stage: { select: { id: true, name: true, type: true } },
} as const satisfies Prisma.PipelineItemSelect;
type LinhaDaTarefa = Prisma.PipelineItemGetPayload<{ select: typeof camposDaTarefa }>;

function tarefaLida(t: LinhaDaTarefa): z.infer<typeof saidaDaTarefaLida> {
  return {
    ...tarefaNaApi(t), priority: t.priority, startDate: soData(t.startDate), dueDate: soData(t.dueDate), parentItemId: t.parentItemId,
    companyId: t.entityType === "COMPANY" ? t.entityId : null, createdAt: t.createdAt.toISOString(),
  };
}

export async function listarTarefas(ator: AtorDaChave, params: Record<string, string>): Promise<SaidaDaRota> {
  const c = lerConsulta(consultaDeTarefas, params);
  const pagina = lerPaginacao(c);
  const onde: Prisma.PipelineItemWhereInput = {
    AND: [
      { tenantId: ator.tenantId },
      ...(c.lista ? [{ pipelineId: c.lista }] : []),
      ...(c.empresa ? [{ entityType: "COMPANY" as const, entityId: c.empresa }] : []),
      ...(c.situacao ? [{ stage: { is: { type: c.situacao } } }] : []),
      ...(ondeDaPagina(pagina) as Prisma.PipelineItemWhereInput[]),
    ],
  };
  const linhas = await getPrisma().pipelineItem.findMany({ where: onde, select: camposDaTarefa, orderBy: [...ORDEM_DA_PAGINA], take: pagina.limite + 1 });
  const corpo = montarPagina(linhas, pagina.limite, tarefaLida);
  return { corpo, registros: corpo.data.length };
}

/** Uma tarefa, com a descrição e o ETag no cabeçalho — o If-Match do PATCH da situação. */
export async function verTarefa(ator: AtorDaChave, id: string): Promise<SaidaDaRota> {
  const t = await getPrisma().pipelineItem.findFirst({ where: { id, tenantId: ator.tenantId }, select: { ...camposDaTarefa, description: true } });
  if (!t) naoEncontrado("Tarefa não encontrada.");
  return { corpo: { ...tarefaLida(t), description: t.description }, registros: 1, cabecalhos: { ETag: etagDaTarefa(t) } };
}

// ── Pendências ao cliente ──────────────────────────────────────────────────

const camposDaPendencia = {
  id: true, number: true, companyId: true, kind: true, title: true, status: true, dueDate: true, sectorCode: true, createdAt: true, updatedAt: true, resolvedAt: true,
} as const satisfies Prisma.ClientRequestSelect;
type LinhaDaPendencia = Prisma.ClientRequestGetPayload<{ select: typeof camposDaPendencia }>;

function pendenciaNaApi(p: LinhaDaPendencia): z.infer<typeof saidaDaPendencia> {
  return {
    id: p.id, number: p.number, shortId: idCurto("pendencia", p.number), companyId: p.companyId, kind: p.kind, title: p.title, status: p.status,
    dueDate: soData(p.dueDate), sector: p.sectorCode, createdAt: p.createdAt.toISOString(), updatedAt: p.updatedAt.toISOString(),
    resolvedAt: p.resolvedAt?.toISOString() ?? null,
  };
}

export async function listarPendencias(ator: AtorDaChave, params: Record<string, string>): Promise<SaidaDaRota> {
  const c = lerConsulta(consultaDePendencias, params);
  const pagina = lerPaginacao(c);
  const onde: Prisma.ClientRequestWhereInput = {
    AND: [
      { tenantId: ator.tenantId },
      ...(c.empresa ? [{ companyId: c.empresa }] : []),
      ...(c.situacao ? [{ status: c.situacao }] : []),
      ...(c.tipo ? [{ kind: c.tipo }] : []),
      ...(ondeDaPagina(pagina) as Prisma.ClientRequestWhereInput[]),
    ],
  };
  const linhas = await getPrisma().clientRequest.findMany({ where: onde, select: camposDaPendencia, orderBy: [...ORDEM_DA_PAGINA], take: pagina.limite + 1 });
  const corpo = montarPagina(linhas, pagina.limite, pendenciaNaApi);
  return { corpo, registros: corpo.data.length };
}

export async function verPendencia(ator: AtorDaChave, id: string): Promise<SaidaDaRota> {
  const p = await getPrisma().clientRequest.findFirst({ where: { id, tenantId: ator.tenantId }, select: { ...camposDaPendencia, description: true } });
  if (!p) naoEncontrado("Pendência não encontrada.");
  return { corpo: { ...pendenciaNaApi(p), description: p.description }, registros: 1 };
}

// ── Guias ──────────────────────────────────────────────────────────────────

const camposDaGuia = {
  id: true, companyId: true, tipo: true, descricao: true, competencia: true, vencimento: true, validoAte: true, valor: true, numeroDocumento: true,
  linhaDigitavel: true, origem: true, pagaEm: true, driveFileId: true, createdAt: true, updatedAt: true,
} as const satisfies Prisma.GuiaSelect;
type LinhaDaGuia = Prisma.GuiaGetPayload<{ select: typeof camposDaGuia }>;

function guiaNaApi(g: LinhaDaGuia): z.infer<typeof saidaDaGuia> {
  return {
    id: g.id, companyId: g.companyId, type: g.tipo, description: g.descricao, competence: g.competencia, dueDate: g.vencimento, validUntil: g.validoAte,
    amount: g.valor?.toFixed(2) ?? null, documentNumber: g.numeroDocumento, barcode: g.linhaDigitavel, origin: g.origem,
    paidAt: g.pagaEm?.toISOString() ?? null, fileId: g.driveFileId, createdAt: g.createdAt.toISOString(), updatedAt: g.updatedAt.toISOString(),
  };
}

export async function listarGuias(ator: AtorDaChave, params: Record<string, string>): Promise<SaidaDaRota> {
  const c = lerConsulta(consultaDeGuias, params);
  const pagina = lerPaginacao(c);
  const onde: Prisma.GuiaWhereInput = {
    AND: [
      { tenantId: ator.tenantId },
      ...(c.empresa ? [{ companyId: c.empresa }] : []),
      ...(c.competencia ? [{ competencia: c.competencia }] : []),
      ...(c.tipo ? [{ tipo: c.tipo }] : []),
      ...(c.situacao === "paga" ? [{ pagaEm: { not: null } }] : c.situacao === "aberta" ? [{ pagaEm: null }] : []),
      ...(ondeDaPagina(pagina) as Prisma.GuiaWhereInput[]),
    ],
  };
  const linhas = await getPrisma().guia.findMany({ where: onde, select: camposDaGuia, orderBy: [...ORDEM_DA_PAGINA], take: pagina.limite + 1 });
  const corpo = montarPagina(linhas, pagina.limite, guiaNaApi);
  return { corpo, registros: corpo.data.length };
}

export async function verGuia(ator: AtorDaChave, id: string): Promise<SaidaDaRota> {
  const g = await getPrisma().guia.findFirst({ where: { id, tenantId: ator.tenantId }, select: camposDaGuia });
  if (!g) naoEncontrado("Guia não encontrada.");
  return { corpo: guiaNaApi(g), registros: 1 };
}

// ── DP: os colaboradores ───────────────────────────────────────────────────

const camposDoColaborador = {
  id: true, personId: true, companyId: true, matricula: true, categoria: true, departamento: true, aprendiz: true, funcaoId: true, createdAt: true, updatedAt: true,
  person: { select: { name: true, cpf: true, birthDate: true, admissionDate: true, dismissalDate: true, employmentStatus: true, updatedAt: true } },
} as const satisfies Prisma.Dp2VinculoSelect;
type LinhaDoColaborador = Prisma.Dp2VinculoGetPayload<{ select: typeof camposDoColaborador }>;

async function funcoes(tenantId: string, ids: (string | null)[]) {
  const unicos = [...new Set(ids.filter((i): i is string => Boolean(i)))];
  if (!unicos.length) return new Map<string, { id: string; name: string; cbo: string }>();
  const lista = await getPrisma().dp2Funcao.findMany({ where: { tenantId, id: { in: unicos } }, select: { id: true, nome: true, cbo: true } });
  return new Map(lista.map((f) => [f.id, { id: f.id, name: f.nome, cbo: f.cbo }]));
}

function colaboradorNaApi(v: LinhaDoColaborador, comDadosPessoais: boolean, funcao: { id: string; name: string; cbo: string } | null, noDp: SituacaoNoDp | undefined): z.infer<typeof saidaDoColaborador> {
  return {
    id: v.id, personId: v.personId, companyId: v.companyId, name: v.person.name,
    cpf: cpfNaApi(v.person.cpf, comDadosPessoais), birthDate: comDadosPessoais ? soData(v.person.birthDate) : null,
    registration: v.matricula, category: v.categoria, role: funcao, admissionDate: soData(v.person.admissionDate),
    department: v.departamento, apprentice: v.aprendiz, createdAt: v.createdAt.toISOString(), updatedAt: v.updatedAt.toISOString(),
    // Aditivos (08/12/2026, BUG-1273): o desligamento, a situação do dia
    // ("Em férias"/"Afastado" vêm do DP — src/lib/dp/ciclo.ts) e quando a
    // pessoa mudou (nome, rescisão), que o `updated_since` também olha.
    dismissalDate: soData(v.person.dismissalDate),
    employmentStatus: situacaoDoDia(v.person.employmentStatus, noDp),
    personUpdatedAt: v.person.updatedAt.toISOString(),
  };
}

/**
 * O pedaço da página da lista de colaboradores: o `updated_since` vale para o
 * vínculo **ou** a pessoa (08/12/2026, BUG-1273) — a rescisão e a troca de
 * nome gravam na pessoa, e a sincronização incremental não as via. O cursor
 * segue o (updatedAt, id) do vínculo.
 */
function ondeDaPaginaDoColaborador(pagina: ReturnType<typeof lerPaginacao>): Prisma.Dp2VinculoWhereInput[] {
  const doCursor = ondeDaPagina({ ...pagina, desde: null }) as Prisma.Dp2VinculoWhereInput[];
  if (!pagina.desde) return doCursor;
  return [{ OR: [{ updatedAt: { gte: pagina.desde } }, { person: { updatedAt: { gte: pagina.desde } } }] }, ...doCursor];
}

export async function listarColaboradores(ator: AtorDaChave, params: Record<string, string>): Promise<SaidaDaRota> {
  const c = lerConsulta(consultaDeColaboradores, params);
  const pagina = lerPaginacao(c);
  const onde: Prisma.Dp2VinculoWhereInput = {
    AND: [{ tenantId: ator.tenantId }, ...(c.empresa ? [{ companyId: c.empresa }] : []), ...ondeDaPaginaDoColaborador(pagina)],
  };
  const linhas = await getPrisma().dp2Vinculo.findMany({ where: onde, select: camposDoColaborador, orderBy: [...ORDEM_DA_PAGINA], take: pagina.limite + 1 });
  const [mapa, noDp] = await Promise.all([
    funcoes(ator.tenantId, linhas.map((l) => l.funcaoId)),
    situacoesNoDiaDoDp(ator.tenantId, linhas.slice(0, pagina.limite).map((l) => l.personId), hojeIso()),
  ]);
  const comDados = temDadosPessoais(ator.escopos);
  const corpo = montarPagina(linhas, pagina.limite, (v) => colaboradorNaApi(v, comDados, v.funcaoId ? (mapa.get(v.funcaoId) ?? null) : null, noDp.get(v.personId)));
  return { corpo, registros: corpo.data.length };
}

export async function verColaborador(ator: AtorDaChave, id: string): Promise<SaidaDaRota> {
  const v = await getPrisma().dp2Vinculo.findFirst({ where: { id, tenantId: ator.tenantId }, select: camposDoColaborador });
  if (!v) naoEncontrado("Colaborador não encontrado.");
  const [mapa, noDp] = await Promise.all([funcoes(ator.tenantId, [v.funcaoId]), situacoesNoDiaDoDp(ator.tenantId, [v.personId], hojeIso())]);
  return { corpo: colaboradorNaApi(v, temDadosPessoais(ator.escopos), v.funcaoId ? (mapa.get(v.funcaoId) ?? null) : null, noDp.get(v.personId)), registros: 1 };
}
