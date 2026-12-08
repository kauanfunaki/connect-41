import { describe, expect, it } from "vitest";
import { avisoDeEstabilidade, baseDoFgtsNoAcidente, estabilidadeDoAcidente, lerConversao, mesesDoAfastamento, observacaoDaConversao } from "./doencaEmAcidente";
import { afastamentosDosXml, afastamentosNoMes } from "./afastamentos";
import { eventoS2230 } from "./esocial/naoPeriodicos";
import { geradorDeId } from "./esocial/eventos";
import { calcularExemplos } from "./formulas";
import { tabelasDaCompetencia } from "./tabelas";

describe("doença convertida em acidente do trabalho (funcionalidade-864)", () => {
  it("estabilidade de 12 meses do retorno, só com mais de 15 dias", () => {
    expect(estabilidadeDoAcidente({ motivo: "01", inicio: "2027-03-01", fim: "2027-05-31" })).toEqual({ retorno: "2027-06-01", ate: "2028-05-31" });
    expect(estabilidadeDoAcidente({ motivo: "01", inicio: "2027-03-01", fim: "2027-03-15" })).toBeNull();
    expect(estabilidadeDoAcidente({ motivo: "01", inicio: "2027-03-01", fim: null })).toEqual({ aindaAfastado: true });
    expect(estabilidadeDoAcidente({ motivo: "03", inicio: "2027-03-01", fim: "2027-05-31" })).toBeNull();
  });

  it("o aviso da rescisão dentro da estabilidade", () => {
    const a = [{ motivo: "01", inicio: "2027-03-01", fim: "2027-05-31" }];
    expect(avisoDeEstabilidade(a, "2027-09-30")).toMatch(/até 31\/05\/2028/);
    expect(avisoDeEstabilidade(a, "2028-06-15")).toBeNull();
    expect(avisoDeEstabilidade([{ motivo: "01", inicio: "2027-03-01", fim: null }], "2027-04-10")).toMatch(/suspenso/);
    expect(avisoDeEstabilidade([{ motivo: "03", inicio: "2027-03-01", fim: "2027-05-31" }], "2027-09-30")).toBeNull();
  });

  it("os meses do afastamento e a leitura do pedido", () => {
    // O INSS paga do 16º dia (05/12/2027): novembro fica de fora.
    expect(mesesDoAfastamento({ inicio: "2027-11-20", fim: "2028-02-03" }, "2028-06-01")).toEqual([
      { ano: 2027, mes: 12 },
      { ano: 2028, mes: 1 },
      { ano: 2028, mes: 2 },
    ]);
    expect(mesesDoAfastamento({ inicio: "2028-05-10", fim: null }, "2028-06-01")).toHaveLength(2);
    expect(mesesDoAfastamento({ inicio: "2028-05-10", fim: "2028-05-24" }, "2028-06-01")).toEqual([]);
    expect(lerConversao({ motivo: "x", cat: "" })).toMatchObject({ ok: false });
    expect(lerConversao({ motivo: "INSS concedeu o B91", cat: " 123 456 " })).toEqual({ ok: true, motivo: "INSS concedeu o B91", cat: "123456" });
    expect(observacaoDaConversao("INSS concedeu o B91", "123")).toBe("Convertido de doença (03) em acidente do trabalho (01). CAT 123. INSS concedeu o B91");
  });

  it("o S-2230 de retificação sai com o motivo 01 e passa a valer na folha", () => {
    const empregador = { cnpj: "12345678000195", nome: "Empresa", classTrib: "99", cnae: null, ratAliquota: 1, fap: 1, fpas: null, codTercs: null, iniValid: "2027-03" };
    const t = { personId: "p", nome: "Joana", cpf: "52998224725", matricula: "1" };
    const novoId = geradorDeId("12345678000195", new Date("2027-06-01T12:00:00Z"));
    const original = eventoS2230(empregador, t, { motivo: "03", inicio: "2027-03-01", fim: null, observacao: null }, novoId);
    const retificacao = eventoS2230(empregador, t, { motivo: "01", inicio: "2027-03-01", fim: null, observacao: "Convertido" }, novoId, "1.2.0000000000000000001");
    expect(retificacao.xml).toMatch(/<indRetif>2<\/indRetif><nrRecibo>1\.2\.0000000000000000001<\/nrRecibo>/);
    expect(retificacao.referencia).toBe(original.referencia);
    expect(afastamentosDosXml([original.xml, retificacao.xml])).toEqual([{ motivo: "01", inicio: "2027-03-01", fim: null }]);
  });

  it("a folha do mês inteiro afastado por acidente tem a base do FGTS; a da doença, não", () => {
    expect(baseDoFgtsNoAcidente(3000, 30)).toBe(3000);
    expect(baseDoFgtsNoAcidente(3000, 10)).toBe(1000);
    const t = tabelasDaCompetencia("2026-11");
    if (!t.ok) throw new Error("faltam tabelas");
    const x = calcularExemplos("2026-11", t.tabelas);
    const base = x.acidente.itens.find((i) => i.papel === "BASE_FGTS_ACIDENTE");
    expect(base?.valor).toBeGreaterThan(0);
    expect(x.acidente.fgts).toBeCloseTo(base!.valor * 0.08, 2);
    expect(x.acidente.inss).toMatchObject({ valor: 0 });
    expect(afastamentosNoMes([{ motivo: "03", inicio: "2027-05-01", fim: null }], 2027, 6)[0].alerta).toBeNull();
  });
});
