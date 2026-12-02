// A régua do chamado no agendador (02/12/2026, funcionalidade-980): roda junto
// do prazo (`verificarSla`), a cada passada do motor de alertas. Cada passo é
// gravado com chave única, então duas passadas não lembram nem encerram duas
// vezes. A regra mora em `regua.ts`.

import { getPrisma } from "@/lib/prisma";
import { isPrismaUniqueError } from "@/lib/prismaErrors";
import { saoPauloParts } from "@/lib/agenda";
import { feriadosDoPrazo } from "./ciclo";
import { minutosUteisEntre } from "./sla";
import { diaCurto, diaDoEncerramento, janelaFechou, lerRegua, passoDaRegua, textoDoEncerramento, type Regua } from "./regua";

export async function reguaDoEscritorio(tenantId: string): Promise<Regua> {
  return lerRegua(await getPrisma().helpdeskRegua.findUnique({ where: { tenantId } }));
}

async function gravarEvento(dados: { tenantId: string; ticketId: string; type: string; data: object; internal: boolean; dedupKey: string; jaDespachado?: boolean }) {
  try {
    await getPrisma().helpdeskEvent.create({
      data: { tenantId: dados.tenantId, ticketId: dados.ticketId, type: dados.type, data: dados.data, internal: dados.internal, dedupKey: dados.dedupKey, ...(dados.jaDespachado ? { dispatchedAt: new Date() } : {}) },
    });
    return true;
  } catch (err) {
    if (isPrismaUniqueError(err)) return false;
    throw err;
  }
}

/** Os lembretes e o encerramento do chamado que espera quem pediu; o fechamento do resolvido. */
export async function rodarReguaDosChamados(tenantId: string, agora: Date): Promise<{ lembretes: number; encerrados: number; fechados: number }> {
  const prisma = getPrisma();
  const [regua, feriados] = await Promise.all([reguaDoEscritorio(tenantId), feriadosDoPrazo(tenantId)]);
  const hoje = saoPauloParts(agora).dateKey;
  let lembretes = 0;
  let encerrados = 0;
  let fechados = 0;

  const esperando = await prisma.helpdeskTicket.findMany({
    where: { tenantId, status: { in: ["AGUARDANDO_USUARIO", "AGUARDANDO_REQUERENTE"] }, pendingSince: { not: null } },
    select: { id: true, status: true, pendingSince: true },
    take: 1000,
  });
  for (const t of esperando) {
    const desde = t.pendingSince!;
    const passo = passoDaRegua(saoPauloParts(desde).dateKey, hoje, regua, feriados);
    if (!passo) continue;
    if (passo === "lembrete1" || passo === "lembrete2") {
      const n = passo === "lembrete1" ? 1 : 2;
      const encerraEm = diaCurto(diaDoEncerramento(saoPauloParts(desde).dateKey, regua, feriados));
      if (await gravarEvento({ tenantId, ticketId: t.id, type: "lembrete", data: { n, encerraEm }, internal: false, dedupKey: `lembrete:${t.id}:${desde.getTime()}:${n}` })) lembretes++;
      continue;
    }
    // Encerrar: resolvido por falta de retorno, numa transação que confere que nada mudou.
    const texto = textoDoEncerramento(regua);
    const feito = await prisma.$transaction(async (tx) => {
      const r = await tx.helpdeskTicket.updateMany({
        where: { id: t.id, tenantId, status: t.status, pendingSince: desde },
        data: { status: "RESOLVIDO", closedAt: agora, closingNote: texto, pendingSince: null, queueOrder: null, version: { increment: 1 } },
      });
      if (r.count !== 1) return false;
      const ciclo = await tx.helpdeskSlaCycle.findFirst({ where: { tenantId, ticketId: t.id, resolvedAt: null }, orderBy: { cycleNumber: "desc" } });
      if (ciclo) {
        const minutos = ciclo.pausedAt ? minutosUteisEntre(ciclo.pausedAt, agora, feriados) : 0;
        await tx.helpdeskSlaCycle.update({ where: { id: ciclo.id }, data: { resolvedAt: agora, pausedAt: null, pausedMinutes: { increment: minutos } } });
      }
      await tx.helpdeskEvent.create({ data: { tenantId, ticketId: t.id, actorId: null, type: "status", data: { from: t.status, to: "RESOLVIDO", solucao: texto, automatico: true }, internal: false, dedupKey: `encerrado_sem_retorno:${t.id}:${desde.getTime()}` } });
      return true;
    }).catch((err) => {
      if (isPrismaUniqueError(err)) return false;
      throw err;
    });
    if (feito) encerrados++;
  }

  // O resolvido que passou da janela fica Fechado; só histórico, sem aviso.
  const resolvidos = await prisma.helpdeskTicket.findMany({
    where: { tenantId, status: "RESOLVIDO", finalizedAt: null, closedAt: { not: null } },
    select: { id: true, closedAt: true },
    take: 2000,
  });
  for (const t of resolvidos) {
    if (!janelaFechou(saoPauloParts(t.closedAt!).dateKey, hoje, regua, feriados)) continue;
    const r = await prisma.helpdeskTicket.updateMany({ where: { id: t.id, tenantId, status: "RESOLVIDO", finalizedAt: null }, data: { finalizedAt: agora } });
    if (r.count === 1) {
      fechados++;
      await gravarEvento({ tenantId, ticketId: t.id, type: "fechado", data: { dias: regua.diasParaFechar }, internal: false, dedupKey: `fechado:${t.id}:${t.closedAt!.getTime()}`, jaDespachado: true });
    }
  }
  return { lembretes, encerrados, fechados };
}
