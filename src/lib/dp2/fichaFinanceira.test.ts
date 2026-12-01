import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { montarFicha, pdfDaFicha, planilhaDaFicha, type CalculoDaFicha } from "./fichaFinanceira";

const mes = (m: number, salario: number, inss: number, extra: Partial<CalculoDaFicha> = {}): CalculoDaFicha => ({
  mes: m,
  tipo: "MENSAL",
  itens: [
    { codigo: "001", nome: "Salário", tipo: "PROVENTO", valor: salario },
    { codigo: "053", nome: "INSS", tipo: "DESCONTO", valor: inss },
    { codigo: "090", nome: "FGTS do mês", tipo: "INFORMATIVA", valor: salario * 0.08 },
  ],
  proventos: salario,
  descontos: inss,
  liquido: salario - inss,
  baseInss: salario,
  inss,
  baseIrrf: salario - inss,
  irrf: 0,
  baseFgts: salario,
  fgts: salario * 0.08,
  ...extra,
});

describe("ficha financeira anual (funcionalidade-861)", () => {
  const ficha = montarFicha(
    2027,
    [
      mes(1, 3000, 248.6),
      mes(2, 3000, 248.6),
      { ...mes(12, 0, 0), tipo: "DECIMO_2", itens: [{ codigo: "061", nome: "13º salário", tipo: "PROVENTO", valor: 3000 }], proventos: 3000, descontos: 0, liquido: 3000, baseInss: 0, inss: 0, baseIrrf: 0, irrf: 0, baseFgts: 3000, fgts: 240 },
    ],
    [{ itens: [{ codigo: null, nome: "Férias", tipo: "PROVENTO", valor: 3000 }, { codigo: null, nome: "1/3 de férias", tipo: "PROVENTO", valor: 1000 }], liquido: 3600, inss: 400, irrf: 0, fgts: 320 }],
    []
  );

  it("colunas só dos meses com competência, mais o 13º e as férias", () => {
    expect(ficha.colunas.map((c) => c.titulo)).toEqual(["Jan", "Fev", "13º", "Férias"]);
    expect(ficha.colunas.find((c) => c.chave === "FE")?.informativa).toBe(true);
  });

  it("cada rubrica mês a mês com o total do ano, sem contar o recibo de férias", () => {
    const salario = ficha.rubricas.find((l) => l.codigo === "001")!;
    expect(salario.valores).toEqual({ M1: 3000, M2: 3000 });
    expect(salario.total).toBe(6000);
    const ferias = ficha.rubricas.find((l) => l.nome === "Férias")!;
    expect(ferias.valores.FE).toBe(3000);
    expect(ferias.total).toBe(0);
    // Proventos primeiro, depois descontos e informativas.
    expect(ficha.rubricas.map((l) => l.tipo)).toEqual(["PROVENTO", "PROVENTO", "PROVENTO", "PROVENTO", "DESCONTO", "INFORMATIVA"]);
  });

  it("totais e bases por coluna; o líquido pago soma o recibo de férias", () => {
    const t = (k: string) => ficha.totais.find((l) => l.chave === k)!;
    expect(t("proventos").valores).toEqual({ M1: 3000, M2: 3000, D2: 3000, FE: 4000 });
    expect(t("proventos").total).toBe(9000);
    expect(t("inss").total).toBe(497.2);
    expect(t("baseFgts").total).toBe(9000);
    expect(t("fgts").valores.FE).toBe(320);
    expect(ficha.liquidoPago).toBe(Math.round((2751.4 * 2 + 3000 + 3600) * 100) / 100);
  });

  it("sem nada no ano, a ficha fica vazia", () => {
    expect(montarFicha(2027, [], [], []).vazia).toBe(true);
  });

  it("gera a planilha e o PDF", async () => {
    const cab = { empresa: "Padaria", documentoDaEmpresa: null, colaborador: "Joana", cpf: null, admissao: "2024-05-11", cargo: null };
    const xlsx = await planilhaDaFicha(ficha, cab);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(xlsx as unknown as ArrayBuffer);
    const ws = wb.worksheets[0];
    expect(ws.getRow(4).values).toContain("Férias (recibo)");
    const pdf = await pdfDaFicha(ficha, cab);
    expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe("%PDF-");
  });
});
