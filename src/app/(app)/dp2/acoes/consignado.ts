"use server";

// Empréstimo consignado (01/12/2026, funcionalidade-750): o contrato do
// colaborador. As regras estão em src/lib/dp2/consignado.ts.

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import type { EstadoDoDp2 } from "@/components/dp2/Formulario";
import { acesso, empresaDoEscritorio, erro, SEM_PERMISSAO, texto } from "@/lib/dp2/acoesComuns";
import { lerNumero } from "@/lib/dp2/entrada";
import { lerContrato } from "@/lib/dp2/consignado";

/** Cadastra o contrato do consignado de um colaborador da empresa. */
export async function cadastrarConsignadoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return SEM_PERMISSAO;
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const prisma = getPrisma();
  const pessoa = await prisma.person.findFirst({ where: { id: texto(fd, "personId"), tenantId: a.tenantId, currentCompanyId: companyId, dp2Vinculo: { isNot: null } }, select: { id: true, name: true } });
  if (!pessoa) return erro("Escolha um colaborador da empresa com contrato no DP 2.");
  const lido = lerContrato({
    instituicao: texto(fd, "instituicao"),
    nomeDaInstituicao: texto(fd, "nomeDaInstituicao"),
    contrato: texto(fd, "contrato"),
    valorParcela: lerNumero(texto(fd, "valorParcela")),
    parcelas: lerNumero(texto(fd, "parcelas")),
    primeira: texto(fd, "primeira"),
  });
  if (!lido.ok) return erro(lido.erro);
  const c = lido.contrato;
  if (await prisma.dp2Consignado.findFirst({ where: { tenantId: a.tenantId, personId: pessoa.id, contrato: c.contrato }, select: { id: true } })) {
    return erro(`O contrato ${c.contrato} já está cadastrado para ${pessoa.name}.`);
  }
  const criado = await prisma.dp2Consignado.create({ data: { tenantId: a.tenantId, companyId, personId: pessoa.id, ...c, criadoPorId: a.userId }, select: { id: true } });
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.consignado_cadastrado",
    entityType: "Dp2Consignado",
    entityId: criado.id,
    metadata: { nome: pessoa.name, instituicao: c.instituicao, contrato: c.contrato, valorParcela: c.valorParcela, parcelas: c.parcelas, primeira: c.primeira },
  });
  revalidatePath("/dp2/colaboradores");
  return { ok: true, texto: `Contrato ${c.contrato} de ${pessoa.name} cadastrado: ${c.parcelas} parcela(s) a partir de ${c.primeira.split("-").reverse().join("/")}. Recalcule as competências abertas desses meses.` };
}

/** Encerra (quitado ou cancelado) ou exclui o contrato. */
export async function encerrarConsignadoAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return SEM_PERMISSAO;
  const prisma = getPrisma();
  const c = await prisma.dp2Consignado.findFirst({ where: { id: texto(fd, "consignadoId"), tenantId: a.tenantId }, include: { person: { select: { name: true } } } });
  if (!c) return erro("Contrato não encontrado.");
  const recusa = await empresaDoEscritorio(a, c.companyId);
  if (recusa) return erro(recusa);
  const excluir = texto(fd, "como") === "excluir";
  if (excluir) await prisma.dp2Consignado.delete({ where: { id: c.id } });
  else await prisma.dp2Consignado.update({ where: { id: c.id }, data: { encerrado: true } });
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: excluir ? "folha.consignado_excluido" : "folha.consignado_encerrado",
    entityType: "Dp2Consignado",
    entityId: c.id,
    metadata: { nome: c.person.name, instituicao: c.instituicao, contrato: c.contrato },
  });
  revalidatePath("/dp2/colaboradores");
  return { ok: true, texto: excluir ? `Contrato ${c.contrato} excluído.` : `Contrato ${c.contrato} encerrado: não desconta mais.` };
}
