// O que o Connect já sabe e Férias e Rescisões pediam digitado (09/12/2026,
// MEL-1280, escolhas X4, FER2 e RES2 da página de opções do DP): as faltas
// injustificadas de Atestados e faltas, as férias vencidas dos períodos
// aquisitivos e o 13º adiantado da 1ª parcela fechada. A tela mostra o valor
// com a origem e o "trocar" (`ValorComTrocar`); quem grava continua lendo o
// número do formulário, então as ações não mudaram.

import { faltasNoPeriodo, primeiraParcelaJaPaga } from "@/lib/dp2/feriasServidor";
import { saldoDoFgtsDeAntes } from "@/lib/dp2/historicoAnteriorServidor";
import { periodosDaPessoa } from "@/lib/dp2/servidor";

const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

/**
 * Os deduzidos da rescisão no último dia trabalhado: quantos períodos
 * aquisitivos vencidos ficam sem gozo (0, 1 ou 2, como o cálculo aceita), as
 * faltas do período em curso, o 13º já pago no ano e o saldo do FGTS a partir do
 * informado na Implantação (FUN-1274).
 */
export async function deduzidosDaRescisao(
  tenantId: string,
  companyId: string,
  pessoa: { id: string; admissionDate: Date | null; dismissalDate: Date | null },
  desligamento: string,
): Promise<{ vencidos: number; faltas: number; periodoAtual: { inicio: string; fim: string } | null; adiantado: { valor: number; ano: number } | null; saldoFgts: { valor: number; memoria: string } | null }> {
  const periodos = await periodosDaPessoa(tenantId, { ...pessoa, dismissalDate: null }, dia(desligamento));
  const vencidos = Math.min(2, periodos.filter((p) => p.situacao === "A_GOZAR" || p.situacao === "EM_DOBRO").length);
  const atual = periodos.find((p) => p.situacao === "EM_AQUISICAO") ?? null;
  const faltas = atual ? await faltasNoPeriodo(tenantId, pessoa.id, atual.inicio, desligamento < atual.fim ? desligamento : atual.fim) : 0;
  const ano = Number(desligamento.slice(0, 4));
  // A 1ª parcela da folha fechada, a paga com as férias (FUN-1276) e a de antes do DP (FUN-1274).
  const [adiantado, saldoFgts] = await Promise.all([primeiraParcelaJaPaga(tenantId, companyId, pessoa.id, ano), saldoDoFgtsDeAntes(tenantId, pessoa.id, desligamento)]);
  return {
    vencidos,
    faltas,
    periodoAtual: atual ? { inicio: atual.inicio, fim: atual.fim } : null,
    adiantado: adiantado > 0 ? { valor: adiantado, ano } : null,
    saldoFgts,
  };
}
