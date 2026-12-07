import { Pagination } from "@/components/shared/Pagination";
import { Plus, Users } from "lucide-react";
import { CascoDaTabela, ForaDaLista, contarItens } from "@/components/shared/CascoDaTabela";
import { getPrisma } from "@/lib/prisma";
import { PersonType } from "@/generated/prisma/enums";
import { canWrite } from "@/lib/auth/context";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { MODULO_DA_EQUIPE } from "@/lib/pessoas/equipe";
import { empresasDoEscritorio } from "@/lib/empresas/doEscritorioServidor";
import { redirect } from "next/navigation";
import { Aviso } from "@/components/ui/Aviso";
import { scopedPersonWhere } from "@/lib/auth/scope";
import { PessoasTable } from "@/components/pessoas/PessoasTable";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { PageContainer } from "@/components/shared/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { Button } from "@/components/ui/Button";
import { DebouncedSearchInput } from "@/components/shared/DebouncedSearchInput";
import { formatInstantDate } from "@/lib/format";
import {
  resolvePersonActiveFilter,
  personActiveWhere,
  estaOcultandoInativos,
  campoDaSituacaoDaPessoa,
  SITUACAO_TODOS,
} from "@/lib/personActiveFilter";
import { definirAtivoPessoasEmMassa } from "./actions";

const PER_PAGE = 20;

export default async function PessoasPage({
  searchParams,
}: {
  searchParams: Promise<{ search?: string; page?: string; situacao?: string }>;
}) {
  const { search, page, situacao } = await searchParams;
  // Só quem alcança o módulo dos Colaboradores abre a equipe (06/12/2026,
  // MEL-1141): era a lista que todo usuário via, com CPF e conta de acesso.
  const { ctx } = await abrirTelaDoModulo(MODULO_DA_EQUIPE);
  const canCreate = canWrite(ctx.role);

  const prisma = getPrisma();
  // A equipe é o quadro da empresa do escritório, nos Colaboradores do DP
  // (06/12/2026, MEL-1141). Com a empresa marcada e toda a equipe nela, esta
  // lista leva para lá; enquanto alguém da equipe estiver fora (a carga ainda
  // não rodou), ela continua, com o aviso.
  const doEscritorio = await empresasDoEscritorio(ctx.tenantId);
  const foraDaEmpresa =
    doEscritorio.length > 0
      ? await prisma.person.count({
          where: { tenantId: ctx.tenantId, type: PersonType.COLABORADOR, isInternal: true, OR: [{ currentCompanyId: null }, { currentCompanyId: { notIn: doEscritorio } }] },
        })
      : 0;
  if (doEscritorio.length > 0 && foraDaEmpresa === 0) redirect(`/colaboradores-clientes?empresa=${doEscritorio[0]}`);
  const pageNum = Math.max(1, parseInt(page ?? "1"));
  // Sem `?situacao=`, a listagem traz só quem está ativo — ver src/lib/personActiveFilter.ts.
  const situacaoFiltro = resolvePersonActiveFilter(situacao);
  const ocultandoInativos = estaOcultandoInativos(situacaoFiltro);

  const baseWhere = {
    type: PersonType.COLABORADOR,
    // Só a equipe da própria 41. O pessoal das empresas clientes saiu daqui em
    // 2026-09-02 para /colaboradores-clientes: Cadastros é módulo geral, usado
    // por todos os setores, e a lista de colaborador de cliente é do DP.
    isInternal: true,
    ...(search ? { name: { contains: search } } : {}),
    ...(await scopedPersonWhere(ctx)),
  };

  const where = { ...baseWhere, ...personActiveWhere(situacaoFiltro) };

  // Quantos ficaram de fora — a tela avisa em vez de deixar parecer que sumiram.
  const ocultos = ocultandoInativos
    ? await prisma.person.count({ where: { ...baseWhere, active: false } })
    : 0;

  const [people, total] = await Promise.all([
    prisma.person.findMany({
      where,
      orderBy: { name: "asc" },
      skip: (pageNum - 1) * PER_PAGE,
      take: PER_PAGE,
      include: { currentCompany: { select: { id: true, number: true, name: true } }, linkedUser: { select: { id: true, name: true } } },
    }),
    prisma.person.count({ where }),
  ]);

  const totalPages = Math.ceil(total / PER_PAGE);

  function buildUrl(params: Record<string, string | undefined>) {
    const q = new URLSearchParams();
    const merged = { search, page, situacao, ...params };
    for (const [k, v] of Object.entries(merged)) {
      if (v) q.set(k, v);
    }
    return `/pessoas?${q.toString()}`;
  }

  return (
    <PageContainer>
      {/* Título da própria tela (10/11/2026, pedido do Kauan): Pessoas é um
          item do grupo Cadastros no menu lateral, sem a fileira de abas
          Empresas/Pessoas no alto. */}
      <PageHeader
        title="Equipe do escritório"
        action={canCreate ? (
          <Button
            href="/pessoas/nova?internal=1"
            variant="primary"
          >
            <Plus size={14} /> Nova pessoa
          </Button>
        ) : undefined}
      />

      <div id="cadastros-content">
      {doEscritorio.length === 0 ? (
        <Aviso tom="info" className="mb-4">
          A equipe vai para os Colaboradores do DP quando houver uma empresa marcada como do escritório: o administrador marca na ficha da empresa.
        </Aviso>
      ) : (
        <Aviso tom="atencao" className="mb-4">
          {foraDaEmpresa === 1 ? "1 pessoa da equipe ainda está" : `${foraDaEmpresa} pessoas da equipe ainda estão`} fora da empresa do escritório. Com todas nela, esta lista passa a abrir nos Colaboradores do DP.
        </Aviso>
      )}

      {/* Contagem, busca e filtro na barra do casco (07/10/2026), como as
          filas irmãs de 05/10: eram a busca e o filtro soltos acima da
          tabela, a contagem no subtítulo e o vazio num cartão à parte. O
          painel do Filtros continua o mesmo (modelo aprovado), na barra. */}
      <CascoDaTabela
        contagem={contarItens(total, "pessoa", "pessoas")}
        // O aviso dos inativos fica na barra, ao lado da contagem (25/11/2026, melhoria-814).
        fora={<ForaDaLista n={ocultos} um="inativa oculta" varios="inativas ocultas" href={buildUrl({ situacao: SITUACAO_TODOS, page: "1" })} acao="Mostrar todas" />}
        busca={<DebouncedSearchInput placeholder="Buscar por nome…" className="w-72 max-w-full" />}
        filtros={
          // Sem filtro de empresa: interno da 41 não tem empresa cliente. No
          // `FiltrosDaTela` desde 04/12/2026 (MEL-1068), com a etiqueta do filtro ligado.
          <FiltrosDaTela naBarra campos={[campoDaSituacaoDaPessoa()]} />
        }
      >
      {people.length === 0 ? (
        <EmptyState
          icon={<Users />}
          title={search ? "Nenhuma pessoa encontrada" : "Nenhuma pessoa cadastrada ainda"}
          // Sem repetir o "Nova pessoa": ele mora no cabeçalho, e o texto diz onde (P19, 15/10/2026).
          description={
            search
              ? "Tente ajustar a busca."
              : canCreate
                ? "São os funcionários do próprio escritório — use “+ Nova pessoa”, no alto da tela, para cadastrar. O pessoal das empresas clientes fica nos Colaboradores do DP."
                : "São os funcionários do próprio escritório. O pessoal das empresas clientes fica nos Colaboradores do DP."
          }
        />
      ) : (
        <PessoasTable
          people={people.map((p) => ({
            id: p.id,
            number: p.number,
            name: p.name,
            active: p.active,
            cpf: p.cpf,
            email: p.email,
            photoUrl: p.photoUrl,
            companyName: p.currentCompany?.name ?? null,
            companyId: p.currentCompany?.id ?? null,
            companyNumber: p.currentCompany?.number ?? null,
            createdAtLabel: formatInstantDate(p.createdAt),
            linkedUserName: p.linkedUser?.name ?? null,
          }))}
          showLinkedUser
          canCreate={canCreate}
          definirAtivoPessoasEmMassa={definirAtivoPessoasEmMassa}
        />
      )}
      </CascoDaTabela>

      <Pagination page={pageNum} totalPages={totalPages} buildHref={(n) => buildUrl({ page: String(n) })} total={total} rotulo="pessoas" />
      </div>
    </PageContainer>
  );
}
