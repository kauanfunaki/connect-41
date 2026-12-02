import { describe, expect, it } from "vitest";
import {
  MINIMO_DE_QUESTOES_POR_NIVEL, MINIMO_DE_TEXTOS_POR_NIVEL, ativosEmTexto, ativosPorNivel, faltaCadastrar, faltaEmDetalhe, faltaEmTexto,
  mediaEmTexto, sorteadoEmTexto, totalDeAtivos, usoPorId,
} from "./saude";
import { QUESTOES_POR_RODADA } from "./regras";

describe("os mínimos por nível (regra da 7B)", () => {
  it("10 textos e duas rodadas inteiras de questões", () => {
    expect(MINIMO_DE_TEXTOS_POR_NIVEL).toBe(10);
    expect(MINIMO_DE_QUESTOES_POR_NIVEL).toBe(2 * QUESTOES_POR_RODADA);
    // Uma rodada de lógica sem repetir questão precisa de pelo menos uma rodada inteira.
    expect(MINIMO_DE_QUESTOES_POR_NIVEL).toBeGreaterThanOrEqual(QUESTOES_POR_RODADA);
  });
});

describe("ativosPorNivel e faltaCadastrar", () => {
  const itens = [
    { nivel: "facil" as const, ativo: true },
    { nivel: "facil" as const, ativo: true },
    { nivel: "medio" as const, ativo: false },
    { nivel: "dificil" as const, ativo: true },
  ];

  it("conta só os ativos, por nível", () => {
    const c = ativosPorNivel(itens);
    expect(c).toEqual({ facil: 2, medio: 0, dificil: 1 });
    expect(totalDeAtivos(c)).toBe(3);
    expect(ativosEmTexto(c)).toBe("Fácil 2 · Médio 0 · Difícil 1");
  });

  it("os níveis abaixo do mínimo, primeiro os textos", () => {
    const falta = faltaCadastrar({
      textos: { facil: 10, medio: 12, dificil: 5 },
      questoes: { facil: 19, medio: 20, dificil: 40 },
    });
    expect(falta).toEqual([
      { banco: "textos", nivel: "dificil", ativos: 5, minimo: 10 },
      { banco: "questoes", nivel: "facil", ativos: 19, minimo: 20 },
    ]);
    expect(faltaEmTexto(falta[0])).toBe("Textos Difícil");
    expect(faltaEmDetalhe(falta[0])).toBe("5 de 10 no mínimo");
  });

  it("no mínimo em todos os níveis, nada falta", () => {
    expect(faltaCadastrar({ textos: { facil: 10, medio: 10, dificil: 10 }, questoes: { facil: 20, medio: 20, dificil: 20 } })).toEqual([]);
  });
});

describe("usoPorId e os textos da lista", () => {
  it("BigInt e Decimal viram número; sem id, a linha cai", () => {
    const uso = usoPorId([
      { id: "a", sorteado: BigInt(19), media: "67.4000" },
      { id: "b", sorteado: 3, media: null },
      { id: null, sorteado: BigInt(2), media: 50 },
    ]);
    expect(uso.get("a")).toEqual({ sorteado: 19, mediaPpm: 67.4 });
    expect(uso.get("b")).toEqual({ sorteado: 3, mediaPpm: null });
    expect(uso.size).toBe(2);
  });

  it("sorteado e média em texto", () => {
    expect(sorteadoEmTexto(19)).toBe("19×");
    expect(sorteadoEmTexto(0)).toBe("—");
    expect(mediaEmTexto(67.4)).toBe("67 PPM");
    expect(mediaEmTexto(null)).toBe("—");
  });
});
