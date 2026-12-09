import { describe, expect, it } from "vitest";
import {
  SEM_CLIENTE,
  abaDasNotasEmitidas,
  abaDoQuadroDosClientes,
  blocosDasNotasEmitidas,
  chaveDoCliente,
  clientesDasNotas,
  clientesDoQuadro,
  filtrarNotasEmitidas,
  juntarNotasEmitidas,
  lerFiltrosDasNotasEmitidas,
  linhasDasNotasEmitidas,
  notaDaEmissao,
  origemDoAcervo,
  paramsDasNotasEmitidas,
  resumirNotasEmitidas,
  type EmissaoDoConnect,
  type FiltrosDasNotasEmitidas,
  type NotaEmitida,
} from "./notasEmitidas";

// Faturamento das notas emitidas (09/12/2026, MEL-1291). Dados inventados.

const HOJE = "2026-12-09";
const DOC_ALFA = "11222333000181";
const DOC_BETA = "44555666000199";

const nota = (n: Partial<NotaEmitida> & { id: string }): NotaEmitida => ({
  tipo: "NFE",
  numero: "100",
  serie: "1",
  emissao: "2026-11-10",
  cliente: "Cliente Alfa (simulado)",
  clienteDocumento: DOC_ALFA,
  cfops: "5101",
  situacao: "AUTORIZADA",
  centavos: 100000,
  origem: "omie",
  ...n,
});

const NOTAS = [
  nota({ id: "a1" }),
  nota({ id: "a2", numero: "101", emissao: "2026-10-05", centavos: 50000 }),
  nota({ id: "b1", numero: "102", cliente: "Cliente Beta (simulado)", clienteDocumento: DOC_BETA, centavos: 300000 }),
  nota({ id: "b2", numero: "103", cliente: "Cliente Beta (simulado)", clienteDocumento: DOC_BETA, situacao: "CANCELADA", centavos: 70000 }),
  // A devolução que a própria empresa emite: entra subtraindo.
  nota({ id: "d1", numero: "104", cfops: "1202", centavos: 20000 }),
  nota({ id: "s1", tipo: "NFSE", numero: "55", serie: null, emissao: "2026-11-15", cfops: null, centavos: 80000, origem: "connect", cliente: null, clienteDocumento: null }),
];

const TODOS: FiltrosDasNotasEmitidas = { tipo: null, situacao: null, origem: null, cliente: null, de: "2026-01-01", ate: "2026-12-31" };

describe("as fontes: acervo e emissões do Connect", () => {
  it("a origem da linha do acervo; a ligada a uma emissão é do Connect", () => {
    expect(origemDoAcervo("OMIE", false)).toBe("omie");
    expect(origemDoAcervo("SPED", false)).toBe("sped");
    expect(origemDoAcervo("UPLOAD", false)).toBe("upload");
    expect(origemDoAcervo("OMIE", true)).toBe("connect");
  });

  const emissao = (e: Partial<EmissaoDoConnect>): EmissaoDoConnect => ({
    id: "e1",
    estado: "AUTORIZADA",
    ambiente: "P",
    nfseNumero: "0077",
    tomadorNome: "Tomador (simulado)",
    tomadorDocumento: DOC_BETA,
    centavos: 45000,
    emissao: "2026-11-20",
    ...e,
  });

  it("a emissão vira nota só com número da prefeitura, fora da homologação", () => {
    expect(notaDaEmissao(emissao({}))).toMatchObject({ id: "emissao:e1", tipo: "NFSE", numero: "77", origem: "connect", situacao: "AUTORIZADA", centavos: 45000 });
    expect(notaDaEmissao(emissao({ estado: "CANCELADA" }))?.situacao).toBe("CANCELADA");
    expect(notaDaEmissao(emissao({ estado: "PROCESSANDO" }))).toBeNull();
    expect(notaDaEmissao(emissao({ estado: "REJEITADA" }))).toBeNull();
    expect(notaDaEmissao(emissao({ nfseNumero: null }))).toBeNull();
    expect(notaDaEmissao(emissao({ ambiente: "H" }))).toBeNull();
  });

  it("sem repetir: a NFS-e que o acervo já tem pelo número fica só a do acervo", () => {
    const acervo = [nota({ id: "x", tipo: "NFSE", numero: "77" })];
    expect(juntarNotasEmitidas(acervo, [emissao({})]).map((n) => n.id)).toEqual(["x"]);
    expect(juntarNotasEmitidas(acervo, [emissao({ id: "e2", nfseNumero: "78" })]).map((n) => n.id)).toEqual(["x", "emissao:e2"]);
  });
});

describe("os filtros", () => {
  it("sem período, este ano; o endereço antigo por mês abre o mês inteiro; o que não vale some", () => {
    expect(lerFiltrosDasNotasEmitidas({}, HOJE)).toEqual({ ...TODOS, de: "2026-01-01", ate: "2026-12-31" });
    expect(lerFiltrosDasNotasEmitidas({ de: "2026-11", ate: "2026-11" }, HOJE)).toMatchObject({ de: "2026-11-01", ate: "2026-11-30" });
    expect(lerFiltrosDasNotasEmitidas({ tipo: "CTE", situacao: "DENEGADA", origem: "x", cliente: "123" }, HOJE)).toMatchObject({ tipo: null, situacao: null, origem: null, cliente: null });
    const f = lerFiltrosDasNotasEmitidas({ tipo: "NFSE", situacao: "CANCELADA", origem: "connect", cliente: DOC_ALFA, de: "2026-11-01", ate: "2026-11-15" }, HOJE);
    expect(f).toEqual({ tipo: "NFSE", situacao: "CANCELADA", origem: "connect", cliente: DOC_ALFA, de: "2026-11-01", ate: "2026-11-15" });
    expect(paramsDasNotasEmitidas(f, "e1").toString()).toBe(`empresa=e1&tipo=NFSE&situacao=CANCELADA&origem=connect&cliente=${DOC_ALFA}&de=2026-11-01&ate=2026-11-15`);
    expect(lerFiltrosDasNotasEmitidas({ cliente: "n:cliente sem documento" }, HOJE).cliente).toBe("n:cliente sem documento");
    expect(lerFiltrosDasNotasEmitidas({ cliente: "n:a\u0000b" }, HOJE).cliente).toBeNull();
  });

  it("a chave do cliente: o documento, o nome sem acento nem caixa, ou 'sem'", () => {
    expect(chaveDoCliente({ cliente: "Qualquer", clienteDocumento: "11.222.333/0001-81" })).toBe(DOC_ALFA);
    expect(chaveDoCliente({ cliente: "  João  da Silva ", clienteDocumento: null })).toBe("n:joao da silva");
    expect(chaveDoCliente({ cliente: null, clienteDocumento: null })).toBe(SEM_CLIENTE);
  });

  it("recorta por período (dia), tipo, situação, origem e cliente", () => {
    const linhas = linhasDasNotasEmitidas(NOTAS);
    const ids = (f: Partial<FiltrosDasNotasEmitidas>) => filtrarNotasEmitidas(linhas, { ...TODOS, ...f }).map((l) => l.id);
    expect(ids({ de: "2026-11-01", ate: "2026-11-30" })).toEqual(["a1", "b1", "b2", "d1", "s1"]);
    expect(ids({ de: "2026-11-15", ate: "2026-11-15" })).toEqual(["s1"]);
    expect(ids({ tipo: "NFSE" })).toEqual(["s1"]);
    expect(ids({ situacao: "CANCELADA" })).toEqual(["b2"]);
    expect(ids({ origem: "connect" })).toEqual(["s1"]);
    expect(ids({ cliente: DOC_BETA })).toEqual(["b1", "b2"]);
    expect(ids({ cliente: SEM_CLIENTE })).toEqual(["s1"]);
  });
});

describe("a agregação e os totais", () => {
  const linhas = linhasDasNotasEmitidas(NOTAS);
  const r = resumirNotasEmitidas(linhas);

  it("as linhas em ordem de emissão, com o sinal do total", () => {
    expect(linhas.map((l) => l.id)).toEqual(["a2", "a1", "b1", "b2", "d1", "s1"]);
    const d1 = linhas.find((l) => l.id === "d1")!;
    expect(d1).toMatchObject({ entrada: true, centavosNoTotal: -20000 });
    expect(linhas.find((l) => l.id === "b2")!.centavosNoTotal).toBe(0);
    expect(linhas.find((l) => l.id === "s1")!.clienteNome).toBe("Sem cliente");
  });

  it("o faturado é das autorizadas (saídas menos entradas); a cancelada fica de fora e é contada", () => {
    // 1.000 + 500 + 3.000 − 200 + 800 = 5.100
    expect(r.autorizadas).toEqual({ n: 5, centavos: 510000 });
    expect(r.canceladas).toEqual({ n: 1, centavos: 70000 });
    expect(r.porTipo).toEqual({ NFE: 4, NFCE: 0, NFSE: 1 });
    expect(r.clientes).toBe(3);
  });

  it("o quadro cliente × mês, do que mais comprou para o que menos, e o total de cada mês", () => {
    expect(r.meses).toEqual(["2026-10", "2026-11"]);
    expect(r.porCliente.map((c) => [c.cliente, c.notas, c.canceladas, c.valores, c.centavos])).toEqual([
      ["Cliente Beta (simulado)", 1, 1, [0, 300000], 300000],
      ["Cliente Alfa (simulado)", 3, 0, [50000, 80000], 130000],
      ["Sem cliente", 1, 0, [0, 80000], 80000],
    ]);
    expect(r.totalPorMes).toEqual([50000, 460000]);
    expect(r.totalPorMes.reduce((a, b) => a + b, 0)).toBe(r.autorizadas.centavos);
  });

  it("na tela, os maiores e a soma dos outros", () => {
    const { mostrados, outros } = clientesDoQuadro(r, 1);
    expect(mostrados.map((c) => c.cliente)).toEqual(["Cliente Beta (simulado)"]);
    expect(outros).toEqual({ clientes: 2, notas: 4, valores: [50000, 160000], centavos: 210000 });
    expect(clientesDoQuadro(r, 10).outros).toBeNull();
  });

  it("as opções do cliente por nome, o sem cliente por último", () => {
    expect(clientesDasNotas(linhas).map((c) => [c.nome, c.n])).toEqual([
      ["Cliente Alfa (simulado)", 3],
      ["Cliente Beta (simulado)", 2],
      ["Sem cliente", 1],
    ]);
  });

  it("o Excel e o PDF levam as notas (com a situação e a origem) e o quadro", () => {
    const aba = abaDasNotasEmitidas(linhas);
    expect(aba.colunas.map((c) => c.nome)).toContain("Situação");
    expect(aba.linhas[3]).toEqual(["2026-11-10", "NF-e", "103/1", "Cancelada", "Cliente Beta (simulado)", "44.555.666/0001-99", "5.101", "Saída", "Lida do Omie", 70000, 0]);
    const quadro = abaDoQuadroDosClientes(r);
    expect(quadro.colunas.map((c) => c.nome)).toEqual(["Cliente", "CNPJ/CPF", "Notas autorizadas", "Canceladas", "Out/26", "Nov/26", "Total"]);
    const pdf = blocosDasNotasEmitidas(linhas, r, [["Empresa", "Empresa (simulada)"]]);
    expect(JSON.stringify(pdf)).toContain("Total faturado");
  });
});
