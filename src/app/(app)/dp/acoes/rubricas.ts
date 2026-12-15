"use server";

// Excluir e desativar rubrica (15/12/2026, MEL-1349, item 7). Só a livre (do
// escritório) se exclui, e só a que nunca foi usada; a usada se desativa
// (`ativa`), e o histórico fica. A regra é `decidirExclusao`
// (lib/dp2/exclusaoDeRubrica), a mesma que a tela usa para mostrar
// "Excluir" ou "Desativar" no "⋯". Quem pode: quem gere as rubricas, como no
// salvar (`acesso("dp2_rubricas", "gerir")`).

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import type { EstadoDoDp2 } from "@/components/dp2/Formulario";
import { acesso, erro, texto } from "@/lib/dp2/acoesComuns";
import { decidirExclusao, descreverUso } from "@/lib/dp2/exclusaoDeRubrica";
import { usoDasRubricas } from "@/lib/dp2/usoDaRubrica";

const SEM_PERMISSAO = "Só quem gere o DP mexe nas rubricas.";

async function rubricaDoEscritorio(tenantId: string, id: string) {
  if (!id) return null;
  return getPrisma().dp2Rubrica.findFirst({ where: { id, tenantId }, select: { id: true, codigo: true, nome: true, papel: true, ativa: true } });
}

export async function excluirRubricaAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_rubricas", "gerir");
  if (!a) return erro(SEM_PERMISSAO);
  const rubrica = await rubricaDoEscritorio(a.tenantId, texto(fd, "id"));
  if (!rubrica) return erro("Rubrica não encontrada.");
  const uso = (await usoDasRubricas(a.tenantId, [rubrica])).get(rubrica.id)!;
  const decisao = decidirExclusao(rubrica, uso);
  if (!decisao.pode) return erro(decisao.motivo);
  try {
    await getPrisma().dp2Rubrica.delete({ where: { id: rubrica.id } });
  } catch (e) {
    // Um lançamento ou uma fixa entrou entre a conta e o apagar: a chave recusa.
    if (/P2003|Foreign key/i.test(e instanceof Error ? e.message : String(e))) return erro(`A ${rubrica.codigo} acabou de ser usada: desative-a em vez de excluir.`);
    throw e;
  }
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.rubrica_excluida",
    entityType: "Dp2Rubrica",
    entityId: rubrica.id,
    metadata: { codigo: rubrica.codigo, nome: rubrica.nome },
  });
  revalidatePath("/dp/rubricas");
  return { ok: true, texto: `Rubrica ${rubrica.codigo} excluída. Se ela já foi ao eSocial (S-1010), exclua-a lá também.` };
}

export async function desativarRubricaAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_rubricas", "gerir");
  if (!a) return erro(SEM_PERMISSAO);
  const rubrica = await rubricaDoEscritorio(a.tenantId, texto(fd, "id"));
  if (!rubrica) return erro("Rubrica não encontrada.");
  if (rubrica.papel !== null) return erro(`A ${rubrica.codigo} é do motor: tem papel no cálculo e não se desativa por aqui.`);
  if (!rubrica.ativa) return { ok: true, texto: `A ${rubrica.codigo} já estava desativada.` };
  const uso = (await usoDasRubricas(a.tenantId, [rubrica])).get(rubrica.id)!;
  await getPrisma().dp2Rubrica.update({ where: { id: rubrica.id }, data: { ativa: false } });
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.rubrica_desativada",
    entityType: "Dp2Rubrica",
    entityId: rubrica.id,
    metadata: { codigo: rubrica.codigo, nome: rubrica.nome, uso: descreverUso(uso) || null },
  });
  revalidatePath("/dp/rubricas");
  return { ok: true, texto: `Rubrica ${rubrica.codigo} desativada: não aparece mais para lançar. Para voltar, abra a rubrica e marque "Ativa".` };
}
