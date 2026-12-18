import Link from "next/link";
import { SquareKanban } from "lucide-react";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { notFound } from "next/navigation";
import { canViewSector, getAuthContext } from "@/lib/auth/context";
import { cartaoDaSolicitacao } from "@/lib/solicitacoes/cartaoServidor";
import { TOM_DA_ETAPA } from "@/lib/kanban/camposDaTarefa";
import { Selo } from "@/components/ui/Selo";
import { isModuleEnabled } from "@/lib/modules";
import { getActiveSectors, getSectorMaps } from "@/lib/sectors";
import { formatInstantDate, formatInstantDateTime } from "@/lib/format";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { Card } from "@/components/ui/Card";
import { ParesRotuloValor } from "@/components/ui/ParesRotuloValor";
import { ConversaDaPendencia } from "@/components/pendencias/ConversaDaPendencia";
import { ResponderNaConversa } from "@/components/pendencias/ResponderNaConversa";
import { AreaDaConversa } from "@/components/shared/AreaDaConversa";
import { TelaDeConversa } from "@/components/shared/TelaDeConversa";
import { NoLugarDoCompositor } from "@/components/shared/PecasDaConversa";
import { SeloDaSolicitacao, SeloDoPrazoDeResposta } from "@/components/solicitacoes/SelosDaSolicitacao";
import { AcoesDaSolicitacao } from "@/components/solicitacoes/AcoesDaSolicitacao";
import { carregarSolicitacao } from "@/lib/solicitacoes/consultas";
import { podeAgirNaSolicitacao, podeVerSolicitacao } from "@/lib/solicitacoes/acesso";
import { emAberto } from "@/lib/solicitacoes/regras";
import { responderSolicitacaoEquipe } from "../actions";
import { destinosDaEmpresa } from "@/lib/drive/servidor";
import { abrirPeloEndereco } from "@/lib/enderecoCurtoServidor";
import { endereco } from "@/lib/enderecoCurto";

export const dynamic = "force-dynamic";

/**
 * Uma solicitação vista pela equipe: o pedido, o prazo prometido, a conversa
 * (com as notas internas) e as ações. Desde 06/12/2026 (MEL-1138) a tela tem a
 * altura da janela: a conversa rola por dentro e a ficha fica no painel ao lado.
 */
export default async function SolicitacaoPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !(await isModuleEnabled(ctx.tenantId, "portal_solicitacoes"))) notFound();

  // O endereço curto (10/11/2026, pedido do Kauan): /solicitacoes/solicitacao-12,
  // com o número do protocolo. O do uuid passa para ele.
  const { id } = await abrirPeloEndereco("solicitacao", ctx.tenantId, (await params).id, await searchParams);
  const s = await carregarSolicitacao({ lado: "EQUIPE", tenantId: ctx.tenantId }, id, new Date());
  // Setor alheio responde "não encontrada", igual a uma que não existe.
  if (!s || !podeVerSolicitacao(ctx, { sectorCode: s.setor, assigneeId: s.assigneeId })) notFound();
  const podeAgir = podeAgirNaSolicitacao(ctx, { sectorCode: s.setor, assigneeId: s.assigneeId });
  const [ativos, { labels }, destinos, cartao] = await Promise.all([
    getActiveSectors(ctx.tenantId),
    getSectorMaps(ctx.tenantId),
    podeAgir ? destinosDaEmpresa(ctx, s.empresaId) : Promise.resolve(null),
    cartaoDaSolicitacao(ctx.tenantId, s.id),
  ]);
  const aberta = emAberto(s.status);

  return (
    <PageContainer className="lg:h-full lg:flex lg:flex-col">
      {/* Trilha no lugar do "← Solicitações" escrito à mão, e a situação no
          `meta`, embaixo do título — o desenho de registro de trabalho do
          processo e do lead (padrões aceitos em 08/10/2026). Era no `action`,
          do outro lado da tela. */}
      <Breadcrumb
        items={[
          { label: "Solicitações", href: "/solicitacoes" },
          { label: `Nº ${s.numero}` },
        ]}
      />
      <PageHeader
        title={`Solicitação nº ${s.numero}`}
        subtitle={
          <>
            {s.assunto} ·{" "}
            <Link href={endereco("empresa", s.empresaNumero)} className="hover:underline">
              {s.empresaNome}
            </Link>{" "}
            · {labels[s.setor] ?? s.setor}
          </>
        }
        meta={
          <>
            <SeloDaSolicitacao status={s.status} lado="EQUIPE" />
            <SeloDoPrazoDeResposta situacao={s.situacao} />
          </>
        }
      />

      {/* A conversa à esquerda, com as mensagens rolando por dentro e a caixa de
          escrever parada embaixo; a ficha da solicitação no painel da direita,
          que não estica com a conversa (06/12/2026, MEL-1138, alternativa A). */}
      <TelaDeConversa
        rotulo={`Conversa da solicitação nº ${s.numero}`}
        conversa={
          <>
            <AreaDaConversa fim={s.mensagens.at(-1)?.id ?? "abertura"}>
              <ConversaDaPendencia
                abertura={{ descricao: s.descricao, anexos: s.anexosDaAbertura, por: s.abertaPor, em: s.abertaEm, lado: "CLIENTE" }}
                mensagens={s.mensagens}
                baseDoDownload="/api/solicitacoes/anexos"
                ladoDeQuemVe="EQUIPE"
                moldura={false}
              />
            </AreaDaConversa>
            {podeAgir ? (
              <ResponderNaConversa
                alvo={s.id}
                acao={responderSolicitacaoEquipe}
                linhaDoCliente="O cliente recebe um e-mail avisando que há resposta. O texto fica só no portal."
                notaInterna
                depois
                clienteTravado={aberta ? null : "Solicitação encerrada: reabra para responder ao cliente. A nota interna continua valendo."}
                destinos={destinos}
              />
            ) : (
              <NoLugarDoCompositor>Você acompanha esta solicitação, sem responder ao cliente.</NoLugarDoCompositor>
            )}
          </>
        }
        painel={
          <Card className="p-4 flex flex-col gap-4">
            <h2 className="text-card-title font-semibold text-fg">Solicitação</h2>
            {/* Os fatos no par rótulo/valor das fichas (`ParesRotuloValor` em
                grade, de uma coluna), um embaixo do outro no painel. */}
            <ParesRotuloValor
              disposicao="grade"
              colunas="grid-cols-1 gap-y-3"
              leitura
              vazio="—"
              pares={[
                { rotulo: "Aberta por", valor: `${s.abertaPor} · ${formatInstantDateTime(s.abertaEm)}` },
                { rotulo: "Responsável", valor: s.responsavel?.nome ?? "Ninguém assumiu" },
                {
                  rotulo: s.respondidaEm ? "Primeira resposta" : "Resposta prometida até",
                  valor: s.respondidaEm ? formatInstantDateTime(s.respondidaEm) : formatInstantDate(s.prazo),
                  mono: true,
                },
                {
                  rotulo: "Encerrada",
                  valor: !aberta && s.encerradaEm ? `${formatInstantDateTime(s.encerradaEm)}${s.encerradaPor ? ` · ${s.encerradaPor}` : " · pelo cliente"}` : false,
                },
                // O cartão no quadro do setor, quando o assunto liga (09/11/2026).
                // Quem não vê o setor da lista lê onde ele está, sem o link.
                {
                  rotulo: "Cartão no quadro",
                  valor: cartao ? (
                    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
                      {canViewSector(ctx, cartao.sectorCode) ? (
                        <Link href={cartao.href} title={`Abrir o cartão em ${cartao.lista}`} className="inline-flex items-center gap-1.5 text-brand hover:underline min-w-0 max-w-full">
                          <SquareKanban size={14} aria-hidden className="flex-shrink-0" />
                          <span className="truncate">{cartao.lista}</span>
                        </Link>
                      ) : (
                        <span title={cartao.lista} className="inline-flex items-center gap-1.5 min-w-0 max-w-full">
                          <SquareKanban size={14} aria-hidden className="flex-shrink-0 text-fg-muted" />
                          <span className="truncate">{cartao.lista}</span>
                        </span>
                      )}
                      <Selo tom={TOM_DA_ETAPA[cartao.colunaTipo]}>{cartao.coluna}</Selo>
                    </span>
                  ) : false,
                },
              ]}
            />
            {podeAgir && (
              <div className="border-t border-border-soft pt-3">
                <AcoesDaSolicitacao
                  id={s.id}
                  status={s.status}
                  souResponsavel={!!ctx.userId && s.responsavel?.id === ctx.userId}
                  setorAtual={s.setor}
                  setores={ativos.map((a) => ({ code: a.code, label: a.label }))}
                  noPainel
                />
              </div>
            )}
          </Card>
        }
      />
    </PageContainer>
  );
}
