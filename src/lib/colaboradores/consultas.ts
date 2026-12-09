// As consultas de Colaboradores de clientes (14/10/2026): a página de uma
// empresa, o resumo dela e a busca em todas. Nenhuma lê a base inteira — a
// tela abre numa empresa só, e a busca em todas tem teto (`LIMITE_DA_BUSCA`).

import { getPrisma } from "@/lib/prisma";
import { PersonType } from "@/generated/prisma/enums";
import type { AuthContext } from "@/lib/auth/context";
import { scopedPersonWhere } from "@/lib/auth/scope";
import { personActiveWhere, type PersonActiveFilter } from "@/lib/personActiveFilter";
import { LIMITE_DA_BUSCA, cortarBusca, ondeDaBusca } from "./busca";
import { resumoDaEmpresa, type ResumoDaEmpresa } from "./resumoDaEmpresa";
import { hojeIso } from "@/lib/datas/calendario";
import { situacaoDoDia } from "@/lib/dp/ciclo";
import { situacoesNoDiaDoDp } from "@/lib/dp/cicloServidor";
import type { PersonEmploymentStatus } from "@/generated/prisma/enums";

/**
 * As pessoas com a situação do dia: "Em férias" e "Afastado" vêm do DP
 * (`Dp2Ferias` e o S-2230), não do `employmentStatus` gravado, que o DP único
 * não mantém (08/12/2026, BUG-1273; a regra em src/lib/dp/ciclo.ts).
 */
export async function comASituacaoDoDia<P extends { id: string; employmentStatus: PersonEmploymentStatus }>(tenantId: string, pessoas: P[], agora: Date = new Date()): Promise<P[]> {
  if (pessoas.length === 0) return pessoas;
  const noDp = await situacoesNoDiaDoDp(tenantId, pessoas.map((p) => p.id), hojeIso(agora));
  return pessoas.map((p) => ({ ...p, employmentStatus: situacaoDoDia(p.employmentStatus, noDp.get(p.id)) }));
}

/**
 * Colaborador, não candidato. Desde 06/12/2026 (MEL-1141) a equipe do
 * escritório entra também: é o quadro da empresa do escritório
 * (`Company.isOfficeCompany`). Quem não alcança a equipe continua sem vê-la —
 * o recorte é o `scopedPersonWhere`, espalhado depois.
 */
const DE_CLIENTE = { type: PersonType.COLABORADOR } as const;

/** O que a linha da tabela mostra. */
const CAMPOS_DA_LINHA = {
  id: true,
  // O do endereço curto da ficha, /pessoas/pessoa-12 (10/11/2026).
  number: true,
  name: true,
  active: true,
  cpf: true,
  email: true,
  photoUrl: true,
  admissionDate: true,
  employmentStatus: true,
  cargo: { select: { name: true } },
  currentCompany: { select: { id: true, number: true, name: true, displayName: true } },
} as const;

async function base(ctx: AuthContext) {
  return { ...DE_CLIENTE, ...(await scopedPersonWhere(ctx)) };
}

/** Os colaboradores de uma empresa, página a página, com o filtro de cadastro. */
export async function colaboradoresDaEmpresa(
  ctx: AuthContext,
  companyId: string,
  filtro: PersonActiveFilter,
  pagina: { numero: number; tamanho: number }
) {
  const prisma = getPrisma();
  const daEmpresa = { ...(await base(ctx)), currentCompanyId: companyId };
  const where = { ...daEmpresa, ...personActiveWhere(filtro) };
  const [linhas, total, ativos, inativos] = await Promise.all([
    prisma.person.findMany({
      where,
      orderBy: { name: "asc" },
      skip: (pagina.numero - 1) * pagina.tamanho,
      take: pagina.tamanho,
      select: CAMPOS_DA_LINHA,
    }),
    prisma.person.count({ where }),
    // As abas de situação do painel do Filtros contam as duas (07/12/2026, MEL-1206).
    prisma.person.count({ where: { ...daEmpresa, active: true } }),
    prisma.person.count({ where: { ...daEmpresa, active: false } }),
  ]);
  return { linhas: await comASituacaoDoDia(ctx.tenantId, linhas), total, ativos, inativos };
}

/**
 * O resumo da empresa (ver `resumoDaEmpresa`). Lê quatro campos de cada pessoa
 * da empresa — dezenas de linhas, não a base — e conta aqui: a data de
 * desligamento vem em dois formatos, e quem decide o dia é `diaDoRegistro`.
 */
export async function lerResumoDaEmpresa(ctx: AuthContext, companyId: string, agora: Date): Promise<ResumoDaEmpresa> {
  const pessoas = await getPrisma().person.findMany({
    where: { ...(await base(ctx)), currentCompanyId: companyId },
    select: { id: true, employmentStatus: true, active: true, admissionDate: true, dismissalDate: true },
  });
  return resumoDaEmpresa(await comASituacaoDoDia(ctx.tenantId, pessoas, agora), agora);
}

/** Quantos rostos a linha da ficha mostra antes do "+N". */
const ROSTOS_NA_FICHA = 4;

/**
 * Os colaboradores na ficha da empresa (Notion 07/12/2026, ponto 27, MEL-1204):
 * o resumo do quadro e os primeiros rostos, para a linha "Colaboradores no DP".
 * Quem chama confere antes a porta (`veColaboradoresNaFicha`): sem ela, a
 * ficha nem lê as pessoas.
 */
export async function colaboradoresNaFicha(ctx: AuthContext, companyId: string, agora: Date) {
  const daEmpresa = { ...(await base(ctx)), currentCompanyId: companyId };
  const [resumo, rostos] = await Promise.all([
    lerResumoDaEmpresa(ctx, companyId, agora),
    getPrisma().person.findMany({
      where: { ...daEmpresa, active: true, employmentStatus: { not: "DESLIGADO" } },
      orderBy: { name: "asc" },
      take: ROSTOS_NA_FICHA,
      select: { id: true, name: true, photoUrl: true },
    }),
  ]);
  return { resumo, rostos };
}

/**
 * A busca por nome ou CPF em todas as empresas, com teto: pede
 * `LIMITE_DA_BUSCA + 1` para saber se havia mais. Respeita o filtro de
 * cadastro, como a lista da empresa.
 */
export async function buscarEmTodasAsEmpresas(ctx: AuthContext, termo: string, filtro: PersonActiveFilter) {
  const prisma = getPrisma();
  const daBusca = { AND: [await base(ctx), ondeDaBusca(termo)] };
  const [linhas, ativos, inativos] = await Promise.all([
    prisma.person.findMany({
      where: { AND: [...daBusca.AND, personActiveWhere(filtro)] },
      orderBy: { name: "asc" },
      take: LIMITE_DA_BUSCA + 1,
      select: CAMPOS_DA_LINHA,
    }),
    prisma.person.count({ where: { AND: [...daBusca.AND, { active: true }] } }),
    prisma.person.count({ where: { AND: [...daBusca.AND, { active: false }] } }),
  ]);
  const cortada = cortarBusca(linhas);
  return { ...cortada, itens: await comASituacaoDoDia(ctx.tenantId, cortada.itens), ativos, inativos };
}

export type LinhaDeColaborador = Awaited<ReturnType<typeof colaboradoresDaEmpresa>>["linhas"][number];
