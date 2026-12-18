import Link from "next/link";
import { notFound } from "next/navigation";
import { getAuthContext, canActOnSector } from "@/lib/auth/context";
import { getSectorMaps } from "@/lib/sectors";
import { setorDaPendencia } from "@/lib/financeiro/pendencias/setor";
import { podeAbrirPendencia, reguaDasPendencias } from "@/lib/financeiro/pendencias/acesso";
import { formatInstantDate, formatInstantDateTime } from "@/lib/format";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { Card } from "@/components/ui/Card";
import { ConversaDaPendencia } from "@/components/pendencias/ConversaDaPendencia";
import { ResponderNaConversa } from "@/components/pendencias/ResponderNaConversa";
import { AreaDaConversa } from "@/components/shared/AreaDaConversa";
import { TelaDeConversa } from "@/components/shared/TelaDeConversa";
import { NoLugarDoCompositor } from "@/components/shared/PecasDaConversa";
import { ParesRotuloValor } from "@/components/ui/ParesRotuloValor";
import { AcoesDaPendencia } from "@/components/pendencias/AcoesDaPendencia";
import { SeloDoPrazo, SeloDoStatus } from "@/components/pendencias/SelosDaPendencia";
import { carregarPendencia, lembretesDaPendencia } from "@/lib/financeiro/pendencias/consultas";
import { ROTULO_DO_TIPO, emAndamento } from "@/lib/financeiro/pendencias/regras";
import { rotuloDoPasso, situacaoDoLembrete } from "@/lib/financeiro/pendencias/lembrete";
import { centavosDeDecimal } from "@/lib/financeiro/contas";
import { moeda } from "@/lib/financeiro/formato";
import { responderPendenciaEquipe } from "../actions";
import { destinosDaEmpresa } from "@/lib/drive/servidor";
import { abrirPeloEndereco } from "@/lib/enderecoCurtoServidor";
import { idCurto } from "@/lib/enderecoCurto";

export const dynamic = "force-dynamic";


export default async function PendenciaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) notFound();
  const regua = await reguaDasPendencias(ctx.tenantId);
  if (!regua.ligados) notFound();

  // O endereço curto (10/11/2026, pedido do Kauan): /pendencias/pendencia-9. O
  // do uuid passa para ele; o setor da pendência é conferido abaixo.
  const { id } = await abrirPeloEndereco("pendencia", ctx.tenantId, (await params).id, await searchParams);
  const agora = new Date();
  const [p, lembretes, { labels }] = await Promise.all([
    carregarPendencia({ tenantId: ctx.tenantId, companyIds: null }, id, agora),
    lembretesDaPendencia(ctx.tenantId, id),
    getSectorMaps(ctx.tenantId),
  ]);
  if (!p) notFound();
  // O setor é o da pendência (01/10: qualquer setor pede ao cliente). Setor
  // alheio responde "não encontrada", igual a uma que não existe. A régua é a
  // mesma da rota de download dos anexos e do "Do Connect" (`podeAbrirPendencia`).
  if (!podeAbrirPendencia(ctx, regua, { tenantId: ctx.tenantId, sectorCode: p.setor })) notFound();
  const setor = setorDaPendencia(p.setor, regua.padrao);
  const podeAgir = canActOnSector(ctx, setor);
  const destinos = podeAgir && emAndamento(p.status) ? await destinosDaEmpresa(ctx, p.empresaId) : null;

  return (
    <PageContainer className="lg:h-full lg:flex lg:flex-col">
      {/* Trilha no lugar do "← Voltar" (P04, 15/10/2026): o pai é sempre a lista de pendências. */}
      <Breadcrumb items={[{ label: "Pendências ao cliente", href: "/pendencias" }, { label: p.titulo, truncate: true }]} />
      <PageHeader
        title={p.titulo}
        subtitle={
          <>
            {idCurto("pendencia", p.numero)} · {p.empresaNome}
          </>
        }
        meta={
          <>
            <SeloDoStatus status={p.status} lado="EQUIPE" />
            <SeloDoPrazo situacao={p.situacaoDoPrazo} status={p.status} />
            {p.status === "RESOLVIDA" && p.resolvidaEm && (
              <span>
                resolvida {p.resolvidaPor ? `por ${p.resolvidaPor} ` : ""}em {formatInstantDateTime(p.resolvidaEm)}
              </span>
            )}
          </>
        }
      />

      {/* A conversa à esquerda, rolando por dentro, e a ficha da pendência no
          painel da direita, que não estica com a conversa (06/12/2026,
          MEL-1138): o mesmo desenho das Solicitações. */}
      <TelaDeConversa
        rotulo={`Conversa da pendência ${idCurto("pendencia", p.numero)}`}
        conversa={
          <>
            <AreaDaConversa fim={p.mensagens.at(-1)?.id ?? "abertura"}>
              <ConversaDaPendencia
                abertura={{ descricao: p.descricao, anexos: p.anexosDaAbertura, por: p.abertaPor, em: p.abertaEm, lado: "EQUIPE" }}
                mensagens={p.mensagens}
                baseDoDownload="/api/pendencias/anexos"
                ladoDeQuemVe="EQUIPE"
                moldura={false}
              />
            </AreaDaConversa>
            {podeAgir && emAndamento(p.status) ? (
              <ResponderNaConversa
                alvo={p.id}
                acao={responderPendenciaEquipe}
                linhaDoCliente="Responder devolve a pendência para o cliente, que recebe um e-mail só com o título e o link."
                destinos={destinos}
              />
            ) : (
              <NoLugarDoCompositor>
                {podeAgir ? "Pendência encerrada. Reabra para continuar a conversa." : "Você acompanha esta pendência, sem responder ao cliente."}
              </NoLugarDoCompositor>
            )}
          </>
        }
        painel={
          <div className="flex flex-col gap-4">
            <Card className="p-4 flex flex-col gap-4">
              <h2 className="text-card-title font-semibold text-fg">Pendência</h2>
              <ParesRotuloValor
                disposicao="grade"
                colunas="grid-cols-1 gap-y-3"
                leitura
                vazio="—"
                pares={[
                  { rotulo: "Tipo", valor: ROTULO_DO_TIPO[p.tipo] },
                  { rotulo: "Setor", valor: labels[setor] ?? setor },
                  { rotulo: "Aberta por", valor: `${p.abertaPor} · ${formatInstantDateTime(p.abertaEm)}` },
                  { rotulo: "Prazo", valor: p.prazo ? formatInstantDate(p.prazo) : "Sem prazo", mono: true },
                  // Rótulo em cima e valor embaixo, como as outras fichas. Na
                  // empresa da pendência: sem ela, a tela de contas abriria na
                  // última empresa aberta.
                  {
                    rotulo: "Lançamento vinculado",
                    valor: p.lancamento ? (
                      <Link
                        href={`${p.lancamento.kind === "PAGAR" ? "/pagar" : "/receber"}?recorte=todas&empresa=${encodeURIComponent(p.empresaId)}`}
                        className="text-brand hover:underline"
                      >
                        {p.lancamento.kind === "PAGAR" ? "a pagar" : "a receber"} · {p.lancamento.contraparteNome} ·{" "}
                        {moeda(centavosDeDecimal(p.lancamento.valor))} · vence {formatInstantDate(p.lancamento.vencimento)}
                      </Link>
                    ) : false,
                  },
                ]}
              />
              {podeAgir && (
                <div className="border-t border-border-soft pt-3">
                  <AcoesDaPendencia id={p.id} status={p.status} />
                </div>
              )}
            </Card>

            {/* O que o cliente recebeu sozinho precisa estar à vista de quem cobra: sem isso,
                a equipe liga para lembrar de algo que o e-mail já lembrou ontem. A frase
                "Se o prazo passar sem resposta…", quando ainda não havia lembrete, foi para
                a ajuda da tela (17/11/2026, melhoria-707). */}
            {lembretes.length > 0 && (
              <Card className="p-4 text-fs-2">
                <h2 className="text-card-title font-semibold text-fg mb-2">Lembretes automáticos ao cliente</h2>
                <ul className="flex flex-col gap-1">
                  {lembretes.map((l) => {
                    const s = situacaoDoLembrete(l, agora);
                    return (
                      <li key={l.passo} className={s.tom === "falha" ? "text-danger" : "text-fg-secondary"}>
                        {rotuloDoPasso(l.passo)} · {formatInstantDateTime(l.em)} · {s.texto}
                      </li>
                    );
                  })}
                </ul>
              </Card>
            )}
          </div>
        }
      />
    </PageContainer>
  );
}
