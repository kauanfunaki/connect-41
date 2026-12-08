"use server";

// As naturezas do eSocial das rubricas do motor, pelo papel (07/12/2026, achado
// do envio do S-1010 na produção restrita): as rubricas padrão nasciam sem
// natureza e o S-1010 ficava com uma pendência por rubrica. O mapa está em
// src/lib/dp2/esocial/leitorDeRubricas.ts e só cobre os códigos inequívocos.

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import type { EstadoDoDp2 } from "@/components/dp2/Formulario";
import { acesso, erro } from "@/lib/dp2/acoesComuns";
import { naturezasConhecidas } from "@/lib/dp2/esocial/leitorDeRubricas";

/** Preenche a natureza das rubricas em branco cujo papel tem natureza certa. Não mexe nas já preenchidas. */
export async function preencherNaturezasAction(): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_rubricas", "gerir");
  if (!a) return erro("Só quem gere o DP 2 mexe nas rubricas.");
  const prisma = getPrisma();
  const rubricas = await prisma.dp2Rubrica.findMany({ where: { tenantId: a.tenantId, ativa: true }, select: { id: true, codigo: true, papel: true, naturezaEsocial: true } });
  const preencher = naturezasConhecidas(rubricas);
  if (preencher.length === 0) return erro("Nenhuma rubrica em branco tem natureza certa pelo papel. As que faltam são escolha do escritório.");
  await prisma.$transaction(
    preencher.map((p) => prisma.dp2Rubrica.updateMany({ where: { id: p.id, tenantId: a.tenantId, OR: [{ naturezaEsocial: null }, { naturezaEsocial: "" }] }, data: { naturezaEsocial: p.natureza } }))
  );
  const codigo = new Map(rubricas.map((r) => [r.id, r.codigo]));
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.naturezas_preenchidas",
    entityType: "Dp2Rubrica",
    metadata: { rubricas: preencher.map((p) => ({ codigo: codigo.get(p.id), natureza: p.natureza })) },
  });
  revalidatePath("/dp2/rubricas");
  revalidatePath("/dp2/esocial");
  const faltam = rubricas.length - preencher.length - rubricas.filter((r) => r.naturezaEsocial?.trim()).length;
  const resto = faltam > 0 ? ` ${faltam} continuam em branco: a natureza delas depende da escolha do escritório.` : "";
  return { ok: true, texto: `${preencher.length} natureza(s) preenchida(s) pelo papel da rubrica.${resto} Gere as tabelas do eSocial de novo para o S-1010 sair com elas.` };
}
