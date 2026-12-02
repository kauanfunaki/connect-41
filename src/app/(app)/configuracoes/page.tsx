import { PageHeader } from "@/components/ui/PageHeader";
import { SecaoDeConfiguracao } from "@/components/configuracoes/SecaoDeConfiguracao";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { KeyRound, GitBranch, Bot, Mail, ShieldCheck } from "lucide-react";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth/context";
import { menuDasConfiguracoes } from "@/lib/configuracoes/areas";
import { getSectorMaps, sectorLabel } from "@/lib/sectors";
import { ROLE_LABELS } from "@/lib/roles";
import { PageContainer } from "@/components/shared/PageContainer";
import { SectorChip } from "@/components/ui/SectorChip";
import { CapaDePerfil, ChipDestaque } from "@/components/configuracoes/CapaDePerfil";
import { FotoDoMeuPerfil } from "@/components/configuracoes/FotoDoMeuPerfil";
import { NomeDoMeuPerfil } from "@/components/configuracoes/NomeDoMeuPerfil";
import { BotaoDeTema } from "@/components/configuracoes/BotaoDeTema";
import { AlterarSenhaForm } from "@/components/configuracoes/AlterarSenhaForm";
import { aparenciaDoEscritorio } from "@/lib/aparencia/leitura";
import { AZUL_DO_CONNECT } from "@/lib/aparencia/paletas";
import { ContaGithub } from "@/components/configuracoes/ContaGithub";
import { accountLinkView } from "@/lib/github/conta";
import { atualizarMeuPerfil, alterarMinhaSenha, desvincularGithub } from "./actions";
import { TokensDeAcesso } from "@/components/configuracoes/TokensDeAcesso";
import { listarMeusTokens, listarTokensDoEscritorio } from "@/lib/tokens-pessoais/servidor";
import { origemDoComando } from "@/lib/tokens-pessoais/regras";
import { baseDomain, hostSuffix, sectorHost } from "@/lib/auth/activeSector";
import { podeNoModulo } from "@/lib/auth/modulo";
import { MODULO_TECH_INTERNO } from "@/lib/tech-interno/regras";
import { MODULO_ACADEMIA } from "@/lib/academia/regras";
import { isModuleEnabled } from "@/lib/modules";

/**
 * Os tokens de acesso (05/11/2026): quem vê o Controle interno, para a IA
 * dele registrar e atualizar itens. Sem a migration aplicada, a seção some.
 */
async function dadosDosTokens(ctx: Awaited<ReturnType<typeof getAuthContext>>) {
  if (!await podeNoModulo(ctx, MODULO_TECH_INTERNO, "ver")) return null;
  const [meus, doEscritorio, podeEscrever, h, academiaLigada] = await Promise.all([
    listarMeusTokens(ctx), listarTokensDoEscritorio(ctx), podeNoModulo(ctx, MODULO_TECH_INTERNO, "agir"), headers(),
    // O token só do ranking da Academia (10/11/2026), para o post do Slack.
    isModuleEnabled(ctx.tenantId, MODULO_ACADEMIA),
  ]);
  const host = h.get("x-forwarded-host")?.split(",")[0]?.trim() || h.get("host") || "localhost:3000";
  const proto = h.get("x-forwarded-proto")?.split(",")[0]?.trim() === "http" || host.startsWith("localhost") ? "http" : "https";
  // O endereço neutro (`app.`), e não o do setor da página (05/11/2026).
  const origem = origemDoComando(`${proto}://${host}`, sectorHost(null, baseDomain(), hostSuffix()));
  return { meus, doEscritorio, podeEscrever, academiaLigada, origem, agora: new Date().toISOString() };
}

// Configurações da conta do próprio usuário — o que antes era só um botão
// desabilitado ("Em breve") no rodapé da sidebar pra quem não é admin. Nada
// aqui gerencia o workspace: papel e setores aparecem como leitura, e mudar
// qualquer um dos dois continua sendo /admin/usuarios.
export default async function ConfiguracoesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await getAuthContext();
  if (!ctx.userId) notFound();

  const prisma = getPrisma();
  const [me, { labels: sectorLabels, colors: sectorColors }, github, params, aparencia, tokens] = await Promise.all([
    prisma.user.findFirst({
      where: { id: ctx.userId, tenantId: ctx.tenantId },
      select: { name: true, email: true, photoUrl: true, accentColor: true },
    }),
    getSectorMaps(ctx.tenantId),
    // Só quem vê GitHub (o Tech e os administradores) tem a seção.
    // Sem a migration do GitHub aplicada, a tela segue sem a seção.
    accountLinkView(ctx).catch(() => null),
    searchParams,
    // A cor do escritório, para a bolinha "Do escritório" da paleta (05/11/2026).
    aparenciaDoEscritorio(ctx.tenantId),
    dadosDosTokens(ctx).catch(() => null),
  ]);
  if (!me) notFound();

  const roleLabel = ROLE_LABELS[ctx.role as keyof typeof ROLE_LABELS] ?? ctx.role;
  // Quem configura o escritório (o `menuDasConfiguracoes` de 14/10/2026) vê
  // aqui "Sua conta", e a trilha diz "Configurações › Sua conta"; para os
  // outros, esta é a tela de configurações inteira.
  const temMenu = menuDasConfiguracoes({ role: ctx.role, setores: ctx.sectors.length, autoatendimento: false }) !== null;

  return (
    <PageContainer>
      <PageHeader
        title={temMenu ? "Sua conta" : "Configurações"}
      />

      {/* A capa do perfil (Ajustes Gerais 6A, escolha P4 · A1 do Kauan,
          02/12/2026): foto grande com a câmera, nome com o lápis, e-mail e o
          acesso em chips — antes eram as seções "Perfil" e "Acesso", com a foto
          de 64px e papel e setores em texto. O tema e a cor de destaque saíram
          da seção "Aparência" para o botão "Tema". Saíram também, para os
          lugares de cada um: Notificações (a Central), o horário e a Agenda do
          setor (a própria Agenda). Papel e setores continuam só leitura —
          quem muda é /admin/usuarios. */}
      <div className="mb-6">
        <CapaDePerfil
          avatar={<FotoDoMeuPerfil photoUrl={me.photoUrl} nome={me.name} />}
          titulo={<NomeDoMeuPerfil nome={me.name} email={me.email} salvar={atualizarMeuPerfil} />}
          linha={
            <>
              <Mail aria-hidden />
              <span className="truncate">{me.email}</span>
            </>
          }
          chips={
            <>
              <ChipDestaque icone={<ShieldCheck aria-hidden />}>{roleLabel}</ChipDestaque>
              {/* O super admin vê o escritório inteiro: um chip só, e não a lista. */}
              {ctx.role === "SUPER_ADMIN" ? (
                <SectorChip label="Todos os setores" color="var(--c41-fg-muted)" />
              ) : ctx.sectors.length > 0 ? (
                ctx.sectors.map((code) => <SectorChip key={code} label={sectorLabel(sectorLabels, code)} color={sectorColors[code] ?? "#586577"} />)
              ) : (
                <SectorChip label="Nenhum setor" color="var(--c41-fg-muted)" />
              )}
            </>
          }
          acoes={<BotaoDeTema cor={me.accentColor} corDoEscritorio={(aparencia.aparencia.noConnect ? aparencia.aparencia.corPrincipal : null) ?? AZUL_DO_CONNECT} />}
        />
      </div>

      <SecaoDeConfiguracao titulo="Segurança" descricao="Troque a sua senha de acesso ao Connect." icone={<KeyRound />}>
        <AlterarSenhaForm action={alterarMinhaSenha} />
      </SecaoDeConfiguracao>

      {github && (
        <SecaoDeConfiguracao id="github" titulo="GitHub" descricao="Sua conta do GitHub, para o painel de contribuições mostrar o seu nome ao lado do login." icone={<GitBranch />}>
          <ContaGithub view={github} retorno={typeof params.github === "string" ? params.github : undefined} desvincular={desvincularGithub} />
        </SecaoDeConfiguracao>
      )}

      {tokens && (
        <SecaoDeConfiguracao
          id="tokens"
          titulo="Tokens de acesso"
          descricao="Para a sua IA (Claude Code, Codex, Cursor) ou um script registrar e atualizar itens do Controle interno em seu nome. O token age com o seu acesso, e cada alteração fica no histórico com o seu nome."
          icone={<Bot />}
        >
          <TokensDeAcesso {...tokens} />
        </SecaoDeConfiguracao>
      )}

      {/* A seção "Workspace" saiu (MEL-944, 02/12/2026): só levava às
          configurações do escritório, que o botão do topo já abre. */}
    </PageContainer>
  );
}
