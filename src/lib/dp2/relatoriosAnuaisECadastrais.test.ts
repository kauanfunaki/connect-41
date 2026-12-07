import { describe, expect, it } from "vitest";
import { anoDoPagamento, blocosDoInforme, montarInforme, pdfDoInforme, type CalculoDoInforme } from "./informeDeRendimentos";
import { somarProvisoes, type CalculoDoRelatorio } from "./relatoriosDaFolha";
import { blocosDosRelatorios, pdfDosRelatorios } from "./relatoriosDaFolhaPdf";
import { blocosDaRelacao, pdfDaFichaCadastral, pdfDaRelacao, planilhaDaRelacao } from "./cadastrais";
import { textoDoPdf } from "./tabelaPdf";

const item = (tipo: "PROVENTO" | "DESCONTO" | "INFORMATIVA", valor: number, incideIrrf: boolean, papel: string | null = null) => ({ tipo, valor, incideIrrf, papel }) as CalculoDoInforme["itens"][number];

describe("informe de rendimentos (funcionalidade-748)", () => {
  it("regime de caixa: dezembro sem data de pagamento conta no ano seguinte; com data, no ano dela", () => {
    expect(anoDoPagamento({ ano: 2025, mes: 12, tipo: "MENSAL", dataPagamento: null })).toBe(2026);
    expect(anoDoPagamento({ ano: 2025, mes: 12, tipo: "MENSAL", dataPagamento: "2025-12-30" })).toBe(2025);
    expect(anoDoPagamento({ ano: 2026, mes: 12, tipo: "DECIMO_2", dataPagamento: null })).toBe(2026);
  });

  it("soma os quadros 3, 4, 5 e 7 da folha, do 13º e da rescisão", () => {
    const mensal = (ano: number, mes: number): CalculoDoInforme => ({
      ano, mes, tipo: "MENSAL", dataPagamento: null, inss: 250, irrf: 40,
      itens: [item("PROVENTO", 3000, true, "SALARIO"), item("PROVENTO", 60, false, "SALARIO_FAMILIA"), item("DESCONTO", 300, true, "PENSAO"), item("DESCONTO", 120, false, "PLANO_SAUDE")],
    });
    const inf = montarInforme(
      2026,
      [
        mensal(2025, 12), // pago em jan/2026: entra
        mensal(2026, 1),
        mensal(2026, 12), // pago em jan/2027: fica fora
        { ano: 2026, mes: 11, tipo: "DECIMO_1", dataPagamento: null, inss: 0, irrf: 0, itens: [item("PROVENTO", 1500, false)] },
        { ano: 2026, mes: 12, tipo: "DECIMO_2", dataPagamento: null, inss: 280, irrf: 90, itens: [item("PROVENTO", 3000, false, "DECIMO_SEGUNDA"), item("DESCONTO", 1500, false, "DECIMO_ADIANTADO")] },
      ],
      [
        {
          desligamento: "2026-08-10",
          dataPagamento: null,
          linhas: [
            { chave: "saldo_salario", tipo: "PROVENTO", valor: 1000 },
            { chave: "aviso_previo", tipo: "PROVENTO", valor: 3000 },
            { chave: "ferias_proporcionais", tipo: "PROVENTO", valor: 500 },
            { chave: "terco_constitucional", tipo: "PROVENTO", valor: 166.67 },
            { chave: "decimo_terceiro", tipo: "PROVENTO", valor: 1750 },
            { chave: "inss_mes", tipo: "DESCONTO", valor: 75 },
            { chave: "irrf_mes", tipo: "DESCONTO", valor: 0 },
            { chave: "inss_decimo", tipo: "DESCONTO", valor: 140 },
            { chave: "irrf_decimo", tipo: "DESCONTO", valor: 12 },
          ],
        },
      ]
    );
    // Total dos rendimentos: 3.000 por folha; a pensão vai à parte, como dedução (linha 04).
    expect(inf).toMatchObject({
      rendimentos: 3000 * 2 + 1000,
      previdenciaOficial: 250 * 2 + 75,
      pensao: 600,
      irrf: 80,
      salarioFamilia: 120,
      planoDeSaude: 240,
      indenizacoesRescisao: 3666.67,
      decimoLiquido: 3000 - 280 + 1750 - 140,
      irrfDecimo: 102,
      meses: ["12/2025", "01/2026"],
      vazio: false,
    });
    expect(montarInforme(2024, [mensal(2026, 1)], []).vazio).toBe(true);
  });

  it("o PDF sai com os quadros", async () => {
    const inf = montarInforme(2026, [{ ano: 2026, mes: 3, tipo: "MENSAL", dataPagamento: null, inss: 100, irrf: 0, itens: [item("PROVENTO", 2000, true)] }], []);
    const blocos = JSON.stringify(blocosDoInforme(inf, { empresa: "Panificadora", cnpj: "00.000.000/0001-00", colaborador: "Joana", cpf: null }));
    expect(blocos).toContain("01. Total dos rendimentos (inclusive férias)");
    expect(blocos).toContain("Décimo terceiro salário");
    const pdf = await pdfDoInforme(inf, { empresa: "Panificadora", cnpj: null, colaborador: "Joana", cpf: null });
    expect(Buffer.from(pdf.slice(0, 5)).toString()).toBe("%PDF-");
  });
});

const calculo = (nome: string, total: number, noAno: number | null): CalculoDoRelatorio => ({
  nome, cpf: "12345678901", itens: [{ codigo: "001", nome: "Salário", tipo: "PROVENTO", referencia: "30 dias", valor: 3000 }],
  proventos: 3000, descontos: 300, liquido: 2700, baseInss: 3000, inss: 250, baseIrrf: 2750, irrf: 50, baseFgts: 3000, fgts: 240,
  encargos: { base: 3000, inssEmpresa: 600, rat: 60, terceiros: 174, fgts: 240, total: 1074 },
  provisoes: { ferias: 250, tercoFerias: 83.33, decimo: 250, encargosFerias: 100, encargosDecimo: 75, total },
  provisoesNoAno: noAno === null ? null : { ferias: 250 * noAno, tercoFerias: 83.33 * noAno, decimo: 250 * noAno, encargosFerias: 100 * noAno, encargosDecimo: 75 * noAno, total: 758.33 * noAno },
});

describe("relatórios da folha em PDF e o acumulado das provisões (funcionalidade-748)", () => {
  it("soma as provisões do ano, com as nulas valendo zero", () => {
    const p = { ferias: 250, tercoFerias: 83.33, decimo: 250, encargosFerias: 100, encargosDecimo: 75, total: 758.33 };
    expect(somarProvisoes([p, null, p])).toEqual({ ferias: 500, tercoFerias: 166.66, decimo: 500, encargosFerias: 200, encargosDecimo: 150, total: 1516.66 });
  });

  it("o PDF tem as quatro partes e o acumulado no ano", async () => {
    const calculos = [calculo("Joana", 758.33, 3), calculo("Ana", 758.33, 2)];
    const texto = JSON.stringify(blocosDosRelatorios("Panificadora · 03/2026", calculos));
    for (const t of ["Resumo da folha", "Folha analítica", "Relação de encargos", "Provisões de férias e 13º", "Provisões acumuladas no ano", "Acumulado no ano"]) expect(texto).toContain(t);
    expect(texto).toContain("3791.65"); // 758,33 × 5
    const pdf = await pdfDosRelatorios("Panificadora · 03/2026", calculos);
    expect(Buffer.from(pdf.slice(0, 5)).toString()).toBe("%PDF-");
    expect(JSON.stringify(blocosDosRelatorios("13º", [calculo("Joana", 0, null)]))).not.toContain("Acumulado no ano");
  });
});

describe("relatórios cadastrais (funcionalidade-748)", () => {
  const empregado = { nome: "Joana", cpf: "12345678901", pis: null, admissao: "2024-02-01", desligamento: null, cargo: "Padeira", departamento: null, salario: 3000, tipoSalario: "MENSAL", situacao: "ATIVO" };
  it("relação de empregados em ordem, em PDF e Excel", async () => {
    const texto = JSON.stringify(blocosDaRelacao("Panificadora", [{ ...empregado, nome: "Zé" }, empregado]));
    expect(texto.indexOf("Joana")).toBeLessThan(texto.indexOf("Zé"));
    expect(texto).toContain("123.456.789-01");
    expect(texto).toContain("01/02/2024");
    expect(Buffer.from((await pdfDaRelacao("Panificadora", [empregado])).slice(0, 5)).toString()).toBe("%PDF-");
    expect((await planilhaDaRelacao("Panificadora", [empregado])).length).toBeGreaterThan(1000);
  });

  it("ficha cadastral em PDF, com dependentes", async () => {
    const pdf = await pdfDaFichaCadastral({
      ...empregado, empresa: "Panificadora", nascimento: "1990-05-03", email: null, telefone: null, rg: null, ctps: null, ctpsSerie: null, escolaridade: null, endereco: null,
      horasMensais: 220, insalubridade: "NENHUM", periculosidade: false, valeTransporte: true,
      dependentes: [{ nome: "Lucas", nascimento: "2015-01-01", relacao: "FILHO", irrf: true, salarioFamilia: false }],
    });
    expect(Buffer.from(pdf.slice(0, 5)).toString()).toBe("%PDF-");
  });

  it("o texto do PDF troca o que a fonte padrão não escreve", () => {
    expect(textoDoPdf("Resumo · 03/2026 — “ok” ✓")).toBe('Resumo - 03/2026 - "ok" ');
  });
});
