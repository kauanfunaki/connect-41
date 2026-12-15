// A gravação do ambiente do eSocial da empresa (15/12/2026, FUN-1353). As
// regras estão em ambiente.ts.

import { getPrisma } from "@/lib/prisma";
import { lerAmbiente, motivoParaNaoTrocar, planoDaTroca, SITUACAO_DE_TESTE, type AmbienteDoEsocial } from "./ambiente";

export async function ambienteDaEmpresa(tenantId: string, companyId: string): Promise<AmbienteDoEsocial | null> {
  const cfg = await getPrisma().dp2EmpresaConfig.findFirst({ where: { tenantId, companyId }, select: { esocialAmbiente: true } });
  return lerAmbiente(cfg?.esocialAmbiente);
}

export type ResultadoDaTroca = { ok: true; anterior: AmbienteDoEsocial | null; acertados: number; guardados: number } | { ok: false; erro: string };

/** Grava o ambiente, acerta o tpAmb dos eventos abertos e guarda como "Teste" os enviados no outro ambiente. */
export async function trocarAmbiente(tenantId: string, companyId: string, novo: AmbienteDoEsocial): Promise<ResultadoDaTroca> {
  const prisma = getPrisma();
  return prisma.$transaction(async (tx) => {
    const cfg = await tx.dp2EmpresaConfig.findFirst({ where: { tenantId, companyId }, select: { id: true, esocialAmbiente: true } });
    const anterior = lerAmbiente(cfg?.esocialAmbiente);
    const eventos = await tx.dp2EventoEsocial.findMany({ where: { tenantId, companyId }, select: { id: true, situacao: true, xml: true } });
    const motivo = motivoParaNaoTrocar(anterior, novo, eventos);
    if (motivo) return { ok: false as const, erro: motivo };
    const plano = planoDaTroca(novo, eventos);
    for (const e of plano.acertar) await tx.dp2EventoEsocial.update({ where: { id: e.id }, data: { xml: e.xml } });
    if (plano.guardar.length) {
      await tx.dp2EventoEsocial.updateMany({ where: { id: { in: plano.guardar.map((e) => e.id) } }, data: { situacao: SITUACAO_DE_TESTE } });
    }
    if (cfg) await tx.dp2EmpresaConfig.update({ where: { id: cfg.id }, data: { esocialAmbiente: novo } });
    else await tx.dp2EmpresaConfig.create({ data: { tenantId, companyId, esocialAmbiente: novo } });
    return { ok: true as const, anterior, acertados: plano.acertar.length, guardados: plano.guardar.length };
  });
}
