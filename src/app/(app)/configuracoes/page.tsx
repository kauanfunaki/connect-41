import { PageHeader } from "@/components/ui/PageHeader";
import { BlocosDeConfiguracao, SecaoDeConfiguracao } from "@/components/configuracoes/SecaoDeConfiguracao";
import { notFound } from "next/navigation";
import { Mail, ShieldCheck } from "lucide-react";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth/context";
import { menuDasConfiguracoes } from "@/lib/configuracoes/areas";
import { getSectorMaps, sectorLabel } from "@/lib/sectors";
import { ROLE_LABELS } from "@/lib/roles";
import { PageContainer } from "@/components/shared/PageContainer";
import { SectorChip } from "@/components/ui/SectorChip";
import { SetoresDaPessoa } from "@/components/ui/SetoresDaPessoa";
import { CapaDePerfil, ChipDestaque } from "@/components/configuracoes/CapaDePerfil";
import { FotoDoMeuPerfil } from "@/components/configuracoes/FotoDoMeuPerfil";
import { NomeDoMeuPerfil } from "@/components/configuracoes/NomeDoMeuPerfil";
import { BotaoDeTema } from "@/components/configuracoes/BotaoDeTema";
import { AlterarSenhaForm } from "@/components/configuracoes/AlterarSenhaForm";
import { aparenciaDoEscritorio } from "@/lib/aparencia/leitura";
import { AZUL_DO_CONNECT } from "@/lib/aparencia/paletas";
import { ContaGithub } from "@/components/configuracoes/ContaGithub";
import { accountLinkView } from "@/lib/github/conta";
import { SeuAniversario } from "@/components/configuracoes/SeuAniversario";
import { aniversarioPorExtenso, mesDiaDoNascimento } from "@/lib/home/ocasioes";
import { datasDaPessoa } from "@/lib/home/entradaDoDia";
import { mesEAnoPorExtenso } from "@/lib/perfil/cartao";
import { lerCartaoDePerfil, lerMinhasOpcoesDoPerfil } from "@/lib/perfil/cartaoServidor";
import { OQueOsColegasVeem } from "@/components/configuracoes/OQueOsColegasVeem";
import { salvarOQueOsColegasVeem } from "./perfil-actions";
import { atualizarMeuPerfil, alterarMinhaSenha, desvincularGithub, salvarMeuAniversario } from "./actions";

// Configurações da conta do próprio usuário — o que antes era só um botão
// desabilitado ("Em breve") no rodapé da sidebar pra quem não é admin. Nada
// aqui gerencia o workspace: papel e setores aparecem como leitura, e mudar
// qualquer um dos dois continua sendo /admin/usuarios.
export default async function ConfiguracoesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const ctx = await getAuthContext();
  if (!ctx.userId) notFound();

  const prisma = getPrisma();
  const [me, { labels: sectorLabels, colors: sectorColors }, github, params, aparencia] = await Promise.all([
    prisma.user.findFirst({
      where: { id: ctx.userId, tenantId: ctx.tenantId },
      select: {
        name: true,
        email: true,
        photoUrl: true,
        accentColor: true,
        // O aniversário (FUN-1066): o daqui e, sem ele, o da ficha ligada à conta.
        birthdayMonthDay: true,
        // A entrada e o cargo da ficha, só para a própria pessoa ver o que o
        // cartão de perfil mostraria (FUN-1193).
        linkedPerson: {
          select: {
            tenantId: true,
            birthDate: true,
            isInternal: true,
            admissionDate: true,
            dismissalDate: true,
            employmentStatus: true,
            cargo: { select: { name: true } },
          },
        },
      },
    }),
    getSectorMaps(ctx.tenantId),
    // Só quem vê GitHub (o Tech e os administradores) tem a seção.
    // Sem a migration do GitHub aplicada, a tela segue sem a seção.
    accountLinkView(ctx).catch(() => null),
    searchParams,
    // A cor do escritório, para a bolinha "Do escritório" da paleta (05/11/2026).
    aparenciaDoEscritorio(ctx.tenantId),
  ]);
  if (!me) notFound();

  // O cartão de perfil (FUN-1193): as opções, o que cada uma mostraria e o
  // cartão de hoje para a prévia. Sem a migration, a prévia some e tudo fica
  // desligado — a tela não cai.
  const [opcoesDoPerfil, cartaoDeHoje] = await Promise.all([
    lerMinhasOpcoesDoPerfil(ctx),
    lerCartaoDePerfil(ctx, ctx.userId).catch((err: unknown) => {
      console.error("[configuracoes] prévia do cartão de perfil", err);
      return null;
    }),
  ]);
  const ficha = me.linkedPerson && me.linkedPerson.tenantId === ctx.tenantId ? me.linkedPerson : null;
  const datas = datasDaPessoa({ birthdayMonthDay: me.birthdayMonthDay, linkedPerson: ficha });
  const valoresDoPerfil = {
    aniversario: datas.aniversario ? aniversarioPorExtenso(datas.aniversario) : null,
    desde: datas.admissao ? mesEAnoPorExtenso(datas.admissao) : null,
    cargo: ficha?.cargo?.name?.trim() || null,
  };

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
              {/* Quem vê o escritório inteiro (Super Admin, Administrador e
                  Diretoria): um chip só, e não a lista (melhoria-974 — era só o
                  Super Admin). */}
              <SetoresDaPessoa
                role={ctx.role}
                setores={ctx.sectors.map((code) => ({ code, label: sectorLabel(sectorLabels, code), color: sectorColors[code] ?? "#586577" }))}
                vazio={<SectorChip label="Nenhum setor" color="var(--c41-fg-muted)" />}
                semCaixa
              />
            </>
          }
          acoes={<BotaoDeTema cor={me.accentColor} corDoEscritorio={(aparencia.aparencia.noConnect ? aparencia.aparencia.corPrincipal : null) ?? AZUL_DO_CONNECT} />}
        />
      </div>

      {/* Um cartão por bloco, com a explicação no "?" do título (02/12/2026,
          melhoria-974, decisão 55) — o desenho das outras configurações. */}
      <BlocosDeConfiguracao>
        <SecaoDeConfiguracao titulo="Segurança" descricao="Troque a sua senha de acesso ao Connect.">
          <AlterarSenhaForm action={alterarMinhaSenha} />
        </SecaoDeConfiguracao>

        <SecaoDeConfiguracao id="aniversario" titulo="Aniversário" descricao="Para a abertura do dia lembrar o seu aniversário. Só dia e mês. Os colegas só veem se você ligar em “O que os colegas veem”.">
          <SeuAniversario aniversario={me.birthdayMonthDay} daFicha={mesDiaDoNascimento(ficha?.birthDate)} action={salvarMeuAniversario} />
        </SecaoDeConfiguracao>

        {/* O cartão de perfil (08/12/2026, FUN-1193): o que os colegas veem
            ao clicar no seu nome ou na sua foto. Tudo nasce desligado, e só
            você liga. */}
        <SecaoDeConfiguracao
          id="o-que-os-colegas-veem"
          titulo="O que os colegas veem"
          descricao="Ao clicar no seu nome ou na sua foto, os colegas do escritório veem um cartão com a sua foto, o seu nome, os seus setores e as suas conquistas mais raras da Academia (se você aparece no ranking). O resto só aparece se você ligar aqui."
        >
          <OQueOsColegasVeem opcoes={opcoesDoPerfil} valores={valoresDoPerfil} cartao={cartaoDeHoje} action={salvarOQueOsColegasVeem} />
        </SecaoDeConfiguracao>

        {github && (
          <SecaoDeConfiguracao id="github" titulo="GitHub" descricao="Sua conta do GitHub, para o painel de contribuições mostrar o seu nome ao lado do login.">
            <ContaGithub view={github} retorno={typeof params.github === "string" ? params.github : undefined} desvincular={desvincularGithub} />
          </SecaoDeConfiguracao>
        )}
      </BlocosDeConfiguracao>

      {/* Os tokens de acesso saíram (MEL-957, 02/12/2026, escolha P4 · D2):
          ficam no "Configurar" › "Conectar IA" do Controle interno (MEL-1050, 04/12/2026). */}

      {/* A seção "Workspace" saiu (MEL-944, 02/12/2026): só levava às
          configurações do escritório, que o botão do topo já abre. */}
    </PageContainer>
  );
}
