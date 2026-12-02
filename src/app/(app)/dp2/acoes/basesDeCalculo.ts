"use server";

// Bases de cálculo personalizadas (01/12/2026, funcionalidade-862). As regras
// estão em src/lib/dp2/basesDeCalculo.ts; o motor, em src/lib/dp2/mensal.ts.

import { revalidatePath } from "next/cache";
import type { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import type { EstadoDoDp2 } from "@/components/dp2/Formulario";
import { acesso, erro, texto } from "@/lib/dp2/acoesComuns";
import { formulaDaBase, lerBase } from "@/lib/dp2/basesDeCalculo";

const SO_QUEM_GERE = "Só quem gere o DP 2 mexe nas bases de cálculo.";

/** Cria ou altera uma base: código, nome e as rubricas que soma ou subtrai. */
export async function salvarBaseDeCalculoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_rubricas", "gerir");
  if (!a) return erro(SO_QUEM_GERE);
  const prisma = getPrisma();
  const rubricas = await prisma.dp2Rubrica.findMany({ where: { tenantId: a.tenantId }, select: { codigo: true, nome: true } });
  const lido = lerBase({ codigo: texto(fd, "codigo"), nome: texto(fd, "nome"), termos: texto(fd, "termos") }, new Set(rubricas.map((r) => r.codigo.toUpperCase())));
  if (!lido.ok) return erro(lido.erro);
  const b = lido.base;
  // O mesmo código altera a base que já existe.
  const id = (await prisma.dp2BaseDeCalculo.findFirst({ where: { tenantId: a.tenantId, codigo: b.codigo }, select: { id: true } }))?.id ?? "";
  const dados = { codigo: b.codigo, nome: b.nome, termos: b.termos as unknown as Prisma.InputJsonValue };
  let baseId = id;
  if (id) {
    const atual = await prisma.dp2BaseDeCalculo.findFirst({ where: { id, tenantId: a.tenantId }, select: { id: true } });
    if (!atual) return erro("Base não encontrada.");
    await prisma.dp2BaseDeCalculo.update({ where: { id }, data: dados });
  } else {
    baseId = (await prisma.dp2BaseDeCalculo.create({ data: { tenantId: a.tenantId, ...dados, criadoPorId: a.userId }, select: { id: true } })).id;
  }
  const formula = formulaDaBase(b, new Map(rubricas.map((r) => [r.codigo, r.nome])));
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.base_de_calculo_salva",
    entityType: "Dp2BaseDeCalculo",
    entityId: baseId,
    metadata: { nome: b.nome, codigo: b.codigo, formula },
  });
  revalidatePath("/dp2/rubricas");
  return { ok: true, texto: `Base ${b.codigo} salva: ${formula}. Recalcule as competências abertas para valer.` };
}

/** Exclui a base que nenhuma rubrica usa. */
export async function excluirBaseDeCalculoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_rubricas", "gerir");
  if (!a) return erro(SO_QUEM_GERE);
  const prisma = getPrisma();
  const b = await prisma.dp2BaseDeCalculo.findFirst({ where: { id: texto(fd, "baseId"), tenantId: a.tenantId } });
  if (!b) return erro("Base não encontrada.");
  const usando = await prisma.dp2Rubrica.findMany({ where: { tenantId: a.tenantId, baseDeCalculoId: b.id }, select: { codigo: true } });
  if (usando.length) return erro(`A base ${b.codigo} é usada pela(s) rubrica(s) ${usando.map((r) => r.codigo).join(", ")}: desligue antes de excluir.`);
  await prisma.dp2BaseDeCalculo.delete({ where: { id: b.id } });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.base_de_calculo_excluida", entityType: "Dp2BaseDeCalculo", entityId: b.id, metadata: { nome: b.nome, codigo: b.codigo } });
  revalidatePath("/dp2/rubricas");
  return { ok: true, texto: `Base ${b.codigo} excluída.` };
}

/**
 * Liga a rubrica a uma base (passa a se lançar em % sobre ela) ou desliga
 * (volta a ser de valor). Só rubrica livre ou a pensão alimentícia.
 */
export async function ligarRubricaABaseAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_rubricas", "gerir");
  if (!a) return erro(SO_QUEM_GERE);
  const prisma = getPrisma();
  const r = await prisma.dp2Rubrica.findFirst({ where: { id: texto(fd, "rubricaId"), tenantId: a.tenantId } });
  if (!r) return erro("Escolha a rubrica.");
  if (r.papel !== null && r.papel !== "PENSAO") return erro(`A ${r.codigo} é do motor (${r.nome}): só rubrica livre ou a pensão alimentícia se calcula sobre uma base.`);
  if (r.tipo === "INFORMATIVA") return erro("Rubrica informativa não se calcula sobre base.");
  const baseId = texto(fd, "baseId");
  const base = baseId ? await prisma.dp2BaseDeCalculo.findFirst({ where: { id: baseId, tenantId: a.tenantId } }) : null;
  if (baseId && !base) return erro("Base não encontrada.");
  // Os lançamentos já feitos por valor ficam: sem percentual, o motor usa o valor informado.
  await prisma.dp2Rubrica.update({ where: { id: r.id }, data: { baseDeCalculoId: base?.id ?? null, lancamento: base ? "PERCENTUAL" : "VALOR" } });
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: base ? "folha.rubrica_ligada_a_base" : "folha.rubrica_desligada_da_base",
    entityType: "Dp2Rubrica",
    entityId: r.id,
    metadata: { nome: r.nome, codigo: r.codigo, base: base?.codigo ?? null },
  });
  revalidatePath("/dp2/rubricas");
  return {
    ok: true,
    texto: base
      ? `${r.codigo} · ${r.nome} agora se lança em % sobre a base ${base.codigo} (${base.nome}): informe o percentual no lançamento ou na rubrica fixa do contrato.`
      : `${r.codigo} · ${r.nome} voltou a ser lançada por valor.`,
  };
}
