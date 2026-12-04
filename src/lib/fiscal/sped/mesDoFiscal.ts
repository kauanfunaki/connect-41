// O mês de uma empresa nas telas do Fiscal que juntam o Connect e o motor
// (04/12/2026, MIG-1056): o Progresso e o Executar.
//
// A empresa é a do Connect, escolhida como nas etapas do SPED (a faixa
// "Trabalhando em", a URL, a última aberta); o motor entra por ela: a raiz são
// os 8 primeiros dígitos do CNPJ e o estabelecimento é o do mesmo CNPJ no
// motor. Sem motor, sem a raiz liberada ou sem o estabelecimento lá, as partes
// do motor ficam de fora com o motivo, e o resto da tela segue.

import "server-only";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, canViewSector } from "@/lib/auth/context";
import { scopedCompanyWhere } from "@/lib/auth/scope";
import { getTenantModuleStates } from "@/lib/modules";
import { escolherEmpresaDaTela } from "@/lib/empresas/ultimaEmpresa";
import { ErroDoMotor } from "@/lib/sped/motor";
import { abrirMotor, estabelecimentosDaRaiz, type MotorDoEscritorio } from "@/lib/fiscal/motor/servidor";
import { competenciaPadrao, type ContextoDoMotor, type EstabelecimentoVisivel } from "@/lib/fiscal/motor/estabelecimentos";

const MES = /^\d{4}-(0[1-9]|1[0-2])$/;

/** A competência mensal da URL; o ano sozinho vira janeiro dele; o resto, a padrão (o mês anterior). */
export function competenciaDoMes(valor: string | string[] | undefined): string {
  const v = Array.isArray(valor) ? valor[0] : valor;
  if (v && MES.test(v)) return v;
  if (v && /^20\d{2}$/.test(v)) return `${v}-01`;
  return competenciaPadrao();
}

export async function escolherEmpresaDoMes(params: Record<string, string | string[] | undefined>) {
  const ctx = await getAuthContext();
  const [empresasDb, estados] = await Promise.all([
    getPrisma().company.findMany({ where: { ...await scopedCompanyWhere(ctx), status: { in: ["ACTIVE", "PROSPECT"] }, cnpj: { not: null } }, orderBy: { name: "asc" }, select: { id: true, name: true, displayName: true, cnpj: true } }),
    getTenantModuleStates(ctx.tenantId),
  ]);
  const modulos = estados.filter((m) => m.enabled && canViewSector(ctx, m.sectorCodes)).map((m) => m.code);
  const empresas = empresasDb.filter((e) => /^\d{14}$/.test(e.cnpj?.replace(/\D/g, "") ?? "")).map((e) => ({ id: e.id, nome: e.displayName || e.name, cnpj: e.cnpj!.replace(/\D/g, "") }));
  const selecao = await escolherEmpresaDaTela(ctx, typeof params.empresa === "string" ? params.empresa : null, empresas, { comFoco: true });
  return { ctx, modulos, empresa: selecao.empresa, escolha: selecao.escolha, foco: selecao.foco, competencia: competenciaDoMes(params.competencia) };
}

export type MotorDaEmpresa =
  | { motor: MotorDoEscritorio; contexto: ContextoDoMotor; estabelecimento: EstabelecimentoVisivel | null; motivo: string | null }
  | { motor: null; contexto: null; estabelecimento: null; motivo: string };

/** O motor do escritório recortado na empresa e no mês. `motivo` diz o que faltou. */
export async function motorDaEmpresa(tenantId: string, empresa: { id: string; cnpj: string }, competencia: string): Promise<MotorDaEmpresa> {
  const motor = await abrirMotor(tenantId);
  if (!motor) return { motor: null, contexto: null, estabelecimento: null, motivo: "O motor SPED não está ligado neste escritório." };
  const raiz = empresa.cnpj.slice(0, 8);
  if (!motor.raizes.includes(raiz)) return { motor: null, contexto: null, estabelecimento: null, motivo: "A raiz do CNPJ desta empresa não está liberada no motor SPED." };
  try {
    const mapa = await estabelecimentosDaRaiz(tenantId, raiz);
    const estabelecimento = mapa.visiveis.find((e) => e.companyId === empresa.id) ?? null;
    return { motor, contexto: { raiz, estabelecimentoId: estabelecimento?.id ?? null, competencia }, estabelecimento, motivo: estabelecimento ? null : "Esta empresa não está cadastrada no motor SPED." };
  } catch (err) {
    if (!(err instanceof ErroDoMotor)) console.error("[fiscal/mes] estabelecimentos", err);
    return { motor: null, contexto: null, estabelecimento: null, motivo: err instanceof ErroDoMotor ? err.message : "Não foi possível ler os estabelecimentos no motor SPED." };
  }
}
