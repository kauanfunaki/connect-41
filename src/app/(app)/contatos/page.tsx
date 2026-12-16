import { Contact as ContactIcon, Search } from "lucide-react";
import { PageContainer } from "@/components/shared/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { Pagination } from "@/components/shared/Pagination";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { DebouncedSearchInput } from "@/components/shared/DebouncedSearchInput";
import { ContatosTable } from "@/components/contatos/ContatosTable";
import { NovoContato } from "@/components/contatos/NovoContato";
import { Button } from "@/components/ui/Button";
import { getAuthContext, canAct, isFullWrite, podeExcluir } from "@/lib/auth/context";
import { empresasDoSeletor } from "@/lib/financeiro/consultas";
import { listarContatos, lerSituacao } from "@/lib/contatos/consultas";
import { PAPEIS_DO_CONTATO, ePapelDoContato } from "@/lib/contatos/papeis";
import { formatCnpj } from "@/lib/format";
import { situacaoDaPessoa } from "@/lib/personActiveFilter";
import { criarContato, atualizarContato, definirAtivoContato, excluirContato, marcarPapelEmLote } from "./actions";

const POR_PAGINA = 30;

/**
 * Contatos (06/12/2026, MEL-1141, alternativa A do Kauan): as pessoas
 * relevantes das empresas clientes — "fulano, da empresa X, contato
 * administrativo", como no Acessórias. Ocupa o lugar de "Pessoas" no Geral ›
 * Cadastros: aquela lista mostrava a equipe do escritório, com CPF, para todo
 * usuário; a equipe agora é do módulo dos Colaboradores. Aqui todo usuário vê,
 * e não há dado trabalhista.
 */
export default async function ContatosPage({
  searchParams,
}: {
  searchParams: Promise<{ search?: string; empresa?: string; papel?: string; situacao?: string; page?: string; editar?: string; novo?: string }>;
}) {
  const params = await searchParams;
  const ctx = await getAuthContext();
  const podeEditar = !ctx.subscriptionReadOnly && canAct(ctx.role);
  const podeApagar = podeExcluir(ctx);

  const busca = params.search?.trim() || null;
  const papel = params.papel && ePapelDoContato(params.papel) ? params.papel : null;
  const situacao = lerSituacao(params.situacao);
  const pagina = Math.max(1, parseInt(params.page ?? "1") || 1);

  const ativas = await empresasDoSeletor(ctx.tenantId);
  const empresa = params.empresa && ativas.some((e) => e.id === params.empresa) ? params.empresa : null;
  const { linhas, total, ativos: contatosAtivos, inativos } = await listarContatos(ctx.tenantId, { busca, empresa, papel, situacao }, { numero: pagina, tamanho: POR_PAGINA });

  // As empresas do formulário: as ativas e, na edição, as inativas a que um
  // contato da página ainda está ligado — sem elas, o campo viria vazio.
  const naPagina = new Map<string, string>();
  for (const c of linhas) for (const e of c.empresas) naPagina.set(e.companyId, e.nome);
  // Com o CNPJ e a matriz (Notion 07/12/2026, ponto 7): a filial vem recuada
  // embaixo da matriz, e o CNPJ separa as duas quando o nome é o mesmo.
  const empresas = [
    ...ativas.map((e) => ({ id: e.id, nome: e.nome, documento: e.cnpj ? formatCnpj(e.cnpj) : null, matrizId: e.matrizId })),
    ...[...naPagina].filter(([id]) => !ativas.some((e) => e.id === id)).map(([id, nome]) => ({ id, nome: `${nome} (inativa)` })),
  ];

  const filtrado = !!(busca || empresa || papel || situacao !== "ativos");
  function href(extra: Record<string, string | undefined>) {
    const q = new URLSearchParams();
    const juntos: Record<string, string | undefined> = { search: busca ?? undefined, empresa: empresa ?? undefined, papel: papel ?? undefined, situacao: situacao === "ativos" ? undefined : situacao, ...extra };
    for (const [k, v] of Object.entries(juntos)) if (v) q.set(k, v);
    const s = q.toString();
    return s ? `/contatos?${s}` : "/contatos";
  }

  return (
    <PageContainer>
      <PageHeader
        title="Contatos"
        action={
          podeEditar && ativas.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2">
              {/* Centenas de contatos de uma vez (16/12/2026, FUN-1372): do administrador. */}
              {isFullWrite(ctx.role) && (
                <Button href="/contatos/importar" variant="secondary">
                  Trazer do Acessórias
                </Button>
              )}
              <NovoContato action={criarContato} empresas={empresas} empresaInicial={empresa} abertaDeInicio={params.novo === "1"} />
            </div>
          ) : undefined
        }
      />

      <CascoDaTabela
        contagem={contarItens(total, "contato", "contatos")}
        busca={<DebouncedSearchInput placeholder="Nome, e-mail ou telefone" className="w-72 max-w-full" />}
        filtros={
          // A situação em abas no topo do painel (07/12/2026, MEL-1206): era o
          // campo "Situação" e o "N inativos ocultos · Mostrar todos".
          <FiltrosDaTela
            naBarra
            situacao={situacaoDaPessoa({ ativos: contatosAtivos, inativos })}
            campos={[
              { chave: "papel", rotulo: "Papel", vazioLabel: "Todos", opcoes: PAPEIS_DO_CONTATO.map((p) => ({ value: p.codigo, label: p.rotulo })) },
              { chave: "empresa", rotulo: "Empresa", vazioLabel: "Todas", opcoes: ativas.map((e) => ({ value: e.id, label: e.nome })) },
            ]}
          />
        }
      >
        {linhas.length === 0 ? (
          filtrado ? (
            <EmptyState icon={<Search />} title="Nenhum contato encontrado" description="Tente outra busca ou tire um filtro." />
          ) : (
            <EmptyState
              icon={<ContactIcon />}
              title="Nenhum contato cadastrado ainda"
              description={
                podeEditar
                  ? "Guarde aqui quem fala por cada empresa cliente: o administrativo, o financeiro, quem recebe as guias. Use “Novo contato”, no alto da tela."
                  : "Aqui ficam as pessoas de cada empresa cliente: o administrativo, o financeiro, quem recebe as guias."
              }
            />
          )
        ) : (
          <ContatosTable
            linhas={linhas}
            empresaDoFiltro={empresa}
            podeEditar={podeEditar}
            podeApagar={podeApagar}
            empresas={empresas}
            emEdicao={params.editar ?? null}
            atualizarContato={atualizarContato}
            definirAtivoContato={definirAtivoContato}
            excluirContato={excluirContato}
            marcarPapelEmLote={marcarPapelEmLote}
          />
        )}
      </CascoDaTabela>

      <Pagination page={pagina} totalPages={Math.ceil(total / POR_PAGINA)} buildHref={(n) => href({ page: String(n) })} total={total} rotulo="contatos" />
    </PageContainer>
  );
}
