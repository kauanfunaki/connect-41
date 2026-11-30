import { describe, expect, it } from "vitest";
import { eventoS1020, eventoS1200, geradorDeId, type EmpregadorEsocial, type TrabalhadorEsocial } from "./eventos";
import { LOTACAO_PADRAO, lotacaoDoTomador } from "./leiaute";
import { RETENCAO_MINIMA, retencaoDaNota } from "../alocacao";

const empregador: EmpregadorEsocial = {
  cnpj: "48.291.730/0001-15",
  nome: "Vigilância Ltda",
  classTrib: "99",
  cnae: "8011-1/01",
  ratAliquota: 3,
  fap: 1,
  fpas: "515",
  codTercs: "0115",
  iniValid: "2027-01",
};
const quando = new Date("2027-02-03T10:00:00Z");
const trabalhador: TrabalhadorEsocial = {
  personId: "p1",
  nome: "Joana Ribeiro",
  cpf: "529.982.247-25",
  matricula: "000123",
  categoria: "101",
  itens: [{ codigo: "001", tipo: "PROVENTO", referencia: "30 dias", valor: 3000, quantidade: null }],
  liquido: 2760,
};

describe("cessão de mão de obra e trabalho temporário no eSocial (funcionalidade-772)", () => {
  it("a lotação do tomador é TOM + o CNPJ", () => {
    expect(lotacaoDoTomador("11.222.333/0001-81")).toBe("TOM11222333000181");
  });

  it("S-1020 do tomador: tipo 04, com o CNPJ do tomador e o FPAS e os terceiros da empresa", () => {
    const ev = eventoS1020(empregador, geradorDeId(empregador.cnpj, quando), { cnpj: "11222333000181", nome: "Banco Exemplo S.A." });
    expect(ev.referencia).toBe("TOM11222333000181 · Banco Exemplo S.A.");
    expect(ev.xml).toContain("<codLotacao>TOM11222333000181</codLotacao>");
    expect(ev.xml).toContain("<dadosLotacao><tpLotacao>04</tpLotacao><tpInsc>1</tpInsc><nrInsc>11222333000181</nrInsc><fpasLotacao><fpas>515</fpas><codTercs>0115</codTercs></fpasLotacao></dadosLotacao>");
    // A da empresa continua tipo 01, sem inscrição.
    const daEmpresa = eventoS1020(empregador, geradorDeId(empregador.cnpj, quando));
    expect(daEmpresa.xml).toContain(`<codLotacao>${LOTACAO_PADRAO}</codLotacao>`);
    expect(daEmpresa.xml).toContain("<dadosLotacao><tpLotacao>01</tpLotacao><fpasLotacao>");
  });

  it("S-1200 de quem está alocado sai na lotação do tomador", () => {
    const alocado = eventoS1200(empregador, "2027-01", { ...trabalhador, codLotacao: lotacaoDoTomador("11222333000181") }, geradorDeId(empregador.cnpj, quando));
    expect(alocado.xml).toContain("<codLotacao>TOM11222333000181</codLotacao>");
    const naEmpresa = eventoS1200(empregador, "2027-01", trabalhador, geradorDeId(empregador.cnpj, quando));
    expect(naEmpresa.xml).toContain(`<codLotacao>${LOTACAO_PADRAO}</codLotacao>`);
  });

  it("retenção de 11% da nota, menos materiais e equipamentos, dispensada abaixo de R$ 10", () => {
    expect(retencaoDaNota({ bruto: 10000, deducoes: 0 })).toEqual({ base: 10000, valor: 1100, dispensada: false, memoria: expect.stringContaining("× 11% = R$") });
    const comMateriais = retencaoDaNota({ bruto: 10000, deducoes: 2000 });
    expect(comMateriais).toMatchObject({ base: 8000, valor: 880, dispensada: false });
    expect(retencaoDaNota({ bruto: 80, deducoes: 0 })).toMatchObject({ dispensada: true, valor: 0 });
    expect(RETENCAO_MINIMA).toBe(10);
    expect(retencaoDaNota({ bruto: 0, deducoes: 0 })).toMatchObject({ erro: expect.any(String) });
    expect(retencaoDaNota({ bruto: 100, deducoes: 100 })).toMatchObject({ erro: expect.any(String) });
  });
});
