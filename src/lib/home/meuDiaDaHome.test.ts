import { describe, expect, it } from "vitest";
import { contarPrazos, diaDoPrazo, etapaPeloEstado, faixaDoPrazo } from "./meuDiaDaHome";

// 02/12/2026, 10h de São Paulo (13h UTC).
const AGORA = new Date("2026-12-02T13:00:00Z");

describe("a faixa do prazo no Início (02/12/2026)", () => {
  it("o dia do calendário (meia-noite UTC) vale pela data, e não pelas horas que faltam", () => {
    expect(faixaDoPrazo(new Date("2026-12-01T00:00:00Z"), AGORA)).toBe("atrasada");
    expect(faixaDoPrazo(new Date("2026-12-02T00:00:00Z"), AGORA)).toBe("hoje");
    expect(faixaDoPrazo(new Date("2026-12-03T00:00:00Z"), AGORA)).toBe("amanha");
    expect(faixaDoPrazo(new Date("2026-12-05T00:00:00Z"), AGORA)).toBe("adiante");
    expect(faixaDoPrazo(null, AGORA)).toBeNull();
  });

  it("o prazo com hora é atrasado quando já passou, mesmo hoje", () => {
    expect(faixaDoPrazo(new Date("2026-12-02T12:00:00Z"), AGORA)).toBe("atrasada");
    expect(faixaDoPrazo(new Date("2026-12-02T20:00:00Z"), AGORA)).toBe("hoje");
    // 23h de São Paulo de hoje é 02h UTC de amanhã: ainda é hoje.
    expect(faixaDoPrazo(new Date("2026-12-03T02:00:00Z"), AGORA)).toBe("hoje");
    expect(diaDoPrazo(new Date("2026-12-03T02:00:00Z"))).toBe("2026-12-02");
  });

  it("as fichas contam atrasadas e de hoje; o resto fica de fora", () => {
    const itens = [
      { prazo: new Date("2026-11-30T00:00:00Z") },
      { prazo: new Date("2026-12-01T00:00:00Z") },
      { prazo: new Date("2026-12-02T00:00:00Z") },
      { prazo: new Date("2026-12-04T00:00:00Z") },
      { prazo: null },
    ];
    expect(contarPrazos(itens, AGORA)).toEqual({ atrasadas: 2, hoje: 1 });
  });
});

describe("a etapa da linha que não é card", () => {
  it("usa o estado da Gestão, e a transferência fala a língua dela", () => {
    expect(etapaPeloEstado("PROCESSO", "ESPERANDO_ORGAO")).toBe("Esperando órgão");
    expect(etapaPeloEstado("SOLICITACAO", "NAO_INICIADO")).toBe("Não iniciado");
    expect(etapaPeloEstado("TRANSFERENCIA", "NAO_INICIADO")).toBe("Nova");
    expect(etapaPeloEstado("TRANSFERENCIA", "ANDAMENTO")).toBe("Resolvendo");
    expect(etapaPeloEstado("TRANSFERENCIA", "PAUSADO")).toBe("Devolvida");
  });
});
