"use server";

// O ambiente do eSocial da empresa (15/12/2026, FUN-1353): produção ou
// produção restrita. Escolhido na Configuração do DP ou no primeiro envio; a
// produção vem confirmada pela tela. Regras em src/lib/dp2/esocial/ambiente.ts.

import { revalidatePath } from "next/cache";
import { logAudit } from "@/lib/audit";
import { acesso, empresaDoEscritorio } from "@/lib/dp2/acoesComuns";
import { lerAmbiente, NOME_DO_AMBIENTE } from "@/lib/dp2/esocial/ambiente";
import { trocarAmbiente } from "@/lib/dp2/esocial/ambienteServidor";

export async function escolherAmbienteEsocialAction(companyId: string, valor: string, confirmouProducao: boolean): Promise<{ ok: true; texto: string } | { ok: false; erro: string }> {
  const a = await acesso("dp2_esocial", "agir");
  if (!a) return { ok: false, erro: "Sem permissão para escolher o ambiente do eSocial no DP." };
  const recusa = await empresaDoEscritorio(a, companyId);
  if (recusa) return { ok: false, erro: recusa };
  const novo = lerAmbiente(valor);
  if (!novo) return { ok: false, erro: "Escolha produção ou produção restrita." };
  if (novo === "1" && !confirmouProducao) return { ok: false, erro: "Confirme a produção: os eventos passam a valer como declaração oficial da empresa." };
  const r = await trocarAmbiente(a.tenantId, companyId, novo);
  if (!r.ok) return r;
  await logAudit({
    tenantId: a.tenantId,
    userId: a.userId,
    action: "folha.esocial_ambiente",
    entityType: "Company",
    entityId: companyId,
    metadata: { de: r.anterior ? NOME_DO_AMBIENTE[r.anterior] : null, para: NOME_DO_AMBIENTE[novo], eventosAcertados: r.acertados, guardadosComoTeste: r.guardados },
  });
  revalidatePath("/dp/esocial");
  revalidatePath("/dp/configuracao");
  const extras = [r.acertados ? `${r.acertados} evento(s) da fila passaram para este ambiente` : "", r.guardados ? `${r.guardados} enviado(s) no outro ambiente ficaram como "Teste"` : ""].filter(Boolean);
  return { ok: true, texto: `eSocial da empresa na ${NOME_DO_AMBIENTE[novo]}.${extras.length ? ` ${extras.join("; ")}.` : ""}` };
}
