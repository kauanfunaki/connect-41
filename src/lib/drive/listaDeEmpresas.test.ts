import { describe, expect, it } from "vitest";
import { EMPRESAS_POR_PAGINA, novosPorPasta, ordenarEmpresas, ordenarPelaColuna, paginar, type EmpresaNaLista } from "./listaDeEmpresas";

const AGORA = new Date("2026-10-09T15:00:00Z");
const dias = (n: number) => new Date(AGORA.getTime() - n * 86_400_000);

describe("o que é novo do cliente", () => {
  it("conta o que chegou depois do último visto da pasta", () => {
    const vistas = new Map([["enviados-a", dias(5)]]);
    const r = novosPorPasta(
      [
        { folderId: "enviados-a", criadoEm: dias(10) },
        { folderId: "enviados-a", criadoEm: dias(2) },
        { folderId: "enviados-a", criadoEm: dias(1) },
      ],
      vistas,
      AGORA
    );
    expect(r.get("enviados-a")).toEqual({ novos: 2, ultimo: dias(1) });
  });

  it("pasta nunca aberta: só os últimos 30 dias contam", () => {
    const r = novosPorPasta(
      [
        { folderId: "enviados-b", criadoEm: dias(45) },
        { folderId: "enviados-b", criadoEm: dias(3) },
      ],
      new Map(),
      AGORA
    );
    expect(r.get("enviados-b")?.novos).toBe(1);
  });

  it("visto depois do envio: nada novo", () => {
    expect(novosPorPasta([{ folderId: "c", criadoEm: dias(3) }], new Map([["c", dias(1)]]), AGORA).size).toBe(0);
  });
});

describe("a ordem e a página", () => {
  const empresa = (nome: string, e: Partial<EmpresaNaLista> = {}): EmpresaNaLista => ({
    id: nome,
    nome,
    cnpj: null,
    arquivos: 0,
    novos: 0,
    ultimoNovo: null,
    ultimoMovimento: null,
    ...e,
  });

  const lista = [
    empresa("Beta", { ultimoMovimento: dias(1), arquivos: 5 }),
    empresa("Alfa"),
    empresa("Gama", { novos: 1, ultimoNovo: dias(3), arquivos: 2 }),
    empresa("Delta", { novos: 2, ultimoNovo: dias(1) }),
    empresa("Épsilon", { ultimoMovimento: dias(9), arquivos: 40 }),
  ];

  it("sem coluna escolhida: novidade primeiro, depois o nome", () => {
    expect(ordenarEmpresas(lista).map((e) => e.nome)).toEqual(["Delta", "Gama", "Alfa", "Beta", "Épsilon"]);
  });

  it("pela coluna clicada (MEL-1418), com o nome desempatando", () => {
    expect(ordenarPelaColuna(lista, "nome", "desc").map((e) => e.nome)).toEqual(["Gama", "Épsilon", "Delta", "Beta", "Alfa"]);
    expect(ordenarPelaColuna(lista, "arquivos", "desc").map((e) => e.nome)).toEqual(["Épsilon", "Beta", "Gama", "Alfa", "Delta"]);
    expect(ordenarPelaColuna(lista, "data", "asc").map((e) => e.nome)).toEqual(["Alfa", "Delta", "Gama", "Épsilon", "Beta"]);
  });

  it("pelo CNPJ (18/12/2026, MEL-1476, C1): quem não tem fica no fim, nos dois sentidos", () => {
    const comCnpj = [empresa("Beta", { cnpj: "22222222000100" }), empresa("Alfa"), empresa("Gama", { cnpj: "11111111000100" })];
    expect(ordenarPelaColuna(comCnpj, "cnpj", "asc").map((e) => e.nome)).toEqual(["Gama", "Beta", "Alfa"]);
    expect(ordenarPelaColuna(comCnpj, "cnpj", "desc").map((e) => e.nome)).toEqual(["Beta", "Gama", "Alfa"]);
  });

  it("pagina e corrige página fora do intervalo", () => {
    const lista = Array.from({ length: EMPRESAS_POR_PAGINA * 2 + 6 }, (_, i) => i);
    expect(paginar(lista, 1)).toMatchObject({ pagina: 1, paginas: 3, total: lista.length, itens: lista.slice(0, EMPRESAS_POR_PAGINA) });
    expect(paginar(lista, 3).itens).toEqual(lista.slice(EMPRESAS_POR_PAGINA * 2));
    expect(paginar(lista, 9).pagina).toBe(3);
    expect(paginar(lista, 0).pagina).toBe(1);
    expect(paginar([], 1)).toMatchObject({ pagina: 1, paginas: 1, total: 0, itens: [] });
  });
});
