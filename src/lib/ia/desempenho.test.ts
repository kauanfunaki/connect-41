import { describe, expect, it } from "vitest";
import { desempenhoNosSetores, pontosDeAtencao } from "./desempenho";
import type { ProdutividadeDaPessoa } from "@/lib/gestao/produtividade";

const linha = (userId: string, x: Partial<ProdutividadeDaPessoa>): ProdutividadeDaPessoa => ({
  userId, setor: "fiscal", entregues: 10, porOrigem: { PROCESSO: 0, CARD: 10, PENDENCIA: 0, TRANSFERENCIA: 0, SOLICITACAO: 0 },
  comPrazo: 10, noPrazo: 9, emAberto: 5, parados: 0, vencidos: 0, minutos: 600, minutosDoCronometro: 600, ...x,
});
const zero = { transferenciasDevolvidas: 0, partesReabertas: 0, tarefasReabertas: 0 };

describe("desempenho da pessoa", () => {
  it("compara com a mediana da equipe do mesmo setor, e não de outro", () => {
    const linhas = [linha("a", { noPrazo: 5 }), linha("b", {}), linha("c", {}), linha("d", { setor: "dp", noPrazo: 1 })];
    const [s] = desempenhoNosSetores("a", linhas);
    expect(s).toMatchObject({ setor: "fiscal", noPrazo: 50, equipe: { pessoas: 3, noPrazoMediana: 90 } });
    expect(pontosDeAtencao([s!], zero)).toEqual(["No setor fiscal, 50% das entregas com prazo saíram no prazo; a equipe tem 90%."]);
  });

  it("sem diferença que os números sustentem, não inventa ponto", () => {
    const linhas = [linha("a", { noPrazo: 8 }), linha("b", {}), linha("c", {})];
    expect(pontosDeAtencao(desempenhoNosSetores("a", linhas), zero)).toEqual([]);
  });

  it("aponta o retrabalho, o vencido, o parado e as horas à mão", () => {
    const linhas = [linha("a", { vencidos: 2, parados: 3, minutosDoCronometro: 60 }), linha("b", {})];
    const pontos = pontosDeAtencao(desempenhoNosSetores("a", linhas), { transferenciasDevolvidas: 1, partesReabertas: 1, tarefasReabertas: 1 });
    expect(pontos).toHaveLength(5);
    expect(pontos.join(" ")).toMatch(/voltaram pedindo informação.*2 entrega/);
  });
});
