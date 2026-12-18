import { describe, expect, it } from "vitest";
import { arquivosParaADominio } from "./paraADominio";

const l = (tipo: "NF-e" | "CT-e" | "NFS-e", debito: string, credito: string, codigoHistorico = "") => ({ tipo, debito, credito, centavos: 1000, codigoHistorico });

// A faixa "Para a Domínio" (MIG-1085, desenho B): os avisos antes de baixar.
describe("para a Domínio", () => {
  it("um arquivo por tipo, pronto quando todas as entradas têm de-para", () => {
    const [nfe, cte, nfse] = arquivosParaADominio([l("NF-e", "4122", "2101"), l("NF-e", "4122", "2101")], [], null, null);
    expect(nfe).toMatchObject({ tipo: "NF-e", qtd: 2, centavos: 2000, pronto: true, tom: "sucesso" });
    expect(cte).toMatchObject({ qtd: 0, pronto: false, tom: "neutro", frase: "nenhuma entrada deste tipo" });
    expect(nfse.tipo).toBe("NFS-e");
  });

  it("conta sem código reduzido trava o arquivo", () => {
    const [, cte] = arquivosParaADominio([l("CT-e", "3120", ""), l("CT-e", "3.1.2", "2101")], [], null, null);
    expect(cte).toMatchObject({ semReduzido: 2, pronto: false, tom: "perigo" });
    expect(cte.frase).toMatch(/sem código reduzido — a planilha falha/);
  });

  it("conta fora do plano e histórico fora da relação avisam sem travar", () => {
    const plano = new Set(["4122", "2101"]);
    const [fora] = arquivosParaADominio([l("NF-e", "9999", "2101")], [], plano, null);
    expect(fora).toMatchObject({ foraDoPlano: 1, pronto: true, tom: "atencao" });
    const [hist] = arquivosParaADominio([l("NF-e", "4122", "2101", "136")], [], plano, new Set(["1"]));
    expect(hist).toMatchObject({ historicoForaDaRelacao: 1, pronto: true, tom: "atencao" });
    const [ok] = arquivosParaADominio([l("NF-e", "4122", "2101", "001")], [], plano, new Set(["1"]));
    expect(ok.tom).toBe("sucesso");
  });

  it("as notas sem de-para do tipo aparecem; a pendência de dois tipos conta no primeiro", () => {
    const [nfe, , nfse] = arquivosParaADominio([l("NF-e", "4122", "2101"), l("NFS-e", "4140", "2101")], [{ tipos: ["NFS-e", "NF-e"], qtd: 3 }, { tipos: ["NF-e"], qtd: 1 }], null, null);
    expect(nfe).toMatchObject({ pendentes: 1, tom: "atencao", frase: "1 nota sem de-para fica de fora" });
    expect(nfse).toMatchObject({ pendentes: 3, frase: "3 notas sem de-para ficam de fora" });
  });
});
