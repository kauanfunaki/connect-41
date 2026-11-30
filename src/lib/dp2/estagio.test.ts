import { describe, expect, it } from "vitest";
import { clausulasDoTermo, lerRecesso, mesesDeEstagio, pdfDoTermoDeEstagio, recessoDoEstagio, type DadosDoTermo } from "./estagio";

describe("estagiário: recesso e termo de compromisso (funcionalidade-759)", () => {
  it("meses completos de estágio", () => {
    expect(mesesDeEstagio("2027-03-10", "2027-04-09")).toBe(1);
    expect(mesesDeEstagio("2027-03-10", "2027-04-08")).toBe(0);
    expect(mesesDeEstagio("2027-03-10", "2028-03-09")).toBe(12);
  });

  it("recesso de 2,5 dias por mês completo, 30 por ano, menos o gozado", () => {
    expect(recessoDoEstagio("2027-03-10", "2027-09-09", [])).toMatchObject({ meses: 6, adquiridos: 15, saldo: 15 });
    expect(recessoDoEstagio("2027-03-10", "2027-08-09", [])).toMatchObject({ meses: 5, adquiridos: 12 });
    expect(recessoDoEstagio("2027-03-10", "2028-03-09", [{ dias: 10 }])).toMatchObject({ adquiridos: 30, gozados: 10, saldo: 20 });
  });

  it("o gozo vai de 1 a 30 dias e até o saldo", () => {
    expect(lerRecesso({ data: "2027-07-01", dias: "10" }, 12)).toEqual({ ok: true, recesso: { data: "2027-07-01", dias: 10 } });
    expect(lerRecesso({ data: "2027-07-01", dias: "15" }, 12)).toMatchObject({ ok: false, erro: expect.stringMatching(/12 dia/) });
    expect(lerRecesso({ data: "", dias: "5" }, 12)).toMatchObject({ ok: false });
    expect(lerRecesso({ data: "2027-07-01", dias: "0" }, 12)).toMatchObject({ ok: false });
  });

  it("o termo de compromisso traz vigência, bolsa, recesso, seguro e supervisor", async () => {
    const d: DadosDoTermo = {
      empresa: "Padaria Ltda",
      documentoDaEmpresa: "12.345.678/0001-90",
      estagiario: "Ana Lima",
      cpf: "529.982.247-25",
      inicio: "2027-03-10",
      previsaoTermino: "2028-03-09",
      bolsa: 1200,
      area: "Administração",
      nivel: "superior",
      obrigatorio: false,
      cnpjInstituicao: "11.222.333/0001-81",
      cnpjAgente: null,
      cpfSupervisor: null,
      apolice: "AP-123",
      jornada: "6 horas diárias e 30 semanais",
    };
    const texto = clausulasDoTermo(d).join(" ");
    expect(texto).toContain("estágio não obrigatório tem vigência de 10/03/2027 a 09/03/2028");
    expect(texto).toContain("1.200,00");
    expect(texto).toContain("apólice nº AP-123");
    expect(texto).toContain("recesso de 30 dias");
    const pdf = await pdfDoTermoDeEstagio(d);
    expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe("%PDF-");
  });
});
