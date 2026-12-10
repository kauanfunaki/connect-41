// O que o Connect já sabe e Férias e Rescisões pediam digitado (09/12/2026,
// MEL-1280, escolhas X4, FER2 e RES2 da página de opções do DP): as faltas
// injustificadas de Atestados e faltas, as férias vencidas dos períodos
// aquisitivos e o 13º adiantado da 1ª parcela fechada. A tela mostra o valor
// com a origem e o "trocar" (`ValorComTrocar`); quem grava continua lendo o
// número do formulário, então as ações não mudaram.

import { getPrisma } from "@/lib/prisma";
import { periodosDaPessoa } from "@/lib/dp2/servidor";

const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

/** As faltas injustificadas (não abonadas) da pessoa entre `inicio` e `fim`, "AAAA-MM-DD", inclusive. */
export async function faltasNoPeriodo(tenantId: string, personId: string, inicio: string, fim: string): Promise<number> {
  if (fim < inicio) return 0;
  try {
    return await getPrisma().dp2Ausencia.count({ where: { tenantId, personId, tipo: "FALTA", abonada: false, inicio: { gte: dia(inicio), lte: dia(fim) } } });
  } catch (err) {
    // Sem a tabela (deploy antes da migration): o campo começa aberto, como antes.
    console.error("[dp2] faltas do período", err);
    return 0;
  }
}

/**
 * Os deduzidos da rescisão no último dia trabalhado: quantos períodos
 * aquisitivos vencidos ficam sem gozo (0, 1 ou 2, como o cálculo aceita), as
 * faltas do período em curso e o 13º já pago na 1ª parcela fechada do ano.
 */
export async function deduzidosDaRescisao(
  tenantId: string,
  companyId: string,
  pessoa: { id: string; admissionDate: Date | null; dismissalDate: Date | null },
  desligamento: string,
): Promise<{ vencidos: number; faltas: number; periodoAtual: { inicio: string; fim: string } | null; adiantado: { valor: number; ano: number } | null }> {
  const periodos = await periodosDaPessoa(tenantId, { ...pessoa, dismissalDate: null }, dia(desligamento));
  const vencidos = Math.min(2, periodos.filter((p) => p.situacao === "A_GOZAR" || p.situacao === "EM_DOBRO").length);
  const atual = periodos.find((p) => p.situacao === "EM_AQUISICAO") ?? null;
  const faltas = atual ? await faltasNoPeriodo(tenantId, pessoa.id, atual.inicio, desligamento < atual.fim ? desligamento : atual.fim) : 0;
  const ano = Number(desligamento.slice(0, 4));
  const prisma = getPrisma();
  const primeira = await prisma.dp2Competencia.findFirst({ where: { tenantId, companyId, ano, tipo: "DECIMO_1", situacao: "FECHADA" }, select: { id: true } });
  const calculo = primeira ? await prisma.dp2Calculo.findFirst({ where: { competenciaId: primeira.id, personId: pessoa.id, tenantId }, select: { proventos: true } }) : null;
  return {
    vencidos,
    faltas,
    periodoAtual: atual ? { inicio: atual.inicio, fim: atual.fim } : null,
    adiantado: calculo ? { valor: Number(calculo.proventos), ano } : null,
  };
}
