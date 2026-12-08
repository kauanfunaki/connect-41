// A tela de configuração do Atendimento em Configurações › Atendimento
// (07/12/2026, Notion 07/12, ponto 34, MEL-1211, escolha 13 · A): as abas, o
// endereço e os dois canais da aba Canais. Puro, sem banco: roda na página e
// no redirecionamento do endereço antigo.

/**
 * As abas, na ordem do desenho escolhido. "Geral" virou "Canais" (os dois
 * números); o que ela tinha além do número foi para as abas do assunto: a
 * entrada (voltar à mesma pessoa, a sugestão da Ceci) para Equipe e setores, e
 * a assinatura para Horário, junto das mensagens automáticas que ela assina.
 */
export const ABAS_DA_CONFIGURACAO = ["canais", "horario", "equipe", "desfechos", "mensagens", "modelos"] as const;
export type AbaDoAtendimento = (typeof ABAS_DA_CONFIGURACAO)[number];

export const ROTULO_DA_ABA: Record<AbaDoAtendimento, string> = {
  canais: "Canais",
  horario: "Horário",
  equipe: "Equipe e setores",
  desfechos: "Desfechos",
  mensagens: "Mensagens prontas",
  modelos: "Modelos da Meta",
};

/** Configurações › Atendimento. Era /atendimento/configuracoes, que só redireciona. */
export const HREF_DA_CONFIGURACAO = "/admin/atendimento";

/** A aba pedida na URL; "geral", a aba de antes, cai em Canais, e o que não existe também. */
export function lerAbaDaConfiguracao(pedida: string | null | undefined): AbaDoAtendimento {
  return (ABAS_DA_CONFIGURACAO as readonly string[]).includes(pedida ?? "") ? (pedida as AbaDoAtendimento) : "canais";
}

/**
 * O endereço de uma aba no canal: Canais é a primeira e não leva `?aba=`; o
 * escritório é o canal padrão e não leva `?canal=`.
 */
export function hrefDaAbaDaConfiguracao(aba: AbaDoAtendimento, canal: UsoDoCanal = "escritorio"): string {
  const params = new URLSearchParams();
  if (canal !== "escritorio") params.set("canal", canal);
  if (aba !== "canais") params.set("aba", aba);
  const q = params.toString();
  return q ? `${HREF_DA_CONFIGURACAO}?${q}` : HREF_DA_CONFIGURACAO;
}

// ─── Canais ──────────────────────────────────────────────────────────────────

/**
 * Os dois canais do Atendimento (08/12/2026, MEL-1211, decisão 2.4 do Kauan):
 * o número do escritório e o do Recrutamento, com as configurações separadas —
 * Horário, Desfechos, Mensagens prontas e Modelos da Meta valem por canal.
 */
export const USOS_DO_CANAL = ["escritorio", "recrutamento"] as const;
export type UsoDoCanal = (typeof USOS_DO_CANAL)[number];

/** O canal pedido na URL ou na action; o que não existe é o do escritório. */
export function lerCanal(pedido: unknown): UsoDoCanal {
  return pedido === "recrutamento" ? "recrutamento" : "escritorio";
}

/** O nome curto do canal, no seletor do topo da configuração. */
export const ROTULO_DO_CANAL: Record<UsoDoCanal, string> = {
  escritorio: "Escritório",
  recrutamento: "Recrutamento",
};

/**
 * O rótulo da aba no canal. No Recrutamento quem atende é o assistente, então
 * "Equipe e setores" vira "Transbordo": para quem a conversa vai quando ele passa.
 */
export function rotuloDaAba(aba: AbaDoAtendimento, canal: UsoDoCanal): string {
  if (canal === "recrutamento" && aba === "equipe") return "Transbordo";
  return ROTULO_DA_ABA[aba];
}

export const CANAIS: { uso: UsoDoCanal; titulo: string; para: string; caixa: string }[] = [
  { uso: "escritorio", titulo: "WhatsApp do escritório", para: "Conversas com os clientes, no Atendimento.", caixa: "/atendimento" },
  { uso: "recrutamento", titulo: "WhatsApp do Recrutamento", para: "Conversas com os candidatos, com o assistente.", caixa: "/whatsapp" },
];

type NumeroDoCanal = { id: string | null; uso: UsoDoCanal; ligada: boolean };

/**
 * O número que atende o canal: no escritório, o escolhido na configuração (a
 * conexão de `integrationId`); sem escolha, e no Recrutamento, o primeiro
 * ligado e, sem nenhum ligado, o primeiro conectado. `null` sem conexão.
 */
export function numeroDoCanal<T extends NumeroDoCanal>(numeros: T[], uso: UsoDoCanal, integrationId: string | null): T | null {
  const doUso = numeros.filter((n) => n.uso === uso && n.id);
  if (uso === "escritorio" && integrationId) {
    const escolhido = doUso.find((n) => n.id === integrationId);
    if (escolhido) return escolhido;
  }
  return doUso.find((n) => n.ligada) ?? doUso[0] ?? null;
}

/** Para onde vai o botão do canal: a página do número, ou a tela de WhatsApp na aba do uso, para conectar. */
export function hrefDoCanal(uso: UsoDoCanal, numero: { id: string | null } | null): string {
  if (numero?.id) return `/admin/whatsapp/${encodeURIComponent(numero.id)}`;
  return uso === "recrutamento" ? "/admin/whatsapp?aba=recrutamento" : "/admin/whatsapp";
}

/** O porquê da situação, numa linha: o que falta configurar, o último erro, ou o motivo do achado mais grave. */
export function detalheDoNumero(
  n: { ligada: boolean; faltando: string[]; lastError: string | null; saude: { nivel: string; motivos: string[] } | null } | null
): string | null {
  if (!n || !n.ligada) return null;
  if (n.faltando.length > 0) return `Falta: ${n.faltando.join(", ")}`;
  if (n.lastError) return n.lastError;
  return n.saude && n.saude.nivel !== "ok" ? (n.saude.motivos[0] ?? null) : null;
}
