import { describe, expect, it } from "vitest";
import { ABAS_DA_FILA, abaDaFila, abaDaSituacao, PERCENTUAL_PADRAO, textoDoPercentual } from "./filaDeHorasExtras";

// A fila de Horas extras em abas e o percentual da convenção na janela de
// lançar (09/12/2026, MEL-1280, H1 e H2).

const COMERCIO = { he50: 50, he100: 100, heSabado: null, heFeriado: null, heExcedenteHoras: null, heExcedente: null };

describe("as abas da fila", () => {
  it("toda situação mora numa aba só, e \"Enviado para folha\" é a aba Na folha", () => {
    const todas = ABAS_DA_FILA.flatMap((a) => a.situacoes);
    expect(new Set(todas).size).toBe(todas.length);
    expect(todas.sort()).toEqual(["APROVADO", "ENVIADO_FOLHA", "LANCADO", "PENDENTE_APROVACAO", "REPROVADO"]);
    expect(abaDaSituacao("ENVIADO_FOLHA")).toBe("folha");
    expect(abaDaSituacao("APROVADO")).toBe("fora");
    expect(abaDaSituacao("LANCADO")).toBe("pendentes");
  });

  it("a aba da URL; o resto cai nas pendentes", () => {
    expect(abaDaFila("fora")).toBe("fora");
    expect(abaDaFila("qualquer")).toBe("pendentes");
    expect(abaDaFila(undefined)).toBe("pendentes");
  });
});

describe("o percentual da convenção", () => {
  it("o padrão do texto da decisão", () => {
    expect(PERCENTUAL_PADRAO).toBe("Percentual da convenção: 50% em dia útil, 100% em domingo e feriado.");
    expect(textoDoPercentual(COMERCIO)).toBe(PERCENTUAL_PADRAO);
  });

  it("com o nome, o sábado, o feriado e o excedente que a convenção diz", () => {
    expect(textoDoPercentual({ ...COMERCIO, he50: 60, heSabado: 75, heFeriado: 150, heExcedenteHoras: 2, heExcedente: 80 }, "Comércio 2026")).toBe(
      "Percentual da convenção Comércio 2026: 60% em dia útil, 75% no sábado, 100% em domingo, 150% em feriado; 80% acima de 2 h no dia útil.",
    );
    expect(textoDoPercentual({ ...COMERCIO, he50: 62.5 })).toBe("Percentual da convenção: 62,5% em dia útil, 100% em domingo e feriado.");
  });
});
