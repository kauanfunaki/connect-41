"use server";

// Cadastro dos dependentes pelo nome no DP 2 (07/12/2026, achados da validação
// das funcionalidades 762 e 776). A regra está em src/lib/dp2/dependentes.ts.

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { hojeIso } from "@/lib/datas/calendario";
import type { EstadoDoDp2 } from "@/components/dp2/Formulario";
import { acesso, empresaDoEscritorio, erro, marcado, semAcesso, texto } from "@/lib/dp2/acoesComuns";
import { lerDependente } from "@/lib/dp2/dependentes";

/** Cadastra um dependente de um colaborador da empresa. */
export async function cadastrarDependenteAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const prisma = getPrisma();
  const pessoa = await prisma.person.findFirst({ where: { id: texto(fd, "personId"), tenantId: a.tenantId, currentCompanyId: companyId, dp2Vinculo: { isNot: null } }, select: { id: true, name: true } });
  if (!pessoa) return erro("Escolha um colaborador da empresa com contrato no DP 2.");
  const lido = lerDependente(
    { nome: texto(fd, "nome"), cpf: texto(fd, "cpf"), nascimento: texto(fd, "nascimento"), parentesco: texto(fd, "parentesco"), irrf: marcado(fd, "irrf"), salarioFamilia: marcado(fd, "salarioFamilia") },
    hojeIso()
  );
  if (!lido.ok) return erro(lido.erro);
  const d = lido.dependente;
  if (d.cpf && (await prisma.dependente.findFirst({ where: { tenantId: a.tenantId, personId: pessoa.id, cpf: d.cpf }, select: { id: true } }))) {
    return erro(`${pessoa.name} já tem um dependente com este CPF.`);
  }
  const criado = await prisma.dependente.create({
    data: {
      tenantId: a.tenantId,
      personId: pessoa.id,
      name: d.nome,
      cpf: d.cpf,
      birthDate: d.nascimento ? new Date(`${d.nascimento}T00:00:00Z`) : null,
      relationship: d.parentesco,
      isIRDependent: d.irrf,
      isSalarioFamilia: d.salarioFamilia,
    },
    select: { id: true },
  });
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.dependente_cadastrado",
    entityType: "Person",
    entityId: pessoa.id,
    metadata: { dependenteId: criado.id, nome: d.nome, parentesco: d.parentesco, irrf: d.irrf, salarioFamilia: d.salarioFamilia },
  });
  revalidatePath("/dp2/colaboradores");
  const conta = d.irrf || d.salarioFamilia ? ' Para o cálculo contar, use "Atualizar os contratos" em Dependentes: vencimentos.' : "";
  return { ok: true, texto: `${d.nome} cadastrado(a) como dependente de ${pessoa.name}.${conta}` };
}

/** Exclui o dependente, se ele não estiver numa adesão a plano de saúde. */
export async function excluirDependenteAction(_: EstadoDoDp2, fd: FormData): Promise<EstadoDoDp2> {
  const a = await acesso("dp2_colaboradores", "agir");
  if (!a) return semAcesso("dp2_colaboradores", "agir");
  const companyId = texto(fd, "companyId");
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return erro(recusa);
  const prisma = getPrisma();
  const d = await prisma.dependente.findFirst({
    where: { id: texto(fd, "dependenteId"), tenantId: a.tenantId, person: { currentCompanyId: companyId } },
    select: { id: true, name: true, personId: true, person: { select: { name: true } } },
  });
  if (!d) return erro("Dependente não encontrado nesta empresa.");
  const adesoes = await prisma.dp2AdesaoAoPlano.findMany({ where: { tenantId: a.tenantId, personId: d.personId }, select: { dependentes: true, plano: { select: { nome: true } } } });
  const noPlano = adesoes.find((ad) => Array.isArray(ad.dependentes) && (ad.dependentes as unknown[]).includes(d.id));
  if (noPlano) return erro(`${d.name} está no plano ${noPlano.plano.nome}: exclua ou refaça a adesão antes.`);
  await prisma.dependente.delete({ where: { id: d.id } });
  await logAudit({ tenantId: a.tenantId, userId: a.userId, action: "folha.dependente_excluido", entityType: "Person", entityId: d.personId, metadata: { dependenteId: d.id, nome: d.name } });
  revalidatePath("/dp2/colaboradores");
  return { ok: true, texto: `${d.name} saiu dos dependentes de ${d.person.name}.` };
}
