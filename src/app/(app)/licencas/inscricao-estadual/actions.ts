"use server";

// A conferência das inscrições estaduais pelo arquivo da Receita do PR
// (16/12/2026, MEL-1371). Cada action confere de novo quem pode — Server
// Function aceita POST direto.

import { revalidatePath } from "next/cache";
import { getAuthContext } from "@/lib/auth/context";
import { scopedCompanyWhere } from "@/lib/auth/scope";
import { getPrisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { recusaDoFoco } from "@/lib/empresas/focoServidor";
import { acessoAsInscricoes } from "@/lib/societario/ieDoPr/acesso";
import { atualizarAgora } from "@/lib/societario/ieDoPr/servidor";
import { formatarIE } from "@/lib/societario/ieDoPr/regras";
import { leituraVale } from "@/lib/societario/ieDoPr/tela";

const TELA = "/licencas/inscricao-estadual";

type Resultado = { ok: true; texto: string } | { ok: false; erro: string };

/** Liga (e já faz a primeira conferência) ou desliga a rotina do dia. */
export async function definirRotinaDaIE(ligar: unknown): Promise<Resultado> {
  const acesso = await acessoAsInscricoes(await getAuthContext());
  if (!acesso?.coordena) return { ok: false, erro: "Só a coordenação do Societário liga ou desliga a conferência." };
  if (typeof ligar !== "boolean") return { ok: false, erro: "Pedido inválido." };
  const { tenantId, userId } = acesso;
  const prisma = getPrisma();
  await prisma.tenantSocietarioConfig.upsert({
    where: { tenantId },
    create: { tenantId, ieDoArquivoPr: ligar },
    update: { ieDoArquivoPr: ligar },
    select: { tenantId: true },
  });
  // O que o robô ainda ia ler no CICAD sai da fila: agora vem do arquivo.
  if (ligar) {
    await prisma.robotTask.updateMany({
      where: { tenantId, kind: "vigiar_ie", status: "PENDENTE" },
      data: { status: "CANCELADA", openKey: null, finishedAt: new Date(), reason: "A situação da inscrição agora vem do arquivo da Receita do PR." },
    });
  }
  await logAudit({ tenantId, userId, action: "societario.ie_rotina", entityType: "TenantSocietarioConfig", entityId: tenantId, metadata: { ligada: ligar } });
  if (!ligar) {
    revalidatePath(TELA);
    return { ok: true, texto: "Conferência diária desligada. O que já foi lido continua na tela." };
  }
  const fim = await atualizarAgora(tenantId, userId);
  revalidatePath(TELA);
  if (fim.tipo === "concluida") return { ok: true, texto: `Conferência diária ligada. ${fim.empresas} empresas lidas.` };
  return { ok: true, texto: `Conferência diária ligada. ${fim.motivo}` };
}

/** Baixa o arquivo do dia agora. `aceitar`: a coordenação conferiu a recusa pelo efeito na carteira. */
export async function conferirAgora(aceitar: unknown): Promise<Resultado> {
  const acesso = await acessoAsInscricoes(await getAuthContext());
  if (!acesso?.coordena) return { ok: false, erro: "Só a coordenação do Societário pede a conferência." };
  const { tenantId, userId } = acesso;
  const fim = await atualizarAgora(tenantId, userId, { aceitarACarteira: aceitar === true });
  if (fim.tipo === "ocupada") return { ok: false, erro: fim.motivo };
  await logAudit({
    tenantId,
    userId,
    action: "societario.ie_conferida",
    entityType: "TenantSocietarioConfig",
    entityId: tenantId,
    metadata: fim.tipo === "concluida" ? { empresas: fim.empresas, mudaram: fim.mudaram, aceitou: aceitar === true } : { recusada: fim.motivo },
  });
  revalidatePath(TELA);
  if (fim.tipo === "recusada") return { ok: false, erro: fim.motivo };
  return {
    ok: true,
    texto: fim.mudaram === 0 ? "Conferidas. Nenhuma mudou de situação." : `Conferidas. ${fim.mudaram} ${fim.mudaram === 1 ? "mudou" : "mudaram"} de situação.`,
  };
}

/** Põe no cadastro a inscrição ativa que a Receita tem para o mesmo CNPJ. */
export async function usarInscricaoSugerida(companyId: unknown, sugestao: unknown): Promise<Resultado> {
  const ctx = await getAuthContext();
  const acesso = await acessoAsInscricoes(ctx);
  if (!acesso?.podeAgir) return { ok: false, erro: "Sem permissão para mudar a inscrição." };
  if (typeof companyId !== "string" || companyId.length > 64 || typeof sugestao !== "string" || !/^\d{10}$/.test(sugestao)) {
    return { ok: false, erro: "Pedido inválido." };
  }
  const { tenantId, userId } = acesso;
  const prisma = getPrisma();
  const empresa = await prisma.company.findFirst({
    where: { AND: [{ id: companyId, tenantId }, await scopedCompanyWhere(ctx)] },
    select: { id: true, stateRegistration: true, leituraDaIE: { select: { inscricao: true, sugestao: true } } },
  });
  if (!empresa) return { ok: false, erro: "Empresa não encontrada." };
  const foraDoFoco = await recusaDoFoco(ctx, [companyId]);
  if (foraDoFoco) return { ok: false, erro: foraDoFoco };
  const leitura = empresa.leituraDaIE;
  if (!leitura || leitura.sugestao !== sugestao || !leituraVale(leitura, empresa.stateRegistration)) {
    return { ok: false, erro: "O cadastro ou a sugestão mudou. Recarregue a página." };
  }

  const nova = formatarIE(sugestao);
  const agora = new Date();
  // Só se o cadastro ainda for o que a tela mostrou.
  const r = await prisma.company.updateMany({
    where: { id: companyId, tenantId, stateRegistration: empresa.stateRegistration },
    data: { stateRegistration: nova, stateRegistrationStatus: "ATIVA", stateRegistrationCheckedAt: agora, stateRegistrationChangedAt: agora },
  });
  if (r.count !== 1) return { ok: false, erro: "O cadastro mudou. Recarregue a página." };
  // A sugestão é sempre uma inscrição ativa no arquivo que está valendo.
  await prisma.ieLeitura.updateMany({
    where: { companyId, tenantId },
    data: { inscricao: sugestao, resultado: "ENCONTRADA", sugestao: null, codigo: null, mes: null, lidaEm: agora },
  });
  await logAudit({ tenantId, userId, action: "company.ie_sugestao", entityType: "Company", entityId: companyId, metadata: { antes: empresa.stateRegistration, depois: nova } });
  revalidatePath(TELA);
  revalidatePath("/empresas/[id]", "page");
  return { ok: true, texto: `Inscrição ${nova} gravada no cadastro.` };
}
