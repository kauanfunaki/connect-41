// Aplica no banco a passagem do escritório para a tabela de rubricas do eSocial
// (17/12/2026, MEL-1422). O que muda está em `passagemParaTabela.ts`.
//
// Numa transação: cria as rubricas novas, passa o papel e a configuração da
// antiga para a nova, leva as fixas dos colaboradores e os lançamentos das
// competências ainda não fechadas, e deixa a antiga inativa. O que já foi
// fechado (lançamentos, cálculos, saldo das médias) continua na antiga.

import { getPrisma } from "@/lib/prisma";
import { passagemParaTabela } from "./passagemParaTabela";
import type { RubricaPadrao } from "./rubricas";

const doEsocial = (r: RubricaPadrao) => ({
  codigo: r.codigo,
  nome: r.nome,
  tipo: r.tipo,
  papel: r.papel,
  naturezaEsocial: r.naturezaEsocial,
  codIncCP: r.codIncCP,
  codIncIRRF: r.codIncIRRF,
  codIncFGTS: r.codIncFGTS,
});

/** Passa o escritório para a tabela do eSocial, se ainda não passou. Devolve se passou agora. */
export async function passarParaTabelaDoEsocial(tenantId: string): Promise<boolean> {
  const prisma = getPrisma();
  const existentes = await prisma.dp2Rubrica.findMany({ where: { tenantId } });
  const plano = passagemParaTabela(existentes);
  if (!plano) return false;
  const porId = new Map(existentes.map((r) => [r.id, r]));
  const aberta = { competencia: { situacao: { not: "FECHADA" } } };

  try {
    await prisma.$transaction(async (tx) => {
      for (const { antigaId, nova } of plano.trocas) {
        const antiga = porId.get(antigaId)!;
        const criada = await tx.dp2Rubrica.create({
          data: {
            tenantId,
            ...doEsocial(nova),
            // O que o escritório configurou para o cálculo continua valendo.
            lancamento: antiga.lancamento,
            incideInss: antiga.incideInss,
            incideFgts: antiga.incideFgts,
            incideIrrf: antiga.incideIrrf,
            mediaFerias: antiga.mediaFerias,
            mediaDecimo: antiga.mediaDecimo,
            mediaRescisao: antiga.mediaRescisao,
            entraNaMedia: antiga.entraNaMedia,
            integraHora: antiga.integraHora,
            contaDebito: antiga.contaDebito,
            contaCredito: antiga.contaCredito,
            baseDeCalculoId: antiga.baseDeCalculoId,
          },
          select: { id: true },
        });
        await tx.dp2Rubrica.update({ where: { id: antigaId }, data: { papel: null, ativa: false } });
        await tx.dp2RubricaFixa.updateMany({ where: { tenantId, rubricaId: antigaId }, data: { rubricaId: criada.id } });
        await tx.dp2Evento.updateMany({ where: { tenantId, rubricaId: antigaId, ...aberta }, data: { rubricaId: criada.id } });
      }

      if (plano.livres.length) {
        await tx.dp2Rubrica.createMany({
          data: plano.livres.map((r) => ({
            tenantId,
            ...doEsocial(r),
            lancamento: r.lancamento,
            incideInss: r.incideInss,
            incideFgts: r.incideFgts,
            incideIrrf: r.incideIrrf,
            mediaFerias: r.mediaFerias,
            mediaDecimo: r.mediaDecimo,
            mediaRescisao: r.mediaRescisao,
            entraNaMedia: r.mediaFerias || r.mediaDecimo || r.mediaRescisao,
            integraHora: r.integraHora ?? false,
          })),
          skipDuplicates: true,
        });
      }

      // As livres da lista antiga sem fixa e sem lançamento no mês aberto ficam inativas.
      for (const id of plano.antigasLivres) {
        const [fixas, eventos] = await Promise.all([
          tx.dp2RubricaFixa.count({ where: { tenantId, rubricaId: id } }),
          tx.dp2Evento.count({ where: { tenantId, rubricaId: id, ...aberta } }),
        ]);
        if (fixas + eventos === 0) await tx.dp2Rubrica.update({ where: { id }, data: { ativa: false } });
      }
    });
  } catch (e) {
    // Outra requisição passou o escritório ao mesmo tempo: a dela vale.
    if (/Unique constraint|P2002/i.test(e instanceof Error ? e.message : String(e))) return false;
    throw e;
  }
  return true;
}
