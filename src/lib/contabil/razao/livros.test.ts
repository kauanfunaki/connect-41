import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { balanceteHierarquico, cnpjFormatado, diasDoPeriodo, linhasDoDiario, termoDeAbertura, termoDeEncerramento, type ContaDoLivro } from "./livros";
import { pdfDoLivro, planilhaDoLivro } from "./livrosArquivos";

const conta = (id: string, classificacao: string, analitica = true): ContaDoLivro => ({ id, classificacao, descricao: `Conta ${classificacao}`, analitica, natureza: "D", nivel: classificacao.split(".").length });
const contas = [conta("s1", "1", false), conta("s11", "1.1", false), conta("a1", "1.1.01"), conta("a2", "1.1.02"), conta("s2", "2", false), conta("b1", "2.1.01"), conta("z", "3.1.01")];

describe("balancete hierárquico", () => {
  it("soma as analíticas em todas as sintéticas de cima e ignora conta sem movimento", () => {
    const b = balanceteHierarquico(contas, [
      { contaId: "a1", anterior: 1000, debitos: 500, creditos: 0, final: 1500 },
      { contaId: "a2", anterior: 0, debitos: 0, creditos: 200, final: -200 },
      { contaId: "b1", anterior: -1000, debitos: 200, creditos: 500, final: -1300 },
      { contaId: "z", anterior: 0, debitos: 0, creditos: 0, final: 0 },
    ]);
    expect(b.linhas.map((l) => [l.classificacao, l.final])).toEqual([["1", 1300], ["1.1", 1300], ["1.1.01", 1500], ["1.1.02", -200], ["2", -1300], ["2.1.01", -1300]]);
    expect(b.linhas.find((l) => l.classificacao === "1")).toMatchObject({ anterior: 1000, debitos: 500, creditos: 200, analitica: false });
    expect(b.totais).toEqual({ debitos: 700, creditos: 700 });
  });

  it("sintética que falta no plano é pulada, a de cima ainda soma", () => {
    const b = balanceteHierarquico([conta("s1", "1", false), conta("a1", "1.1.01")], [{ contaId: "a1", anterior: 0, debitos: 100, creditos: 0, final: 100 }]);
    expect(b.linhas.map((l) => l.classificacao)).toEqual(["1", "1.1.01"]);
  });
});

describe("diário e termos", () => {
  it("lotes em ordem de data e número, uma linha por partida, com totais", () => {
    const p = (natureza: "D" | "C", centavos: number) => ({ classificacao: "1.1.01", descricao: "Caixa", natureza, centavos, historico: "H" });
    const d = linhasDoDiario([
      { numero: 2, dataKey: "2026-12-05", origem: "manual", partidas: [p("D", 100), p("C", 100)] },
      { numero: 1, dataKey: "2026-12-05", origem: "manual", partidas: [p("D", 50), p("C", 50)] },
    ]);
    expect(d.linhas.map((l) => l.lote)).toEqual([1, 1, 2, 2]);
    expect(d).toMatchObject({ debitos: 150, creditos: 150 });
  });

  it("termos com nome, CNPJ, NIRE, número, período e folhas", () => {
    const t = { livro: "Livro Diário", numero: 3, nomeEmpresarial: "EMPRESA FICTÍCIA LTDA", cnpj: "00123456000199", nire: "35200000000", cidade: "Cidade", uf: "SP", de: "2026-01-01", ate: "2026-12-31", folhas: 12 };
    const a = termoDeAbertura(t);
    expect(a).toContain("12 folhas");
    expect(a).toContain("Livro Diário nº 3");
    expect(a).toContain("00.123.456/0001-99");
    expect(a).toContain("NIRE 35200000000");
    expect(a).toContain("01/01/2026 a 31/12/2026");
    expect(termoDeEncerramento({ ...t, nire: null })).not.toContain("NIRE");
    expect(cnpjFormatado("123")).toBe("123");
    expect(diasDoPeriodo("2026-01", "2026-02")).toEqual({ de: "2026-01-01", ate: "2026-02-28" });
  });
});

describe("arquivos dos livros", () => {
  const capa = { numero: 1, nomeEmpresarial: "EMPRESA FICTÍCIA LTDA", cnpj: "00123456000199", nire: null, cidade: null, uf: null, de: "2026-12-01", ate: "2026-12-31" };
  const diario = { livro: "diario" as const, linhas: [{ dataKey: "2026-12-01", lote: 1, conta: "1.1.01 Caixa", historico: "Teste — com travessão", debito: 100, credito: 0 }], debitos: 100, creditos: 100 };

  it("o Diário em PDF tem termo de abertura, corpo e termo de encerramento", async () => {
    const pdf = await PDFDocument.load(await pdfDoLivro(capa, diario));
    expect(pdf.getPageCount()).toBe(3);
  });

  it("o balancete em PDF não leva termos, e a planilha abre", async () => {
    const balancete = { livro: "balancete" as const, balancete: { linhas: [], totais: { debitos: 0, creditos: 0 } } };
    expect((await PDFDocument.load(await pdfDoLivro(capa, balancete))).getPageCount()).toBe(1);
    expect((await planilhaDoLivro(capa, diario)).length).toBeGreaterThan(1000);
  });
});
