import { getPrisma } from "@/lib/prisma";
import { hit } from "@/lib/rateLimit";
import { diaEmSaoPaulo, fimDoDia, inicioDoDia } from "@/lib/auditoria/dias";
import { formatarNumero } from "@/lib/format";
import { ErroApi } from "./erros";
import { esquecerLimites, limitesDoEscritorio } from "./limitesDoPlanoServidor";

// O limite da chave do escritório (07/12/2026, FUN-1161): chamadas por minuto,
// por chave, e chamadas por dia, no escritório. Os números de partida são os
// do plano de entrada da página de opções (FUN-1151): 60 por minuto e 20 mil
// por dia — um Power BI de 10 tabelas, de hora em hora, faz ~240 por dia, e a
// carga inicial de 252 mil notas, em páginas de 200, ~1.260. Desde a fase 4
// (08/12/2026, FUN-1219) os números são os do plano da assinatura
// (SubscriptionPlan.apiLimits, `limitesDoPlano.ts`); sem plano, o padrão, que as
// variáveis API_LIMITE_POR_MINUTO e API_COTA_POR_DIA trocam.
//
// O minuto fica na memória do processo (`rateLimit.ts`, janela deslizante): o
// Connect roda num contêiner só. O dia também, começando pela contagem do log
// de chamadas na primeira chamada do escritório no dia — reiniciar o servidor
// não zera a cota. Com réplicas, entra um Redis.

const usadasNoDia = new Map<string, { dia: string; total: number }>();

/** Só para os testes: esquece as contagens do dia e os limites lembrados dos planos. */
export function esquecerContagens() {
  usadasNoDia.clear();
  esquecerLimites();
}

/** Quantas chamadas o escritório já fez hoje (a `/eu` e a tela das chaves). */
export async function usadasHoje(tenantId: string, agora = new Date()): Promise<number> {
  const dia = diaEmSaoPaulo(agora);
  const lembrado = usadasNoDia.get(tenantId);
  return lembrado && lembrado.dia === dia ? lembrado.total : contarNoLog(tenantId, dia);
}

async function contarNoLog(tenantId: string, dia: string): Promise<number> {
  // A chamada recusada pelo limite não gasta a cota.
  return getPrisma()
    .apiRequestLog.count({ where: { tenantId, createdAt: { gte: inicioDoDia(dia) }, status: { not: 429 } } })
    .catch(() => 0);
}

/** Os cabeçalhos `RateLimit-*` (o rascunho da IETF que o n8n e as bibliotecas de HTTP já leem). */
export type Folga = { limite: number; restante: number; reiniciaEm: number };
export const cabecalhosDaFolga = (f: Folga): Record<string, string> => ({
  "RateLimit-Limit": String(f.limite),
  "RateLimit-Remaining": String(f.restante),
  "RateLimit-Reset": String(f.reiniciaEm),
});

/**
 * Conta a chamada e diz se ela passa. Passou do minuto: 429 `rate_limited`;
 * passou do dia: 429 `quota_exceeded`. Os dois com `Retry-After` em segundos.
 */
export async function conferirLimite(tenantId: string, chaveId: string, agora = new Date()): Promise<Folga> {
  // Os números do plano da assinatura (fase 4, FUN-1219); sem plano, o padrão de sempre.
  const doPlano = await limitesDoEscritorio(tenantId, agora.getTime());
  const porMinuto = doPlano.porMinuto;
  const minuto = hit(`api-v1:chave:${chaveId}`, porMinuto, 60_000);
  if (!minuto.allowed) {
    const segundos = Math.max(1, Math.ceil(minuto.retryAfterMs / 1000));
    throw new ErroApi("rate_limited", `Esta chave passou de ${porMinuto} chamadas por minuto. Tente de novo em ${segundos} segundos.`, undefined, {
      "Retry-After": String(segundos), ...cabecalhosDaFolga({ limite: porMinuto, restante: 0, reiniciaEm: segundos }),
    });
  }

  const dia = diaEmSaoPaulo(agora);
  let doDia = usadasNoDia.get(tenantId);
  if (!doDia || doDia.dia !== dia) {
    const total = await contarNoLog(tenantId, dia);
    // Outra chamada pode ter contado enquanto esta lia o log: fica a maior.
    const atual = usadasNoDia.get(tenantId);
    doDia = atual && atual.dia === dia ? { dia, total: Math.max(atual.total, total) } : { dia, total };
    usadasNoDia.set(tenantId, doDia);
  }
  const cota = doPlano.porDia;
  if (doDia.total >= cota) {
    const segundos = Math.max(1, Math.ceil((fimDoDia(dia).getTime() - agora.getTime()) / 1000));
    throw new ErroApi("quota_exceeded", `O escritório usou as ${formatarNumero(cota, 0)} chamadas de hoje. A cota volta à meia-noite (horário de Brasília).`, undefined, {
      "Retry-After": String(segundos),
    });
  }
  doDia.total += 1;
  return { limite: porMinuto, restante: minuto.remaining, reiniciaEm: 60 };
}
