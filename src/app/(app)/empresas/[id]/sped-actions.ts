"use server";

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth/context";
import { canWriteEntity } from "@/lib/auth/policy";
import { podeNoModulo } from "@/lib/auth/modulo";
import { scopedCompanyWhere } from "@/lib/auth/scope";
import { logAudit } from "@/lib/audit";
import { isPrismaMissingTableError } from "@/lib/prismaErrors";
import { erroDaAbaSped, lerAbaSped, perfilComOIcms } from "@/lib/empresas/abaSped";
import { escreverNaRaiz, json, registrarDecisao } from "@/lib/fiscal/sped/local/servidor";

export type EstadoDaAbaSped = { erro: string } | { ok: true } | null;

/**
 * Grava a aba SPED da ficha (04/12/2026, MIG-1056, Empresas A). O cadastro da
 * empresa pede escrita (como o "Editar" da ficha); o ICMS do perfil fiscal, a
 * gestão das Configurações fiscais (como o "Editar perfil fiscal" do SPED).
 * Só chega aqui o campo que a pessoa pode editar; quem altera é o usuário logado.
 */
export async function salvarAbaSpedDaEmpresa(_prev: EstadoDaAbaSped, form: FormData): Promise<EstadoDaAbaSped> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { erro: "Não autenticado." };
  if (ctx.subscriptionReadOnly) return { erro: "A assinatura está em somente leitura: dá para ver, mas não para mudar." };
  const lido = lerAbaSped(form);
  const { cadastro, perfil } = lido;
  if (!cadastro && !perfil) return { erro: "Nada a salvar." };
  const erro = erroDaAbaSped(lido);
  if (erro) return { erro };
  if (cadastro && !canWriteEntity(ctx)) return { erro: "Sem permissão para editar o cadastro da empresa." };
  if (perfil && !(await podeNoModulo(ctx, "fiscal_configuracoes", "gerir"))) return { erro: "Sem permissão para configurar o perfil fiscal." };

  const prisma = getPrisma();
  const companyId = String(form.get("companyId") ?? "");
  const empresa = await prisma.company.findFirst({ where: { id: companyId, ...(await scopedCompanyWhere(ctx)) }, select: { id: true, cnpj: true } });
  if (!empresa) return { erro: "Empresa não encontrada ou fora do seu escopo." };
  const cnpj = empresa.cnpj?.replace(/\D/g, "") ?? "";
  if (!/^\d{14}$/.test(cnpj)) return { erro: "Os dados do SPED são de empresa com CNPJ." };

  try {
    if (perfil) {
      // O mesmo caminho do "Editar perfil fiscal": a raiz muda de revisão (a tela do SPED aberta pede
      // para atualizar) e a decisão fica no histórico, com antes e depois.
      const raiz = cnpj.slice(0, 8);
      await escreverNaRaiz(ctx, raiz, null, async (tx) => {
        if (cadastro) await tx.company.update({ where: { id: empresa.id }, data: cadastro });
        const anterior = await tx.spedFiscalProfile.findUnique({ where: { tenantId_companyId: { tenantId: ctx.tenantId, companyId: empresa.id } } });
        const dados = perfilComOIcms(anterior?.data, perfil);
        await tx.spedFiscalProfile.upsert({ where: { tenantId_companyId: { tenantId: ctx.tenantId, companyId: empresa.id } }, create: { tenantId: ctx.tenantId, companyId: empresa.id, data: json(dados) }, update: { data: json(dados) } });
        await registrarDecisao(tx, ctx, raiz, "perfil", empresa.id, dados);
      });
    } else if (cadastro) {
      await prisma.company.update({ where: { id: empresa.id }, data: cadastro });
    }
  } catch (err) {
    if (isPrismaMissingTableError(err)) return { erro: "Falta atualizar o banco do SPED para salvar o ICMS do perfil fiscal." };
    console.error("[salvarAbaSpedDaEmpresa]", err);
    return { erro: "Erro ao salvar os dados do SPED." };
  }

  if (cadastro) await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "company.update", entityType: "Company", entityId: empresa.id, metadata: { aba: "SPED", campos: Object.keys(cadastro) } });
  revalidatePath("/empresas/[id]", "page");
  return { ok: true };
}
