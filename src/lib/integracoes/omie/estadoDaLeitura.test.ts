import { describe, expect, it } from "vitest";
import { estadoNaFaixa, quandoFoi, telaComOOmieNaFaixa } from "./estadoDaLeitura";

// 06/12/2026, 14:30 em Brasília (17:30 UTC).
const agora = new Date("2026-12-06T17:30:00Z");

describe("quandoFoi", () => {
  it("hoje só a hora; ontem; antes, o dia", () => {
    expect(quandoFoi(new Date("2026-12-06T12:12:00Z"), agora)).toBe("às 09:12");
    expect(quandoFoi(new Date("2026-12-05T21:40:00Z"), agora)).toBe("ontem às 18:40");
    expect(quandoFoi(new Date("2026-12-03T10:00:00Z"), agora)).toBe("em 03/12 às 07:00");
  });

  it("o dia é o de Brasília, não o do UTC", () => {
    // 06/12 01:00 UTC ainda é 05/12 22:00 em Brasília.
    expect(quandoFoi(new Date("2026-12-06T01:00:00Z"), agora)).toBe("ontem às 22:00");
  });
});

describe("estadoNaFaixa", () => {
  const lida = { tipo: "lida" as const, em: new Date("2026-12-06T12:12:00Z"), erro: null, incompleta: false, lendo: false };

  it("sem conta do Omie, a faixa não diz nada", () => {
    expect(estadoNaFaixa({ tipo: "sem_conta" }, agora)).toBeNull();
  });

  it("lida há pouco: a hora, o ponto verde e o Ler agora", () => {
    expect(estadoNaFaixa(lida, agora)).toMatchObject({ texto: "Omie · lido às 09:12", tom: "ok", podeLer: true });
  });

  it("lida há mais de 12 horas, ou parada no meio: atenção", () => {
    expect(estadoNaFaixa({ ...lida, em: new Date("2026-12-05T21:40:00Z") }, agora)?.tom).toBe("atencao");
    expect(estadoNaFaixa({ ...lida, incompleta: true }, agora)?.tom).toBe("atencao");
  });

  it("a leitura falhou: vermelho, o erro na dica e o Ler agora", () => {
    const e = estadoNaFaixa({ ...lida, erro: "Falha de rede" }, agora);
    expect(e).toMatchObject({ texto: "Omie · a leitura falhou", tom: "erro", podeLer: true });
    expect(e?.dica).toContain("Falha de rede");
    expect(e?.dica).toContain("às 09:12");
  });

  it("lendo: sem o botão, que voltaria a pedir a mesma leitura", () => {
    expect(estadoNaFaixa({ ...lida, lendo: true }, agora)).toMatchObject({ texto: "Omie · lendo…", podeLer: false });
  });

  it("nunca importada e virada: sem o Ler agora", () => {
    expect(estadoNaFaixa({ tipo: "nunca_lida" }, agora)?.podeLer).toBe(false);
    expect(estadoNaFaixa({ tipo: "virada", em: new Date("2026-11-20T12:00:00Z") }, agora)).toMatchObject({ texto: "Virou para o Connect", podeLer: false });
  });
});

describe("telaComOOmieNaFaixa", () => {
  it("as telas das contas sim; as do Fiscal e do DP não", () => {
    expect(telaComOOmieNaFaixa("/pagar")).toBe(true);
    expect(telaComOOmieNaFaixa("/dre/orcamento")).toBe(true);
    expect(telaComOOmieNaFaixa("/conciliacao/regras")).toBe(true);
    expect(telaComOOmieNaFaixa("/pagarx")).toBe(false);
    expect(telaComOOmieNaFaixa("/documentos-fiscais")).toBe(false);
    expect(telaComOOmieNaFaixa("/dp2/competencia")).toBe(false);
  });
});
