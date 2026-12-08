import { notFound } from "next/navigation";
import { PageContainer } from "@/components/shared/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { ConfiguracoesDoAtendimento, type CanalNaTela } from "@/components/atendimento/ConfiguracoesDoAtendimento";
import { AbasDeLink, type AbaDeLink } from "@/components/ui/AbasDeLink";
import { CalendarClock, CircleCheckBig, FileText, MessagesSquare, Smartphone, Users } from "lucide-react";
import { contextoDaTela } from "@/lib/atendimento/contexto";
import { podeConfigurar } from "@/lib/atendimento/acesso";
import { desfechosDoEscritorio, lerConfiguracao, setoresQueAtendem } from "@/lib/atendimento/dados";
import { painelDoWhatsapp } from "@/lib/whatsapp/custos-dados";
import { situacaoDoNumero } from "@/components/admin/whatsapp/pecas";
import { getPrisma } from "@/lib/prisma";
import { getSectorMaps, sectorLabel } from "@/lib/sectors";
import { diasDoHorario, lerQuemVeTudo } from "@/lib/atendimento/regras";
import {
  CANAIS,
  ROTULO_DA_ABA,
  detalheDoNumero,
  hrefDaAbaDaConfiguracao,
  hrefDoCanal,
  lerAbaDaConfiguracao,
  numeroDoCanal,
  type AbaDoAtendimento,
} from "@/lib/atendimento/telaDeConfiguracao";

export const dynamic = "force-dynamic";

const ICONE_DA_ABA: Record<AbaDoAtendimento, React.ReactNode> = {
  canais: <Smartphone size={14} />,
  horario: <CalendarClock size={14} />,
  equipe: <Users size={14} />,
  desfechos: <CircleCheckBig size={14} />,
  mensagens: <MessagesSquare size={14} />,
  modelos: <FileText size={14} />,
};

/**
 * Configurações › Atendimento (07/12/2026, Notion 07/12, ponto 34, MEL-1211,
 * escolha 13 · A). Era /atendimento/configuracoes, com título próprio e o
 * "Voltar ao Atendimento", fora da trilha das Configurações; agora mora com as
 * outras telas da área "Atendimento ao cliente", no mesmo desenho (título,
 * abas por endereço, `?aba=`).
 *
 * A aba Canais mostra os dois números — o WhatsApp do escritório e o do
 * Recrutamento —, cada um com a situação da tela de WhatsApp e o caminho para
 * a página do número. As outras abas são as de antes (Horário, Equipe e
 * setores, Desfechos, Mensagens prontas e Modelos da Meta) e valem para o
 * número do escritório: o Recrutamento é atendido pelo assistente, com os
 * desfechos dele.
 */
export default async function ConfiguracoesDoAtendimentoPage({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const { aba: abaPedida } = await searchParams;
  const aba = lerAbaDaConfiguracao(abaPedida);
  const c = await contextoDaTela();
  if (!c || !podeConfigurar(c.ctx, c.cfg)) notFound();
  const tenantId = c.ctx.tenantId;
  const [config, maps, painel, desfechos, mensagens, modelos, pessoas] = await Promise.all([
    lerConfiguracao(tenantId),
    getSectorMaps(tenantId),
    // A situação dos números, como na tela de WhatsApp (bug-1025): consulta o
    // provedor na hora, então só na aba Canais, que é a que mostra os números.
    aba === "canais" ? painelDoWhatsapp(tenantId, new Date()) : Promise.resolve(null),
    desfechosDoEscritorio(tenantId, true),
    getPrisma().atendimentoMensagemPadrao.findMany({ where: { tenantId }, orderBy: [{ titulo: "asc" }] }),
    getPrisma().atendimentoModelo.findMany({ where: { tenantId }, orderBy: [{ rotulo: "asc" }] }),
    getPrisma().user.findMany({ where: { tenantId, active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const ativos = maps.options.map((o) => o.value);
  const marcados = setoresQueAtendem(config.setores, ativos, c.cfg.triagem);
  const abas: AbaDeLink[] = (Object.keys(ROTULO_DA_ABA) as AbaDoAtendimento[]).map((a) => ({
    chave: a,
    rotulo: ROTULO_DA_ABA[a],
    href: hrefDaAbaDaConfiguracao(a),
    icone: ICONE_DA_ABA[a],
  }));
  const canais: CanalNaTela[] = CANAIS.map((canal) => {
    const numero = painel ? numeroDoCanal(painel.numeros, canal.uso, config.integrationId) : null;
    return {
      uso: canal.uso,
      titulo: canal.titulo,
      para: canal.para,
      caixa: canal.caixa,
      numero: numero?.rotulo ?? null,
      situacao: situacaoDoNumero({
        conectada: Boolean(numero),
        ligada: numero?.ligada ?? false,
        faltando: numero?.faltando ?? [],
        saude: numero?.saude ?? null,
      }),
      detalhe: detalheDoNumero(numero),
      href: hrefDoCanal(canal.uso, numero),
      conectado: Boolean(numero),
    };
  });

  return (
    <PageContainer>
      <PageHeader title="Atendimento" />
      <AbasDeLink abas={abas} ativa={aba} />
      <ConfiguracoesDoAtendimento
        key={aba}
        aba={aba}
        triagem={sectorLabel(maps.labels, c.cfg.triagem)}
        canais={canais}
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
        setores={maps.options
          .filter((o) => o.value !== c.cfg.triagem)
          .map((o) => ({ code: o.value, label: o.label, cor: maps.colors[o.value] ?? "var(--c41-fg-muted)" }))}
        desfechos={desfechos}
        modelos={modelos.map((m) => ({ id: m.id, rotulo: m.rotulo, nomeNaMeta: m.nomeNaMeta, idioma: m.idioma, texto: m.texto, ativo: m.ativo }))}
        mensagens={mensagens.map((m) => ({ id: m.id, titulo: m.titulo, sectorCode: m.sectorCode, texto: m.texto, ativo: m.ativo }))}
      />
    </PageContainer>
  );
}
