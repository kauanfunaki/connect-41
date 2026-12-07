import { describe, expect, it } from "vitest";
import { inflateSync } from "node:zlib";
import { contribuicaoPatronal, faixasGravadas, lerAvulsa, lerTabelaPatronal, pdfDaGrcsu, relacaoPorSindicato, textoDaTabela, vencimentoDosEmpregados, vencimentoPatronal } from "./grcsu";

const TABELA = "10.000,00; 0; 150,00\n100.000,00; 0,8; 0\n1.000.000,00; 0,2; 600,00\nacima; 0; 5.000,00";

describe("contribuição sindical patronal e GRCSU (funcionalidade-774)", () => {
  it("lê a tabela da confederação, uma faixa por linha, com a última aberta", () => {
    const r = lerTabelaPatronal(TABELA);
    expect(r).toEqual({
      ok: true,
      faixas: [
        { ate: 10000, aliquota: 0, parcela: 150 },
        { ate: 100000, aliquota: 0.8, parcela: 0 },
        { ate: 1000000, aliquota: 0.2, parcela: 600 },
        { ate: null, aliquota: 0, parcela: 5000 },
      ],
    });
    if (r.ok) expect(lerTabelaPatronal(textoDaTabela(r.faixas))).toEqual(r);
    expect(lerTabelaPatronal("")).toMatchObject({ ok: false });
    expect(lerTabelaPatronal("10.000; 1")).toMatchObject({ ok: false, erro: expect.stringMatching(/Linha 1/) });
    expect(lerTabelaPatronal("acima; 1; 0\n10.000; 1; 0")).toMatchObject({ ok: false, erro: expect.stringMatching(/última/) });
    expect(lerTabelaPatronal("10.000; 1; 0\n5.000; 1; 0")).toMatchObject({ ok: false, erro: expect.stringMatching(/maior/) });
    expect(lerTabelaPatronal("10.000; 0; 0")).toMatchObject({ ok: false });
    expect(faixasGravadas([{ ate: 1, aliquota: 1, parcela: 0 }, null, "x"])).toHaveLength(1);
  });

  it("calcula pela faixa do capital, com a mínima e o valor fixo da última", () => {
    const r = lerTabelaPatronal(TABELA);
    if (!r.ok) throw new Error("tabela");
    expect(contribuicaoPatronal(8000, r.faixas, null)).toMatchObject({ faixa: 1, valor: 150 });
    // 50.000 × 0,8% = 400.
    expect(contribuicaoPatronal(50000, r.faixas, null)).toEqual({ faixa: 2, valor: 400, memoria: expect.stringContaining("0,8%") });
    // 500.000 × 0,2% + 600 = 1.600.
    expect(contribuicaoPatronal(500000, r.faixas, null)?.valor).toBe(1600);
    expect(contribuicaoPatronal(5000000, r.faixas, null)).toMatchObject({ faixa: 4, valor: 5000 });
    // Abaixo da mínima, vale a mínima.
    expect(contribuicaoPatronal(15000, r.faixas, 200)).toMatchObject({ valor: 200, memoria: expect.stringContaining("mínima") });
    expect(contribuicaoPatronal(0, r.faixas, null)).toBeNull();
    expect(contribuicaoPatronal(1000, [], null)).toBeNull();
  });

  it("vencimentos: patronal em 31 de janeiro, empregados no fim do mês seguinte", () => {
    expect(vencimentoPatronal(2027)).toBe("2027-01-31");
    expect(vencimentoDosEmpregados(2027, 3)).toBe("2027-04-30");
    expect(vencimentoDosEmpregados(2027, 12)).toBe("2028-01-31");
  });

  it("relação nominal por sindicato, só quem teve desconto", () => {
    const g = relacaoPorSindicato([
      { sindicato: "Sindicato A", cnpj: "1", nome: "Bia", cpf: null, remuneracao: 3000, valor: 100 },
      { sindicato: "Sindicato A", cnpj: "1", nome: "Ana", cpf: "111", remuneracao: 1500, valor: 50 },
      { sindicato: "Sindicato A", cnpj: "1", nome: "Caio", cpf: null, remuneracao: 2000, valor: 0 },
    ]);
    expect(g).toHaveLength(1);
    expect(g[0].total).toBe(150);
    expect(g[0].contribuintes.map((c) => c.nome)).toEqual(["Ana", "Bia"]);
  });

  it("lê a guia avulsa", () => {
    expect(lerAvulsa({ tipo: "PATRONAL", referencia: "Exercício de 2026", valor: "1.234,56", vencimento: "2026-12-15" })).toEqual({
      ok: true,
      guia: { tipo: "PATRONAL", referencia: "Exercício de 2026", valor: 1234.56, vencimento: "2026-12-15" },
    });
    expect(lerAvulsa({ tipo: "X", referencia: "a", valor: "1", vencimento: "2026-12-15" })).toMatchObject({ ok: false });
    expect(lerAvulsa({ tipo: "EMPREGADOS", referencia: "", valor: "1", vencimento: "2026-12-15" })).toMatchObject({ ok: false });
    expect(lerAvulsa({ tipo: "EMPREGADOS", referencia: "03/2027", valor: "0", vencimento: "2026-12-15" })).toMatchObject({ ok: false });
  });

  it("gera o PDF com a relação nominal", async () => {
    const pdf = await pdfDaGrcsu([
      {
        tipo: "EMPREGADOS",
        avulsa: false,
        empresa: "Padaria Ltda",
        documentoDaEmpresa: "12.345.678/0001-90",
        entidade: { nome: "Sindicato dos Comerciários", cnpj: null, codigoSindical: null },
        referencia: "03/2027",
        vencimento: "2027-04-30",
        valor: 150,
        contribuintes: Array.from({ length: 70 }, (_, i) => ({ nome: `Pessoa ${i}`, cpf: null, remuneracao: 1500, valor: 50 })),
      },
      { tipo: "PATRONAL", avulsa: false, empresa: "Padaria Ltda", documentoDaEmpresa: null, entidade: { nome: "Sindicato Patronal", cnpj: null, codigoSindical: "123" }, referencia: "2027", vencimento: "2027-01-31", valor: 400, capital: { valor: 50000, memoria: "Faixa 2" } },
    ]);
    expect(new TextDecoder().decode(pdf.slice(0, 5))).toBe("%PDF-");
  });

  it("o PDF sai com os acentos (achado da validação da funcionalidade-774)", async () => {
    const pdf = Buffer.from(
      await pdfDaGrcsu([{ tipo: "PATRONAL", avulsa: false, empresa: "Padaria", documentoDaEmpresa: null, entidade: { nome: "Sindicato", cnpj: null, codigoSindical: "1" }, referencia: "2027", vencimento: "2027-01-31", valor: 1 }])
    );
    // O texto vai em hexadecimal WinAnsi nos fluxos de conteúdo (comprimidos ou não).
    const bruto = pdf.toString("latin1");
    const fluxos = [...bruto.matchAll(/stream\r?\n([\s\S]*?)\r?\nendstream/g)].map((m) => {
      const b = Buffer.from(m[1], "latin1");
      try {
        return inflateSync(b).toString("latin1");
      } catch {
        return m[1];
      }
    });
    const hex = (t: string) => Buffer.from(t, "latin1").toString("hex").toUpperCase();
    const conteudo = fluxos.join(" ").toUpperCase();
    expect(conteudo).toContain(hex("Contribuição Sindical Urbana"));
    expect(conteudo).toContain(hex("Exercício"));
    expect(conteudo).toContain(hex("Código sindical"));
  });
});
