"use server";

// O imobilizado do Contábil (18/12/2026, FUN-1469): cadastrar, editar, dar
// baixa e excluir um bem. Gravar é de quem age no módulo; excluir, de quem o
// gere (no dia a dia, o bem recebe baixa e o histórico da depreciação fica).

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import type { ActionState } from "@/lib/actionState";
import { centavosDeTexto } from "@/lib/financeiro/manual";
import { contaReduzidaValida } from "@/lib/financeiro/dominio/planilha";
import { CATEGORIAS_DO_IMOBILIZADO, MODULO_IMOBILIZADO, taxaDeTexto } from "@/lib/contabil/imobilizado/regras";
import { abrirPortaDoContabil, decimalDeCentavos, diaParaOBanco } from "@/lib/contabil/telasDoContabil";

const DIA = /^\d{4}-\d{2}-\d{2}$/;
const texto = (form: FormData, k: string) => String(form.get(k) ?? "").trim();

export async function salvarBem(id: string | null, _prev: ActionState, form: FormData): Promise<ActionState> {
  const porta = await abrirPortaDoContabil(MODULO_IMOBILIZADO, "agir", texto(form, "companyId"));
  if (!porta.ok) return { error: porta.erro };

  const descricao = texto(form, "descricao");
  const categoria = texto(form, "categoria");
  const dataAquisicao = texto(form, "dataAquisicao");
  if (!descricao) return { error: "Informe a descrição do bem." };
  if (!CATEGORIAS_DO_IMOBILIZADO.some((c) => c.chave === categoria)) return { error: "Escolha a categoria do bem." };
  const contas = {
    contaBem: contaReduzidaValida(texto(form, "contaBem")),
    contaDepreciacao: contaReduzidaValida(texto(form, "contaDepreciacao")),
    contaDespesa: contaReduzidaValida(texto(form, "contaDespesa")),
  };
  if (!contas.contaBem || !contas.contaDepreciacao || !contas.contaDespesa) return { error: "As três contas são o código reduzido da Domínio: só números." };
  if (!DIA.test(dataAquisicao)) return { error: "Informe a data de aquisição." };
  const valor = centavosDeTexto(texto(form, "valor"));
  if (valor === null || valor <= 0) return { error: "Informe o valor do bem." };
  const taxa = taxaDeTexto(texto(form, "taxaAnual"));
  if (taxa === null) return { error: "Informe a taxa anual de depreciação, de 0 a 100%." };

  const dados = {
    descricao: descricao.slice(0, 180),
    categoria,
    contaBem: contas.contaBem,
    contaDepreciacao: contas.contaDepreciacao,
    contaDespesa: contas.contaDespesa,
    dataAquisicao: diaParaOBanco(dataAquisicao),
    valor: decimalDeCentavos(valor),
    taxaAnual: taxa.toFixed(2),
    observacao: texto(form, "observacao").slice(0, 500) || null,
  };
  const prisma = getPrisma();
  let bemId = id;
  if (id) {
    const atual = await prisma.imobilizadoBem.findFirst({ where: { id, tenantId: porta.tenantId, companyId: porta.empresa.id }, select: { id: true } });
    if (!atual) return { error: "Bem não encontrado." };
    await prisma.imobilizadoBem.update({ where: { id }, data: dados });
  } else {
    const criado = await prisma.imobilizadoBem.create({ data: { ...dados, tenantId: porta.tenantId, companyId: porta.empresa.id, criadoPorId: porta.userId }, select: { id: true } });
    bemId = criado.id;
  }
  await logAudit({ tenantId: porta.tenantId, userId: porta.userId, action: "contabil.imobilizado.salvo", entityType: "ImobilizadoBem", entityId: bemId!, metadata: { nome: dados.descricao, companyId: porta.empresa.id } });
  revalidatePath("/imobilizado");
  return null;
}

/** Dá baixa (ou desfaz, com a data vazia). */
export async function baixarBem(id: string, _prev: ActionState, form: FormData): Promise<ActionState> {
  const porta = await abrirPortaDoContabil(MODULO_IMOBILIZADO, "agir", texto(form, "companyId"));
  if (!porta.ok) return { error: porta.erro };
  const data = texto(form, "dataBaixa");
  if (data && !DIA.test(data)) return { error: "Data da baixa inválida." };
  const prisma = getPrisma();
  const atual = await prisma.imobilizadoBem.findFirst({ where: { id, tenantId: porta.tenantId, companyId: porta.empresa.id }, select: { descricao: true, dataAquisicao: true } });
  if (!atual) return { error: "Bem não encontrado." };
  if (data && diaParaOBanco(data) < atual.dataAquisicao) return { error: "A baixa não pode ser antes da aquisição." };
  await prisma.imobilizadoBem.update({
    where: { id },
    data: { dataBaixa: data ? diaParaOBanco(data) : null, motivoBaixa: data ? texto(form, "motivoBaixa").slice(0, 180) || null : null },
  });
  await logAudit({ tenantId: porta.tenantId, userId: porta.userId, action: "contabil.imobilizado.baixado", entityType: "ImobilizadoBem", entityId: id, metadata: { nome: atual.descricao, data: data || null } });
  revalidatePath("/imobilizado");
  return null;
}

export async function excluirBem(id: string, companyId: string): Promise<ActionState> {
  const porta = await abrirPortaDoContabil(MODULO_IMOBILIZADO, "gerir", companyId);
  if (!porta.ok) return { error: porta.erro };
  const prisma = getPrisma();
  const atual = await prisma.imobilizadoBem.findFirst({ where: { id, tenantId: porta.tenantId, companyId: porta.empresa.id }, select: { descricao: true } });
  if (!atual) return { error: "Bem não encontrado." };
  await prisma.imobilizadoBem.delete({ where: { id } });
  await logAudit({ tenantId: porta.tenantId, userId: porta.userId, action: "contabil.imobilizado.excluido", entityType: "ImobilizadoBem", entityId: id, metadata: { nome: atual.descricao } });
  revalidatePath("/imobilizado");
  return null;
}
