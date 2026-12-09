import { describe, expect, it } from "vitest";
import type { ItemDoRecebimento, Recebimento } from "@/lib/integracoes/omie/recebimentos";
import {
  abaDasNotasDeCompra,
  abaDosFornecedores,
  blocosDasNotasDeCompra,
  chaveDoFornecedor,
  contarPorSituacao,
  filtrarNotasDeCompra,
  fornecedoresDasNotas,
  lerFiltrosDasNotasDeCompra,
  notasDeCompra,
  ordenarNotasDeCompra,
  paramsDasNotasDeCompra,
  resumirNotasDeCompra,
  type FiltrosDasNotasDeCompra,
} from "./notasDeCompra";

// Notas de compra (09/12/2026, MEL-1291). Dados inventados.

const HOJE = "2026-12-09";
const DOC_ACOS = "99999999000100";

const item = (extra: Partial<ItemDoRecebimento> = {}): ItemDoRecebimento => ({
  id: "1",
  sequencia: 1,
  produtoId: "P1",
  codigo: "CH-3MM",
  descricao: "Chapa de aço 3 mm",
  ncm: null,
  cfop: "5102",
  cfopDeEntrada: "1102",
  unidade: "UN",
  quantidade: 10,
  precoUnitario: 25,
  valor: 250,
  categoria: "2.04.01",
  pedidoId: null,
  pedidoNumero: null,
  ignorado: false,
  ...extra,
});

const nota = (extra: Partial<Recebimento> = {}): Recebimento => ({
  id: "N1",
  etapa: "80",
  situacao: "concluido",
  fornecedorId: "F1",
  fornecedor: "Aços Exemplo (simulado)",
  documento: DOC_ACOS,
  chave: null,
  numero: "100",
  serie: "1",
  modelo: "55",
  emissao: "2026-10-03",
  valor: 250,
  totalDosProdutos: 250,
  natureza: null,
  categoria: "2.04.01",
  registro: null,
  incluidaEm: null,
  recebidaEm: "2026-10-06",
  parcelas: [],
  itens: [item()],
  itensVieram: true,
  ...extra,
});

const NOMES = new Map([["2.04.01", "Compra de matéria-prima - aço"]]);

const RECEBIMENTOS: Recebimento[] = [
  nota(),
  nota({ id: "N2", numero: "101", emissao: "2026-11-20", valor: 1000 }),
  // Sem valor na nota: a soma dos itens, sem o ignorado.
  nota({
    id: "N3",
    numero: "300",
    fornecedor: "Tintas Modelo (simulado)",
    documento: null,
    emissao: "2026-11-02",
    categoria: null,
    valor: null,
    itens: [item({ id: "1", valor: 40 }), item({ id: "2", valor: null, quantidade: 4, precoUnitario: 12.5 }), item({ id: "3", valor: 80, ignorado: true })],
  }),
  nota({ id: "N4", numero: "400", situacao: "a-conferir", emissao: "2026-11-25", valor: 700 }),
  nota({ id: "N5", numero: "500", situacao: "cancelado", emissao: "2026-11-26", valor: 900 }),
  nota({ id: "N6", emissao: null }),
];

const PADRAO: FiltrosDasNotasDeCompra = { situacao: "concluido", fornecedor: null, de: "2026-01-01", ate: "2026-12-31" };

describe("as notas do espelho", () => {
  const notas = notasDeCompra(RECEBIMENTOS, NOMES);

  it("uma linha por nota com emissão; o valor da nota ou a soma dos itens que entram", () => {
    expect(notas.map((n) => n.id)).toEqual(["N1", "N2", "N3", "N4", "N5"]);
    expect(notas.find((n) => n.id === "N3")).toMatchObject({ centavos: 9000, itens: 2, categoria: "Sem categoria", fornecedorChave: "n:tintas modelo (simulado)" });
    expect(notas.find((n) => n.id === "N1")).toMatchObject({ nota: "100/1", centavos: 25000, categoria: "Compra de matéria-prima - aço", fornecedorChave: DOC_ACOS });
  });

  it("a chave do fornecedor é o documento; sem ele, o nome", () => {
    expect(chaveDoFornecedor({ fornecedor: "X", documento: "99.999.999/0001-00" })).toBe(DOC_ACOS);
    expect(chaveDoFornecedor({ fornecedor: "Ótica Ímpar", documento: null })).toBe("n:otica impar");
  });

  it("os filtros: as recebidas e este ano por padrão; o endereço antigo por mês vale", () => {
    expect(lerFiltrosDasNotasDeCompra({}, HOJE)).toEqual(PADRAO);
    expect(lerFiltrosDasNotasDeCompra({ situacao: "todas", de: "2026-11", ate: "2026-11" }, HOJE)).toEqual({ ...PADRAO, situacao: "todas", de: "2026-11-01", ate: "2026-11-30" });
    expect(lerFiltrosDasNotasDeCompra({ situacao: "x", fornecedor: "abc" }, HOJE)).toEqual(PADRAO);
    expect(paramsDasNotasDeCompra(PADRAO, "e1").toString()).toBe("empresa=e1&de=2026-01-01&ate=2026-12-31");
    expect(paramsDasNotasDeCompra({ ...PADRAO, situacao: "a-conferir", fornecedor: DOC_ACOS }, "e1").toString()).toBe(`empresa=e1&situacao=a-conferir&fornecedor=${DOC_ACOS}&de=2026-01-01&ate=2026-12-31`);
  });

  it("recorta pela situação, pelo fornecedor e pelo dia da emissão", () => {
    const ids = (f: Partial<FiltrosDasNotasDeCompra>) => filtrarNotasDeCompra(notas, { ...PADRAO, ...f }).map((n) => n.id);
    expect(ids({})).toEqual(["N1", "N2", "N3"]);
    expect(ids({ situacao: "todas" })).toEqual(["N1", "N2", "N3", "N4", "N5"]);
    expect(ids({ situacao: "a-conferir" })).toEqual(["N4"]);
    expect(ids({ fornecedor: DOC_ACOS })).toEqual(["N1", "N2"]);
    expect(ids({ de: "2026-11-01", ate: "2026-11-19" })).toEqual(["N3"]);
  });

  it("os totais: por fornecedor, do que mais vendeu para o que menos", () => {
    const recorte = ordenarNotasDeCompra(filtrarNotasDeCompra(notas, PADRAO));
    expect(recorte.map((n) => n.id)).toEqual(["N1", "N3", "N2"]);
    const r = resumirNotasDeCompra(recorte);
    expect(r.total).toEqual({ notas: 3, itens: 4, fornecedores: 2, centavos: 134000 });
    expect(r.porFornecedor.map((f) => [f.fornecedor, f.notas, f.ultima, f.centavos])).toEqual([
      ["Aços Exemplo (simulado)", 2, "2026-11-20", 125000],
      ["Tintas Modelo (simulado)", 1, "2026-11-02", 9000],
    ]);
    expect(r.porFornecedor.reduce((s, f) => s + f.centavos, 0)).toBe(r.total.centavos);
  });

  it("as opções do Filtros contam o período", () => {
    expect(contarPorSituacao(notas)).toEqual({ "a-conferir": 1, concluido: 3, devolvido: 0, cancelado: 1 });
    expect(fornecedoresDasNotas(notas).map((f) => [f.nome, f.n])).toEqual([
      ["Aços Exemplo (simulado)", 4],
      ["Tintas Modelo (simulado)", 1],
    ]);
  });

  it("o Excel e o PDF", () => {
    const recorte = ordenarNotasDeCompra(filtrarNotasDeCompra(notas, PADRAO));
    const r = resumirNotasDeCompra(recorte);
    expect(abaDasNotasDeCompra(recorte).linhas[0]).toEqual(["2026-10-03", "100/1", "Aços Exemplo (simulado)", "99.999.999/0001-00", "Concluída", "Etapa 80", "2026-10-06", "Compra de matéria-prima - aço", 1, 25000]);
    expect(abaDosFornecedores(r).linhas).toHaveLength(2);
    expect(JSON.stringify(blocosDasNotasDeCompra(recorte, r, []))).toContain("Por fornecedor");
  });
});
