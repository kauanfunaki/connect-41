import { describe, expect, it } from "vitest";
import { chavesDoZip, notaCasaComABusca, separarPendentes, somar } from "./tela";
import type { Category, ResultNote, XmlNote } from "./tipos";

const xml = (key: string, issuerCnpj: string) => ({ key, issuerCnpj, number: key, issuerName: "Posto", amount: 10 }) as XmlNote;
const nota = (category: Category, cnpj: string, x: XmlNote | null) => ({ id: `${category}-${cnpj}`, category, sheet: { stationCnpj: cnpj, number: "1" }, xml: x, sheetAmount: 10 }) as ResultNote;

describe("tela da validação Pro Frotas", () => {
  it("separa a nota sem cobrança de posto da planilha da de outro fornecedor", () => {
    const r = separarPendentes([xml("a", "posto"), xml("b", "pneus")], [nota("identical", "posto", null)]);
    expect(r.dosPostos.map((x) => x.key)).toEqual(["a"]);
    expect(r.deOutros.map((x) => x.key)).toEqual(["b"]);
  });

  it("cada ZIP leva as chaves da sua situação, sem repetir e sem a nota que não foi achada", () => {
    const notas = [nota("identical", "p", xml("1", "p")), nota("divergent", "p", xml("2", "p")), nota("divergent", "p", xml("2", "p")), nota("cancelled", "p", xml("3", "p")), nota("notFound", "p", null)];
    expect(chavesDoZip("conciliadas", notas, [])).toEqual(["1", "2"]);
    expect(chavesDoZip("conferencia", notas, [])).toEqual(["2", "3"]);
    expect(chavesDoZip("pendentes", notas, [xml("9", "p")])).toEqual(["9"]);
  });

  it("a busca acha pelo número inteiro, por parte do CNPJ e pelo nome", () => {
    const n = { numero: "289", cnpj: "44555666000172", nomes: ["Posto Alfa"] };
    expect(["", "289", "00289", "44.555", "alfa"].every((b) => notaCasaComABusca(n, b))).toBe(true);
    expect(["28", "beta"].some((b) => notaCasaComABusca(n, b))).toBe(false);
  });

  it("soma sem o ruído do ponto flutuante", () => {
    expect(somar([0.1, 0.2])).toBe(0.3);
  });
});
