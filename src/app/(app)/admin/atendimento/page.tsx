import { notFound } from "next/navigation";
import { PageContainer } from "@/components/shared/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { ConfiguracoesDoAtendimento, type CanalNaTela } from "@/components/atendimento/ConfiguracoesDoAtendimento";
import { AbasDeLink, type AbaDeLink } from "@/components/ui/AbasDeLink";
import { Bot, Building2, CalendarClock, CircleCheckBig, FileText, MessagesSquare, Smartphone, Users } from "lucide-react";
import { contextoDaTela } from "@/lib/atendimento/contexto";
import { podeConfigurar } from "@/lib/atendimento/acesso";
import { desfechosDoCanal, lerConfiguracao, setoresQueAtendem } from "@/lib/atendimento/dados";
import { painelDoWhatsapp } from "@/lib/whatsapp/custos-dados";
import { pessoasDoAtendimento } from "@/lib/whatsapp/equipe";
import { situacaoDoNumero } from "@/components/admin/whatsapp/pecas";
import { getPrisma } from "@/lib/prisma";
import { setoresDoModulo } from "@/lib/modules";
import { getSectorMaps, sectorLabel } from "@/lib/sectors";
import { diasDoHorario, lerQuemVeTudo } from "@/lib/atendimento/regras";
import {
  ABAS_DA_CONFIGURACAO,
  CANAIS,
  ROTULO_DO_CANAL,
  USOS_DO_CANAL,
  detalheDoNumero,
  hrefDaAbaDaConfiguracao,
  hrefDoCanal,
  lerAbaDaConfiguracao,
  lerCanal,
  numeroDoCanal,
  rotuloDaAba,
  type AbaDoAtendimento,
  type UsoDoCanal,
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

const ICONE_DO_CANAL: Record<UsoDoCanal, React.ReactNode> = {
  escritorio: <Building2 size={14} aria-hidden />,
  recrutamento: <Bot size={14} aria-hidden />,
};

/** O módulo do WhatsApp do Recrutamento: o setor dele é quem recebe o transbordo. */
const MODULO_DO_RECRUTAMENTO = "recrutamento_whatsapp";

/**
 * Configurações › Atendimento (07/12/2026, Notion 07/12, ponto 34, MEL-1211,
 * escolha 13 · A). Era /atendimento/configuracoes, com título próprio e o
 * "Voltar ao Atendimento", fora da trilha das Configurações; agora mora com as
 * outras telas da área "Atendimento ao cliente", no mesmo desenho (título,
 * abas por endereço, `?aba=`).
 *
 * A aba Canais mostra os dois números — o WhatsApp do escritório e o do
 * Recrutamento —, cada um com a situação da tela de WhatsApp e o caminho para
 * a página do número.
 *
 * Desde 08/12/2026 (MEL-1211, decisão 2.4 do Kauan) a configuração é por
 * canal: o seletor no topo (Escritório | Recrutamento, `?canal=`) escolhe de
 * qual número são o Horário, os Desfechos, as Mensagens prontas e os Modelos
 * da Meta — "padronizar, mas manter a diferenciação": um número atende o
 * escritório; o outro, o recrutamento, com o assistente. A aba Equipe e
 * setores é só do escritório; no Recrutamento ela vira Transbordo, a leitura
 * de para quem a conversa vai quando o assistente passa.
 */
export default async function ConfiguracoesDoAtendimentoPage({ searchParams }: { searchParams: Promise<{ aba?: string; canal?: string }> }) {
  const { aba: abaPedida, canal: canalPedido } = await searchParams;
  const aba = lerAbaDaConfiguracao(abaPedida);
  const canal = lerCanal(canalPedido);
  const c = await contextoDaTela();
  if (!c || !podeConfigurar(c.ctx, c.cfg)) notFound();
  const tenantId = c.ctx.tenantId;
  const prisma = getPrisma();
  const [config, maps, painel, desfechos, mensagens, modelos, pessoas, transbordo] = await Promise.all([
    lerConfiguracao(tenantId, canal),
    getSectorMaps(tenantId),
    // A situação dos números, como na tela de WhatsApp (bug-1025): consulta o
    // provedor na hora, então só na aba Canais, que é a que mostra os números.
    aba === "canais" ? painelDoWhatsapp(tenantId, new Date()) : Promise.resolve(null),
    desfechosDoCanal(tenantId, canal, true),
    prisma.atendimentoMensagemPadrao.findMany({ where: { tenantId, canal }, orderBy: [{ titulo: "asc" }] }),
    prisma.atendimentoModelo.findMany({ where: { tenantId, canal }, orderBy: [{ rotulo: "asc" }] }),
    prisma.user.findMany({ where: { tenantId, active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    // Só no Transbordo do Recrutamento: quem opera o WhatsApp do Recrutamento.
    canal === "recrutamento" && aba === "equipe"
      ? setoresDoModulo(tenantId, MODULO_DO_RECRUTAMENTO).then((setores) => pessoasDoAtendimento(tenantId, setores ?? ["recrutamento"]))
      : Promise.resolve([]),
  ]);
  // Do escritório: a configuração do Recrutamento não tem estes campos em uso.
  const doEscritorio = canal === "escritorio" ? config : await lerConfiguracao(tenantId);
  const ativos = maps.options.map((o) => o.value);
  const marcados = setoresQueAtendem(doEscritorio.setores, ativos, c.cfg.triagem);
  const abas: AbaDeLink[] = ABAS_DA_CONFIGURACAO.map((a) => ({
    chave: a,
    rotulo: rotuloDaAba(a, canal),
    href: hrefDaAbaDaConfiguracao(a, canal),
    icone: ICONE_DA_ABA[a],
  }));
  const canais: CanalNaTela[] = CANAIS.map((cn) => {
    const numero = painel ? numeroDoCanal(painel.numeros, cn.uso, doEscritorio.integrationId) : null;
    return {
      uso: cn.uso,
      titulo: cn.titulo,
      para: cn.para,
      caixa: cn.caixa,
      numero: numero?.rotulo ?? null,
      situacao: situacaoDoNumero({
        conectada: Boolean(numero),
        ligada: numero?.ligada ?? false,
        faltando: numero?.faltando ?? [],
        saude: numero?.saude ?? null,
      }),
      detalhe: detalheDoNumero(numero),
      href: hrefDoCanal(cn.uso, numero),
      conectado: Boolean(numero),
    };
  });

  return (
    <PageContainer>
      <PageHeader
        title="Atendimento"
        action={
          <SegmentedControl
            label="Canal da configuração"
            tone="brand"
            active={canal}
            items={USOS_DO_CANAL.map((u) => ({ key: u, label: ROTULO_DO_CANAL[u], icon: ICONE_DO_CANAL[u], href: hrefDaAbaDaConfiguracao(aba, u) }))}
          />
        }
      />
      <AbasDeLink abas={abas} ativa={aba} />
      <ConfiguracoesDoAtendimento
        key={`${canal}:${aba}`}
        aba={aba}
        canal={canal}
        triagem={sectorLabel(maps.labels, c.cfg.triagem)}
        canais={canais}
        config={{
          integrationId: doEscritorio.integrationId,
          diasDaSemana: diasDoHorario(config.diasDaSemana),
          abreAs: config.abreAs,
          fechaAs: config.fechaAs,
          boasVindas: config.boasVindas ?? "",
          foraDoHorario: config.foraDoHorario ?? "",
          respostasAutomaticas: doEscritorio.respostasAutomaticas,
          diasParaReabrir: doEscritorio.diasParaReabrir,
          setores: marcados,
          ceciLigada: doEscritorio.ceciLigada,
          veemTudo: lerQuemVeTudo(doEscritorio.veemTudo),
          assinatura: doEscritorio.assinatura ?? "",
        }}
        pessoas={pessoas.map((u) => ({ id: u.id, nome: u.name }))}
        transbordo={transbordo}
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
