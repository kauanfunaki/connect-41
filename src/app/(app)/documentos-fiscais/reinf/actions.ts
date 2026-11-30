"use server";

// A EFD-Reinf da empresa (30/11/2026, funcionalidade-902): registrar o
// fechamento da série (R-2099 ou R-4099) com o recibo, e desfazer o registro.
// Quem pode: quem age no setor que opera os Documentos fiscais, na empresa do
// seu escopo.

import { revalidatePath } from "next/cache";
import { getAuthContext, canActOnSector } from "@/lib/auth/context";
import { scopedCompanyWhere } from "@/lib/auth/scope";
import { isModuleEnabled, setoresDoModulo } from "@/lib/modules";
import { logAudit } from "@/lib/audit";
import { getPrisma } from "@/lib/prisma";
import { hojeIso } from "@/lib/datas/calendario";
import { ROTULO_DA_SERIE, lerRegistroDoFechamento } from "@/lib/fiscal/reinf/apuracao";
import { apagarFechamento, registrarFechamento } from "@/lib/fiscal/reinf/servidor";

const SECTOR = "fiscal";
const MODULE = "fiscal_documentos";
const ROTA = "/documentos-fiscais/reinf";

type Resultado = { ok: true } | { ok: false; erro: string };

async function contexto() {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return null;
  if (!canActOnSector(ctx, (await setoresDoModulo(ctx.tenantId, MODULE)) ?? SECTOR)) return null;
  if (!(await isModuleEnabled(ctx.tenantId, MODULE))) return null;
  return ctx;
}

const texto = (form: FormData, campo: string) => {
  const v = form.get(campo);
  return typeof v === "string" ? v : undefined;
};

export async function registrarFechamentoDaReinfAction(form: FormData): Promise<Resultado> {
  const ctx = await contexto();
  if (!ctx) return { ok: false, erro: "Você não tem permissão para registrar o fechamento da Reinf." };
  const companyId = texto(form, "companyId");
  const empresa = companyId
    ? await getPrisma().company.findFirst({ where: { id: companyId, ...(await scopedCompanyWhere(ctx)) }, select: { id: true, cnpj: true } })
    : null;
  if (!empresa) return { ok: false, erro: "Empresa não encontrada ou fora do seu escopo." };
  if (!empresa.cnpj || empresa.cnpj.replace(/\D/g, "").length !== 14) return { ok: false, erro: "A empresa não tem CNPJ no cadastro: a Reinf é por CNPJ." };
  const lido = lerRegistroDoFechamento(
    { serie: texto(form, "serie"), competencia: texto(form, "competencia"), recibo: texto(form, "recibo"), enviadoEm: texto(form, "enviadoEm"), semMovimento: texto(form, "semMovimento") },
    hojeIso()
  );
  if (!lido.ok) return lido;
  const r = await registrarFechamento({ tenantId: ctx.tenantId, userId: ctx.userId, companyId: empresa.id, cnpj: empresa.cnpj, ...lido });
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "fiscal.reinf.fechamento_registrado",
    entityType: "FiscalReinfFechamento",
    entityId: r.id,
    metadata: { companyId: empresa.id, competencia: lido.competencia, fechamento: ROTULO_DA_SERIE[lido.serie].fechamento, recibo: lido.recibo, enviadoEm: lido.enviadoEm, semMovimento: lido.semMovimento, ...r.resumo },
  });
  revalidatePath(ROTA);
  return { ok: true };
}

export async function desfazerFechamentoDaReinfAction(id: string): Promise<Resultado> {
  const ctx = await contexto();
  if (!ctx) return { ok: false, erro: "Você não tem permissão para mexer no fechamento da Reinf." };
  if (typeof id !== "string" || !id) return { ok: false, erro: "Registro não encontrado." };
  const f = await apagarFechamento(ctx.tenantId, id, await scopedCompanyWhere(ctx));
  if (!f) return { ok: false, erro: "Registro não encontrado." };
  await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "fiscal.reinf.fechamento_desfeito", entityType: "FiscalReinfFechamento", entityId: id, metadata: f });
  revalidatePath(ROTA);
  return { ok: true };
}
