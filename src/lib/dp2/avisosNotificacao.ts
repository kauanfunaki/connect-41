// Os avisos de vencimento do DP 2 no sino do Connect (07/12/2026,
// funcionalidade-757): o que o Painel do DP 2 lista também chega a quem cuida
// da empresa, uma vez por aviso (a chave leva a pessoa, o tipo e a data).
//
// Quem recebe: o responsável pelo DP 2 (ou pelo DP) no serviço da empresa,
// depois o responsável pela empresa; sem nenhum dos dois, o setor DP 2.

import { getPrisma } from "@/lib/prisma";
import { notifySector, notifyUser } from "@/lib/notifications";
import { NOME_DO_AVISO, type Aviso } from "./avisos";
import { avisosDasEmpresas } from "./servidor";

const br = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");

/** A frase do sino: curta, com o que vence, de quem, onde e quando. */
export function mensagemDoAviso(a: Pick<Aviso, "tipo" | "nome" | "data" | "vencido" | "texto">, empresa: string): string {
  if (a.tipo === "DOCUMENTO") return `${a.texto.split(":")[0]} — ${a.nome} (${empresa}). Veja no Painel do DP 2.`;
  return `${NOME_DO_AVISO[a.tipo]} de ${a.nome} (${empresa}) ${a.vencido ? "venceu em" : "vence em"} ${br(a.data)}. Veja no Painel do DP 2.`;
}

/** A chave do disparo: um aviso por pessoa, tipo e data, uma vez só. */
export const chaveDoAviso = (a: Pick<Aviso, "personId" | "tipo" | "data" | "ref">) => `DP2_AVISO:${a.personId}:${a.tipo}:${a.data}${a.ref ? `:${a.ref}` : ""}`;

export async function notificarAvisosDoDp2(tenantId: string, hoje: string, reservar: (chave: string) => Promise<boolean>): Promise<number> {
  const prisma = getPrisma();
  const empresasComDp2 = await prisma.dp2Vinculo.findMany({ where: { tenantId }, select: { companyId: true }, distinct: ["companyId"] });
  const ids = empresasComDp2.map((e) => e.companyId);
  if (ids.length === 0) return 0;
  const avisos = await avisosDasEmpresas(tenantId, ids, hoje);
  if (avisos.length === 0) return 0;

  const [empresas, servicos] = await Promise.all([
    prisma.company.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, name: true, displayName: true, responsibleUserId: true } }),
    prisma.companyService.findMany({
      where: { tenantId, companyId: { in: ids }, sectorCode: { in: ["dp2", "dp"] }, status: "ACTIVE", responsibleUserId: { not: null } },
      select: { companyId: true, sectorCode: true, responsibleUserId: true },
    }),
  ]);
  const empresaPorId = new Map(empresas.map((e) => [e.id, e]));

  let enviados = 0;
  for (const a of avisos) {
    if (!(await reservar(chaveDoAviso(a)))) continue;
    const empresa = empresaPorId.get(a.companyId);
    const aviso = { tenantId, type: "DP2_AVISO", message: mensagemDoAviso(a, empresa?.displayName || empresa?.name || "empresa"), entityType: "PERSON" as const, entityId: a.personId };
    const doServico = servicos.filter((s) => s.companyId === a.companyId);
    const responsavel =
      doServico.find((s) => s.sectorCode === "dp2")?.responsibleUserId ?? doServico.find((s) => s.sectorCode === "dp")?.responsibleUserId ?? empresa?.responsibleUserId ?? null;
    if (responsavel) await notifyUser(responsavel, aviso);
    else await notifySector("dp2", aviso);
    enviados++;
  }
  return enviados;
}
