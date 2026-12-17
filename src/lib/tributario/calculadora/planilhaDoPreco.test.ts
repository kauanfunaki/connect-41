import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { PlanilhaDePrecosInvalida, gerarModeloDePrecos, gerarPlanilhaDePrecos, lerPlanilhaDePrecos } from "./planilhaDoPreco";
import { calcularPrecoDoItem, itemInicial, lerItem, lerPerfil, perfilInicial, type ItemDoPreco, type SimulacaoDePreco } from "./precoPorItem";

const perfil = (() => {
  const r = lerPerfil(perfilInicial());
  if (!r.ok) throw new Error("perfil");
  return r.dados;
})();
function item(p: Partial<ReturnType<typeof itemInicial>>): ItemDoPreco {
  const r = lerItem({ ...itemInicial("a"), nome: "Item", precoHoje: "1.000,00", custo: "600,00", ...p });
  if (!r.ok) throw new Error("item");
  return r.dados;
}
async function planilha(linhas: (string | number | null)[][]) {
  const livro = new ExcelJS.Workbook();
  const aba = livro.addWorksheet("Itens");
  linhas.forEach((l) => aba.addRow(l));
  return new Uint8Array(await livro.xlsx.writeBuffer());
}

describe("planilha do preço por item", () => {
  it("o modelo sobe sem erro", async () => {
    const r = await lerPlanilhaDePrecos(await gerarModeloDePrecos());
    expect(r.erros).toEqual([]);
    expect(r.itens.map((i) => [i.tipo, i.precoHoje, i.custo, i.folha])).toEqual([
      ["produto", "80", "35", "20"],
      ["servico", "400", "180", "20"],
    ]);
  });

  it("o resultado baixado sobe de novo com os mesmos itens", async () => {
    const itens = [
      item({ margem: "12,5", reducao: 60, icmsIss: "0", pisCofins: "0", comprasIcms: "12" }),
      item({ tipo: "servico", nome: "Aula", precoHoje: "1.234,56", custo: "7,89", seletivo: "0,25" }),
    ];
    const s: SimulacaoDePreco = { versao: 1, perfil, itens };
    const r = await lerPlanilhaDePrecos(await gerarPlanilhaDePrecos(s));
    expect(r.erros).toEqual([]);
    const lidos = r.itens.map((i) => lerItem({ ...i, id: "a" }));
    expect(lidos).toEqual(itens.map((dados) => ({ ok: true, dados })));
  });

  it("a aba por ano traz o mesmo número da tela", async () => {
    const i = item({});
    const livro = new ExcelJS.Workbook();
    await livro.xlsx.load((await gerarPlanilhaDePrecos({ versao: 1, perfil, itens: [i] })) as unknown as ArrayBuffer);
    expect(livro.worksheets.map((w) => w.name)).toEqual(["Preço por ano", "Itens", "Alíquotas", "Premissas"]);
    const linha = livro.getWorksheet("Preço por ano")!.getRow(2).values as unknown[];
    const c = calcularPrecoDoItem(perfil, i);
    if (!c.ok) throw new Error("conta");
    expect(linha.slice(1, 4)).toEqual(["Item", 2027, "Oficial"]);
    expect(linha[13]).toBe(c.resultado.anos[0].total);
  });

  it("linha com erro fica de fora, com o número da linha", async () => {
    const r = await lerPlanilhaDePrecos(
      await planilha([
        ["Nome", "Tipo", "Preço de hoje", "Custo", "Redução (%)"],
        ["Certo", "Serviço", "R$ 1.500,00", 700, "60%"],
        [null, null, null, null, null],
        ["Sem custo", "Produto", 10, null, null],
        ["Tipo errado", "Aluguel", 10, 5, null],
        ["Redução errada", "Produto", 10, 5, 45],
      ])
    );
    expect(r.itens).toHaveLength(1);
    expect(r.itens[0]).toMatchObject({ nome: "Certo", tipo: "servico", reducao: 60, precoHoje: "1.500,00", custo: "700" });
    expect(r.erros.map((e) => e.linha)).toEqual([4, 5, 6]);
  });

  it("recusa arquivo que não é planilha, sem as colunas ou grande demais", async () => {
    await expect(lerPlanilhaDePrecos(new Uint8Array([1, 2, 3]))).rejects.toThrow(PlanilhaDePrecosInvalida);
    await expect(lerPlanilhaDePrecos(await planilha([["Produto", "Valor"], ["A", 1]]))).rejects.toThrow("“Nome”");
    await expect(lerPlanilhaDePrecos(await planilha([["Nome", "Preço de hoje", "Custo"], ...Array.from({ length: 201 }, (_, i) => [`I${i}`, 10, 5])]))).rejects.toThrow("200 itens");
  });
});
