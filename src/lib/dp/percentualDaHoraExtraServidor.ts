// O percentual que a folha vai pagar na hora extra da pessoa (09/12/2026,
// MEL-1280, H2): a janela de lançar diz "Percentual da convenção: 50% em dia
// útil, 100% em domingo e feriado", lido da convenção da empresa no DP — a
// mesma que `lancarHoraExtraNaFolha` usa. O texto está em `filaDeHorasExtras.ts`.

import { getPrisma } from "@/lib/prisma";
import type { scopedPersonWhere } from "@/lib/auth/scope";
import { percentuaisDaConvencao } from "./horasExtrasServidor";
import { PERCENTUAL_PADRAO, SEM_CONVENCAO, textoDoPercentual } from "./filaDeHorasExtras";

/** O texto do percentual para a pessoa, dentro do escopo de quem pede (`escopo`). */
export async function percentualDaHoraExtraDaPessoa(tenantId: string, personId: string, escopo: Awaited<ReturnType<typeof scopedPersonWhere>>): Promise<string> {
  const prisma = getPrisma();
  const p = await prisma.person.findFirst({ where: { ...escopo, id: personId, tenantId }, select: { currentCompanyId: true, dp2Vinculo: { select: { companyId: true } } } });
  if (!p) return PERCENTUAL_PADRAO;
  // A folha lê a convenção da empresa do contrato; sem contrato, a da ficha.
  const companyId = p.dp2Vinculo?.companyId ?? p.currentCompanyId;
  if (!companyId) return PERCENTUAL_PADRAO;
  const cfg = await prisma.dp2EmpresaConfig.findFirst({
    where: { tenantId, companyId },
    select: { convencao: { select: { nome: true, he50: true, he100: true, heSabado: true, heFeriado: true, heExcedenteHoras: true, heExcedente: true } } },
  });
  return cfg?.convencao ? textoDoPercentual(percentuaisDaConvencao(cfg.convencao), cfg.convencao.nome) : SEM_CONVENCAO;
}
