import { Plus, Search, Users } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { Pagination } from "@/components/shared/Pagination";
import { EmptyState } from "@/components/ui/EmptyState";
import { Button } from "@/components/ui/Button";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { DebouncedSearchInput } from "@/components/shared/DebouncedSearchInput";
import { CascoDaTabela, ForaDaLista, contarItens } from "@/components/shared/CascoDaTabela";
import { FiltroDaEmpresa, EscolhaAEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { ColaboradoresTable, type LinhaDaTabelaDeColaboradores } from "@/components/colaboradores/ColaboradoresTable";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { canManageSector } from "@/lib/auth/context";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { formatCalendarDate } from "@/lib/format";
import { nomeExibicao } from "@/lib/companyName";
import { empresasDoSeletor } from "@/lib/financeiro/consultas";
import { escolherEmpresaDaTela } from "@/lib/empresas/ultimaEmpresa";
import { empresasDoEscritorio } from "@/lib/empresas/doEscritorioServidor";
import { comAsDoEscritorioNoAlto } from "@/lib/empresas/doEscritorio";
import { resolvePersonActiveFilter, estaOcultandoInativos, situacaoSelecionada, campoDaSituacaoDaPessoa, SITUACAO_TODOS } from "@/lib/personActiveFilter";
import { LIMITE_DA_BUSCA, modoDaTela, termoDaBusca } from "@/lib/colaboradores/busca";
import { buscarEmTodasAsEmpresas, colaboradoresDaEmpresa, lerResumoDaEmpresa, type LinhaDeColaborador } from "@/lib/colaboradores/consultas";
import { numerosDoResumo } from "@/lib/colaboradores/resumoDaEmpresa";
import { definirAtivoPessoasEmMassa } from "../pessoas/actions";

const POR_PAGINA = 50;

function paraALinha(p: LinhaDeColaborador): LinhaDaTabelaDeColaboradores {
  return {
    id: p.id,
    number: p.number,
    name: p.name,
    active: p.active,
    cpf: p.cpf,
    photoUrl: p.photoUrl,
    cargo: p.cargo?.name ?? null,
    situacao: p.employmentStatus,
    // Data de calendário (meia-noite UTC), como a ficha mostra.
    admissao: p.admissionDate ? formatCalendarDate(p.admissionDate) : null,
    empresa: p.currentCompany ? { id: p.currentCompany.id, number: p.currentCompany.number, nome: nomeExibicao(p.currentCompany) } : null,
  };
}

/**
 * Colaboradores das empresas clientes.
 *
 * Saiu de `/pessoas` em 2026-09-02 por decisão do Kauan: Cadastros é módulo
 * geral, e misturar o pessoal das empresas clientes com o cadastro do próprio
 * escritório não se sustentava ali. Continuam sendo `Person` com
 * `isInternal = false`, com os vínculos de admissão, férias, rescisão,
 * afastamento e escala — o DP segue lendo daqui. A rota vive sob o setor
 * `recrutamento`; quem procurar pelo módulo de DP acha os fluxos
 * (`/admissoes`, `/desligamentos`, `/ferias`).
 *
 * **Colaboradores do DP** (06/12/2026, MEL-1141, alternativa A do Kauan): a
 * tela passou para o DP e perdeu o "de clientes" — outro escritório pode usar
 * o DP como o RH dele. A empresa do escritório (`Company.isOfficeCompany`)
 * entra no seletor, no alto, e o quadro dela é a equipe (`isInternal`). O
 * endereço continua o mesmo.
 *
 * **Uma empresa por vez** (14/10/2026, escolha "1C — Seletor de empresa no
 * topo" do Kauan). Abria na lista de todo mundo em ordem alfabética — cerca de
 * 4 mil pessoas em ~400 empresas, 200 páginas — com a empresa só numa coluna.
 * Agora:
 * - o seletor de empresa das telas da equipe, que abre na **última empresa
 *   aberta** (`escolherEmpresaDaTela`) e grava a escolha;
 * - sem empresa ainda, o pedido de escolher — nunca a primeira da lista;
 * - em cima da tabela, o resumo da empresa (`resumoDaEmpresa`);
 * - a busca por nome ou CPF continua valendo em **todas** as empresas, com
 *   teto (`LIMITE_DA_BUSCA`) e a empresa de cada pessoa na tabela.
 *
 * `?companyId=` é o endereço antigo (favoritos, links salvos) — vale como
 * `?empresa=`.
 */
export default async function ColaboradoresClientesPage({
  searchParams,
}: {
  searchParams: Promise<{ search?: string; empresa?: string; companyId?: string; page?: string; situacao?: string }>;
}) {
  const params = await searchParams;
  const { ctx, setor } = await abrirTelaDoModulo("recrutamento_colaboradores_clientes");
  const canCreate = canManageSector(ctx, setor);

  const busca = termoDaBusca(params.search);
  const filtro = resolvePersonActiveFilter(params.situacao);
  const situacao = situacaoSelecionada(filtro) || undefined;

  // A empresa do escritório (06/12/2026, MEL-1141) entra no seletor, no alto
  // e marcada, mesmo fora das ativas: a equipe é o quadro dela.
  const doEscritorio = await empresasDoEscritorio(ctx.tenantId);
  const ativas = await empresasDoSeletor(ctx.tenantId);
  const foraDasAtivas = doEscritorio.filter((id) => !ativas.some((e) => e.id === id));
  const empresas = comAsDoEscritorioNoAlto(
    [...ativas, ...(foraDasAtivas.length > 0 ? await empresasDoSeletor(ctx.tenantId, foraDasAtivas) : [])],
    new Set(doEscritorio)
  );
  const { escolha, empresa, foco } = await escolherEmpresaDaTela(ctx, params.empresa ?? params.companyId, empresas, { comFoco: true });
  const companyId = empresa?.id ?? null;
  const daEquipe = companyId !== null && doEscritorio.includes(companyId);
  const modo = modoDaTela(busca, escolha);

  const cabecalho = (
    <PageHeader
      title="Quadro de pessoal"
      action={
        canCreate ? (
          <Button href={daEquipe ? "/pessoas/nova?tipo=interno" : "/pessoas/nova?tipo=cliente"} variant="primary">
            <Plus size={14} />
            Novo colaborador
          </Button>
        ) : undefined
      }
    />
  );
  const fileiraDaEmpresa = (
    <FiltroDaEmpresa className="mb-5" foco={foco}>
      {/* A chave remonta o campo ao trocar de empresa: escolher uma empresa
          sai da busca, e o campo não pode continuar mostrando o termo. Só a
          empresa — com o termo na chave, o campo remontaria a cada letra. */}
      <DebouncedSearchInput key={companyId ?? "sem-empresa"} placeholder="Buscar em todas as empresas…" className="w-72 max-w-full" />
    </FiltroDaEmpresa>
  );
  // No `FiltrosDaTela` desde 04/12/2026 (MEL-1068), com a etiqueta do filtro
  // ligado: ele guarda o resto da URL (a empresa, a busca), que o painel
  // próprio de antes repassava à mão. "Cadastro", e não "Situação": aqui a
  // situação é a do vínculo (ativo, em férias, desligado…).
  const filtros = <FiltrosDaTela naBarra campos={[campoDaSituacaoDaPessoa("Cadastro")]} />;
  /** O aviso dos inativos fora da lista, na barra, ao lado da contagem (25/11/2026, melhoria-814). */
  function avisoDosInativos(ocultos: number, todosHref: string) {
    if (!estaOcultandoInativos(filtro)) return undefined;
    return <ForaDaLista n={ocultos} um="inativo oculto" varios="inativos ocultos" href={todosHref} />;
  }
  function href(extra: Record<string, string | undefined>) {
    const q = new URLSearchParams();
    const juntos: Record<string, string | undefined> = { empresa: companyId ?? undefined, search: busca ?? undefined, situacao, ...extra };
    for (const [k, v] of Object.entries(juntos)) if (v) q.set(k, v);
    return `/colaboradores-clientes?${q.toString()}`;
  }

  /**
   * A moldura das três situações da tela. A fileira da empresa fica sempre no
   * mesmo lugar da árvore: a tela troca de situação enquanto a pessoa digita
   * a busca (da empresa para "busca em todas"), e o campo não pode remontar —
   * perderia o foco no meio da palavra.
   */
  const tela = (conteudo: React.ReactNode) => (
    <PageContainer>
      {cabecalho}
      {empresas.length > 0 || busca ? fileiraDaEmpresa : null}
      {conteudo}
    </PageContainer>
  );

  // ─── A busca em todas as empresas ──────────────────────────────────────────
  if (modo === "busca" && busca) {
    const { itens, temMais, inativos } = await buscarEmTodasAsEmpresas(ctx, busca, filtro);
    return tela(
      <>
        <CascoDaTabela
          contagem={
            <>
              {contarItens(itens.length, "pessoa encontrada", "pessoas encontradas", temMais)}
              <span className="font-normal text-fg-muted"> em todas as empresas</span>
            </>
          }
          filtros={filtros}
          fora={avisoDosInativos(inativos, href({ situacao: SITUACAO_TODOS }))}
        >
          {itens.length === 0 ? (
            <EmptyState
              icon={<Search />}
              title="Ninguém encontrado"
              description="Confira o nome ou o CPF. A busca procura em todas as empresas."
            />
          ) : (
            <ColaboradoresTable
              linhas={itens.map(paraALinha)}
              canCreate={canCreate}
              mostrarEmpresa
              definirAtivoPessoasEmMassa={definirAtivoPessoasEmMassa}
            />
          )}
        </CascoDaTabela>
        {temMais && (
          <p className="mt-3 text-fs-2 text-fg-muted">
            Mostrando as {LIMITE_DA_BUSCA} primeiras, em ordem alfabética. Digite mais do nome — ou o CPF — para achar quem você procura.
          </p>
        )}
      </>
    );
  }

  // ─── Sem empresa ainda ─────────────────────────────────────────────────────
  if (modo === "escolher" || !companyId) {
    return tela(
      empresas.length === 0 ? (
        <EmptyState icon={<Users />} title="Nenhuma empresa ativa" description="Os colaboradores aparecem aqui por empresa." />
      ) : (
        <EscolhaAEmpresa escolha={escolha} porQue="A lista mostra o pessoal de uma empresa por vez." />
      )
    );
  }

  // ─── A empresa escolhida ───────────────────────────────────────────────────
  const pagina = Math.max(1, parseInt(params.page ?? "1") || 1);
  const [{ linhas, total, inativos }, resumo] = await Promise.all([
    colaboradoresDaEmpresa(ctx, companyId, filtro, { numero: pagina, tamanho: POR_PAGINA }),
    lerResumoDaEmpresa(ctx, companyId, new Date()),
  ]);

  return tela(
    <>
      {/* O mês por extenso no rótulo ("Desligamentos em setembro") quebra em
          duas linhas no cartão estreito, em vez de cortar com "…"; todo rótulo
          reserva as duas linhas, e os números ficam alinhados. */}
      <FaixaDeTotais itens={numerosDoResumo(resumo)} rotulosInteiros />

      {/* No casco das listas do Recrutamento (DRG-13, 07/10/2026): contagem na
          barra, Filtros à direita, e o aviso dos inativos com o "Mostrar
          todos" nas ações da barra. A busca subiu para a fileira da empresa:
          ela procura em todas, não só nesta. */}
      <CascoDaTabela
        contagem={contarItens(total, "colaborador", "colaboradores")}
        filtros={filtros}
        fora={avisoDosInativos(inativos, href({ situacao: SITUACAO_TODOS }))}
      >
        {linhas.length === 0 ? (
          <EmptyState
            icon={<Users />}
            title={filtro.kind === "ativos" ? "Nenhum colaborador nesta empresa" : "Nenhum colaborador encontrado"}
            description={
              filtro.kind !== "ativos"
                ? "Tente outro filtro."
                : daEquipe
                  ? "É a empresa do escritório: a equipe aparece aqui. Quem ainda não está nela entra pela carga da equipe ou por “Novo colaborador”."
                  : "São as pessoas que trabalham nesta empresa."
            }
          />
        ) : (
          <ColaboradoresTable
            linhas={linhas.map(paraALinha)}
            canCreate={canCreate}
            definirAtivoPessoasEmMassa={definirAtivoPessoasEmMassa}
          />
        )}
      </CascoDaTabela>

      <Pagination
        page={pagina}
        totalPages={Math.ceil(total / POR_PAGINA)}
        buildHref={(n) => href({ page: String(n) })}
        total={total}
        rotulo="colaboradores"
      />
    </>
  );
}
