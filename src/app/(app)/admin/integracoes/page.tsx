import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { notFound, redirect } from "next/navigation";
import { Activity, Building2, FileStack, GitBranch, KeyRound, Mail, MessageSquareText, ShieldCheck, Sparkles, Video } from "lucide-react";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, isFullWrite } from "@/lib/auth/context";
import { canManageMeetings } from "@/lib/integrations/oauth";
import { getMeetingIntegrationHealth } from "@/lib/integrations/health";
import { isGoogleConfigured } from "@/lib/integrations/google";
import { isMicrosoftConfigured } from "@/lib/integrations/microsoft";
import { formatCnpj } from "@/lib/format";
import { PageContainer } from "@/components/shared/PageContainer";
import { Card } from "@/components/ui/Card";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { DisconnectButton } from "@/components/admin/DisconnectButton";
import { AiConfigForm } from "@/components/admin/AiConfigForm";
import { SmtpConfigForm } from "@/components/admin/SmtpConfigForm";
import { PainelDeCadastro } from "@/components/admin/PainelDeCadastro";
import { CatalogoDeIntegracoes, type BlocoDeIntegracao, type EstadoDaIntegracao } from "@/components/admin/CatalogoDeIntegracoes";
import { ConfiguracaoDaIntegracao, SAUDE_LABEL, SAUDE_VARIANTE } from "@/components/admin/ConfiguracaoDaIntegracao";
import { ConfigIlegivel, listarIntegracoes, type IntegracaoNaTela } from "@/lib/integracoes/data";
import { integracaoDoCatalogo } from "@/lib/integracoes/catalogo";
import { ContasOmie } from "@/components/admin/ContasOmie";
import { listarContasOmie } from "@/lib/integracoes/omie/contas";
import { empresasDoSeletor } from "@/lib/financeiro/consultas";
import { getSectorMaps } from "@/lib/sectors";
import { desconectarIntegracao } from "./actions";
import { ServicoDoSped } from "@/components/admin/ServicoDoSped";
import { ServicoDoSerpro } from "@/components/admin/ServicoDoSerpro";
import { TermoDoSerpro } from "@/components/admin/TermoDoSerpro";
import { configuracaoDoSerpro, ehSoftwareHouse, problemaDoTermo, prontidaoDoSerpro } from "@/lib/serpro/cliente";
import { validadeDoTermo } from "@/lib/serpro/termo";
import { Aviso } from "@/components/ui/Aviso";
import { Selo, tomDaVariante, type TomDoSelo } from "@/components/ui/Selo";
import { OpsCredentialForm } from "@/components/admin/OpsCredentialForm";
import { listarChavesOps } from "@/lib/ops/chaves";
import { podeNoModulo } from "@/lib/auth/modulo";
import { podeAbrirACeci } from "@/lib/ia/acessoDaCeci";
import { MODULO_OPS } from "@/lib/ops/regras";
import { GithubIntegration } from "@/components/admin/GithubIntegration";
import { GITHUB_MODULE } from "@/lib/github/types";
import { integrationView } from "@/lib/github/service";

const ERROR_LABEL: Record<string, string> = {
  "github-conexao": "Não foi possível conectar o GitHub. Confira a autorização, mantenha o mesmo escritório aberto e tente novamente.",
  "sem-permissao": "Sem permissão para conectar integrações.",
  "google-nao-configurado": "Integração com Google ainda não foi configurada pela 41 Tech (faltam credenciais no servidor).",
  "microsoft-nao-configurado": "Integração com Microsoft ainda não foi configurada pela 41 Tech (faltam credenciais no servidor).",
  "google-cancelado": "Conexão com Google cancelada.",
  "microsoft-cancelado": "Conexão com Microsoft cancelada.",
  "google-estado-invalido": "Sessão de conexão expirou. Tente novamente.",
  "microsoft-estado-invalido": "Sessão de conexão expirou. Tente novamente.",
  "google-falha-conexao": "Falha ao conectar com o Google. Tente novamente.",
  "microsoft-falha-conexao": "Falha ao conectar com a Microsoft. Tente novamente.",
  "tokens-sem-chave": "A conexão está indisponível: falta no servidor a chave que protege os acessos do Google e da Microsoft. Avise a 41 Tech.",
};

type Filtro = "todas" | "ligadas" | "problema";

/** O ícone de cada integração no catálogo. */
const ICONE_DO_CODIGO: Record<string, React.ReactNode> = {
  sped: <FileStack />,
  serpro_integra_contador: <ShieldCheck />,
};

/** O cartão "WhatsApp" que abre a tela própria, e não o painel ao lado (02/12/2026, FUN-966). */
const TELA_PROPRIA: Record<string, string> = { whatsapp: "/admin/whatsapp", api: "/admin/integracoes/api" };

/** A situação de uma integração do catálogo, no selo e no filtro. */
function situacaoDoCatalogo(i: IntegracaoNaTela): { selo: { tom: TomDoSelo; rotulo: string }; estado: EstadoDaIntegracao } {
  if (!i.conectada) return { selo: { tom: "neutro", rotulo: "Não conectada" }, estado: "desligada" };
  if (i.erroDaConfig) return { selo: { tom: "perigo", rotulo: "Chave errada" }, estado: "problema" };
  if (i.faltando.length > 0) return { selo: { tom: "atencao", rotulo: "Falta configurar" }, estado: "problema" };
  const estado: EstadoDaIntegracao =
    i.saude === "com_erro" || i.saude === "parada" ? "problema" : i.saude === "desligada" ? "desligada" : "ligada";
  return { selo: { tom: tomDaVariante(SAUDE_VARIANTE[i.saude]), rotulo: SAUDE_LABEL[i.saude] }, estado };
}

/**
 * Integrações como catálogo (escolha 6A dos Ajustes de 15/10, 20/10/2026).
 *
 * Todas em blocos iguais, cada uma **uma vez**: o Serpro (o formulário e
 * o teste) era duas seções; o Omie por empresa, as reuniões e a chave de
 * IA viram blocos como os outros. O filtro do topo separa as ligadas e as com
 * problema; "Configurar" abre o painel ao lado (2B), no endereço
 * (`?integracao=<chave>`). O setor aparece pelo nome. O e-mail de envio (SMTP)
 * é um bloco daqui desde 02/12/2026 (MEL-944); antes ficava na tela Empresa.
 *
 * Quem não administra o escritório (o coordenador) vê só as reuniões, que são
 * da conta pessoal de cada um.
 *
 * 02/12/2026 (MEL-945 e MIG-967): o Chatwoot saiu da tela e depois do código
 * inteiro, e o SIMA saiu do catálogo. SPED Generator,
 * Orquestrador e GitHub são serviços da 41, não do cliente: só o Super Admin
 * os vê aqui. Quem pode usá-los não mudou — só a vitrine.
 *
 * 02/12/2026 (FUN-966): os quatro números de WhatsApp viraram um cartão
 * "WhatsApp", que abre a tela própria (`/admin/whatsapp`).
 */
export default async function IntegracoesPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; connected?: string; integracao?: string; ver?: string }>;
}) {
  const { error, connected, integracao: aberta, ver } = await searchParams;
  const ctx = await getAuthContext();
  if (!canManageMeetings(ctx)) notFound();
  // O endereço antigo do painel de um número de WhatsApp leva à tela própria.
  if (aberta && integracaoDoCatalogo(aberta)?.agrupadaEm === "whatsapp" && isFullWrite(ctx.role)) redirect("/admin/whatsapp");
  const agora = new Date();

  const prisma = getPrisma();
  // Sem os tokens: a tela só precisa saber se há conta e qual e-mail (MEL-1107).
  const accounts = await prisma.oAuthAccount.findMany({ where: { tenantId: ctx.tenantId, userId: ctx.userId }, select: { provider: true, accountEmail: true } });
  const google = accounts.find((a) => a.provider === "GOOGLE");
  const microsoft = accounts.find((a) => a.provider === "MICROSOFT");

  // "Conectado" era otimista: bastava a linha existir. Uma conta com o token
  // vencido e renovação recusada aparecia verde e só falhava na hora de criar
  // a reunião — que é justamente o que este aviso evita.
  const [googleHealth, microsoftHealth] = await Promise.all([
    getMeetingIntegrationHealth(ctx.tenantId, ctx.userId, "GOOGLE"),
    getMeetingIntegrationHealth(ctx.tenantId, ctx.userId, "MICROSOFT"),
  ]);

  // Credencial de sistema de terceiro e a chave da IA são configuração do
  // escritório inteiro — só quem o administra vê e mexe.
  const podeConfigurar = isFullWrite(ctx.role);
  // SPED Generator, Orquestrador e GitHub são serviços da 41 (02/12/2026,
  // MEL-945): na tela, só para o Super Admin. As permissões de uso seguem as
  // de antes (podeGerirOps, podeGerirGithub); muda só quem vê o bloco.
  const ehSuperAdmin = ctx.role === "SUPER_ADMIN";
  const podeGerirOps = podeConfigurar && await podeNoModulo(ctx, MODULO_OPS, "gerir");
  const verOps = ehSuperAdmin && podeGerirOps;
  // O GitHub é do Tech: quem gere o módulo (o coordenador, além do admin)
  // configura tudo, inclusive as credenciais do OAuth App (04/11/2026).
  const podeGerirGithub = await podeNoModulo(ctx, GITHUB_MODULE, "gerir");
  const verGithub = ehSuperAdmin && podeGerirGithub;
  // O atalho "Abrir a Ceci" do bloco da chave de IA (08/12/2026, tema 18B): só
  // para quem abre a tela — o módulo "Ceci" do setor, ou o Administrador e o
  // Super Admin mesmo sem ele (provisório; ver `abreACeciSemOModulo`).
  const abreACeci = podeConfigurar && (await podeAbrirACeci(ctx));
  const github = verGithub ? await integrationView(ctx.tenantId).catch(() => null) : null;
  const [integracoes, contasOmie, empresasParaOmie, serpro, aiConfig, { labels: nomesDosSetores }, credencialOps, smtpConfig] = podeConfigurar
    ? await Promise.all([
        listarIntegracoes(ctx.tenantId!, agora),
        listarContasOmie(ctx.tenantId!, agora),
        empresasDoSeletor(ctx.tenantId!),
        // A configuração que não abre com a chave atual (MEL-1157) já aparece como
        // erro no bloco do catálogo; aqui a seção do Serpro fica sem os detalhes.
        configuracaoDoSerpro(ctx.tenantId!).catch((err) => {
          if (err instanceof ConfigIlegivel) return null;
          throw err;
        }),
        prisma.tenantAiConfig.findUnique({ where: { tenantId: ctx.tenantId } }),
        getSectorMaps(ctx.tenantId),
        verOps ? prisma.opsApiCredential.findUnique({ where: { tenantId: ctx.tenantId }, select: { tokenHash: true, version: true } }) : Promise.resolve(null),
        prisma.tenantSmtpConfig.findUnique({
          where: { tenantId: ctx.tenantId },
          select: { host: true, port: true, secure: true, username: true, fromName: true, fromEmail: true },
        }),
      ])
    : [[], [], [], null, null, { labels: {} as Record<string, string> }, null, null];
  const chavesOps = verOps ? await listarChavesOps(ctx.tenantId!) : [];
  const temChaveOps = Boolean(credencialOps?.tokenHash) || chavesOps.some(c => c.hasToken);
  const prontidaoSerpro = serpro ? prontidaoDoSerpro(serpro) : null;
  const doCodigo = new Map(integracoes.map((i) => [i.code, i]));
  const setorDe = (i: IntegracaoNaTela) => (i.sectorCode ? (nomesDosSetores[i.sectorCode] ?? i.sectorCode) : null);

  // ─── Os blocos ───────────────────────────────────────────────────────────
  const blocos: BlocoDeIntegracao[] = [];
  if (podeConfigurar) {
    // As do catálogo, uma por código. O Omie tem bloco próprio (a conta é por
    // empresa); o Serpro ganha a prontidão na situação.
    for (const i of integracoes) {
      if (i.code === "omie" || i.code === "github") continue;
      if (i.code === "sped" && !ehSuperAdmin) continue;
      // Os quatro números de WhatsApp viram um cartão só, logo abaixo.
      if (integracaoDoCatalogo(i.code)?.agrupadaEm) continue;
      let { selo, estado } = situacaoDoCatalogo(i);
      let detalhe: string | null = i.lastError ? `Último erro: ${i.lastError}` : setorDe(i) ? `Setor ${setorDe(i)}` : null;
      if (i.code === "serpro_integra_contador" && i.conectada && prontidaoSerpro && !prontidaoSerpro.pronta && estado !== "problema") {
        selo = { tom: "atencao", rotulo: "Com pendência" };
        estado = "problema";
        detalhe = prontidaoSerpro.motivo;
      }
      blocos.push({
        chave: i.code,
        nome: i.label,
        icone: ICONE_DO_CODIGO[i.code] ?? <ShieldCheck />,
        descricao: i.description,
        selo,
        estado,
        detalhe,
      });
    }

    // O WhatsApp (02/12/2026, FUN-966): os quatro códigos — escritório e
    // Recrutamento, na Meta ou na Evolution — num cartão que abre /admin/whatsapp.
    const doWhatsapp = integracoes.filter((i) => integracaoDoCatalogo(i.code)?.agrupadaEm === "whatsapp" && i.conectada);
    const whatsappComProblema = doWhatsapp.filter((i) => situacaoDoCatalogo(i).estado === "problema").length;
    blocos.push({
      chave: "whatsapp",
      nome: "WhatsApp",
      icone: <MessageSquareText />,
      descricao: "Os números do escritório e do Recrutamento, com o custo por mensagem.",
      selo:
        doWhatsapp.length === 0
          ? { tom: "neutro", rotulo: "Nenhum número" }
          : whatsappComProblema > 0
            ? { tom: "perigo", rotulo: whatsappComProblema === 1 ? "1 com problema" : `${whatsappComProblema} com problema` }
            : { tom: "marca", rotulo: doWhatsapp.length === 1 ? "1 número" : `${doWhatsapp.length} números` },
      estado: doWhatsapp.length === 0 ? "desligada" : whatsappComProblema > 0 ? "problema" : doWhatsapp.some((i) => i.enabled) ? "ligada" : "desligada",
    });

    const comErro = contasOmie.filter((c) => c.saude === "com_erro").length;
    blocos.push({
      chave: "omie",
      nome: "Omie por empresa",
      icone: <Building2 />,
      descricao: "Contas e notas das empresas do BPO que usam o Omie — uma conta para cada empresa.",
      selo:
        contasOmie.length === 0
          ? { tom: "neutro", rotulo: "Nenhuma empresa" }
          : comErro > 0
            ? { tom: "perigo", rotulo: comErro === 1 ? "1 com erro" : `${comErro} com erro` }
            : { tom: "marca", rotulo: contasOmie.length === 1 ? "1 empresa" : `${contasOmie.length} empresas` },
      estado: contasOmie.length === 0 ? "desligada" : comErro > 0 ? "problema" : "ligada",
    });

    blocos.push({
      chave: "ia",
      nome: "Chave de IA",
      icone: <Sparkles />,
      // Só a chave mora aqui (08/12/2026, tema 18B): os agentes, as respostas,
      // as chamadas e quem usa estão na tela Ceci da Tech.
      descricao: "O provedor e a chave usados por todos os agentes de IA do Connect. Os agentes e o gasto ficam na Ceci.",
      selo: aiConfig ? { tom: "sucesso", rotulo: aiConfig.provider === "OPENAI" ? "OpenAI" : "Anthropic" } : { tom: "neutro", rotulo: "Sem chave" },
      estado: aiConfig ? "ligada" : "desligada",
      detalhe: aiConfig ? `Modelo ${aiConfig.model}` : "Sem chave, a IA fica desligada.",
    });

    // O e-mail de envio (02/12/2026, MEL-944): a conta que manda documentos aos
    // clientes, com prova de recebimento. Veio da tela Empresa, com o mesmo formulário.
    blocos.push({
      chave: "smtp",
      nome: "E-mail de envio (SMTP)",
      icone: <Mail />,
      descricao: "A conta que manda documentos aos clientes, com prova de recebimento.",
      selo: smtpConfig ? { tom: "sucesso", rotulo: "Configurado" } : { tom: "neutro", rotulo: "Não configurado" },
      estado: smtpConfig ? "ligada" : "desligada",
      detalhe: smtpConfig ? smtpConfig.fromEmail : "Sem ele, o Connect não envia e-mail.",
    });

    // A API do Connect (07/12/2026, FUN-1161): as chaves do escritório para as
    // integrações do cliente — n8n, Power BI, ERP. Abre a tela própria.
    const chavesDeApi = await prisma.apiKey
      .count({ where: { tenantId: ctx.tenantId, revokedAt: null, OR: [{ expiresAt: null }, { expiresAt: { gt: agora } }] } })
      .catch(() => 0);
    blocos.push({
      chave: "api",
      nome: "API do Connect",
      icone: <KeyRound />,
      descricao: "Chaves para o n8n, o Power BI ou o ERP lerem os dados do escritório.",
      selo: chavesDeApi > 0 ? { tom: "sucesso", rotulo: chavesDeApi === 1 ? "1 chave" : `${chavesDeApi} chaves` } : { tom: "neutro", rotulo: "Sem chave" },
      estado: chavesDeApi > 0 ? "ligada" : "desligada",
    });

    if (verOps) blocos.push({
      chave: "ops_center",
      nome: "Orquestrador",
      icone: <Activity />,
      descricao: "Uma chave compartilhada pelo escritório para todas as automações do Orquestrador.",
      selo: temChaveOps ? { tom: "sucesso", rotulo: "Chave configurada" } : { tom: "neutro", rotulo: "Sem chave" },
      estado: temChaveOps ? "ligada" : "desligada",
      detalhe: "Os bots continuam identificados pelo próprio slug.",
    });
  }
  if (verGithub) blocos.push({
    chave: "github", nome: "GitHub", icone: <GitBranch />,
    descricao: "Conta e repositórios monitorados pelo módulo de contribuições do Tech.",
    selo: github?.error || github?.status === "needs_reconnect" ? { tom: "atencao", rotulo: "Com pendência" }
      : github?.connected ? { tom: "sucesso", rotulo: github.enabled ? "Sincronizando" : "Conectada" } : { tom: "neutro", rotulo: "Não conectada" },
    estado: github?.error || github?.status === "needs_reconnect" ? "problema" : github?.connected ? "ligada" : "desligada",
    detalhe: github?.login ? `Conta ${github.login} · exclusivo do Tech` : "Exclusivo do Tech",
  });

  // As reuniões são da conta de cada um: o bloco vale para quem olha.
  const expirada = (Boolean(google) && googleHealth === "NEEDS_RECONNECT") || (Boolean(microsoft) && microsoftHealth === "NEEDS_RECONNECT");
  const contasConectadas = [google && "Google", microsoft && "Microsoft"].filter(Boolean) as string[];
  blocos.push({
    chave: "reunioes",
    nome: "Reuniões (Google e Microsoft)",
    icone: <Video />,
    descricao: "Sua conta pessoal, para agendar reuniões direto das atividades do Quadro de tarefas.",
    selo: expirada
      ? { tom: "perigo", rotulo: "Conexão expirada" }
      : contasConectadas.length > 0
        ? { tom: "sucesso", rotulo: "Conectada" }
        : { tom: "neutro", rotulo: "Não conectada" },
    estado: expirada ? "problema" : contasConectadas.length > 0 ? "ligada" : "desligada",
    detalhe: contasConectadas.length > 0 ? contasConectadas.join(" e ") : null,
  });

  const filtro: Filtro = ver === "ligadas" || ver === "problema" ? ver : "todas";
  const visiveis = blocos.filter((b) => filtro === "todas" || (filtro === "ligadas" ? b.estado === "ligada" : b.estado === "problema"));
  const comFiltro = (base: string) => (filtro === "todas" ? base : `${base}${base.includes("?") ? "&" : "?"}ver=${filtro}`);
  const aqui = comFiltro("/admin/integracoes");
  const bloco = blocos.find((b) => b.chave === aberta);
  const urlPublica = process.env.APP_PUBLIC_URL ?? null;

  return (
    <PageContainer>
      <PageHeader title="Integrações" />

      {/* O retorno do Google/Microsoft cai aqui: o aviso vem logo abaixo do
          título, e não no meio da tela, onde ficava fora da vista. */}
      {error && <Aviso className="mb-4">{ERROR_LABEL[error] ?? "Erro ao conectar integração."}</Aviso>}
      {connected && (
        <Aviso tom="sucesso" className="mb-4">
          Conta {connected === "github" ? "GitHub" : connected === "google" ? "Google" : "Microsoft"} conectada com sucesso.
        </Aviso>
      )}

      {blocos.length > 1 && (
        <SegmentedControl
          label="Quais integrações"
          active={filtro}
          className="mb-4"
          items={[
            { key: "todas", label: "Todas", href: "/admin/integracoes", contagem: blocos.length },
            { key: "ligadas", label: "Ligadas", href: "/admin/integracoes?ver=ligadas", contagem: blocos.filter((b) => b.estado === "ligada").length },
            { key: "problema", label: "Com problema", href: "/admin/integracoes?ver=problema", contagem: blocos.filter((b) => b.estado === "problema").length },
          ]}
        />
      )}

      {visiveis.length === 0 ? (
        <Card className="p-6 text-center text-fs-3 text-fg-muted">
          {filtro === "problema" ? "Nenhuma integração com problema." : "Nenhuma integração ligada ainda."}
        </Card>
      ) : (
        <CatalogoDeIntegracoes blocos={visiveis} hrefDe={(chave) => TELA_PROPRIA[chave] ?? comFiltro(`/admin/integracoes?integracao=${chave}`)} />
      )}

      {bloco && (
        // Em janela, no centro (Notion 07/12, ponto 36): era o painel à direita,
        // e o Omie e o GitHub, com tabela, não cabiam nele.
        <PainelDeCadastro titulo={bloco.nome} voltarPara={aqui} largo={bloco.chave === "omie" || bloco.chave === "github"} janela>
          {bloco.chave === "reunioes" ? (
            <ContasDeReuniao
              google={{ conectada: Boolean(google), expirada: Boolean(google) && googleHealth === "NEEDS_RECONNECT", email: google?.accountEmail ?? null }}
              microsoft={{
                conectada: Boolean(microsoft),
                expirada: Boolean(microsoft) && microsoftHealth === "NEEDS_RECONNECT",
                email: microsoft?.accountEmail ?? null,
              }}
            />
          ) : bloco.chave === "ia" ? (
            <div className="flex flex-col gap-3">
              {abreACeci && (
                <Aviso tom="neutro" className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <p className="min-w-0 flex-1 text-fg-secondary">Os agentes, as respostas, as chamadas e o gasto ficam na Ceci.</p>
                  <Button href="/ceci?aba=agentes" variant="secondary" size="sm">
                    Abrir a Ceci
                  </Button>
                </Aviso>
              )}
              <AiConfigForm
                hasConfig={Boolean(aiConfig)}
                defaultValues={aiConfig ? { provider: aiConfig.provider, model: aiConfig.model } : undefined}
              />
            </div>
          ) : bloco.chave === "smtp" ? (
            <SmtpConfigForm hasConfig={Boolean(smtpConfig)} defaultValues={smtpConfig ?? undefined} />
          ) : bloco.chave === "omie" ? (
            <ContasOmie contas={contasOmie} empresas={empresasParaOmie} podeDesfazerVirada={ctx.role === "SUPER_ADMIN"} />
          ) : bloco.chave === "github" ? (
            <GithubIntegration />
          ) : bloco.chave === "ops_center" ? (
            <OpsCredentialForm hasToken={Boolean(credencialOps?.tokenHash)} version={credencialOps?.version ?? 0} keys={chavesOps} />
          ) : doCodigo.get(bloco.chave) ? (
            <div className="flex flex-col gap-5">
              {/* O Serpro: o certificado lido e o teste, antes do formulário. */}
              {bloco.chave === "serpro_integra_contador" && serpro && (
                <ServicoDoSerpro
                  certificado={
                    serpro.certificado?.ok
                      ? {
                          titular: serpro.certificado.titular,
                          cnpj: serpro.certificado.cnpj ? formatCnpj(serpro.certificado.cnpj) : null,
                          validoAte: serpro.certificado.validoAte,
                        }
                      : null
                  }
                  motivo={prontidaoSerpro && !prontidaoSerpro.pronta ? prontidaoSerpro.motivo : null}
                  demonstracao={serpro.ambiente === "demonstracao"}
                />
              )}
              {/* O termo de autorização: só quando o certificado é de outro CNPJ (software house, 27/10/2026). */}
              {bloco.chave === "serpro_integra_contador" && serpro && serpro.escritorio && serpro.certificado?.ok && serpro.certificado.cnpj && ehSoftwareHouse(serpro) && (
                <TermoDoSerpro
                  contratante={{ nome: serpro.certificado.titular ?? formatCnpj(serpro.certificado.cnpj), cnpj: formatCnpj(serpro.certificado.cnpj) }}
                  autor={{ nome: serpro.escritorio.nome, cnpj: formatCnpj(serpro.escritorio.cnpj) }}
                  termo={
                    serpro.termo
                      ? {
                          assinadoEm: serpro.termo.assinadoEm,
                          vigencia: serpro.termo.vigencia,
                          certificadoTitular: serpro.termo.certificadoTitular,
                          certificadoValidoAte: serpro.termo.certificadoValidoAte,
                          validoAte: validadeDoTermo(serpro.termo),
                          aceitoEm: serpro.termo.aceitoEm?.toISOString() ?? null,
                          erro: serpro.termo.erro,
                        }
                      : null
                  }
                  problema={problemaDoTermo(serpro)}
                />
              )}
              {/* O motor SPED: o que está guardado (nunca o valor) e o teste do /saude. */}
              {bloco.chave === "sped" && (
                <ServicoDoSped
                  leitura={doCodigo.get("sped")!.segredosGuardados.includes("serviceToken")}
                  escrita={doCodigo.get("sped")!.segredosGuardados.includes("serviceTokenEscrita")}
                />
              )}
              <ConfiguracaoDaIntegracao integracao={doCodigo.get(bloco.chave)!} urlPublica={urlPublica} setor={setorDe(doCodigo.get(bloco.chave)!)} />
            </div>
          ) : null}
        </PainelDeCadastro>
      )}
    </PageContainer>
  );
}

/** As contas de reunião de quem olha, no painel do bloco "Reuniões". */
function ContasDeReuniao({
  google,
  microsoft,
}: {
  google: { conectada: boolean; expirada: boolean; email: string | null };
  microsoft: { conectada: boolean; expirada: boolean; email: string | null };
}) {
  const linhas = [
    {
      nome: "Google Calendar / Meet",
      provedor: "GOOGLE" as const,
      conta: google,
      configurado: isGoogleConfigured(),
      indisponivel: "o Google ainda não foi configurado no servidor do Connect; fale com o suporte",
      conectar: "/api/integrations/google/connect",
    },
    {
      nome: "Microsoft Teams / Outlook",
      provedor: "MICROSOFT" as const,
      conta: microsoft,
      configurado: isMicrosoftConfigured(),
      indisponivel: "a Microsoft ainda não foi configurada no servidor do Connect; fale com o suporte",
      conectar: "/api/integrations/microsoft/connect",
    },
  ];
  return (
    <div className="flex flex-col gap-3">
      {linhas.map((l) => (
        <Card key={l.provedor} className={`flex items-center justify-between gap-4 p-4 ${!l.configurado ? "opacity-60" : ""}`}>
          <div className="min-w-0">
            <p className="text-fs-3 font-medium text-fg">{l.nome}</p>
            <SituacaoDaConta
              configurado={l.configurado}
              indisponivel={l.indisponivel}
              conectada={l.conta.conectada}
              expirada={l.conta.expirada}
              email={l.conta.email}
            />
          </div>
          {l.configurado &&
            (l.conta.conectada ? (
              <DisconnectButton action={desconectarIntegracao.bind(null, l.provedor)} />
            ) : (
              // `nativo`: a rota de API redireciona para o provedor, e o <Link>
              // do Button com href tentaria navegar pelo roteador.
              <Button href={l.conectar} nativo className="flex-shrink-0">
                Conectar
              </Button>
            ))}
        </Card>
      ))}
    </div>
  );
}

/**
 * A situação da conta de reunião no `Selo` (15/10/2026): era texto colorido
 * com ícone — "Conectado como…" em verde e "Conexão expirada" em vermelho. O
 * e-mail e o que fazer vão ao lado, em cinza.
 */
function SituacaoDaConta({
  configurado,
  indisponivel,
  conectada,
  expirada,
  email,
}: {
  configurado: boolean;
  /** Por que não dá para conectar, sem o nome das variáveis do servidor
   *  (15/10/2026): quem lê aqui não as configura. */
  indisponivel: string;
  conectada: boolean;
  expirada: boolean;
  email: string | null;
}) {
  const [selo, texto] = !configurado
    ? [
        <Selo key="s" tom="neutro">Indisponível</Selo>,
        `${indisponivel}${conectada ? ". Uma conexão salva existe, mas não pode ser usada até isso ser configurado." : ""}`,
      ]
    : expirada
      ? [<Selo key="s" tom="perigo">Conexão expirada</Selo>, `${email ? `${email} — ` : ""}reconecte para voltar a agendar`]
      : conectada
        ? [<Selo key="s" tom="sucesso">Conectado</Selo>, email ? `como ${email}` : null]
        : [<Selo key="s" tom="neutro">Não conectado</Selo>, null];
  return (
    <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-fs-2 text-fg-muted">
      {selo}
      {texto && <span className="min-w-0 break-words">{texto}</span>}
    </p>
  );
}
