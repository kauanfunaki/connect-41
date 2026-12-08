import { describe, expect, it } from "vitest";
import {
  dataDoOmie,
  distribuicaoDoOmie,
  mudancaNoOmie,
  paramDaAlteracao,
  parcelasDaInclusao,
  tituloDaConsulta,
  versaoDaFoto,
  type CamposNoOmie,
  type FotoDoTitulo,
} from "./contasNoOmie";

// As regras puras das contas gravando no Omie (08/12/2026, MEL-1150 fase 2, módulo 4).

describe("o rateio por departamento", () => {
  it("valor e percentual de cada departamento; os percentuais somam 100 com duas casas", () => {
    expect(distribuicaoDoOmie([{ codigo: "301", centavos: 10000 }, { codigo: "302", centavos: 10000 }, { codigo: "303", centavos: 10000 }], 30000)).toEqual([
      { cCodDep: "301", nValDep: 100, nPerDep: 33.34 },
      { cCodDep: "302", nValDep: 100, nPerDep: 33.33 },
      { cCodDep: "303", nValDep: 100, nPerDep: 33.33 },
    ]);
    expect(distribuicaoDoOmie([], 30000)).toEqual([]);
  });
});

describe("as parcelas", () => {
  it("mês a mês no mesmo dia, o 31 no último dia do mês curto, e o centavo nas primeiras", () => {
    expect(parcelasDaInclusao(100000, "2027-01-31", 3)).toEqual([
      { numero: 1, vencimentoKey: "2027-01-31", centavos: 33334 },
      { numero: 2, vencimentoKey: "2027-02-28", centavos: 33333 },
      { numero: 3, vencimentoKey: "2027-03-31", centavos: 33333 },
    ]);
  });
});

describe("a alteração", () => {
  const antes: CamposNoOmie = { vencimentoKey: "2026-12-15", valorCentavos: 100000, categoriaCodigo: "2.01.01", departamentos: [{ codigo: "301", centavos: 100000 }], projetoCodigo: "7001" };

  it("só o que muda; o valor novo leva a distribuição de novo", () => {
    expect(paramDaAlteracao("555101", antes, { ...antes, valorCentavos: 150000, departamentos: [{ codigo: "301", centavos: 150000 }] })).toEqual({
      codigo_lancamento_omie: 555101,
      valor_documento: 1500,
      distribuicao: [{ cCodDep: "301", nValDep: 1500, nPerDep: 100 }],
    });
    expect(paramDaAlteracao("555101", antes, { ...antes, vencimentoKey: "2026-12-20" })).toEqual({ codigo_lancamento_omie: 555101, data_vencimento: "20/12/2026" });
    expect(paramDaAlteracao("555101", antes, antes)).toBeNull();
  });
});

describe("o título relido", () => {
  it("lê o cadastro do Consultar, com a situação e a última alteração", () => {
    expect(
      tituloDaConsulta({
        codigo_lancamento_omie: 555101,
        codigo_lancamento_integracao: "",
        data_vencimento: "15/12/2026",
        valor_documento: 1200,
        codigo_categoria: "2.01.01",
        codigo_projeto: 0,
        distribuicao: [{ cCodDep: "301", nPerDep: 100 }],
        status_titulo: "PAGTO PARCIAL",
        info: { dAlt: "08/12/2026", hAlt: "10:00:00" },
      })
    ).toMatchObject({ codigoOmie: "555101", valorCentavos: 120000, vencimentoKey: "2026-12-15", projetoCodigo: null, situacao: "PARCIAL", departamentos: [{ codigo: "301", percentual: 100 }], alteradoEm: "08/12/2026 10:00:00" });
    expect(tituloDaConsulta({ faultstring: "x" })).toBeNull();
  });
});

describe("a conferência antes de gravar", () => {
  const foto: FotoDoTitulo = { valorCentavos: 120000, vencimentoKey: "2026-12-15", pagoCentavos: 0, situacao: "ABERTO", categoriaId: "c", projetoId: null, centroId: null, rateio: [] };
  const noOmie = (o: Partial<{ situacao: "ABERTO" | "PAGO" | "CANCELADO"; pagoCentavos: number; valor: number; vencimento: Date }> = {}) => ({
    situacao: "ABERTO" as const,
    pagoCentavos: 0,
    valor: 1200,
    vencimento: new Date("2026-12-15T12:00:00-03:00"),
    ...o,
  });

  it("igual: segue; pago em parte, valor ou vencimento diferente: recusa dizendo o quê", () => {
    expect(mudancaNoOmie(foto, noOmie())).toBeNull();
    expect(mudancaNoOmie(foto, noOmie({ pagoCentavos: 50000 }))).toMatch(/já foram baixados/);
    expect(mudancaNoOmie(foto, noOmie({ vencimento: new Date("2026-12-20T12:00:00-03:00") }))).toMatch(/vencimento lá é 20\/12\/2026/);
    expect(mudancaNoOmie(foto, noOmie({ situacao: "CANCELADO" }))).toMatch(/cancelado/);
  });

  it("a versão muda com o que a gravação pode estragar", () => {
    expect(versaoDaFoto(foto)).not.toBe(versaoDaFoto({ ...foto, pagoCentavos: 1 }));
    expect(dataDoOmie("2026-12-08")).toBe("08/12/2026");
  });
});
