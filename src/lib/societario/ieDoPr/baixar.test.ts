import { describe, expect, it, vi } from "vitest";
import { strToU8, zipSync } from "fflate";
import { baixarArquivo, Coletor, entradaDoZip, lerArquivo, MAXIMO_BAIXADO } from "./baixar";

const CNPJ = "11222333000181";
const linha = (ie: string, codigo = "11011000", cnpj = CNPJ) => `${ie};${cnpj};202001;${codigo};80000;4711302`;
const zip = (texto: string, nome = "ATIVOS.TXT") => Buffer.from(zipSync({ [nome]: [strToU8(texto), { mtime: new Date(2026, 11, 16, 5, 3, 10) }] }));
const coletor = (ies: string[] = [], cnpjs: string[] = []) => new Coletor({ ies: new Set(ies), cnpjs: new Set(cnpjs) });
const resposta = (corpo: Buffer | string, init?: ResponseInit) => vi.fn(async () => new Response(new Uint8Array(Buffer.from(corpo)), init)) as unknown as typeof fetch;

describe("ler o ZIP", () => {
  it("conta as linhas, guarda só as da carteira e traz a data em Brasília", async () => {
    const c = coletor(["9000000002"], [CNPJ]);
    const texto = [linha("9000000001", undefined, "11444777000161"), linha("9000000002"), linha("9000000003")].join("\r\n");
    const r = await lerArquivo(zip(texto), "ativos", c);
    expect(r).toMatchObject({ linhas: 3, estranhas: 0 });
    expect(r.arquivoDe.toISOString()).toBe("2026-12-16T08:03:10.000Z");
    expect([...c.porIE.keys()]).toEqual(["9000000002"]);
    expect(c.porCnpj.get(CNPJ)?.map((l) => l.ie)).toEqual(["9000000002", "9000000003"]);
  });

  it("as linhas partidas entre os blocos do fluxo chegam inteiras", async () => {
    const linhas = Array.from({ length: 20_000 }, (_, i) => linha(String(9_000_000_000 + i)));
    const c = coletor(["9000019999"]);
    expect(await lerArquivo(zip(`${linhas.join("\n")}\n`), "ativos", c)).toMatchObject({ linhas: 20_000, estranhas: 0 });
    expect(c.porIE.size).toBe(1);
  });

  it("a inscrição repetida vira conflito, e a linha estranha só é contada", async () => {
    const c = coletor(["9000000001"]);
    const r = await lerArquivo(zip([linha("9000000001"), linha("9000000001"), "lixo"].join("\n")), "ativos", c);
    expect(r).toMatchObject({ linhas: 2, estranhas: 1 });
    expect(c.porIE.get("9000000001")).toBe("CONFLITO");
  });

  it("recusa o que não é o ZIP de um arquivo só, o corrompido e o texto sem linhas", async () => {
    expect(() => entradaDoZip(Buffer.from("<html>manutenção</html>"), "ativos")).toThrow("não é o ZIP esperado");
    expect(() => entradaDoZip(Buffer.from(zipSync({ a: strToU8("x".repeat(50)), b: strToU8("y") })), "ativos")).toThrow("não é o ZIP esperado");
    const bom = zip(Array.from({ length: 500 }, (_, i) => linha(String(9_000_000_000 + i * 7919))).join("\n"));
    const ruim = Buffer.from(bom);
    ruim[120] = ruim[120]! ^ 0xff;
    await expect(lerArquivo(ruim, "ativos", coletor())).rejects.toThrow("corrompido");
    expect(() => entradaDoZip(bom.subarray(0, 400), "ativos")).toThrow("não é o ZIP esperado");
    await expect(lerArquivo(zip("0".repeat(5000)), "ativos", coletor())).rejects.toThrow("formato esperado");
  });
});

describe("baixar", () => {
  it("pede o endereço fixo, sem seguir redirecionamento e sem se identificar como o escritório", async () => {
    const buscar = resposta("PK");
    await baixarArquivo("cancelados", buscar);
    const [url, init] = vi.mocked(buscar).mock.calls[0]!;
    expect(url).toBe("http://processos.fazenda.pr.gov.br/arquivos/cancelados");
    expect(init?.redirect).toBe("error");
    expect(JSON.stringify(init?.headers)).not.toMatch(/41|connect|@/i);
  });

  it("erro da Receita, queda da rede e tamanho fora do limite param a rodada", async () => {
    await expect(baixarArquivo("ativos", resposta("x", { status: 503 }))).rejects.toMatchObject({ tipo: "rede" });
    await expect(baixarArquivo("ativos", vi.fn(async () => Promise.reject(new Error("ECONNRESET"))) as unknown as typeof fetch)).rejects.toMatchObject({ tipo: "rede" });
    await expect(baixarArquivo("ativos", resposta("x", { headers: { "content-length": String(MAXIMO_BAIXADO + 1) } }))).rejects.toMatchObject({ tipo: "conteudo" });
  });
});
