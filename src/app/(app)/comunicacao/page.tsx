import { notFound } from "next/navigation";
import { Building2, ClipboardList, MessagesSquare, Paperclip, Clock } from "lucide-react";
import { getAuthContext, canViewSector, canActOnSector } from "@/lib/auth/context";
import { isModuleEnabled, setoresDoModulo } from "@/lib/modules";
import { getModuleDef } from "@/lib/module-catalog";
import { formatInstantDateTime } from "@/lib/format";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { Selo } from "@/components/ui/Selo";
import { EmptyState } from "@/components/ui/EmptyState";
import { FiltroDaEmpresa } from "@/components/shared/FiltroDaEmpresa";
import { lerEmpresaEmFoco } from "@/lib/empresas/focoServidor";
import { ConversaComAnteriores } from "@/components/pendencias/ConversaComAnteriores";
import { ResponderPendencia } from "@/components/pendencias/ResponderPendencia";
import {
  AcaoRapida,
  BarraDoPainel,
  CaixaDeConversas,
  CartaoDeConversa,
  ColunaDaLista,
  LinhasDeInfo,
  PainelDeConversa,
  PainelVazio,
} from "@/components/conversas/caixa/Caixa";
import { getPrisma } from "@/lib/prisma";
import { nomeExibicao } from "@/lib/companyName";
import { Pagination } from "@/components/shared/Pagination";
import { conversaDaEmpresa, empresasComConversa } from "@/lib/financeiro/comunicacao/consultas";
import { previa, MODULO_DE_COMUNICACAO } from "@/lib/financeiro/comunicacao/regras";
import { quandoCurto, vizinhas } from "@/lib/conversas/caixa";
import { enviarMensagemEquipe, mensagensAnterioresDaConversa } from "./actions";

export const dynamic = "force-dynamic";

const MODULE = MODULO_DE_COMUNICACAO;
const SECTOR = getModuleDef(MODULE)!.sectorCode;

// A conversa livre com o cliente, do lado da equipe — na caixa de conversas
// (09/10/2026): quem tem conversa à esquerda, quem está esperando o escritório
// primeiro; a conversa escolhida (`?empresa=`) no painel, com a caixa de
// escrever. O seletor de empresa em cima começa conversa com quem não tem.
export default async function ComunicacaoPage({
  searchParams,
}: {
  searchParams: Promise<{ empresa?: string; pagina?: string }>;
}) {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) notFound();
  const setores = (await setoresDoModulo(ctx.tenantId, MODULE)) ?? [SECTOR];
  if (!canViewSector(ctx, setores) || !(await isModuleEnabled(ctx.tenantId, MODULE))) notFound();
  // Com as solicitações ligadas (01/10), a conversa livre saiu do portal: o
  // cliente não vê mais mensagem nova daqui. A tela fica só como histórico.
  const substituida = await isModuleEnabled(ctx.tenantId, "portal_solicitacoes");
  const podeAgir = canActOnSector(ctx, setores) && !substituida;

  const { empresa: pedida, pagina: paginaPedida } = await searchParams;
  // A empresa da faixa (05/11/2026): com foco, a lista é só da matriz e das
  // filiais e a tela abre na conversa da empresa em foco — é como se começa
  // conversa com quem ainda não tem. O `?empresa=` só abre uma conversa da lista.
  const foco = await lerEmpresaEmFoco(ctx);
  const escopo = { tenantId: ctx.tenantId, companyIds: foco ? [...foco.grupo] : null };
  const companyId = pedida && (!foco || foco.grupo.includes(pedida)) ? pedida : (foco?.companyId ?? null);
  // A lista vem paginada (18/12/2026, BUG-1481): 50 empresas por página, e sem
  // `?pagina=` ela abre na página da conversa aberta. A empresa aberta é lida
  // sozinha — antes vinham as ~400 ativas só para achar o nome dela.
  const pagina = Number(paginaPedida) >= 1 ? Math.trunc(Number(paginaPedida)) : null;
  const [empresa, conversas] = await Promise.all([
    companyId
      ? getPrisma().company.findFirst({ where: { id: companyId, tenantId: ctx.tenantId, status: "ACTIVE" }, select: { id: true, name: true, displayName: true } })
      : null,
    empresasComConversa(escopo, { pagina, aberta: companyId }),
  ]);
  const selecionada = empresa ? { id: empresa.id, nome: nomeExibicao(empresa) } : null;
  const conversa = selecionada ? await conversaDaEmpresa(escopo, selecionada.id) : null;
  const agora = new Date();

  // O ↑↓ do painel anda pela lista inteira, não só pela página: a conversa
  // vizinha numa página ao lado abre com a lista naquela página.
  const { anterior, proxima } = selecionada ? vizinhas(conversas.ordem, selecionada.id) : { anterior: null, proxima: null };
  const resumo = conversas.resumoDaAberta ?? undefined;
  const ultima = conversa?.mensagens.at(-1);
  const daPagina = (p: number) => (p > 1 ? `/comunicacao?pagina=${p}` : "/comunicacao");

  const painel =
    selecionada && conversa ? (
      <PainelDeConversa
        barra={
          <BarraDoPainel
            fecharHref={daPagina(conversas.pagina)}
            anteriorHref={anterior ? `/comunicacao?empresa=${anterior.id}` : null}
            proximaHref={proxima ? `/comunicacao?empresa=${proxima.id}` : null}
            data={ultima ? `Última mensagem: ${formatInstantDateTime(ultima.criadaEm)}` : null}
          />
        }
        etiquetas={[
          resumo?.esperandoEscritorio ? (
            <Selo key="e" tom="atencao">
              Esperando o escritório
            </Selo>
          ) : null,
          <span key="m">
            {conversa.total} {conversa.total === 1 ? "mensagem" : "mensagens"}
          </span>,
        ]}
        titulo={selecionada.nome}
        acoes={
          <>
            <AcaoRapida icone={<Building2 />} href={`/empresas/${selecionada.id}`}>
              Abrir empresa
            </AcaoRapida>
            {substituida && (
              <AcaoRapida icone={<ClipboardList />} href="/solicitacoes">
                Abrir solicitações
              </AcaoRapida>
            )}
          </>
        }
        infos={
          <LinhasDeInfo
            itens={[
              { icone: <MessagesSquare />, rotulo: "Mensagens", valor: <span className="tabular-nums">{conversa.total}</span> },
              { icone: <Paperclip />, rotulo: "Anexos", valor: <span className="tabular-nums">{resumo?.anexos ?? 0}</span> },
              {
                icone: <Clock />,
                rotulo: "Última",
                valor: ultima ? `${ultima.lado === "CLIENTE" ? "do cliente" : "da equipe"}, ${formatInstantDateTime(ultima.criadaEm)}` : "—",
              },
            ]}
          />
        }
      >
        <div className="px-5 sm:px-6 py-4 flex flex-col gap-4">
          {conversa.mensagens.length === 0 ? (
            <EmptyState
              icon={<MessagesSquare />}
              title="Nenhuma mensagem ainda"
              description={podeAgir ? "Escreva abaixo: o cliente recebe um aviso por e-mail e lê no portal." : "Esta empresa não tem conversa."}
            />
          ) : (
            <ConversaComAnteriores
              key={selecionada.id}
              inicial={conversa}
              carregar={mensagensAnterioresDaConversa.bind(null, selecionada.id)}
              baseDoDownload="/api/comunicacao/anexos"
              ladoDeQuemVe="EQUIPE"
            />
          )}
          {podeAgir && (
            <div className="rounded-lg border border-border p-4">
              <ResponderPendencia
                alvo={selecionada.id}
                campo="companyId"
                acao={enviarMensagemEquipe}
                rotulo="Enviar mensagem"
                dica="O cliente recebe um e-mail avisando que há mensagem nova — o conteúdo fica só no portal."
              />
            </div>
          )}
        </div>
      </PainelDeConversa>
    ) : (
      <PainelVazio
        icone={<MessagesSquare />}
        titulo="Escolha uma conversa"
        texto={
          conversas.ordem.some((c) => c.esperandoEscritorio)
            ? "As que estão esperando o escritório vêm primeiro na lista. Use ↑↓ no painel para passar de uma para outra."
            : substituida
              ? "Abra uma conversa à esquerda para consultar o histórico."
              : "Abra uma conversa à esquerda, ou escolha uma empresa acima para começar."
        }
      />
    );

  return (
    // A caixa de conversas ocupa o resto da janela, e a página não rola (14/10/2026).
    <PageContainer className="h-full flex flex-col">
      <PageHeader title="Conversa com o cliente" />

      {substituida && (
        // Revisão de 05/10: botão não é link — "Solicitações" era texto azul no meio da frase.
        <Aviso tom="info" className="mb-4">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-fg">
            <span>A conversa virou histórico: ninguém escreve mais aqui, e o cliente consulta o que já foi dito em “Conversas anteriores”, no portal. O que é novo vai pelas Solicitações.</span>
            <Button href="/solicitacoes" variant="secondary" size="xs">
              Abrir solicitações
            </Button>
          </span>
        </Aviso>
      )}

      <FiltroDaEmpresa foco={foco ? { ...foco, pedida: null } : null} />

      <CaixaDeConversas
        aberta={!!(selecionada && conversa)}
        lista={
          <ColunaDaLista
            rodape={
              conversas.totalPaginas > 1 ? (
                <Pagination
                  compacta
                  page={conversas.pagina}
                  totalPages={conversas.totalPaginas}
                  total={conversas.total}
                  rotulo={conversas.total === 1 ? "conversa" : "conversas"}
                  rotuloDaNavegacao="Páginas das conversas"
                  buildHref={daPagina}
                />
              ) : undefined
            }
          >
            {conversas.total === 0 ? (
              <EmptyState icon={<MessagesSquare />} title="Nenhuma conversa ainda" description={substituida ? "Nenhuma empresa tem conversa anterior." : "Escolha a empresa na faixa acima para começar."} />
            ) : (
              conversas.itens.map((c) => (
                <CartaoDeConversa
                  key={c.empresaId}
                  href={`/comunicacao?empresa=${c.empresaId}`}
                  nome={c.empresaNome}
                  nomeDasIniciais={c.empresaNome}
                  selo={c.resumo.esperandoEscritorio ? { tom: "atencao", texto: "Esperando o escritório" } : null}
                  quando={quandoCurto(c.resumo.ultima?.criadaEm ?? null, agora)}
                  contexto={`${c.resumo.mensagens} ${c.resumo.mensagens === 1 ? "mensagem" : "mensagens"}${
                    c.resumo.anexos > 0 ? ` · ${c.resumo.anexos} ${c.resumo.anexos === 1 ? "anexo" : "anexos"}` : ""
                  }`}
                  previa={c.resumo.ultima ? `${c.resumo.ultima.lado === "CLIENTE" ? "Cliente" : "Equipe"}: ${previa(c.resumo.ultima.corpo)}` : null}
                  selecionada={c.empresaId === selecionada?.id}
                />
              ))
            )}
          </ColunaDaLista>
        }
        painel={painel}
      />
    </PageContainer>
  );
}
