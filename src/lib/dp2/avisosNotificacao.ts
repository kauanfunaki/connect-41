// Os avisos de vencimento do DP 2 no sino do Connect (07/12/2026,
// funcionalidade-757): o que o Painel do DP lista também chega a quem cuida
// da empresa, uma vez por aviso (a chave leva a pessoa, o tipo e a data).
//
// Quem recebe: os responsáveis pelo DP no serviço da empresa (todos, desde
// 09/12/2026, MEL-1283), depois o responsável pela empresa; sem nenhum, o
// setor DP.
//
// O setor DP desde 07/12/2026 (MIG-1173, etapa 1 do DP único): as telas do
// DP 2 passaram ao DP, e quem era do DP 2 ganhou o DP na migration
// 20261207180000_dp_unico_etapa_1. Na etapa 5 (20261208012000) o serviço
// "dp2" da empresa passou ao "dp" (onde a empresa tinha os dois, ficou o do DP).

import { getPrisma } from "@/lib/prisma";
import { notifySector, notifyUser } from "@/lib/notifications";
import { NOME_DO_AVISO, type Aviso } from "./avisos";
import { avisosDasEmpresas } from "./servidor";
import { responsaveisDasEmpresas } from "@/lib/empresas/responsaveisDoServicoServidor";

const br = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");

/** A frase do sino: curta, com o que vence, de quem, onde e quando. */
export function mensagemDoAviso(a: Pick<Aviso, "tipo" | "nome" | "data" | "vencido" | "texto">, empresa: string): string {
  if (a.tipo === "DOCUMENTO") return `${a.texto.split(":")[0]} — ${a.nome} (${empresa}). Veja no Painel do DP.`;
  return `${NOME_DO_AVISO[a.tipo]} de ${a.nome} (${empresa}) ${a.vencido ? "venceu em" : "vence em"} ${br(a.data)}. Veja no Painel do DP.`;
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

  const [empresas, doDp] = await Promise.all([
    prisma.company.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, name: true, displayName: true, responsibleUserId: true } }),
    responsaveisDasEmpresas(tenantId, ids, "dp"),
  ]);
  const empresaPorId = new Map(empresas.map((e) => [e.id, e]));

  let enviados = 0;
  for (const a of avisos) {
    if (!(await reservar(chaveDoAviso(a)))) continue;
    const empresa = empresaPorId.get(a.companyId);
    const aviso = { tenantId, type: "DP2_AVISO", message: mensagemDoAviso(a, empresa?.displayName || empresa?.name || "empresa"), entityType: "PERSON" as const, entityId: a.personId };
    const pessoas = destinatariosDoAvisoDoDp(doDp.get(a.companyId) ?? [], empresa?.responsibleUserId);
    if (pessoas.length > 0) for (const id of pessoas) await notifyUser(id, aviso);
    else await notifySector("dp", aviso);
    enviados++;
  }
  return enviados;
}

/**
 * Quem recebe o aviso: todos os responsáveis do DP no serviço da empresa
 * (09/12/2026, MEL-1283, escolha 1.2); sem nenhum, o responsável pela empresa;
 * vazio manda para o setor DP.
 */
export function destinatariosDoAvisoDoDp(responsaveisDoDp: readonly string[], responsavelDaEmpresa: string | null | undefined): string[] {
  if (responsaveisDoDp.length > 0) return [...responsaveisDoDp];
  return responsavelDaEmpresa ? [responsavelDaEmpresa] : [];
}
