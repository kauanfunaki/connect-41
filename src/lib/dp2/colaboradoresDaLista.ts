// A lista de DP › Colaboradores página a página (18/12/2026, MEL-1480, lote 1
// da paginação do DP). Antes a aba lia todas as pessoas da empresa, inclusive
// as desligadas, e filtrava na memória: numa empresa grande eram centenas de
// linhas na tela, e o número crescia sem parar. Agora a busca, a situação, o
// contrato e a categoria vão ao `where`, o banco conta e só a página vem.
//
// `colaboradoresDaEmpresa` (servidor.ts) continua lendo tudo: férias,
// rescisões, eSocial, indicadores e as ações precisam da empresa inteira.

import type { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { ondeDaBusca } from "@/lib/colaboradores/busca";
import type { PersonActiveFilter } from "@/lib/personActiveFilter";

/** Linhas por página da aba Colaboradores. */
export const COLABORADORES_POR_PAGINA = 50;

/** Os mesmos campos de `colaboradoresDaEmpresa`, para as linhas servirem às mesmas peças. */
const CAMPOS = {
  id: true,
  number: true,
  name: true,
  cpf: true,
  active: true,
  admissionDate: true,
  dismissalDate: true,
  currentSalary: true,
  bankName: true,
  bankAgency: true,
  bankAccount: true,
  bankAccountType: true,
  education: true,
  dp2Vinculo: true,
} as const;

/** Ativo no DP: cadastro ativo e sem desligamento — a regra da lista desde sempre. */
export const PESSOA_ATIVA: Prisma.PersonWhereInput = { active: true, dismissalDate: null };
const PESSOA_INATIVA: Prisma.PersonWhereInput = { OR: [{ active: false }, { dismissalDate: { not: null } }] };

export type FiltrosDaLista = {
  situacao: PersonActiveFilter;
  /** O termo já limpo (`termoDaBusca`); null é sem busca. */
  busca: string | null;
  /** "com" | "sem" contrato do DP; outro valor não filtra. */
  contrato?: string;
  /** A categoria do eSocial do contrato ("101", "723"…). */
  categoria?: string;
};

export function ondeDaSituacao(situacao: PersonActiveFilter): Prisma.PersonWhereInput {
  if (situacao.kind === "ativos") return PESSOA_ATIVA;
  if (situacao.kind === "inativos") return PESSOA_INATIVA;
  return {};
}

export function ondeDoContrato(contrato: string | undefined): Prisma.PersonWhereInput {
  if (contrato === "com") return { dp2Vinculo: { isNot: null } };
  if (contrato === "sem") return { dp2Vinculo: { is: null } };
  return {};
}

export function ondeDaCategoria(categoria: string | undefined): Prisma.PersonWhereInput {
  return categoria ? { dp2Vinculo: { is: { categoria } } } : {};
}

/** As pessoas da empresa no DP: colaboradores com a empresa atual nela. */
export function daEmpresa(tenantId: string, companyId: string): Prisma.PersonWhereInput {
  return { tenantId, currentCompanyId: companyId, type: "COLABORADOR" };
}

/**
 * Os recortes do `where`, em três camadas, para as contagens do Filtros:
 * - `recorte`: empresa, busca, contrato e categoria — as abas de situação contam sobre ele;
 * - `naBase`: empresa, busca e situação — as opções de contrato e de categoria contam sobre ele;
 * - `lista`: tudo junto — a página e o total da barra.
 */
export function ondeDaLista(tenantId: string, companyId: string, f: FiltrosDaLista) {
  const empresa = daEmpresa(tenantId, companyId);
  const busca = f.busca ? ondeDaBusca(f.busca) : {};
  const situacao = ondeDaSituacao(f.situacao);
  const recorte: Prisma.PersonWhereInput[] = [empresa, busca, ondeDoContrato(f.contrato), ondeDaCategoria(f.categoria)];
  const naBase: Prisma.PersonWhereInput[] = [empresa, busca, situacao];
  return { empresa, recorte, naBase, lista: { AND: [...recorte, situacao] } satisfies Prisma.PersonWhereInput };
}

/** A página pedida na URL: inteiro de 1 em diante; o resto é a primeira. */
export function paginaDaUrl(bruto: string | undefined): number {
  const n = Number.parseInt(bruto ?? "", 10);
  return Number.isFinite(n) && n >= 1 ? n : 1;
}

/**
 * A página da aba Colaboradores e os números do Filtros e da barra, tudo
 * contado no banco. A página fora do fim cai na última.
 */
export async function colaboradoresDaEmpresaPaginados(tenantId: string, companyId: string, f: FiltrosDaLista, paginaPedida: number, porPagina = COLABORADORES_POR_PAGINA) {
  const prisma = getPrisma();
  const w = ondeDaLista(tenantId, companyId, f);
  const doVinculo = (and: Prisma.PersonWhereInput[]): Prisma.Dp2VinculoWhereInput => ({ tenantId, person: { is: { AND: and } } });

  const [total, ativos, inativos, comContratoNaBase, semContratoNaBase, categoriasDaEmpresa, categoriasNaBase, naEmpresa, comContratoNaEmpresa] = await Promise.all([
    prisma.person.count({ where: w.lista }),
    prisma.person.count({ where: { AND: [...w.recorte, PESSOA_ATIVA] } }),
    prisma.person.count({ where: { AND: [...w.recorte, PESSOA_INATIVA] } }),
    prisma.person.count({ where: { AND: [...w.naBase, ondeDoContrato("com")] } }),
    prisma.person.count({ where: { AND: [...w.naBase, ondeDoContrato("sem")] } }),
    // As categorias que existem na empresa (as opções) e quantas há no recorte (o número de cada).
    prisma.dp2Vinculo.groupBy({ by: ["categoria"], where: doVinculo([w.empresa]), _count: { _all: true } }),
    prisma.dp2Vinculo.groupBy({ by: ["categoria"], where: doVinculo(w.naBase), _count: { _all: true } }),
    prisma.person.count({ where: w.empresa }),
    prisma.person.count({ where: { AND: [w.empresa, ondeDoContrato("com")] } }),
  ]);

  const paginas = Math.max(1, Math.ceil(total / porPagina));
  const pagina = Math.min(paginaPedida, paginas);
  const linhas =
    total === 0
      ? []
      : await prisma.person.findMany({
          where: w.lista,
          select: CAMPOS,
          orderBy: [{ active: "desc" }, { name: "asc" }, { id: "asc" }],
          skip: (pagina - 1) * porPagina,
          take: porPagina,
        });

  const nNaBase = new Map(categoriasNaBase.map((c) => [c.categoria, c._count._all]));
  return {
    linhas,
    pagina,
    paginas,
    total,
    ativos,
    inativos,
    contrato: { com: comContratoNaBase, sem: semContratoNaBase },
    categorias: categoriasDaEmpresa.map((c) => ({ categoria: c.categoria, n: nNaBase.get(c.categoria) ?? 0 })).sort((a, b) => a.categoria.localeCompare(b.categoria)),
    naEmpresa,
    comContratoNaEmpresa,
  };
}

/**
 * Só os ativos (cadastro ativo, sem desligamento) da empresa, para os
 * seletores das janelas: quem entra nos lançamentos não inclui o desligado.
 */
export async function colaboradoresAtivosDaEmpresa(tenantId: string, companyId: string) {
  return getPrisma().person.findMany({
    where: { AND: [daEmpresa(tenantId, companyId), PESSOA_ATIVA] },
    select: CAMPOS,
    orderBy: { name: "asc" },
  });
}

/** Os sócios da empresa que já têm pró-labore (o contrato com `socioId`), desligados inclusive. */
export async function sociosComProLabore(tenantId: string, companyId: string): Promise<Set<string>> {
  const vinculos = await getPrisma().dp2Vinculo.findMany({
    where: { tenantId, socioId: { not: null }, person: { is: daEmpresa(tenantId, companyId) } },
    select: { socioId: true },
  });
  return new Set(vinculos.map((v) => v.socioId).filter((s): s is string => !!s));
}
