import { describe, expect, it } from "vitest";
import {
  BASE_SEM_ISS,
  aliquotasDoAno,
  calcularPrecoDoServico,
  colunaDoAno,
  servicoQueFechaNoTotal,
  type EntradaDoPreco,
  type PrecoDoServico,
} from "./precoDoServico";

const entrada = (e: Partial<EntradaDoPreco> = {}): EntradaDoPreco => ({ valorHoje: "1.000,00", iss: "5", modo: "manterTotal", percentual: "", ...e });

function calculado(p: PrecoDoServico) {
  if (p.situacao !== "calculado") throw new Error(`esperava calculado, veio ${p.situacao}`);
  return p;
}

describe("aliquotasDoAno", () => {
  it("2027 soma 10,5%: CBS 10,4% e IBS 0,1% (0,05% + 0,05%), com as fontes", () => {
    const { aliquotas, faltando } = aliquotasDoAno(2027);
    expect(faltando).toEqual([]);
    expect(aliquotas?.cbs).toBe(10.4);
    expect(aliquotas?.ibs).toBe(0.1);
    expect(aliquotas!.cbs + aliquotas!.ibs).toBeCloseTo(10.5, 10);
    expect(aliquotas?.fontes.map((f) => f.norma)).toEqual([expect.stringContaining("PRS 76/2026"), "LC 214/2025, art. 344"]);
  });

  it("ano sem número oficial diz o que falta", () => {
    expect(aliquotasDoAno(2028)).toEqual({ aliquotas: null, faltando: ["CBS"] });
    expect(aliquotasDoAno(2030).faltando).toEqual(["CBS", "IBS estadual", "IBS municipal"]);
    expect(aliquotasDoAno(2040).aliquotas).toBeNull();
  });
});

describe("gabarito do Omie: R$ 1.000 com ISS de 5% em 2027", () => {
  it("sem ajuste: base sem ISS R$ 950, IBS + CBS R$ 99,75, total R$ 1.099,75", () => {
    const p = calculado(calcularPrecoDoServico(entrada()));
    expect(p.hoje).toEqual({ servico: 1000, iss: 50, base: null, cbs: 0, ibs: 0, total: 1000 });
    expect(p.semAjuste).toEqual({ servico: 1000, iss: 50, base: 950, cbs: 98.8, ibs: 0.95, total: 1099.75 });
  });

  it("manter o total de hoje: serviço R$ 909,30 e total R$ 1.000,00", () => {
    const p = calculado(calcularPrecoDoServico(entrada()));
    expect(p.comAjuste.servico).toBe(909.3);
    expect(p.comAjuste.total).toBe(1000);
    expect(p.comAjuste.cbs + p.comAjuste.ibs).toBeCloseTo(90.7, 10);
    expect(p.diferencaParaOCliente).toBe(0);
    expect(p.diferencaNoServico).toBeCloseTo(-90.7, 10);
  });

  it("percentual de 0%: o ajuste repete o sem ajuste, e o cliente paga R$ 99,75 a mais", () => {
    const p = calculado(calcularPrecoDoServico(entrada({ modo: "percentual", percentual: "0" })));
    expect(p.comAjuste).toEqual(p.semAjuste);
    expect(p.diferencaParaOCliente).toBe(99.75);
  });

  it("percentual vazio vale 0%", () => {
    const p = calculado(calcularPrecoDoServico(entrada({ modo: "percentual", percentual: "" })));
    expect(p.comAjuste.total).toBe(1099.75);
  });
});

describe("calcularPrecoDoServico", () => {
  it("percentual positivo e negativo aplicam sobre o valor de hoje", () => {
    const mais = calculado(calcularPrecoDoServico(entrada({ modo: "percentual", percentual: "10" })));
    expect(mais.comAjuste.servico).toBe(1100);
    expect(mais.comAjuste.base).toBe(1045);
    const menos = calculado(calcularPrecoDoServico(entrada({ modo: "percentual", percentual: "-9,07" })));
    expect(menos.comAjuste.servico).toBe(909.3);
    expect(menos.comAjuste.total).toBe(1000);
  });

  it("ISS vazio vale 0%: a base é o valor inteiro", () => {
    const p = calculado(calcularPrecoDoServico(entrada({ iss: "" })));
    expect(p.semAjuste).toMatchObject({ iss: 0, base: 1000, cbs: 104, ibs: 1, total: 1105 });
    expect(p.comAjuste.total).toBe(1000);
  });

  it("manter o total fecha no centavo em valores variados", () => {
    for (const valor of ["1", "37,99", "123,45", "999,99", "1.234,56", "87.654,32"]) {
      for (const iss of ["0", "2", "2,5", "3", "5"]) {
        const p = calculado(calcularPrecoDoServico(entrada({ valorHoje: valor, iss })));
        // Nem sempre existe um valor que feche no centavo exato: sobra no máximo 1 centavo.
        expect(Math.abs(Math.round(p.comAjuste.total * 100) - Math.round(p.hoje.total * 100)), `${valor} com ISS ${iss}`).toBeLessThanOrEqual(1);
      }
    }
  });

  it("campo em branco não calcula; valor inválido aponta o campo", () => {
    expect(calcularPrecoDoServico(entrada({ valorHoje: "  " }))).toEqual({ situacao: "vazio" });
    expect(calcularPrecoDoServico(entrada({ valorHoje: "abc" }))).toEqual({
      situacao: "problemas",
      problemas: [{ campo: "valorHoje", mensagem: expect.any(String) }],
    });
    expect(calcularPrecoDoServico(entrada({ valorHoje: "0" })).situacao).toBe("problemas");
  });

  it("ISS acima de 5% ou percentual de −100% ou menos são recusados", () => {
    expect(calcularPrecoDoServico(entrada({ iss: "6" }))).toMatchObject({ problemas: [{ campo: "iss" }] });
    expect(calcularPrecoDoServico(entrada({ modo: "percentual", percentual: "-100" }))).toMatchObject({ problemas: [{ campo: "percentual" }] });
    // O percentual só é conferido no modo dele.
    expect(calcularPrecoDoServico(entrada({ percentual: "xyz" })).situacao).toBe("calculado");
  });

  it("ano sem alíquota oficial fica a confirmar, sem estimar", () => {
    expect(calcularPrecoDoServico(entrada(), 2028)).toEqual({ situacao: "aConfirmar", ano: 2028, faltando: ["CBS"] });
  });
});

describe("peças da conta", () => {
  it("colunaDoAno tira o ISS da base", () => {
    expect(colunaDoAno(100000, 5, { cbs: 10.4, ibs: 0.1 })).toMatchObject({ base: 950, total: 1099.75 });
  });

  it("servicoQueFechaNoTotal acha R$ 909,30 para R$ 1.000", () => {
    expect(servicoQueFechaNoTotal(100000, 5, { cbs: 10.4, ibs: 0.1 })).toBe(90930);
  });

  it("a fonte da base sem ISS é o art. 12, § 2º, V", () => {
    expect(BASE_SEM_ISS.norma).toBe("LC 214/2025, art. 12, § 2º, V");
    expect(BASE_SEM_ISS.url).toMatch(/^https:\/\/www\.planalto\.gov\.br\//);
  });
});
