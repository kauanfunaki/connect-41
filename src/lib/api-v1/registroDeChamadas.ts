import { getPrisma } from "@/lib/prisma";
import { TAMANHO_DO_IP, TAMANHO_DO_NAVEGADOR } from "@/lib/auditoria/origem";

// O log de chamadas da chave do escritório (07/12/2026, FUN-1161, decisão B do
// FUN-1151): toda chamada feita com a chave — a leitura incluída — vai para
// `api_request_logs`, e não para a `audit_logs`, para um Power BI que atualiza
// de hora em hora não afogar a trilha. A Auditoria mostra estas linhas no
// filtro "API". Nunca guarda a chave, o corpo nem os parâmetros da chamada:
// só a rota (sem o id), o código, o tempo, quantos registros saíram e de onde.

/** Por quanto tempo a linha fica. */
export const DIAS_DO_LOG_DA_API = 90;

export type ChamadaDaApi = {
  tenantId: string;
  apiKeyId: string;
  keyName: string;
  method: string;
  /** No formato do OpenAPI: /api/v1/empresas/{id}. */
  route: string;
  status: number;
  errorCode: string | null;
  durationMs: number;
  records: number | null;
  ip: string | null;
  userAgent: string | null;
  requestId: string;
};

/** Grava a linha. Falhar aqui não derruba a chamada, que já foi respondida. */
export async function registrarChamada(c: ChamadaDaApi): Promise<void> {
  try {
    await getPrisma().apiRequestLog.create({
      data: {
        ...c,
        keyName: c.keyName.slice(0, 120),
        method: c.method.slice(0, 8),
        route: c.route.slice(0, 120),
        errorCode: c.errorCode?.slice(0, 40) ?? null,
        durationMs: Math.max(0, Math.round(c.durationMs)),
        ip: c.ip?.slice(0, TAMANHO_DO_IP) ?? null,
        userAgent: c.userAgent?.slice(0, TAMANHO_DO_NAVEGADOR) ?? null,
        requestId: c.requestId.slice(0, 128),
      },
    });
  } catch (err) {
    console.error("[api-v1] log da chamada", err instanceof Error ? err.name : "erro", c.requestId);
  }
}

/**
 * Apaga o que passou dos 90 dias, de todos os escritórios, em lotes de 5 mil
 * (o agendador interno chama a cada passada). Sem nada vencido, uma consulta
 * pelo índice de `createdAt`.
 */
export async function limparChamadasAntigas(agora = new Date()): Promise<number> {
  const limite = new Date(agora.getTime() - DIAS_DO_LOG_DA_API * 864e5);
  return getPrisma().$executeRaw`DELETE FROM api_request_logs WHERE createdAt < ${limite} ORDER BY createdAt LIMIT 5000`;
}
