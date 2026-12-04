import { notFound } from "next/navigation";
import { PageContainer } from "@/components/shared/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { ConfiguracoesDoAtendimento, type AbaDoAtendimento } from "@/components/atendimento/ConfiguracoesDoAtendimento";
import { AbasDeLink, type AbaDeLink } from "@/components/ui/AbasDeLink";
import { CalendarClock, CircleCheckBig, FileText, MessagesSquare, Settings2, Users } from "lucide-react";
import { contextoDaTela } from "@/lib/atendimento/contexto";
import { podeConfigurar } from "@/lib/atendimento/acesso";
import { desfechosDoEscritorio, lerConfiguracao, setoresQueAtendem } from "@/lib/atendimento/dados";
import { conexoesDoEscritorio } from "@/lib/atendimento/transporte";
import { integracaoDoCatalogo } from "@/lib/integracoes/catalogo";
import { saudeDosNumerosDoEscritorio } from "@/lib/whatsapp/custos-dados";
import { situacaoDoNumero } from "@/components/admin/whatsapp/pecas";
import { getPrisma } from "@/lib/prisma";
import { getSectorMaps, sectorLabel } from "@/lib/sectors";
import { diasDoHorario, lerQuemVeTudo } from "@/lib/atendimento/regras";

export const dynamic = "force-dynamic";

const ABAS: AbaDoAtendimento[] = ["geral", "horario", "equipe", "desfechos", "mensagens", "modelos"];

// As configurações em abas por endereço (Ajustes Gerais 6F, escolha P5 · B:A
// do Kauan, 02/12/2026), no padrão das telas de IA e Portal: ?aba=.
export default async function ConfiguracoesDoAtendimentoPage({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const { aba: abaPedida } = await searchParams;
  const aba: AbaDoAtendimento = ABAS.includes(abaPedida as AbaDoAtendimento) ? (abaPedida as AbaDoAtendimento) : "geral";
  const c = await contextoDaTela();
  if (!c || !podeConfigurar(c.ctx, c.cfg)) notFound();
  const tenantId = c.ctx.tenantId;
  const [config, maps, conexoes, saudes, desfechos, mensagens, modelos, pessoas] = await Promise.all([
    lerConfiguracao(tenantId),
    getSectorMaps(tenantId),
    conexoesDoEscritorio(tenantId),
    // A situação do número, como na tela de WhatsApp (bug-1025): consulta o
    // provedor na hora, então só na aba Geral, que é a que mostra o número.
    aba === "geral" ? saudeDosNumerosDoEscritorio(tenantId, new Date()) : Promise.resolve(new Map()),
    desfechosDoEscritorio(tenantId, true),
    getPrisma().atendimentoMensagemPadrao.findMany({ where: { tenantId }, orderBy: [{ titulo: "asc" }] }),
    getPrisma().atendimentoModelo.findMany({ where: { tenantId }, orderBy: [{ rotulo: "asc" }] }),
    getPrisma().user.findMany({ where: { tenantId, active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const ativos = maps.options.map((o) => o.value);
  const marcados = setoresQueAtendem(config.setores, ativos, c.cfg.triagem);
  const href = (a: AbaDoAtendimento) => (a === "geral" ? "/atendimento/configuracoes" : `/atendimento/configuracoes?aba=${a}`);
  const abas: AbaDeLink[] = [
    { chave: "geral", rotulo: "Geral", href: href("geral"), icone: <Settings2 size={14} /> },
    { chave: "horario", rotulo: "Horário", href: href("horario"), icone: <CalendarClock size={14} /> },
    { chave: "equipe", rotulo: "Equipe", href: href("equipe"), icone: <Users size={14} /> },
    { chave: "desfechos", rotulo: "Desfechos", href: href("desfechos"), icone: <CircleCheckBig size={14} /> },
    { chave: "mensagens", rotulo: "Mensagens padrão", href: href("mensagens"), icone: <MessagesSquare size={14} /> },
    { chave: "modelos", rotulo: "Modelos da Meta", href: href("modelos"), icone: <FileText size={14} /> },
  ];

  return (
    <PageContainer>
      <PageHeader
        title="Configurações do Atendimento"
        action={
          <Button href="/atendimento" variant="secondary" size="sm">
            Voltar ao Atendimento
          </Button>
        }
      />
      <AbasDeLink abas={abas} ativa={aba} />
      <ConfiguracoesDoAtendimento
        key={aba}
        aba={aba}
        triagem={sectorLabel(maps.labels, c.cfg.triagem)}
        conexoes={conexoes.map((x) => {
          const s = saudes.get(x.id);
          const situacao = s ? situacaoDoNumero({ conectada: true, ligada: x.enabled, faltando: s.faltando, saude: s.saude }) : null;
          return {
            id: x.id,
            rotulo: x.label ?? integracaoDoCatalogo(x.integrationCode)?.label ?? x.integrationCode,
            ligada: x.enabled,
            erro: x.lastError,
            situacao: situacao && {
              ...situacao,
              // O porquê, só quando há o que fazer; "Conectado" não precisa de frase.
              motivo: x.enabled && s && s.saude.nivel !== "ok" ? (s.saude.motivos[0] ?? null) : null,
            },
          };
        })}
        config={{
          integrationId: config.integrationId,
          diasDaSemana: diasDoHorario(config.diasDaSemana),
          abreAs: config.abreAs,
          fechaAs: config.fechaAs,
          boasVindas: config.boasVindas ?? "",
          foraDoHorario: config.foraDoHorario ?? "",
          respostasAutomaticas: config.respostasAutomaticas,
          diasParaReabrir: config.diasParaReabrir,
          setores: marcados,
          ceciLigada: config.ceciLigada,
          veemTudo: lerQuemVeTudo(config.veemTudo),
          assinatura: config.assinatura ?? "",
        }}
        pessoas={pessoas.map((u) => ({ id: u.id, nome: u.name }))}
        setores={maps.options.filter((o) => o.value !== c.cfg.triagem).map((o) => ({ code: o.value, label: o.label, cor: maps.colors[o.value] ?? "#586577" }))}
        desfechos={desfechos}
        modelos={modelos.map((m) => ({ id: m.id, rotulo: m.rotulo, nomeNaMeta: m.nomeNaMeta, idioma: m.idioma, texto: m.texto, ativo: m.ativo }))}
        mensagens={mensagens.map((m) => ({ id: m.id, titulo: m.titulo, sectorCode: m.sectorCode, texto: m.texto, ativo: m.ativo }))}
      />
    </PageContainer>
  );
}
