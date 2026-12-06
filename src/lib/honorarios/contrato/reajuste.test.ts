import { describe, expect, it } from "vitest";
import { dataDoReajuste, lerPercentual, podeGravar, previaDoReajuste, valorReajustado, type ContratoParaReajuste } from "./reajuste";
import type { Vigencia } from "./regras";

const vig = (desde: string, valor: number, extra: Partial<Vigencia> = {}): Vigencia => ({
  id: desde,
  valor,
  desde,
  motivo: "contrato",
  indice: null,
  percentual: null,
  documento: null,
  observacao: null,
  registradoPor: "Equipe",
  registradoEm: new Date("2026-01-01T12:00:00Z"),
  ...extra,
});

const contrato = (nome: string, extra: Partial<ContratoParaReajuste> = {}): ContratoParaReajuste => ({
  companyId: nome,
  nome,
  indice: "IPCA",
  mesDataBase: 3,
  vigencias: [vig("2025-03-01", 1000)],
  ...extra,
});

describe("valor e percentual", () => {
  it("reajusta em centavos", () => {
    expect(valorReajustado(1000, 4.83)).toBe(1048.3);
    expect(valorReajustado(333.33, 5)).toBe(350);
    expect(valorReajustado(1000, -1.5)).toBe(985);
  });

  it("lê o percentual com vírgula, ponto ou %", () => {
    expect(lerPercentual("4,83")).toBe(4.83);
    expect(lerPercentual("4.83%")).toBe(4.83);
    expect(lerPercentual("-1,2")).toBe(-1.2);
    expect(lerPercentual("")).toBeNull();
    expect(lerPercentual("abc")).toBeNull();
    expect(lerPercentual("500")).toBeNull();
  });

  it("a data do reajuste é o dia 1º do mês da data-base", () => {
    expect(dataDoReajuste(2027, 3)).toBe("2027-03-01");
  });
});

describe("previaDoReajuste", () => {
  const pct = { IPCA: 5, IGPM: 3 };

  it("entra só quem tem a data-base no mês e índice com reajuste", () => {
    const r = previaDoReajuste(
      [contrato("B"), contrato("A"), contrato("Abril", { mesDataBase: 4 }), contrato("Sem índice", { indice: "NENHUM" })],
      2026,
      3,
      pct,
    );
    expect(r.map((l) => l.nome)).toEqual(["A", "B"]);
    expect(r[0]).toMatchObject({ situacao: "reajustar", novo: 1050, percentual: 5 });
    expect(r[0]!.atual?.valor).toBe(1000);
  });

  it("usa o percentual do índice do contrato", () => {
    expect(previaDoReajuste([contrato("A", { indice: "IGPM" })], 2026, 3, pct)[0]).toMatchObject({ novo: 1030, percentual: 3 });
  });

  it("sem o percentual do índice, não calcula", () => {
    expect(previaDoReajuste([contrato("A", { indice: "INPC" })], 2026, 3, pct)[0]).toMatchObject({ situacao: "sem_percentual", novo: null });
  });

  it("valor que já começou na data do reajuste deste ano é reajuste feito", () => {
    const c = contrato("A", { vigencias: [vig("2025-03-01", 1000), vig("2026-03-01", 1048.3, { motivo: "reajuste", percentual: 4.83 })] });
    const l = previaDoReajuste([c], 2026, 3, pct)[0]!;
    expect(l).toMatchObject({ situacao: "ja_reajustado", novo: 1048.3, percentual: 4.83 });
    expect(l.atual?.valor).toBe(1000);
    expect(podeGravar(l)).toBe(false);
  });

  it("valor com menos de 12 meses fica marcado como recente", () => {
    const l = previaDoReajuste([contrato("A", { vigencias: [vig("2025-11-10", 900)] })], 2026, 3, pct)[0]!;
    expect(l.situacao).toBe("recente");
    expect(podeGravar(l)).toBe(true);
  });

  it("sem valor antes da data, não há o que reajustar", () => {
    expect(previaDoReajuste([contrato("A", { vigencias: [] })], 2026, 3, pct)[0]).toMatchObject({ situacao: "sem_valor" });
  });
});
