// O desempenho de uma pessoa, lido pela Ceci (17/12/2026). Puro: os números
// vêm da Produtividade da Gestão (`produtividadePorPessoa`) e dos eventos de
// retrabalho; aqui só a comparação com a equipe e os pontos de atenção.
//
// Pedido do Kauan: a Ceci dizer onde a pessoa erra e como pode melhorar, vendo o
// que ela faz no dia a dia. A Ceci escreve o conselho; o que ela recebe são os
// fatos, com a régua da equipe do mesmo setor ao lado (cada setor entrega
// coisas diferentes, e comparar entre setores engana).

import { porcentagem, type ProdutividadeDaPessoa } from "@/lib/gestao/produtividade";

export type Retrabalho = {
  /** Transferências que ela pediu e voltaram com pedido de informação. */
  transferenciasDevolvidas: number;
  /** Partes de transferência que ela concluiu e foram reabertas. */
  partesReabertas: number;
  /** Tarefas do quadro que ela concluiu e foram reabertas. */
  tarefasReabertas: number;
};

const mediana = (valores: number[]): number | null => {
  if (valores.length === 0) return null;
  const v = [...valores].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m]! : Math.round(((v[m - 1]! + v[m]!) / 2) * 10) / 10;
};

export type DesempenhoNoSetor = {
  setor: string;
  entregues: number;
  noPrazo: number | null;
  emAberto: number;
  parados: number;
  vencidos: number;
  horas: number;
  doCronometro: number | null;
  equipe: { pessoas: number; entreguesMediana: number | null; noPrazoMediana: number | null; paradosMediana: number | null };
};

/** A linha da pessoa em cada setor, com a mediana da equipe do mesmo setor ao lado. */
export function desempenhoNosSetores(userId: string, linhas: readonly ProdutividadeDaPessoa[]): DesempenhoNoSetor[] {
  return linhas
    .filter((l) => l.userId === userId)
    .map((l) => {
      const equipe = linhas.filter((x) => x.setor === l.setor);
      const pct = (x: ProdutividadeDaPessoa) => porcentagem(x.noPrazo, x.comPrazo);
      return {
        setor: l.setor,
        entregues: l.entregues,
        noPrazo: pct(l),
        emAberto: l.emAberto,
        parados: l.parados,
        vencidos: l.vencidos,
        horas: Math.round((l.minutos / 60) * 10) / 10,
        doCronometro: porcentagem(l.minutosDoCronometro, l.minutos),
        equipe: {
          pessoas: equipe.length,
          entreguesMediana: mediana(equipe.map((x) => x.entregues)),
          noPrazoMediana: mediana(equipe.map(pct).filter((p): p is number => p !== null)),
          paradosMediana: mediana(equipe.map((x) => x.parados)),
        },
      };
    });
}

/**
 * Os pontos que merecem conversa, em palavras. Só o que os números sustentam:
 * nada de "está devagar" sem a equipe ao lado.
 */
export function pontosDeAtencao(setores: readonly DesempenhoNoSetor[], r: Retrabalho): string[] {
  const pontos: string[] = [];
  for (const s of setores) {
    if (s.noPrazo !== null && s.equipe.noPrazoMediana !== null && s.equipe.pessoas >= 3 && s.noPrazo + 15 <= s.equipe.noPrazoMediana) {
      pontos.push(`No setor ${s.setor}, ${s.noPrazo}% das entregas com prazo saíram no prazo; a equipe tem ${s.equipe.noPrazoMediana}%.`);
    }
    if (s.vencidos > 0) pontos.push(`${s.vencidos} item(ns) com prazo vencido no setor ${s.setor}.`);
    if (s.parados > 0 && (s.equipe.paradosMediana === null || s.parados > s.equipe.paradosMediana)) {
      pontos.push(`${s.parados} item(ns) parado(s) sem movimento no setor ${s.setor} (a equipe tem ${s.equipe.paradosMediana ?? 0}).`);
    }
    if (s.horas >= 8 && s.doCronometro !== null && s.doCronometro < 50) {
      pontos.push(`Só ${s.doCronometro}% das horas do setor ${s.setor} vieram do cronômetro; o resto foi lançado à mão.`);
    }
  }
  if (r.transferenciasDevolvidas > 0) pontos.push(`${r.transferenciasDevolvidas} transferência(s) que pediu voltaram pedindo informação: o pedido foi sem o que o outro setor precisava.`);
  if (r.partesReabertas + r.tarefasReabertas > 0) {
    pontos.push(`${r.partesReabertas + r.tarefasReabertas} entrega(s) concluída(s) foram reabertas: vale conferir antes de concluir.`);
  }
  return pontos;
}
