// Validação cruzada Escala × Férias: um dia de trabalho lançado na escala não
// pode cair dentro de um período de férias já aprovado do colaborador, e
// férias não pode ser aprovada/programada sobre uma escala de trabalho já
// lançada — nenhum dos dois lados sobrescreve o outro silenciosamente, o
// usuário precisa resolver o conflito manualmente antes.
//
// Desde 07/12/2026 (MIG-1173, etapa 2 do DP único) as férias são as gravadas
// no DP (`Dp2Ferias`): gravar é o que confirma as férias (o recibo é pago
// antes do gozo), então toda gravada trava a escala nos dias do gozo. Antes
// eram as aprovadas, programadas ou em gozo do DP atual.
import { getPrisma } from "@/lib/prisma";
import { fimDoGozo } from "@/lib/dp/ciclo";

export type VacationConflict = { id: string; startDate: Date; returnDate: Date };

const DIA = 86_400_000;

export async function findVacationConflictForDate(
  tenantId: string,
  personId: string,
  date: Date
): Promise<VacationConflict | null> {
  const prisma = getPrisma();
  // O gozo tem no máximo 30 dias: só as que começam até 30 dias antes do dia podem cobri-lo.
  const candidatas = await prisma.dp2Ferias.findMany({
    where: { tenantId, personId, inicioGozo: { lte: date, gte: new Date(date.getTime() - 31 * DIA) } },
    select: { id: true, inicioGozo: true, diasGozo: true },
    orderBy: { inicioGozo: "desc" },
  });
  const dia = date.toISOString().slice(0, 10);
  const f = candidatas.find((c) => fimDoGozo(c.inicioGozo, c.diasGozo) >= dia);
  if (!f) return null;
  return { id: f.id, startDate: f.inicioGozo, returnDate: new Date(f.inicioGozo.getTime() + f.diasGozo * DIA) };
}

export type ScheduleConflict = { id: string; date: Date };

export async function findScheduleConflictsForVacationPeriod(
  tenantId: string,
  personId: string,
  startDate: Date,
  returnDate: Date
): Promise<ScheduleConflict[]> {
  const prisma = getPrisma();
  return prisma.scheduleEntry.findMany({
    where: {
      tenantId,
      personId,
      dayOff: false,
      isHoliday: false,
      status: { not: "CANCELADA" },
      date: { gte: startDate, lte: returnDate },
    },
    select: { id: true, date: true },
    orderBy: { date: "asc" },
  });
}
