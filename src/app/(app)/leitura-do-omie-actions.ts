"use server";

// "Ler agora" da faixa "Trabalhando em" (06/12/2026, MEL-1150, seções 2 e 10
// do paralelo BPO × Omie): lê de novo as contas do Omie da empresa em foco,
// sem esperar a rodada de 6 h do cron e sem ir a Integrações.
//
// A leitura anda em segundo plano (`after`): ela pode levar minutos (até 20
// páginas de títulos), e a pessoa segue usando a tela. A faixa diz "lendo…"
// e a tela se relê sozinha até acabar.
//
// Só a empresa em foco, só quem usa Contas a pagar ou a receber, e só a
// leitura de sempre: a primeira importação continua em Integrações, depois da
// prévia, e empresa virada para o Connect não é lida.

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { getAuthContext } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit";
import { lerEmpresaEmFoco } from "@/lib/empresas/focoServidor";
import { podeUsarATelaDeContas } from "@/lib/financeiro/acessoDaTelaDeContas";
import { sincronizarFinanceiroDaEmpresa } from "@/lib/integracoes/omie/sincronizacaoFinanceiro";
import { estadoDoOmieDaEmpresa, marcarLeituraPedida } from "@/lib/integracoes/omie/estadoDaLeituraServidor";
import { TELAS_COM_O_OMIE_NA_FAIXA } from "@/lib/integracoes/omie/estadoDaLeitura";

export type ResultadoDaLeitura = { ok: true } | { ok: false; erro: string };

export async function lerOmieAgora(): Promise<ResultadoDaLeitura> {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return { ok: false, erro: "Não autenticado." };
  const tenantId = ctx.tenantId;
  const userId = ctx.userId;
  const [podePagar, podeReceber] = await Promise.all([podeUsarATelaDeContas(ctx, "bpo_contas_pagar"), podeUsarATelaDeContas(ctx, "bpo_contas_receber")]);
  if (!podePagar && !podeReceber) return { ok: false, erro: "Ler o Omie é de quem usa Contas a pagar ou a receber." };

  const foco = await lerEmpresaEmFoco(ctx);
  if (!foco) return { ok: false, erro: "Escolha a empresa na faixa \"Trabalhando em\"." };
  const companyId = foco.companyId;

  const estado = await estadoDoOmieDaEmpresa(tenantId, companyId);
  if (estado.tipo === "sem_conta") return { ok: false, erro: "Esta empresa não tem conta do Omie ligada." };
  if (estado.tipo === "virada") return { ok: false, erro: "Esta empresa já virou para o Connect: as contas não são mais lidas do Omie." };
  if (estado.tipo === "nunca_lida") return { ok: false, erro: "As contas desta empresa ainda não foram importadas. A primeira importação é em Configurações › Integrações." };
  if (estado.lendo) return { ok: true };

  const soltar = marcarLeituraPedida(tenantId, companyId);
  after(async () => {
    try {
      const r = await sincronizarFinanceiroDaEmpresa(tenantId, companyId, "MANUAL", { gravar: true });
      await logAudit({
        tenantId,
        userId,
        action: "integration.omie.financeiro",
        entityType: "Company",
        entityId: companyId,
        metadata: r.ok ? { origem: "faixa", ...r.counters } : { origem: "faixa", erro: r.erro },
      });
    } catch (err) {
      console.error("[omie] ler agora pela faixa", err);
    } finally {
      soltar();
    }
  });
  for (const tela of TELAS_COM_O_OMIE_NA_FAIXA) revalidatePath(tela);
  return { ok: true };
}
