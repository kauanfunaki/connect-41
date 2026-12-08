import { Building2, Plus } from "lucide-react";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { PageContainer } from "@/components/shared/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { Button } from "@/components/ui/Button";
import { DebouncedSearchInput } from "@/components/shared/DebouncedSearchInput";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { getPrisma } from "@/lib/prisma";
import { CompanyStatus } from "@/generated/prisma/enums";
import { getAuthContext, canWrite, podeExcluir } from "@/lib/auth/context";
import { scopedCompanyWhere } from "@/lib/auth/scope";
import { EmpresasTable } from "@/components/empresas/EmpresasTable";
import { idsDaPagina } from "@/lib/companyHierarchy";
import {
  resolveCompanyStatusFilter,
  companyStatusWhere,
  valorSelecionado,
  STATUS_OCULTOS_POR_PADRAO,
  STATUS_INATIVAS,
  STATUS_TODOS,
} from "@/lib/companyStatusFilter";
import { atualizarStatusEmMassa, excluirEmpresasEmMassa } from "./actions";
import { Pagination } from "@/components/shared/Pagination";
import { opcoesDeRegime, ondeDoRegime, opcoesDeLocal, ondeDoLocal } from "@/lib/filtrosDaListaDeEmpresas";
import { lerLista } from "@/lib/filtroNaUrl";

const STATUS_LABEL: Record<CompanyStatus, string> = {
  PROSPECT: "Prospecto",
  ACTIVE:   "Ativo",
  INACTIVE: "Inativo",
  CHURNED:  "Cancelado",
};

const STATUS_COLOR: Record<CompanyStatus, string> = {
  PROSPECT: "var(--c41-warning)",
  ACTIVE:   "var(--c41-success)",
  INACTIVE: "var(--c41-fg-muted)",
  CHURNED:  "var(--c41-fg-muted)",
};

const PER_PAGE = 20;

export default async function EmpresasPage({
  searchParams,
}: {
  searchParams: Promise<{
    search?: string;
    status?: string;
    page?: string;
    /** Regime e Localização do painel do Filtros (eram o funil das colunas, que repetia o parâmetro). */
    regime?: string | string[];
    local?: string | string[];
  }>;
}) {
  // `?cliente=` (o link "N empresas" da tela Clientes, que saiu em 15/10/2026)
  // é ignorado: o endereço antigo abre a lista inteira, sem filtro escondido.
  const { search, status, page, regime, local } = await searchParams;
  const regimes = lerLista(regime);
  const locais = lerLista(local);
  const ctx = await getAuthContext();
  const canCreate = canWrite(ctx.role);

  const prisma = getPrisma();
  const pageNum = Math.max(1, parseInt(page ?? "1"));
  // Sem `?status=`, a listagem esconde inativas e canceladas — ver src/lib/companyStatusFilter.ts.
  const statusFiltro = resolveCompanyStatusFilter(status);
  const statusFilter = valorSelecionado(statusFiltro);

  const whereSemStatus = {
    ...(await scopedCompanyWhere(ctx)),
    ...(search ? { OR: [{ name: { contains: search } }, { externalId: { contains: search } }] } : {}),
  };
  const whereBase = { ...whereSemStatus, ...companyStatusWhere(statusFiltro) };

  // Regime e Localização (polimento de 30/09; no painel do Filtros desde
  // 07/12/2026, MEL-1206 — eram o funil da coluna). A lista é paginada, então
  // filtra aqui, na base inteira. Primeiro os regimes brutos que existem (o
  // filtro escolhe o resumo, e o `where` precisa dos textos que resumem nele),
  // de todas as situações, que as abas contam; depois as opções de cada campo
  // em cascata: o de regime conta só o que passa pelo de local, e vice-versa.
  const brutos = await prisma.company.groupBy({ by: ["taxRegime"], where: whereSemStatus });
  const ondeRegime = ondeDoRegime(regimes, brutos.map((b) => b.taxRegime));
  const ondeLocal = ondeDoLocal(locais);
  const [gruposDeRegime, gruposDeLocal] = await Promise.all([
    prisma.company.groupBy({ by: ["taxRegime"], where: { AND: [whereBase, ondeLocal] }, _count: { _all: true } }),
    prisma.company.groupBy({ by: ["city", "stateCode"], where: { AND: [whereBase, ondeRegime] }, _count: { _all: true } }),
  ]);
  const filtrosDeColuna = {
    regime: opcoesDeRegime(gruposDeRegime.map((g) => ({ taxRegime: g.taxRegime, n: g._count._all }))),
    local: opcoesDeLocal(gruposDeLocal.map((g) => ({ city: g.city, stateCode: g.stateCode, n: g._count._all }))),
  };
  const where = { AND: [whereBase, ondeRegime, ondeLocal] };
  const temFiltroDeColuna = regimes.length > 0 || locais.length > 0;

  // As abas de situação do painel, com a contagem de cada uma (07/12/2026,
  // MEL-1206): esconder sem dizer quantas faria a base parecer menor do que é.
  const [ativas, inativas] = await Promise.all([
    prisma.company.count({ where: { AND: [whereSemStatus, { status: { notIn: STATUS_OCULTOS_POR_PADRAO } }, ondeRegime, ondeLocal] } }),
    prisma.company.count({ where: { AND: [whereSemStatus, { status: { in: STATUS_OCULTOS_POR_PADRAO } }, ondeRegime, ondeLocal] } }),
  ]);

  // Alfabética pela razão social — que é o que a tela mostra, já que
  // `displayName` só existe em filial e repete o nome com o sufixo. Até
  // 15/10/2026 o primeiro nível era o nome do cliente, para os blocos por
  // cliente; o agrupamento saiu com o Cliente, e a filial fica sob a matriz.
  const ordem = [{ name: "asc" as const }];

  // Duas consultas de propósito. A paginação conta MATRIZES, não linhas: com
  // `take: PER_PAGE` direto, uma matriz de 21 filiais era cortada no meio e as
  // remanescentes caíam soltas na página seguinte, sem matriz à vista. Esta
  // primeira consulta é rasa (dois campos) e serve só para decidir quem entra.
  const [esqueleto, total] = await Promise.all([
    prisma.company.findMany({ where, orderBy: ordem, select: { id: true, parentCompanyId: true } }),
    prisma.company.count({ where }),
  ]);

  const { ids, totalPaginas: totalPages } = idsDaPagina(esqueleto, pageNum, PER_PAGE);

  const companies = await prisma.company.findMany({
    where: { id: { in: ids } },
    orderBy: ordem,
  });

  // Carrega o regime e o local junto com o resto: sem eles, virar a página
  // apagava o filtro.
  function buildUrl(params: Record<string, string | undefined>) {
    const q = new URLSearchParams();
    const merged = { search, status, page, ...params };
    for (const [k, v] of Object.entries(merged)) {
      if (v) q.set(k, v);
    }
    for (const r of regimes) q.append("regime", r);
    for (const l of locais) q.append("local", l);
    return `/empresas?${q.toString()}`;
  }

  return (
    <PageContainer>
      {/* Título da própria tela (10/11/2026, pedido do Kauan): Empresas é um
          item do grupo Cadastros no menu lateral, sem a fileira de abas
          Empresas/Pessoas no alto. */}
      <PageHeader
        title="Empresas"
        action={canCreate ? (
          <Button
            href="/empresas/nova"
            variant="primary"
          >
            <Plus size={14} /> Nova empresa
          </Button>
        ) : undefined}
      />

      <div id="cadastros-content">


      {/* Contagem, busca e filtro na barra do casco (07/10/2026), como as
          filas irmãs de 05/10: eram a busca e o filtro soltos acima da
          tabela, a contagem no subtítulo e o vazio num cartão à parte. O
          painel do Filtros continua o mesmo (modelo aprovado), na barra. */}
      <CascoDaTabela
        contagem={contarItens(total, "empresa", "empresas")}
        busca={<DebouncedSearchInput placeholder="Buscar por nome ou ID…" className="w-72 max-w-full" />}
        filtros={
          // O painel do "Filtros" das outras telas, com a etiqueta "×" do que
          // está filtrado ao lado do botão (15/10/2026): era uma lista de links
          // sem rótulo de campo. O filtro "Cliente" saiu com o Cliente (21/10).
          // A situação em abas no topo do painel (07/12/2026, MEL-1206): era o
          // campo "Situação" e o "N inativas ocultas · Mostrar todas" ao lado
          // da contagem. Ativas são as em operação (prospecto incluído).
          <FiltrosDaTela
            naBarra
            situacao={{
              chave: "status",
              abas: [
                { value: "", label: "Ativas", n: ativas },
                { value: STATUS_INATIVAS, label: "Inativas", n: inativas },
                { value: STATUS_TODOS, label: "Todas", n: ativas + inativas },
              ],
            }}
            campos={[
              { chave: "regime", rotulo: "Regime", opcoes: filtrosDeColuna.regime.map((o) => ({ value: o.valor, label: o.rotulo, n: o.n })) },
              { chave: "local", rotulo: "Localização", opcoes: filtrosDeColuna.local.map((o) => ({ value: o.valor, label: o.rotulo, n: o.n })) },
            ]}
          />
        }
      >
      {companies.length === 0 ? (
        <EmptyState
          icon={<Building2 />}
          title={search || statusFilter || temFiltroDeColuna ? "Nenhuma empresa encontrada" : "Nenhuma empresa cadastrada ainda"}
          // Sem repetir o "Nova empresa": ele mora no cabeçalho, e o texto diz onde (P19, 15/10/2026).
          description={
            search || statusFilter || temFiltroDeColuna
              ? "Tente ajustar a busca ou os filtros."
              : canCreate
                ? "Use “+ Nova empresa”, no alto da tela, para cadastrar a primeira."
                : "As empresas atendidas aparecem aqui quando forem cadastradas."
          }
        />
      ) : (
        <EmpresasTable
          companies={companies.map((c) => ({
            id: c.id,
            number: c.number,
            name: c.name,
            displayName: c.displayName,
            externalId: c.externalId,
            kind: c.kind,
            cnpj: c.cnpj,
            cpf: c.cpf,
            status: c.status,
            email: c.email,
            taxRegime: c.taxRegime,
            logoUrl: c.logoUrl,
            city: c.city,
            stateCode: c.stateCode,
            parentCompanyId: c.parentCompanyId,
          }))}
          canCreate={canCreate}
          podeExcluir={podeExcluir(ctx)}
          statusLabel={STATUS_LABEL}
          statusColor={STATUS_COLOR}
          atualizarStatusEmMassa={atualizarStatusEmMassa}
          excluirEmpresasEmMassa={excluirEmpresasEmMassa}
        />
      )}
      </CascoDaTabela>

      <Pagination page={pageNum} totalPages={totalPages} buildHref={(n) => buildUrl({ page: String(n) })} />
      </div>
    </PageContainer>
  );
}
