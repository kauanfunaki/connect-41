import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { empresasDaBusca } = await import("./LigarVariasNaRede");

// "Ligar várias" da pasta de rede (16/12/2026, MIG-1120): a busca do seletor.
const e = (id: string, nome: string, cnpj: string) => ({ id, nome, cnpj, ligada: false, recebidos: 0, ultimoEm: null });
const lista = [e("1", "Café Exemplo", "11.111.111/0001-11"), e("2", "Padaria Modelo", "22.222.222/0001-22")];

describe("empresasDaBusca", () => {
  it("acha pelo nome sem acento e por parte do CNPJ, e sem busca traz todas", () => {
    expect(empresasDaBusca(lista, "cafe").map((x) => x.id)).toEqual(["1"]);
    expect(empresasDaBusca(lista, "22.222").map((x) => x.id)).toEqual(["2"]);
    expect(empresasDaBusca(lista, " ")).toHaveLength(2);
    expect(empresasDaBusca(lista, "nada")).toEqual([]);
  });
});
