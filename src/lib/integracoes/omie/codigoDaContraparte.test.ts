import { beforeEach, describe, expect, it, vi } from "vitest";

// BUG-1294 (09/12/2026): o "Incluir no Omie" grava com o código do cadastro do
// Omie que a leitura espelhou, e só procura pelo CNPJ quando não o tem. Dados
// de exemplo; o Omie é um fetch falso — nada sai daqui.

vi.mock("@/lib/audit", () => ({ logAudit: async () => undefined }));
vi.mock("@/lib/modules", () => ({ isModuleEnabled: async () => true, setoresDoModulo: async () => ["bpo"] }));
vi.mock("@/lib/empresas/focoServidor", () => ({ recusaDoFoco: async () => null }));
vi.mock("./emissaoServidor", () => ({ contaDaEmpresa: async () => ({ ok: false, erro: "sem conta" }) }));

const { codigoDaContraparteNoOmie, esquecerFornecedores, semComoAcharNoOmie } = await import("./contasNoOmieFluxo");
const { opcaoDaContraparte } = await import("@/lib/financeiro/opcaoDaContraparte");

const CRED = { appKey: "conta-exemplo", appSecret: "s" };

function omieComCadastro(lista: { codigo_cliente: number; cnpj_cpf: string }[]) {
  return vi.fn(async () => new Response(JSON.stringify({ pagina: 1, total_de_paginas: 1, clientes_cadastro_resumido: lista }), { status: 200, headers: { "Content-Type": "application/json" } }));
}

beforeEach(() => esquecerFornecedores());

describe("codigoDaContraparteNoOmie", () => {
  it("com o código do cadastro do Omie, usa ele, sem consultar o Omie", async () => {
    const f = omieComCadastro([]);
    expect(await codigoDaContraparteNoOmie(CRED, { nome: "DELTA", documento: "44555666000102", omieCode: "9004" }, f as unknown as typeof fetch)).toBe("9004");
    expect(f).not.toHaveBeenCalled();
  });
  it("sem o código, procura pelo CNPJ (o caminho de antes)", async () => {
    const f = omieComCadastro([{ codigo_cliente: 9001, cnpj_cpf: "11.222.333/0001-81" }]);
    expect(await codigoDaContraparteNoOmie(CRED, { nome: "ALFA", documento: "11222333000181" }, f as unknown as typeof fetch)).toBe("9001");
    expect(f).toHaveBeenCalled();
  });
  it("o cliente sem CPF/CNPJ no Omie também se acha, pelo código", async () => {
    expect(semComoAcharNoOmie({ nome: "Balcão", documento: null, omieCode: "9010" })).toBe(false);
    expect(await codigoDaContraparteNoOmie(CRED, { nome: "Balcão", documento: null, omieCode: "9010" })).toBe("9010");
  });
  it("sem documento e sem código, não há como achar", async () => {
    expect(semComoAcharNoOmie({ nome: "Sem nada", documento: null })).toBe(true);
    expect(semComoAcharNoOmie({ nome: "Código torto", documento: null, omieCode: "abc" })).toBe(true);
    expect(await codigoDaContraparteNoOmie(CRED, { nome: "Sem nada", documento: null })).toBeNull();
  });
});

describe("opcaoDaContraparte", () => {
  it("o nome, o documento com a máscara (e a marca do Omie) embaixo, e a busca pelos dígitos", () => {
    expect(opcaoDaContraparte({ id: "x1", nome: "ALFA", documento: "11222333000181", doOmie: true })).toEqual({
      value: "x1",
      label: "ALFA",
      descricao: "11.222.333/0001-81 · Cadastro do Omie",
      busca: "11222333000181",
    });
    expect(opcaoDaContraparte({ id: "x2", nome: "Epsilon", documento: "12345678909" })).toEqual({ value: "x2", label: "Epsilon", descricao: "123.456.789-09", busca: "12345678909" });
    expect(opcaoDaContraparte({ id: "x3", nome: "Balcão", documento: null })).toEqual({ value: "x3", label: "Balcão" });
  });
});
