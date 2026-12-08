import { z } from "zod";

// Os limites da API em cada plano (08/12/2026, fase 4, FUN-1219, decisão C do
// FUN-1151): chamadas por minuto (por chave), chamadas por dia (no escritório),
// chaves ativas e webhooks. Gravados em `SubscriptionPlan.apiLimits`; o que o
// plano não diz vale o padrão — o de antes da fase 4 (60 por minuto e 20 mil
// por dia, trocáveis pelas variáveis API_LIMITE_POR_MINUTO e API_COTA_POR_DIA;
// 20 chaves e 20 webhooks). Os números de partida da página de opções são
// 60/20 mil/3/0, 120/100 mil/10/3 e 300/500 mil/50/20 (entrada, intermediário e
// completo): o Super Admin põe em cada plano.
//
// Puro, sem banco: a tela de Planos (componente cliente) importa daqui.

export type LimitesDaApi = { porMinuto: number; porDia: number; chaves: number; webhooks: number };

const inteiro = (v: string | undefined, padrao: number) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : padrao;
};

/** O padrão sem plano (ou sem o campo no plano). */
export function limitesPadrao(env: Record<string, string | undefined> = process.env): LimitesDaApi {
  return { porMinuto: inteiro(env.API_LIMITE_POR_MINUTO, 60), porDia: inteiro(env.API_COTA_POR_DIA, 20_000), chaves: 20, webhooks: 20 };
}

export const ROTULO_DO_LIMITE: Record<keyof LimitesDaApi, string> = {
  porMinuto: "Chamadas por minuto, por chave",
  porDia: "Chamadas por dia, no escritório",
  chaves: "Chaves ativas",
  webhooks: "Webhooks",
};

export const limitesDaApiSchema = z.object({
  porMinuto: z.coerce.number({ error: "Informe as chamadas por minuto." }).int("Use um número inteiro.").min(1, "Ao menos 1 por minuto.").max(10_000, "Até 10 mil por minuto."),
  porDia: z.coerce.number({ error: "Informe as chamadas por dia." }).int("Use um número inteiro.").min(1, "Ao menos 1 por dia.").max(10_000_000, "Até 10 milhões por dia."),
  chaves: z.coerce.number({ error: "Informe as chaves." }).int("Use um número inteiro.").min(0, "Zero ou mais.").max(200, "Até 200 chaves."),
  webhooks: z.coerce.number({ error: "Informe os webhooks." }).int("Use um número inteiro.").min(0, "Zero ou mais.").max(200, "Até 200 webhooks."),
});

/** O que está gravado no plano, campo a campo; o que faltar ou não valer, o padrão. */
export function lerLimitesDaApi(gravado: unknown, padrao: LimitesDaApi = limitesPadrao()): LimitesDaApi {
  const g = gravado && typeof gravado === "object" && !Array.isArray(gravado) ? (gravado as Record<string, unknown>) : {};
  const forma = limitesDaApiSchema.shape;
  const campo = <K extends keyof LimitesDaApi>(k: K): number => {
    const r = forma[k].safeParse(g[k]);
    return g[k] !== undefined && g[k] !== null && r.success ? r.data : padrao[k];
  };
  return { porMinuto: campo("porMinuto"), porDia: campo("porDia"), chaves: campo("chaves"), webhooks: campo("webhooks") };
}

/** "60/min · 20 mil/dia · 20 chaves · 20 webhooks", para o cartão do plano. */
export function resumoDosLimites(l: LimitesDaApi): string {
  const n = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
  return `${n.format(l.porMinuto)}/min · ${n.format(l.porDia)}/dia · ${l.chaves} ${l.chaves === 1 ? "chave" : "chaves"} · ${l.webhooks} ${l.webhooks === 1 ? "webhook" : "webhooks"}`;
}
