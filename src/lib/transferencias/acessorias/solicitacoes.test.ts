import { describe, expect, it } from "vitest";
import { acharEmpresa, dataDeLa, espalhar, lerSolicitacao, medir, pareceTransferencia } from "./solicitacoes";

const crua = (mais: Record<string, unknown> = {}) => ({
  SolID: 10,
  SolTipo: "Interna",
  SolAssunto: "Baixa de CNPJ",
  SolPrioridade: "Alta",
  SolUsuario: "Pessoa Um",
  SolUsuarioEmail: "Um@Exemplo.com",
  SolDHAbertura: "02/03/2024 22:30:00",
  SolDHFinalizacao: "31/12/2024 23:10:05",
  SolDHUAt: "31/12/2024 23:10:05",
  SolUsuarioFinalizadorEmail: "dois@exemplo.com",
  SolOfficeResp: ["Pessoa Dois"],
  DptoID: 3,
  DptoNome: "Fiscal",
  EmpID: 77,
  EmpNome: "Empresa Exemplo",
  EmpCNPJ: "11.222.333/0001-81",
  SolInteracoes: [[{ CmtUsuario: "Pessoa Um", CmtDH: "02/03/2024 22:30:00", CmtTipo: "Privado", CmtText: "Segue o pedido", CmtAnx: [{ Nome: "a.pdf", Url: "https://exemplo.com/a.pdf" }] }]],
  ...mais,
});
const ler = (mais?: Record<string, unknown>) => lerSolicitacao(crua(mais))!;

describe("dataDeLa", () => {
  it("lê no horário de Brasília", () => {
    expect(dataDeLa("31/12/2024 23:10:05")?.toISOString()).toBe("2025-01-01T02:10:05.000Z");
    expect(dataDeLa("2024-12-31 23:10:05")?.toISOString()).toBe("2025-01-01T02:10:05.000Z");
    expect(dataDeLa("05/01/2024")?.toISOString()).toBe("2024-01-05T15:00:00.000Z");
  });
  it.each(["", null, "00/00/0000 00:00:00", "0000-00-00", "31/02/2024", "ontem"])("recusa %s", (v) => expect(dataDeLa(v)).toBeNull());
});

describe("lerSolicitacao", () => {
  it("lê os campos, com as interações em lista dentro de lista ou numa lista só", () => {
    const s = ler();
    expect(s).toMatchObject({ id: "10", tipo: "INTERNA", quemAbriu: { email: "um@exemplo.com" }, responsaveis: ["Pessoa Dois"], empresa: { id: "77", cnpj: "11222333000181" } });
    expect(s.interacoes).toEqual([expect.objectContaining({ privada: true, texto: "Segue o pedido", anexos: [{ nome: "a.pdf", url: "https://exemplo.com/a.pdf" }] })]);
    expect(ler({ SolInteracoes: crua().SolInteracoes[0] }).interacoes).toHaveLength(1);
  });
  it("sem id não é solicitação, e campo vazio fica nulo", () => {
    expect(lerSolicitacao({ SolAssunto: "x" })).toBeNull();
    expect(lerSolicitacao("x")).toBeNull();
    expect(ler({ SolDHFinalizacao: "", EmpCNPJ: "", SolInteracoes: null })).toMatchObject({ finalizadaEm: null, empresa: { cnpj: null }, interacoes: [] });
  });
});

describe("acharEmpresa", () => {
  const achar = acharEmpresa([{ id: "a", cnpj: "11.222.333/0001-81", externalId: null }, { id: "b", cnpj: null, externalId: "77" }]);
  it("pelo CNPJ primeiro, depois pelo ID do Acessórias", () => {
    expect(achar({ id: "77", nome: null, cnpj: "11222333000181" })).toBe("a");
    expect(achar({ id: "77", nome: null, cnpj: null })).toBe("b");
    expect(achar({ id: "78", nome: "Empresa Exemplo", cnpj: "00000000000000" })).toBeNull();
  });
});

describe("medir", () => {
  it("conta pelo ano de Brasília, por departamento e com empresa", () => {
    const m = medir([ler(), ler({ SolID: 11, SolTipo: "Externa", SolAssunto: "Dúvida da guia", EmpID: 5, EmpCNPJ: "", DptoNome: "", SolInteracoes: [] })], [{ id: "a", cnpj: "11222333000181", externalId: null }], new Set(["um@exemplo.com"]));
    expect(m.geral).toEqual({ total: 2, comEmpresa: 1, internas: 1, externas: 1, parecemTransferencia: 1, anexos: 1 });
    expect(Object.keys(m.porAno)).toEqual(["2024"]);
    expect(Object.keys(m.porDepartamento)).toEqual(["Fiscal", "Sem departamento"]);
    expect(m).toMatchObject({ empresasForaDoConnect: 1, mensagens: 1, mensagensPrivadas: 1, pessoas: { total: 2, comUsuario: 1 } });
  });
});

it("pareceTransferencia compara sem acento nem caixa", () => {
  expect(pareceTransferencia("ALTERAÇÃO CONTRATUAL")).toBe(true);
  expect(pareceTransferencia("Segunda via de boleto")).toBe(false);
});

it("espalhar pega da lista inteira, sem repetir", () => {
  const r = espalhar(Array.from({ length: 1000 }, (_, i) => i), 10);
  expect(r).toEqual([0, 100, 200, 300, 400, 500, 600, 700, 800, 900]);
  expect(espalhar([1, 2], 10)).toEqual([1, 2]);
});
