import { notFound, redirect } from "next/navigation";
import { MessagesSquare } from "lucide-react";
import { PageContainer } from "@/components/shared/PageContainer";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { PortalCabecalho } from "@/components/portal/PortalCabecalho";
import { SeletorDeEmpresaQueNavega } from "@/components/shared/SeletorDeEmpresaQueNavega";
import { SemEmpresaNoAcesso } from "@/components/portal/SemEmpresaNoAcesso";
import { empresaDaTela } from "@/lib/portal/empresaEscolhida";
import { empresaGuardadaDoPortal } from "@/lib/portal/empresaEscolhidaServidor";
import { ConversaDaPendencia } from "@/components/pendencias/ConversaDaPendencia";
import { ResponderPendencia } from "@/components/pendencias/ResponderPendencia";
import { contextoFinanceiroDoPortal } from "@/app/(portal)/financeiro";
import { telaBloqueadaNoPortal } from "@/lib/portal/telasBloqueadas";
import { TelaIndisponivel } from "@/components/portal/TelaIndisponivel";
import { conversaDaEmpresa, temConversa } from "@/lib/financeiro/comunicacao/consultas";
import { CONVERSA_SO_PARA_CONSULTA } from "@/lib/financeiro/comunicacao/regras";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { empresasDoSeletor } from "@/lib/financeiro/consultas";
import { enviarMensagemCliente } from "./actions";

export const dynamic = "force-dynamic";

// A conversa livre, do lado do cliente — e o caminho dele para mandar arquivo
// sem esperar o escritório abrir uma pendência.
export default async function PortalComunicacaoPage({
  searchParams,
}: {
  searchParams: Promise<{ empresa?: string }>;
}) {
  const { sessao, escopo, modulos } = await contextoFinanceiroDoPortal();
  if (!modulos.has("bpo_comunicacao")) notFound();
  if (await telaBloqueadaNoPortal(escopo.tenantId, "/portal/comunicacao", { conta: sessao.sub })) return <TelaIndisponivel />;
  // As solicitações substituíram a conversa livre (01/10). Desde 22/10/2026 o
  // que já foi conversado fica para consulta, só leitura, a partir do link
  // "Conversas anteriores" das Solicitações; quem nunca conversou vai direto
  // para o caminho novo, como antes.
  const soConsulta = modulos.has("portal_solicitacoes");
  if (soConsulta && !(await temConversa(escopo))) redirect("/portal/solicitacoes");

  // As empresas do alcance do cliente, e não as ativas do tenant: o portal é dele.
  const empresas = await empresasDoSeletor(escopo.tenantId, escopo.companyIds ?? []);
  const { empresa: pedida } = await searchParams;
  // A da URL, ou a guardada da última escolha no portal (11/11/2026, P12). Com
  // uma empresa só, não há o que escolher: abre direto a conversa dela.
  const escolhida = empresaDaTela(pedida, await empresaGuardadaDoPortal(), empresas.map((e) => e.id));
  const selecionada = empresas.find((e) => e.id === escolhida) ?? (empresas.length === 1 ? empresas[0] : null);
  const conversa = selecionada ? await conversaDaEmpresa(escopo, selecionada.id) : null;

  return (
    <PageContainer>
      <PortalCabecalho
        titulo={soConsulta ? "Conversas anteriores" : "Conversa"}
        descricao={soConsulta ? "O que você já conversou com a equipe, por empresa." : "Fale com a equipe e mande arquivos, por empresa."}
        somenteLeitura={soConsulta}
      />

      {soConsulta && (
        <Aviso tom="info" className="mb-4">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-fg">
            <span>{CONVERSA_SO_PARA_CONSULTA.cliente} Cada pedido tem número, prazo de resposta e a conversa com a equipe.</span>
            <Button href="/portal/solicitacoes/nova" variant="secondary" size="xs">
              Nova solicitação
            </Button>
          </span>
        </Aviso>
      )}

      {empresas.length === 0 ? (
        <SemEmpresaNoAcesso tenantId={escopo.tenantId} modulos={modulos} icone={<MessagesSquare />} />
      ) : (
        <>
          {empresas.length > 1 && (
            <SeletorDeEmpresaQueNavega empresas={empresas} empresaId={selecionada?.id ?? null} acao="/portal/comunicacao" />
          )}

          {!selecionada ? (
            <Card>
              <EmptyState
                icon={<MessagesSquare />}
                title="Escolha a empresa"
                description="A conversa é por empresa: escolha uma no campo Empresa, acima."
              />
            </Card>
          ) : (
            <>
              {conversa && conversa.mensagens.length === 0 ? (
                <Card className="mb-4">
                  <EmptyState
                    icon={<MessagesSquare />}
                    title="Nenhuma mensagem ainda"
                    description={soConsulta ? "Esta empresa não tem conversa anterior." : "Escreva abaixo — a equipe é avisada na hora."}
                  />
                </Card>
              ) : (
                conversa && (
                  <>
                    {conversa.limitada && (
                      <p className="text-helper text-fg-muted mb-2">Mostrando as 300 mensagens mais recentes.</p>
                    )}
                    <ConversaDaPendencia
                      mensagens={conversa.mensagens}
                      baseDoDownload="/portal/comunicacao/anexos"
                      ladoDeQuemVe="CLIENTE"
                    />
                  </>
                )
              )}

              {/* `key` pela empresa: a troca não remonta a página, e o texto
                  começado para uma empresa não pode ir para a outra. */}
              {!soConsulta && (
              <Card key={selecionada.id} className="mt-5 p-4">
                <ResponderPendencia
                  alvo={selecionada.id}
                  campo="companyId"
                  acao={enviarMensagemCliente}
                  rotulo="Enviar mensagem"
                  dica="A equipe é avisada quando você escreve."
                />
              </Card>
              )}
            </>
          )}
        </>
      )}
    </PageContainer>
  );
}
