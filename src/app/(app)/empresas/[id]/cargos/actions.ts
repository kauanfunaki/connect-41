"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, canWrite, podeExcluir } from "@/lib/auth/context";
import { scopedCompanyWhere } from "@/lib/auth/scope";
import { canViewSensitiveField } from "@/lib/auth/sensitiveFields";
import { isPrismaUniqueError } from "@/lib/prismaErrors";
import { CargoSeniority } from "@/generated/prisma/enums";

export type CargoState = { error: string } | null;

function pick(form: FormData, key: string): string | null {
  return (form.get(key) as string)?.trim() || null;
}

// Sem a permissão de ver salário, a faixa fica fora da gravação: no cargo novo
// ela nasce vazia, e no que já existe continua como estava (BUG-1363).
function cargoData(form: FormData, podeSalario: boolean) {
  const seniorityRaw = pick(form, "seniority");
  return {
    name:                   (form.get("name") as string)?.trim(),
    area:                   pick(form, "area"),
    // Família é normalizada (trim + capitalização preservada) mas não
    // padronizada por catálogo — a matriz agrupa por texto exato, então a
    // consistência é responsabilidade de quem cadastra. O relatório de
    // nomenclatura ajuda a achar divergência.
    family:                 pick(form, "family"),
    seniority:
      seniorityRaw && (Object.values(CargoSeniority) as string[]).includes(seniorityRaw)
        ? (seniorityRaw as CargoSeniority)
        : null,
    description:            pick(form, "description"),
    technicalRequirements:  pick(form, "technicalRequirements"),
    behavioralRequirements: pick(form, "behavioralRequirements"),
    ...(podeSalario && {
      salaryRangeMin:       pick(form, "salaryRangeMin"),
      salaryRangeMid:       pick(form, "salaryRangeMid"),
      salaryRangeMax:       pick(form, "salaryRangeMax"),
    }),
  };
}

async function assertCompanyInScope(tenantId: string, companyId: string, ctx: Awaited<ReturnType<typeof getAuthContext>>) {
  const prisma = getPrisma();
  const company = await prisma.company.findFirst({
    where: { id: companyId, ...(await scopedCompanyWhere(ctx)) },
    select: { id: true },
  });
  return !!company;
}

export async function criarCargo(_prev: CargoState, form: FormData): Promise<CargoState> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: "Não autenticado" };
  if (!canWrite(ctx.role)) return { error: "Sem permissão para criar cargos." };

  const companyId = form.get("companyId") as string;
  if (!companyId || !(await assertCompanyInScope(ctx.tenantId, companyId, ctx))) {
    return { error: "Empresa não encontrada ou fora do seu escopo." };
  }

  const data = cargoData(form, await canViewSensitiveField(ctx, "SALARIO"));
  if (!data.name) return { error: "Nome do cargo é obrigatório" };

  const prisma = getPrisma();
  try {
    await prisma.cargo.create({ data: { tenantId: ctx.tenantId, companyId, ...data } });
  } catch (err) {
    if (isPrismaUniqueError(err)) {
      return { error: `Já existe um cargo "${data.name}" nesta empresa.` };
    }
    console.error("[criarCargo]", err);
    return { error: "Erro ao criar cargo. Tente novamente." };
  }

  revalidatePath(`/empresas/${companyId}/cargos`);
  redirect(`/empresas/${companyId}/cargos`);
}

export async function atualizarCargo(_prev: CargoState, form: FormData): Promise<CargoState> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: "Não autenticado" };
  if (!canWrite(ctx.role)) return { error: "Sem permissão para editar cargos." };

  const id = form.get("id") as string;
  const companyId = form.get("companyId") as string;
  if (!companyId || !(await assertCompanyInScope(ctx.tenantId, companyId, ctx))) {
    return { error: "Empresa não encontrada ou fora do seu escopo." };
  }

  const data = cargoData(form, await canViewSensitiveField(ctx, "SALARIO"));
  if (!data.name) return { error: "Nome do cargo é obrigatório" };

  const prisma = getPrisma();
  const existing = await prisma.cargo.findFirst({ where: { id, tenantId: ctx.tenantId, companyId } });
  if (!existing) return { error: "Cargo não encontrado." };

  try {
    await prisma.cargo.update({ where: { id }, data });
  } catch (err) {
    if (isPrismaUniqueError(err)) {
      return { error: `Já existe um cargo "${data.name}" nesta empresa.` };
    }
    console.error("[atualizarCargo]", err);
    return { error: "Erro ao atualizar cargo." };
  }

  revalidatePath(`/empresas/${companyId}/cargos`);
  redirect(`/empresas/${companyId}/cargos`);
}

export async function excluirCargo(id: string, companyId: string): Promise<void> {
  const ctx = await getAuthContext();
  // Excluir: só o administrador (13/10/2026). Antes, também o gestor de setor (canWrite).
  if (!ctx.tenantId || !podeExcluir(ctx) || !canWrite(ctx.role)) return;
  if (!(await assertCompanyInScope(ctx.tenantId, companyId, ctx))) return;

  const prisma = getPrisma();
  const existing = await prisma.cargo.findFirst({ where: { id, tenantId: ctx.tenantId, companyId } });
  if (!existing) return;

  try {
    await prisma.cargo.delete({ where: { id } });
  } catch (err) {
    console.error("[excluirCargo]", err);
    return;
  }

  revalidatePath(`/empresas/${companyId}/cargos`);
}
