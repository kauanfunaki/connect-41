import { z } from "zod";

// Os webhooks de saída do escritório (08/12/2026, fase 3 da API, FUN-1218,
// decisão A do FUN-1151): o Connect avisa o sistema do cliente quando algo muda,
// assina e tenta de novo. Este arquivo é a regra sem banco: a tela (componente
// cliente), o servidor e os testes importam daqui.
//
// Do lado do cliente, o que chega é um POST com o JSON do evento e três
// cabeçalhos: `Connect-Event` (o tipo), `Connect-Delivery` (o id da entrega,
// para não processar duas vezes) e `Connect-Signature: t=<unix>,v1=<hex>`, o
// HMAC-SHA256 de `t.corpo` com o segredo do endpoint — com o horário dentro:
// passou de 5 minutos, o cliente recusa.

export const EVENTOS_DO_WEBHOOK = {
  "empresa.criada": { rotulo: "Empresa criada", grupo: "Empresas" },
  "empresa.atualizada": { rotulo: "Empresa atualizada", grupo: "Empresas" },
  "documento_fiscal.recebido": { rotulo: "Documento fiscal recebido", grupo: "Documentos fiscais" },
  "arquivo.enviado": { rotulo: "Arquivo enviado", grupo: "Arquivos" },
  "chamado.criado": { rotulo: "Chamado aberto", grupo: "Chamados" },
  "chamado.atualizado": { rotulo: "Chamado atualizado", grupo: "Chamados" },
  "chamado.concluido": { rotulo: "Chamado concluído", grupo: "Chamados" },
  "tarefa.concluida": { rotulo: "Tarefa concluída", grupo: "Tarefas" },
} as const;
export type EventoDoWebhook = keyof typeof EVENTOS_DO_WEBHOOK;
export const LISTA_DE_EVENTOS = Object.keys(EVENTOS_DO_WEBHOOK) as EventoDoWebhook[];
/** O evento do botão "Testar": não é assinado, vai a qualquer endpoint. */
export const EVENTO_DE_TESTE = "ping";

export const PREFIXO_DO_SEGREDO = "whsec_";
/** Teto de endpoints por escritório (o plano de cima da página de opções; a fase 4 põe o de cada plano). */
export const MAXIMO_DE_ENDPOINTS = 20;
/** O receptor tem até 10 segundos para responder 2xx. */
export const TEMPO_DA_ENTREGA_MS = 10_000;
/** As esperas entre as tentativas: 1 min, 5 min, 30 min, 2 h, 8 h e 24 h — umas 35 horas no total. */
export const ESPERAS_MS = [60_000, 5 * 60_000, 30 * 60_000, 2 * 3600_000, 8 * 3600_000, 24 * 3600_000] as const;
export const MAXIMO_DE_TENTATIVAS = ESPERAS_MS.length + 1;
/** Falhando sem nenhuma entrega boa por 3 dias, o endpoint desliga e o admin é avisado. */
export const DIAS_FALHANDO_PARA_DESLIGAR = 3;
/** O registro das entregas e os eventos ficam 30 dias. */
export const DIAS_DO_REGISTRO = 30;
/** A janela da assinatura que o cliente deve aceitar. */
export const TOLERANCIA_DA_ASSINATURA_S = 300;

/** Quando tentar de novo depois da tentativa `feitas` (1 = a primeira falhou); `null` = acabaram as tentativas. */
export function proximaTentativa(feitas: number, agora: Date): Date | null {
  const espera = ESPERAS_MS[feitas - 1];
  return espera === undefined ? null : new Date(agora.getTime() + espera);
}

/** O que a resposta do receptor diz da entrega. */
export function desfechoDaResposta(status: number): "entregue" | "desligar" | "tentar_de_novo" {
  if (status >= 200 && status < 300) return "entregue";
  // 410 Gone: o receptor disse que o endereço não existe mais.
  if (status === 410) return "desligar";
  return "tentar_de_novo";
}

/** O começo da resposta para o registro, sem quebra de linha. */
export const resumoDaResposta = (texto: string) => texto.replace(/\s+/g, " ").trim().slice(0, 300);

export const pistaDoSegredo = (segredo: string) => `${segredo.slice(0, 10)}…${segredo.slice(-4)}`;

// ── O endereço ─────────────────────────────────────────────────────────────
//
// Só https, sem usuário e senha no endereço, e nunca um endereço de rede
// interna: sem isso, o webhook vira uma porta para dentro do servidor do
// Connect. Aqui, o que dá para ver no texto; o servidor confere também o IP
// que o nome resolve, no cadastro e a cada entrega.

const OCTETO = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)$/;

/** O IPv4 em quatro números, ou `null` se não é IPv4. */
function octetos(ip: string): number[] | null {
  const p = ip.split(".");
  return p.length === 4 && p.every((o) => OCTETO.test(o)) ? p.map(Number) : null;
}

/** O IP é de rede interna, loopback, link-local, CGNAT, multicast ou reservado? */
export function ipInterno(ip: string): boolean {
  const s = ip.trim().toLowerCase().replace(/^\[|\]$/g, "");
  const mapeado = s.startsWith("::ffff:") ? s.slice(7) : null;
  const v4 = octetos(mapeado ?? s);
  if (v4) {
    const [a, b] = v4;
    return a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224;
  }
  if (!s.includes(":")) return false;
  return s === "::" || s === "::1" || /^f[cd]/.test(s) || /^fe[89ab]/.test(s) || s.startsWith("ff") || s.startsWith("64:ff9b:") || s.startsWith("2001:db8");
}

/** O endereço como o cadastro aceita, ou o motivo da recusa. */
export function lerEndereco(bruto: string): { ok: true; url: string; host: string } | { ok: false; motivo: string } {
  let u: URL;
  try {
    u = new URL(bruto.trim());
  } catch {
    return { ok: false, motivo: "Não é um endereço válido. Use https://…" };
  }
  if (u.protocol !== "https:") return { ok: false, motivo: "Use um endereço https." };
  if (u.username || u.password) return { ok: false, motivo: "Tire o usuário e a senha do endereço; o Connect assina cada entrega." };
  const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || !host.includes(".") && !host.includes(":")) {
    return { ok: false, motivo: "O endereço precisa ser público na internet." };
  }
  if (ipInterno(host)) return { ok: false, motivo: "O endereço aponta para uma rede interna." };
  if (u.port && !["443", "8443"].includes(u.port)) return { ok: false, motivo: "Use a porta padrão do https (443) ou a 8443." };
  u.hash = "";
  return { ok: true, url: u.toString(), host };
}

// ── O formulário ───────────────────────────────────────────────────────────

export const endpointSchema = z.object({
  name: z.string({ error: "Dê um nome ao webhook." }).trim().min(1, "Dê um nome ao webhook.").max(120, "Use até 120 caracteres."),
  url: z
    .string({ error: "Informe o endereço." })
    .max(500, "O endereço está longo demais.")
    .transform((v, ctx) => {
      const r = lerEndereco(v);
      if (!r.ok) {
        ctx.addIssue({ code: "custom", message: r.motivo });
        return z.NEVER;
      }
      return r.url;
    }),
  events: z
    .array(z.enum(LISTA_DE_EVENTOS as [EventoDoWebhook, ...EventoDoWebhook[]], { error: "Evento inválido." }), { error: "Escolha os eventos." })
    .min(1, "Escolha ao menos um evento.")
    .transform((lista) => LISTA_DE_EVENTOS.filter((e) => lista.includes(e))),
});
export type NovoEndpoint = z.infer<typeof endpointSchema>;

export const lerEventos = (gravado: string): EventoDoWebhook[] => {
  const lista = gravado.split(",").map((s) => s.trim());
  return LISTA_DE_EVENTOS.filter((e) => lista.includes(e));
};
export const gravarEventos = (eventos: readonly EventoDoWebhook[]) => LISTA_DE_EVENTOS.filter((e) => eventos.includes(e)).join(",");

// ── O que a tela mostra ────────────────────────────────────────────────────

export type SituacaoDoEndpoint = "ativo" | "falhando" | "desligado";
export const ROTULO_DA_SITUACAO_DO_ENDPOINT: Record<SituacaoDoEndpoint, string> = { ativo: "Ativo", falhando: "Falhando", desligado: "Desligado" };
export const situacaoDoEndpoint = (e: { active: boolean; failingSince: Date | string | null }): SituacaoDoEndpoint =>
  !e.active ? "desligado" : e.failingSince ? "falhando" : "ativo";

export type EndpointListado = {
  id: string; name: string; url: string; secretHint: string; events: EventoDoWebhook[]; situacao: SituacaoDoEndpoint;
  disabledReason: string | null; failingSince: string | null; createdAt: string;
  /** As entregas dos últimos 30 dias, por situação. */
  entregas: { entregues: number; pendentes: number; falharam: number };
};

export type StatusDaEntrega = "pendente" | "entregue" | "falhou";
export const ROTULO_DA_ENTREGA: Record<StatusDaEntrega, string> = { pendente: "Pendente", entregue: "Entregue", falhou: "Falhou" };

export type EntregaListada = {
  id: string; evento: string; status: StatusDaEntrega; tentativas: number; codigo: number | null; duracaoMs: number | null;
  resposta: string | null; ultimaTentativa: string | null; proximaTentativa: string | null; criadaEm: string;
  /** O resumo do objeto, para a pessoa reconhecer qual foi (o número do chamado, o nome do arquivo). */
  resumo: string | null;
};

/**
 * O corpo que vai ao receptor: o id do evento (o mesmo em todas as tentativas e
 * no reenvio), o tipo, quando aconteceu e o resumo do objeto, com o caminho da
 * API trocado pelo endereço completo (`url`).
 */
export function corpoDaEntrega(evento: { id: string; type: string; data: unknown; createdAt: Date }, base: string): string {
  const { apiPath, ...resto } = (evento.data && typeof evento.data === "object" ? evento.data : {}) as Record<string, unknown>;
  return JSON.stringify({
    id: `evt_${evento.id}`, type: evento.type, createdAt: evento.createdAt.toISOString(),
    data: { ...resto, ...(typeof apiPath === "string" ? { url: `${base.replace(/\/$/, "")}${apiPath}` } : {}) },
  });
}

/** O resumo do evento numa linha, para o registro: "CHA-24", "nota.pdf". */
export function resumoDoEvento(data: unknown): string | null {
  if (!data || typeof data !== "object") return null;
  const d = data as Record<string, unknown>;
  for (const k of ["shortId", "name", "title", "number"]) if (typeof d[k] === "string" || typeof d[k] === "number") return String(d[k]).slice(0, 80);
  return null;
}
