// Rotina automática do DP 2 (30/11/2026, funcionalidade-765): no dia do mês
// configurado na empresa, abre a competência mensal do mês e, se marcado,
// calcula. As rubricas fixas dos contratos entram no cálculo sozinhas. Roda no
// agendador interno (src/lib/alerts.ts), uma vez por mês por empresa.

import { logAudit } from "@/lib/audit";
import { hojeIso } from "@/lib/datas/calendario";
import { getPrisma } from "@/lib/prisma";
import { calcularCompetencia, garantirRubricas } from "./servidor";
import { rotinaDeveRodar } from "./utilitarios";
import { lancarHorasExtrasDaCompetencia } from "@/lib/dp/horasExtrasServidor";
import { lancarFaltasDaCompetencia } from "@/lib/dp2/ausenciasServidor";

export async function executarRotinasDoDp2(hoje: string = hojeIso()): Promise<{ abertas: number; calculadas: number; falhas: number }> {
  const prisma = getPrisma();
  const configs = await prisma.dp2EmpresaConfig.findMany({ where: { rotinaDia: { not: null } }, select: { tenantId: true, companyId: true, rotinaDia: true, rotinaCalcular: true, rotinaUltima: true } });
  let abertas = 0;
  let calculadas = 0;
  let falhas = 0;
  for (const c of configs) {
    const { roda, competencia } = rotinaDeveRodar({ companyId: c.companyId, dia: c.rotinaDia!, calcular: c.rotinaCalcular, ultima: c.rotinaUltima }, hoje);
    if (!roda) continue;
    const [ano, mes] = competencia.split("-").map(Number);
    try {
      // Marca antes de rodar: uma falha não fica repetindo a cada 15 minutos.
      await prisma.dp2EmpresaConfig.update({ where: { companyId: c.companyId }, data: { rotinaUltima: competencia } });
      await garantirRubricas(c.tenantId);
      let comp = await prisma.dp2Competencia.findFirst({ where: { tenantId: c.tenantId, companyId: c.companyId, ano, mes, tipo: "MENSAL" }, select: { id: true, situacao: true } });
      if (!comp) {
        comp = await prisma.dp2Competencia.create({ data: { tenantId: c.tenantId, companyId: c.companyId, ano, mes, tipo: "MENSAL" }, select: { id: true, situacao: true } });
        abertas++;
        await logAudit({ tenantId: c.tenantId, rotina: "rotinaDoDp2", action: "folha.competencia_aberta", entityType: "Dp2Competencia", entityId: comp.id, metadata: { companyId: c.companyId, ano, mes, tipo: "MENSAL", rotinaAutomatica: true } });
        // As horas extras aprovadas do mês que esperavam a competência (etapa 3 do
        // DP único) e as faltas injustificadas lançadas no DP (08/12/2026).
        await lancarHorasExtrasDaCompetencia(c.tenantId, comp.id, null);
        await lancarFaltasDaCompetencia(c.tenantId, comp.id, null);
      }
      let resultado: string | null = null;
      if (c.rotinaCalcular && comp.situacao !== "FECHADA") {
        const r = await calcularCompetencia(c.tenantId, comp.id);
        if (r.ok) {
          calculadas++;
          resultado = `${r.totais.pessoas} pessoa(s)`;
        } else {
          falhas++;
          resultado = r.erro;
        }
      }
      await logAudit({ tenantId: c.tenantId, rotina: "rotinaDoDp2", action: "folha.rotina_automatica", entityType: "Dp2Competencia", entityId: comp.id, metadata: { companyId: c.companyId, competencia, calculou: c.rotinaCalcular, resultado } });
    } catch (e) {
      falhas++;
      console.error("[dp2/rotina] falha na empresa", c.companyId, e);
    }
  }
  return { abertas, calculadas, falhas };
}
