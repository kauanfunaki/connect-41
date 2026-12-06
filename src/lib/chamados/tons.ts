import type { TomDoSelo } from "@/components/ui/Selo";
import { fechado, type Status } from "./regras";

/**
 * O tom do selo de cada situação do chamado (auditoria de UX, 30/10/2026).
 * Antes toda situação tinha a mesma pílula azul. O texto continua no selo: o
 * tom só reforça, nunca é a única pista. A prioridade saiu daqui em 05/12/2026
 * (MEL-1083): é o `ui/Prioridade`, com `NIVEL_DOS_CHAMADOS` de `lib/prioridade`.
 */
export const TOM_DA_SITUACAO: Record<Status, TomDoSelo> = {
  // Passageira (10/11/2026): a triagem roda em segundos, e o chamado ainda não está na fila.
  AGUARDANDO_TRIAGEM: "neutro",
  ABERTO: "marca",
  NA_FILA: "marca",
  EM_ANDAMENTO: "marca",
  AGUARDANDO_USUARIO: "atencao",
  AGUARDANDO_APROVACAO: "atencao",
  AGUARDANDO_REQUERENTE: "atencao",
  STANDBY: "neutro",
  // Com quem pediu, para testar (funcionalidade-853): espera dele, como "Aguardando usuário".
  EM_TESTE: "atencao",
  RESOLVIDO: "sucesso",
  CANCELADO: "neutro",
};

type Ciclo = { resolutionDueAt: Date; resolvedAt: Date | null; pausedAt: Date | null };

/**
 * O prazo de resolução já passou — o mesmo critério do indicador "atrasados"
 * do relatório: chamado aberto, ciclo sem resolução e sem pausa.
 */
export function slaAtrasado(status: string, ciclo: Ciclo | undefined, agora: Date): boolean {
  if (!ciclo || fechado(status)) return false;
  return !ciclo.resolvedAt && !ciclo.pausedAt && ciclo.resolutionDueAt < agora;
}
