import { Plus, SquareKanban } from "lucide-react";
import { getPrisma } from "@/lib/prisma";
import { getActiveSectors, getSectorMaps } from "@/lib/sectors";
import { garantirAssuntosPadrao } from "@/lib/solicitacoes/assuntos";
import { listasParaOsAssuntos } from "@/lib/solicitacoes/cartaoServidor";
import { avisoDoLinkPublico, enderecoDoPedido } from "@/lib/solicitacoes/linkPublico";
import { filtrarAssuntos, lerSituacaoDosAssuntos, HREF_DOS_ASSUNTOS } from "@/lib/solicitacoes/listaDosAssuntos";
import { isModuleEnabled } from "@/lib/modules";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Selo } from "@/components/ui/Selo";
import { StatusDot } from "@/components/shared/StatusDot";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { FiltrosDaTela, type CampoDeFiltro } from "@/components/shared/FiltrosDaTela";
import { DebouncedSearchInput } from "@/components/shared/DebouncedSearchInput";
import { CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { AcoesDoAssunto } from "@/components/admin/AcoesDoAssunto";
import { PainelDeCadastro } from "@/components/admin/PainelDeCadastro";
import { AssuntoForm } from "@/components/admin/AssuntoForm";
import { alternarAssunto, atualizarAssunto, criarAssunto } from "../assuntos/actions";

/** O filtro da situação: o padrão (sem `?situacao=`) é "Ativos", como nos cadastros. */
const FILTRO_DA_SITUACAO: CampoDeFiltro = {
  chave: "situacao",
  rotulo: "Situação",
  vazioLabel: "Ativos",
  opcoes: [
    { value: "inativos", label: "Inativos" },
    { value: "todos", label: "Todos" },
  ],
};

/**
 * Os assuntos que o cliente escolhe ao abrir uma solicitação no portal (01/10),
 * na aba "Assuntos das solicitações" do Portal do cliente (07/12/2026, Notion
 * 07/12, ponto 35, MEL-1212, escolha 14 · A). Era a tela /admin/assuntos, uma
 * lista em cartão com tudo numa frase; agora é a tabela padrão das
 * Configurações: busca, Filtros com a situação (Ativos no padrão), a contagem
 * à direita e "+ Novo assunto" na barra. Criar e editar continuam no painel ao
 * lado (`PainelDeCadastro`, escolha 2B de 20/10/2026).
 *
 * Nascem com a lista padrão na primeira visita.
 */
export async function AbaDosAssuntos({
  tenantId,
  novo,
  editar,
  busca,
  situacao: situacaoDaUrl,
}: {
  tenantId: string;
  novo: boolean;
  editar: string | null;
  busca: string;
  situacao: string | null;
}) {
  await garantirAssuntosPadrao(tenantId);
  const [assuntos, { labels, colors }, ativos, listas, escritorio, solicitacoesLigadas] = await Promise.all([
    getPrisma().serviceRequestSubject.findMany({
      where: { tenantId },
      orderBy: [{ active: "desc" }, { order: "asc" }, { label: "asc" }],
      include: {
        _count: { select: { requests: true } },
        cardPipeline: { select: { name: true, active: true, space: { select: { name: true } } } },
      },
    }),
    getSectorMaps(tenantId),
    getActiveSectors(tenantId),
    listasParaOsAssuntos(tenantId),
    // O link público de pedido de cada assunto (09/11/2026): o slug do
    // escritório (o do portal de vagas) e o id do assunto, em APP_PUBLIC_URL.
    getPrisma().tenant.findUnique({ where: { id: tenantId }, select: { slug: true } }),
    isModuleEnabled(tenantId, "portal_solicitacoes"),
  ]);
  const setores = ativos.map((s) => ({ value: s.code, label: s.label }));
  const emEdicao = editar ? assuntos.find((a) => a.id === editar) : undefined;
  const situacao = lerSituacaoDosAssuntos(situacaoDaUrl);
  const visiveis = filtrarAssuntos(assuntos, { busca, situacao });
  const linkDo = (slug: string, a: { id: string; active: boolean }) => ({
    endereco: enderecoDoPedido(slug, a.id, process.env.APP_PUBLIC_URL),
    aviso: avisoDoLinkPublico({ ativo: a.active, solicitacoesLigadas }),
  });

  return (
    <>
      <CascoDaTabela
        buscaAEsquerda
        contagem={contarItens(visiveis.length, "assunto", "assuntos")}
        busca={<DebouncedSearchInput paramName="q" placeholder="Buscar assunto" aria-label="Buscar assunto" className="w-full" />}
        filtros={<FiltrosDaTela naBarra campos={[FILTRO_DA_SITUACAO]} />}
        acoes={
          <Button href={`${HREF_DOS_ASSUNTOS}&novo=1`} scroll={false} size="sm">
            <Plus size={14} aria-hidden /> Novo assunto
          </Button>
        }
      >
        {visiveis.length === 0 ? (
          <EmptyState
            title={busca ? "Nenhum assunto com essa busca" : situacao === "inativos" ? "Nenhum assunto inativo" : "Nenhum assunto"}
            description={busca ? "Tente outra parte do nome ou da explicação." : "Os assuntos são o que o cliente escolhe ao pedir algo pelo portal."}
          />
        ) : (
          <TabelaPadrao>
            <table className="w-full min-w-180">
              <thead>
                <tr>
                  <th>Assunto</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Setor</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Prazo</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Pedidos</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Link público</th>
                  <CabecalhoDeAcoes />
                </tr>
              </thead>
              <tbody>
                {visiveis.map((a) => (
                  <tr key={a.id} className={`border-b border-border-soft ${a.id === emEdicao?.id ? "bg-surface-hover" : ""}`}>
                    <td>
                      <span className={`inline-flex max-w-full items-center gap-2 font-medium ${a.active ? "text-fg" : "text-fg-muted"}`}>
                        <TextoDaCelula largura="max-w-72">{a.label}</TextoDaCelula>
                        {/* Inativo pela bolinha, a do ativo/inativo de cadastro (escolha 2A, 08/10/2026). */}
                        {!a.active && <StatusDot color="var(--c41-fg-muted)" label="Inativo" className="font-normal" />}
                      </span>
                      {/* Onde a solicitação vira cartão (09/11/2026) — só quando liga:
                          "não vira" é o padrão e repetido em toda linha seria ruído. */}
                      {a.cardPipeline && (
                        <TextoDaCelula largura="max-w-72" className="mt-0.5 text-helper text-fg-muted" title={`Vira cartão em ${a.cardPipeline.space.name} › ${a.cardPipeline.name}`}>
                          <SquareKanban size={12} aria-hidden className="mr-1 inline" />
                          {a.cardPipeline.space.name} › {a.cardPipeline.name}
                          {!a.cardPipeline.active && " (lista desativada)"}
                        </TextoDaCelula>
                      )}
                    </td>
                    <td className={COLUNA_PELO_CONTEUDO}>
                      <span className="inline-flex items-center gap-1.5">
                        <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ background: colors[a.sectorCode] ?? "var(--c41-fg-muted)" }} />
                        {labels[a.sectorCode] ?? a.sectorCode}
                      </span>
                    </td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>
                      {a.responseDays} {a.responseDays === 1 ? "dia útil" : "dias úteis"}
                    </td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{a._count.requests}</td>
                    <td className={COLUNA_PELO_CONTEUDO}>
                      {a.publicLink ? <Selo tom="sucesso">Ligado</Selo> : <Selo tom="neutro">Desligado</Selo>}
                    </td>
                    <td className={COLUNA_PELO_CONTEUDO}>
                      <AcoesDoAssunto id={a.id} nome={a.label} ativo={a.active} alternar={alternarAssunto.bind(null, a.id)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaPadrao>
        )}
      </CascoDaTabela>

      {novo && (
        <PainelDeCadastro titulo="Novo assunto" voltarPara={HREF_DOS_ASSUNTOS}>
          <AssuntoForm action={criarAssunto} cancelHref={HREF_DOS_ASSUNTOS} setores={setores} listas={listas} />
        </PainelDeCadastro>
      )}
      {emEdicao && (
        <PainelDeCadastro titulo="Editar assunto" voltarPara={HREF_DOS_ASSUNTOS}>
          <AssuntoForm
            key={emEdicao.id}
            action={atualizarAssunto}
            cancelHref={HREF_DOS_ASSUNTOS}
            setores={setores}
            listas={listas}
            linkPublico={escritorio ? linkDo(escritorio.slug, emEdicao) : null}
            valores={{
              id: emEdicao.id,
              label: emEdicao.label,
              description: emEdicao.description,
              sectorCode: emEdicao.sectorCode,
              responseDays: emEdicao.responseDays,
              cardPipelineId: emEdicao.cardPipelineId,
              publicLink: emEdicao.publicLink,
            }}
          />
        </PainelDeCadastro>
      )}
    </>
  );
}
