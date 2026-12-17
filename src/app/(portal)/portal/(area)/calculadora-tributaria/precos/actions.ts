"use server";

// A planilha do preço por item no portal (17/12/2026, FUN-1434): o mesmo acesso
// do Simulador da reforma. Só calcula com o que o cliente mandou: nada é lido
// do escritório nem gravado.

import { clienteAtivoDoPortal } from "@/app/(portal)/usuario";
import { logAudit } from "@/lib/audit";
import { telaBloqueadaNoPortal } from "@/lib/portal/telasBloqueadas";
import { MODULO_DA_CALCULADORA } from "@/lib/tributario/calculadora/regras";
import { lerArquivoDePrecos, montarPlanilhaDoPreco, type ArquivoDoPreco, type LeituraDaPlanilha } from "@/lib/tributario/calculadora/precoPorItemServidor";

type Cliente = NonNullable<Awaited<ReturnType<typeof clienteAtivoDoPortal>>>;

async function acesso(): Promise<{ ok: true; cliente: Cliente } | { ok: false; error: string }> {
  const cliente = await clienteAtivoDoPortal();
  if (!cliente) return { ok: false, error: "Sua sessão expirou. Entre de novo." };
  if (!cliente.modulos.has(MODULO_DA_CALCULADORA) || (await telaBloqueadaNoPortal(cliente.tenantId, "/portal/calculadora-tributaria", { conta: cliente.usuario.id }))) {
    return { ok: false, error: "O simulador não está disponível no seu portal." };
  }
  return { ok: true, cliente };
}

export async function baixarPlanilhaDePrecosNoPortal(dados: unknown): Promise<ArquivoDoPreco> {
  const a = await acesso();
  if (!a.ok) return { error: a.error };
  const r = await montarPlanilhaDoPreco(dados);
  if ("ok" in r && dados !== null) {
    await logAudit({
      tenantId: a.cliente.tenantId,
      clienteDoPortal: { nome: a.cliente.usuario.name ?? "" },
      action: "portal.exportacao.simulacao_de_preco",
      metadata: { portalUserId: a.cliente.usuario.id, formato: "xlsx", arquivo: r.nome },
    });
  }
  return r;
}

export async function lerPlanilhaDePrecosNoPortal(form: FormData): Promise<LeituraDaPlanilha> {
  const a = await acesso();
  if (!a.ok) return { error: a.error };
  return lerArquivoDePrecos(form);
}
