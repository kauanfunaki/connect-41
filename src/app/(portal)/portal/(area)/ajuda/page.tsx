import { redirect } from "next/navigation";
import { Bell, Building2, CircleUserRound, FileCheck, House, Inbox, KeyRound, LogIn, Megaphone, MessagesSquare, Plus, Smartphone, Wallet } from "lucide-react";
import { PageContainer } from "@/components/shared/PageContainer";
import { ModuleIcon } from "@/components/shared/ModuleIcon";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { PortalCabecalho } from "@/components/portal/PortalCabecalho";
import { GlossarioDoPortal } from "@/components/portal/GlossarioDoPortal";
import { iconeDaTela } from "@/components/portal/iconeDaTela";
import { CentralDeAjuda, type PassoDaAjuda, type TelaDaAjuda } from "@/components/ajuda/CentralDeAjuda";
import { sessaoAtivaDoPortal } from "@/app/(portal)/usuario";
import { getEnabledModuleCodes } from "@/lib/modules";
import { passosDoPortal, type IconeDoPasso } from "@/lib/portal/ajuda";
import { telasVisiveis } from "@/lib/portal/telas";
import { telasBloqueadasDoPortal } from "@/lib/portal/telasBloqueadas";
import { alcanceDoCliente } from "@/app/(portal)/alcance";
import { montarTutorialDoPortal } from "@/lib/tutorial/servidor";
import { BotaoVerTutorial } from "@/components/tutorial/TutorialDoPrimeiroAcesso";
import { concluirTutorialDoPortal } from "@/app/(portal)/portal/tutorial-actions";
import { Ceci } from "@/components/ia/Ceci";
import { LIMITE_DE_PERGUNTAS_DO_PORTAL_POR_DIA, ceciNoPortalDaConta } from "@/lib/portal/ceci";

export const dynamic = "force-dynamic";

// Os ícones dos passos: os das telas do menu quando o passo é sobre uma tela,
// e um próprio quando é sobre o portal como um todo.
const ICONES: Record<IconeDoPasso, React.ReactNode> = {
  entrar: <LogIn />,
  inicio: <House />,
  celular: <Smartphone />,
  solicitacao: <Inbox />,
  comunicado: <Megaphone />,
  envio: <FileCheck />,
  arquivos: <ModuleIcon code="arquivos" />,
  sino: <Bell />,
  empresas: <Building2 />,
  pendencia: <ModuleIcon code="bpo_pendencias" />,
  aprovar: <ModuleIcon code="bpo_aprovacoes" />,
  conversa: <ModuleIcon code="bpo_comunicacao" />,
  processo: <ModuleIcon code="societario_processos" />,
  financeiro: <Wallet />,
  documentos: <ModuleIcon code="fiscal_documentos" />,
  conta: <CircleUserRound />,
  senha: <KeyRound />,
  ceci: <Ceci tamanho={20} />,
};

/**
 * Ajuda do portal (01/10) — o primeiro item do "a fazer" quando BPO e portal
 * viraram prioridade máxima, para os clientes que entram no teste de 05/10.
 *
 * Mesma central do Connect (`CentralDeAjuda`), com os passos do cliente e sem
 * setores. Passos e telas seguem os módulos ligados, pela mesma régua do menu:
 * o cliente nunca lê sobre uma tela que não tem.
 *
 * Os vídeos (05/10/2026) chegam junto com os passos (`passosDoPortal`, links em
 * `lib/ajuda/videos.ts`) e tocam só dentro do passo aberto (08/10/2026).
 */
export default async function AjudaDoPortalPage() {
  const sessao = await sessaoAtivaDoPortal();
  if (!sessao) redirect("/portal/login");

  // O tutorial do primeiro acesso, para rever (13/10/2026).
  // A Ceci (21/10/2026): o passo dela só para quem a vê no canto da tela.
  const [ligados, alcance, tutorial, bloqueadas, comCeci] = await Promise.all([
    getEnabledModuleCodes(sessao.tenantId),
    alcanceDoCliente(sessao),
    montarTutorialDoPortal(sessao),
    telasBloqueadasDoPortal(sessao.tenantId, { conta: sessao.sub }),
    ceciNoPortalDaConta(sessao.tenantId, sessao.sub).catch(() => false),
  ]);
  const modulos = new Set(ligados);
  const variasEmpresas = alcance.tipo === "EMPRESAS" && alcance.companyIds.length > 1;

  // As telas que o escritório ainda não liberou (14/10/2026) saem da lista, e
  // os passos que só falam delas também.
  const ceci = comCeci ? { perguntasPorDia: LIMITE_DE_PERGUNTAS_DO_PORTAL_POR_DIA } : null;
  const passos: PassoDaAjuda[] = passosDoPortal(modulos, { variasEmpresas, bloqueadas, ceci }).map((p) => ({ ...p, icone: ICONES[p.icone] }));
  const visiveis = telasVisiveis(modulos, bloqueadas);
  const telas: TelaDaAjuda[] = visiveis.map((t) => ({
    chave: t.href,
    titulo: t.rotulo,
    caminho: t.href,
    descricao: t.descricao,
    icone: iconeDaTela(t),
  }));
  // Com as solicitações ligadas, o caminho para falar com a 41 é uma solicitação
  // nova; sem elas, a Conversa (a régua do menu: `ocultaCom`).
  const temSolicitacoes = visiveis.some((t) => t.href === "/portal/solicitacoes");
  const temConversa = visiveis.some((t) => t.href === "/portal/comunicacao");

  return (
    <PageContainer>
      <PortalCabecalho
        titulo="Ajuda"
        descricao="Como fazer cada coisa no portal."
        somenteLeitura={false}
        acao={<BotaoVerTutorial tutorial={tutorial} concluir={concluirTutorialDoPortal} />}
      />
      <CentralDeAjuda
        gerais={telas}
        setores={[]}
        passos={passos}
        tituloDasTelas="Telas do portal"
        introducao="Procure um assunto ou o nome de uma tela. Aqui está o que dá para fazer no portal, passo a passo."
        exemploDeBusca="Ex.: aprovar pagamento, senha, celular…"
        focarBusca={false}
        rodape={
          <>
          {/* Os termos do escritório explicados (11/11/2026, P31), antes do
              "Não achou": quem não entendeu uma palavra acha aqui sem precisar
              perguntar. Outras telas levam direto ao termo (`linkDoTermo`). */}
          <GlossarioDoPortal />
          {/* O `Card` (07/10/2026): era ele escrito à mão. */}
          <Card as="section" className="flex flex-wrap items-center justify-between gap-4 p-5">
            <div className="min-w-0 flex-1 basis-64">
              <p className="text-card-title font-semibold text-fg">Não achou o que procurava?</p>
              <p className="mt-0.5 text-helper text-fg-muted">
                {temSolicitacoes
                  ? "Abra uma solicitação. A equipe certa recebe na hora e responde por lá."
                  : temConversa
                    ? "Escreva para a equipe pela Conversa. Ela é avisada na hora e responde por lá."
                    : "Fale com o seu contato no escritório."}
              </p>
            </div>
            {temSolicitacoes && (
              <Button href="/portal/solicitacoes/nova" variant="secondary" size="sm">
                <Plus size={14} /> Nova solicitação
              </Button>
            )}
            {temConversa && (
              <Button href="/portal/comunicacao" variant="secondary" size="sm">
                <MessagesSquare size={14} /> Abrir a Conversa
              </Button>
            )}
          </Card>
          </>
        }
      />
    </PageContainer>
  );
}
