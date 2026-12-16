import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { Plus, UserSearch } from "lucide-react";
import { getPrisma } from "@/lib/prisma";
import { canManageSector } from "@/lib/auth/context";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { CandidatosTable } from "@/components/candidatos/CandidatosTable";
import { PageContainer } from "@/components/shared/PageContainer";
import { Pagination } from "@/components/shared/Pagination";
import { DebouncedSearchInput } from "@/components/shared/DebouncedSearchInput";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { formatInstantDate } from "@/lib/format";
import { lerLista } from "@/lib/filtroNaUrl";
import { EmptyState } from "@/components/ui/EmptyState";
import { inativarCandidatosEmMassa, reativarCandidatosEmMassa } from "./actions";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";

const PER_PAGE = 20;
/** O "(sem tag)" do filtro de tag. */
const SEM_TAG = "sem-tag";

// Inativados em massa continuavam poluindo a lista (a coluna Status existia,
// o filtro não) — por isso o default é "ativos", com saída explícita.
const STATUS_FILTERS = [
  { value: "ativos", label: "Ativos" },
  { value: "inativos", label: "Inativos" },
  { value: "todos", label: "Todos" },
] as const;

export default async function CandidatosPage({
  searchParams,
}: {
  /** `tag` é o funil da coluna Tags — parâmetro repetido, um por tag escolhida. */
  searchParams: Promise<{ search?: string; page?: string; tag?: string | string[]; status?: string }>;
}) {
  const { search, page, tag, status } = await searchParams;
  // "sem-tag" é o "(sem tag)" do painel do Filtros (07/12/2026, MEL-1206): no
  // painel o valor vazio é "sem filtro". O "" do funil antigo segue valendo.
  const tagsEscolhidas = lerLista(tag).map((t) => (t === SEM_TAG ? "" : t));
  const { ctx, setor } = await abrirTelaDoModulo("recrutamento_candidatos");
  const canCreate = canManageSector(ctx, setor);

  const prisma = getPrisma();
  const pageNum = Math.max(1, parseInt(page ?? "1"));

  const statusFilter = STATUS_FILTERS.some((s) => s.value === status) ? status! : "ativos";
  const activeWhere =
    statusFilter === "todos" ? {} : { active: statusFilter === "ativos" };

  // Busca agora cobre e-mail e CPF além do nome — o banco de talentos era
  // pesquisável só por nome, mas o recrutador chega pelo contato com frequência.
  const searchTerm = search?.trim();
  const searchWhere = searchTerm
    ? {
        OR: [
          { name: { contains: searchTerm } },
          { email: { contains: searchTerm } },
          { cpf: { contains: searchTerm.replace(/\D/g, "") || searchTerm } },
        ],
      }
    : {};

  const base = {
    tenantId: ctx.tenantId,
    type: "CANDIDATO" as const,
    ...activeWhere,
    ...searchWhere,
  };

  // Funil da coluna Tags (polimento de 30/09) — era o select "Tag" do botão de
  // filtros, uma tag por vez. A lista é paginada, então filtra aqui, na base
  // inteira (`FiltroDaColunaNaUrl`): marcar duas tags traz quem tem qualquer
  // uma delas, e "(vazio)" traz quem não tem nenhuma. Vai num `AND` porque a
  // busca também usa `OR`.
  const idsDeTag = tagsEscolhidas.filter(Boolean);
  const alternativasDeTag = [
    ...(idsDeTag.length > 0 ? [{ tags: { some: { tagId: { in: idsDeTag } } } }] : []),
    ...(tagsEscolhidas.includes("") ? [{ tags: { none: {} } }] : []),
  ];
  const ondeTag = alternativasDeTag.length > 0 ? { OR: alternativasDeTag } : {};
  const where = { AND: [base, ondeTag] };

  const [candidatos, total, gruposDeTag, semTag] = await Promise.all([
    prisma.person.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (pageNum - 1) * PER_PAGE,
      take: PER_PAGE,
      include: {
        _count: { select: { candidaturas: true } },
        tags: { include: { tag: { select: { id: true, name: true, color: true } } } },
      },
    }),
    prisma.person.count({ where }),
    // As opções do funil e as contagens: sobre a base sem o próprio filtro de
    // tag, como no Excel. Uma pessoa com duas tags conta nas duas.
    prisma.personTag.groupBy({ by: ["tagId"], where: { person: base }, _count: { _all: true } }),
    prisma.person.count({ where: { AND: [base, { tags: { none: {} } }] } }),
  ]);
  const nomesDasTags = await prisma.tag.findMany({
    where: { tenantId: ctx.tenantId, id: { in: gruposDeTag.map((g) => g.tagId) } },
    select: { id: true, name: true },
  });
  const nomeDaTag = new Map(nomesDasTags.map((t) => [t.id, t.name]));
  const opcoesDeTag = [
    ...gruposDeTag
      .filter((g) => nomeDaTag.has(g.tagId))
      .map((g) => ({ valor: g.tagId, rotulo: nomeDaTag.get(g.tagId)!, n: g._count._all }))
      .sort((a, b) => a.rotulo.localeCompare(b.rotulo, "pt-BR", { sensitivity: "base" })),
    ...(semTag > 0 ? [{ valor: SEM_TAG, rotulo: "(sem tag)", n: semTag }] : []),
  ];

  const totalPages = Math.ceil(total / PER_PAGE);

  // Carrega o funil (parâmetro repetido) junto: sem ele, virar a página
  // apagava o filtro de tag.
  function buildUrl(params: Record<string, string | undefined>) {
    const q = new URLSearchParams();
    const merged = { search, page, status, ...params };
    for (const [k, v] of Object.entries(merged)) {
      if (v) q.set(k, v);
    }
    for (const t of tagsEscolhidas) q.append("tag", t || SEM_TAG);
    return `/candidatos?${q.toString()}`;
  }

  return (
    <PageContainer>
      <PageHeader
        title="Candidatos"
        action={<>{canCreate && (
          // Ícone no lugar do "+" escrito, sem `font-medium` por cima do
          // Button — o botão de criar das outras listas (DRG-17, 07/10/2026).
          <Button href="/candidatos/nova" variant="primary">
            <Plus size={14} />
            Novo candidato
          </Button>
        )}</>}
      />

      {/* No casco das irmãs Vagas e Testes (DRG-13, 07/10/2026): a contagem na
          barra, a busca e o Filtros à direita — eram soltos acima da tabela.
          Situação e tag no botão "Filtros" (o padrão é "Ativos", sem
          parâmetro). A tag foi o funil da coluna até 07/12/2026 (MEL-1206). */}
      <CascoDaTabela
        contagem={contarItens(total, "candidato", "candidatos")}
        busca={<DebouncedSearchInput placeholder="Buscar por nome, e-mail ou CPF…" className="w-72 max-w-full" />}
        filtros={
          <FiltrosDaTela
            naBarra
            campos={[
              {
                chave: "status",
                rotulo: "Situação",
                vazioLabel: "Ativos",
                opcoes: STATUS_FILTERS.filter((s) => s.value !== "ativos").map((s) => ({ value: s.value, label: s.label })),
              },
              { chave: "tag", rotulo: "Tag", vazioLabel: "Todas", opcoes: opcoesDeTag.map((o) => ({ value: o.valor, label: o.rotulo, n: o.n })) },
            ]}
          />
        }
      >
        {candidatos.length === 0 ? (
          <EmptyState
            icon={<UserSearch />}
            title={
              searchTerm || tagsEscolhidas.length > 0 || statusFilter !== "ativos"
                ? "Nenhum candidato encontrado com esses filtros"
                : "Nenhum candidato cadastrado ainda"
            }
          />
        ) : (
          <CandidatosTable
            candidatos={candidatos.map((c) => ({
              id: c.id,
              name: c.name,
              active: c.active,
              cpf: c.cpf,
              email: c.email,
              candidaturasCount: c._count.candidaturas,
              createdAtLabel: formatInstantDate(c.createdAt),
              tags: c.tags.map((t) => ({ id: t.tag.id, name: t.tag.name, color: t.tag.color })),
            }))}
            canCreate={canCreate}
            inativarCandidatosEmMassa={inativarCandidatosEmMassa}
            reativarCandidatosEmMassa={reativarCandidatosEmMassa}
          />
        )}
      </CascoDaTabela>

      <Pagination
        page={pageNum}
        totalPages={totalPages}
        buildHref={(p) => buildUrl({ page: String(p) })}
        total={total}
        rotulo="candidatos"
      />
    </PageContainer>
  );
}
