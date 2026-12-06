// O título da gaveta de Contas a pagar e a receber, lido do banco (06/12/2026,
// MEL-1150). O que mostrar e como é de `gavetaDoTitulo.ts`.
//
// O título é procurado no escritório e no lado da tela (a pagar ou a
// receber): o id que veio no endereço de outro escritório, ou o de uma conta a
// receber aberto em /pagar, não abre nada.

import { getPrisma } from "@/lib/prisma";
import { saoPauloParts } from "@/lib/agenda";
import { nomeExibicao } from "@/lib/companyName";
import { presaAoOmie } from "@/lib/integracoes/omie/virada";
import { centavosDeDecimal, situacaoDaConta } from "./contas";
import type { TipoDeConta } from "./data";
import { partesDoRateio, type TituloDaGaveta } from "./gavetaDoTitulo";

const dia = (d: Date) => saoPauloParts(d).dateKey;

export async function tituloDaGaveta(tenantId: string, kind: TipoDeConta, id: string, agora = new Date()): Promise<TituloDaGaveta | null> {
  if (!id || id.length > 191) return null;
  const e = await getPrisma().financeEntry.findFirst({
    where: { id, tenantId, kind },
    select: {
      id: true,
      status: true,
      dueDate: true,
      paidAt: true,
      forecastDate: true,
      issueDate: true,
      competence: true,
      documentNumber: true,
      description: true,
      amount: true,
      omieTitleId: true,
      omieMovementId: true,
      fiscalDocumentId: true,
      paidPrincipal: true,
      company: { select: { name: true, displayName: true, omieCutoverAt: true } },
      counterparty: { select: { name: true, document: true } },
      category: { select: { name: true } },
      costCenter: { select: { name: true } },
      project: { select: { name: true } },
      bankAccount: { select: { nickname: true } },
      allocations: {
        orderBy: { position: "asc" },
        select: { amount: true, category: { select: { name: true } }, costCenter: { select: { name: true } }, project: { select: { name: true } } },
      },
      payments: {
        orderBy: { paidAt: "asc" },
        select: {
          id: true,
          paidAt: true,
          principal: true,
          interest: true,
          fine: true,
          discount: true,
          cash: true,
          note: true,
          origin: true,
          bankAccount: { select: { nickname: true } },
        },
      },
    },
  });
  if (!e) return null;

  const valorCentavos = centavosDeDecimal(e.amount);
  const vencimento = dia(e.dueDate);
  const pagamentos = e.payments.map((p) => ({
    id: p.id,
    dia: dia(p.paidAt),
    principalCentavos: centavosDeDecimal(p.principal),
    jurosCentavos: centavosDeDecimal(p.interest),
    multaCentavos: centavosDeDecimal(p.fine),
    descontoCentavos: centavosDeDecimal(p.discount),
    totalCentavos: centavosDeDecimal(p.cash),
    conta: p.bankAccount?.nickname ?? null,
    origem: p.origin,
    nota: p.note,
  }));
  // O principal baixado guardado no título (`paidPrincipal`): a baixa que veio do Omie
  // também soma nele, mesmo quando a linha da baixa não existe aqui.
  const baixadoCentavos = Math.max(centavosDeDecimal(e.paidPrincipal), pagamentos.reduce((s, p) => s + p.principalCentavos, 0));
  const situacao = situacaoDaConta(e, dia(agora), vencimento);

  return {
    id: e.id,
    aPagar: kind === "PAGAR",
    contraparte: e.counterparty.name,
    documentoDaContraparte: e.counterparty.document,
    empresa: nomeExibicao(e.company),
    valorCentavos,
    situacao,
    vencimento,
    previsao: e.forecastDate && !e.paidAt ? dia(e.forecastDate) : null,
    emissao: e.issueDate ? dia(e.issueDate) : null,
    competencia: e.competence,
    numeroDocumento: e.documentNumber,
    descricao: e.description,
    categoria: e.category?.name ?? null,
    centro: e.costCenter?.name ?? null,
    projeto: e.project?.name ?? null,
    contaPrevista: e.bankAccount?.nickname ?? null,
    numeroNoOmie: e.omieTitleId ?? e.omieMovementId,
    presaAoOmie: presaAoOmie(e, e.company),
    documentoId: e.fiscalDocumentId,
    pagamentos,
    baixadoCentavos,
    saldoCentavos: situacao === "CANCELADA" || situacao === "PAGA" ? 0 : Math.max(0, valorCentavos - baixadoCentavos),
    rateio: partesDoRateio(
      valorCentavos,
      e.allocations.map((a) => ({
        categoria: a.category?.name ?? null,
        centro: a.costCenter?.name ?? null,
        projeto: a.project?.name ?? null,
        valorCentavos: centavosDeDecimal(a.amount),
      })),
      { categoria: e.category?.name ?? null, centro: e.costCenter?.name ?? null, projeto: e.project?.name ?? null }
    ),
  };
}
