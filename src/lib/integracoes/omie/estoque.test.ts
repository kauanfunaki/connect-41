import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  abaixoDoMinimo,
  dataParaOOmie,
  filtrarEstoque,
  juntarPorProduto,
  lerItemDoEstoque,
  lerLocalDoEstoque,
  lerPaginaDeLocais,
  lerPaginaDeProdutos,
  lerPaginaDoEstoque,
  lerProdutoDoCadastro,
  paginar,
  type ItemDoEstoque,
  type LinhaDoEspelho,
} from "./estoque";
import { esquecerLeiturasEmAndamento, espelhoDaEmpresa, lerEstoqueDoOmie, lerEstoquesDaMadrugada, pedirLeituraDoEstoque } from "./estoqueServidor";
import { ErroDoOmie } from "./cliente";
import { chamarOmieNaFila } from "./fila";

// O espelho do estoque (`estoqueServidor.ts`) com a conta, o Omie e o banco de
// mentira: nenhuma chamada sai daqui, e nenhum banco é tocado.
vi.mock("./emissaoServidor", () => ({
  contaDaEmpresa: vi.fn(async (_tenantId: string, companyId: string) =>
    companyId === "sem-conta"
      ? { ok: false, erro: "Esta empresa não tem conta do Omie cadastrada." }
      : {
          ok: true,
          conta: { cred: { appKey: "chave-de-teste", appSecret: "segredo-de-teste" }, empresa: { id: companyId, nome: "Empresa de teste", razaoSocial: "Empresa de teste", cnpj: null, documento: null } },
        }
  ),
}));
vi.mock("./fila", () => ({ chamarOmieNaFila: vi.fn(), idDaConta: () => "conta-de-teste", pausaPedidaPeloOmie: () => null }));
const omie = vi.mocked(chamarOmieNaFila);

// O banco de mentira: só o que o espelho usa, com a linha da leitura por empresa.
type Linha = Record<string, unknown>;
const banco = vi.hoisted(() => ({
  leituras: new Map<string, Linha>(),
  posicoes: [] as Linha[],
  locais: [] as Linha[],
  produtos: [] as Linha[],
}));
vi.mock("@/lib/prisma", () => {
  const tabela = (lista: () => Linha[], trocar: (l: Linha[]) => void) => ({
    deleteMany: vi.fn(async ({ where }: { where: Linha }) => {
      const antes = lista().length;
      trocar(lista().filter((l) => l.companyId !== where.companyId));
      return { count: antes - lista().length };
    }),
    createMany: vi.fn(async ({ data }: { data: Linha[] }) => {
      trocar([...lista(), ...data]);
      return { count: data.length };
    }),
    findMany: vi.fn(async ({ where }: { where: Linha }) => lista().filter((l) => l.companyId === where.companyId)),
  });
  const leitura = {
    findUnique: vi.fn(async ({ where }: { where: { companyId: string } }) => banco.leituras.get(where.companyId) ?? null),
    findFirst: vi.fn(async ({ where }: { where: { companyId: string } }) => banco.leituras.get(where.companyId) ?? null),
    upsert: vi.fn(async ({ where, create, update }: { where: { companyId: string }; create: Linha; update: Linha }) => {
      const atual = banco.leituras.get(where.companyId);
      const nova = atual ? { ...atual, ...update } : { truncated: false, productCount: 0, locationCount: 0, lastSuccessAt: null, positionDate: null, finishedAt: null, productsFetchedAt: null, error: null, ...create };
      banco.leituras.set(where.companyId, nova);
      return nova;
    }),
    update: vi.fn(async ({ where, data }: { where: { companyId: string }; data: Linha }) => {
      const atual = banco.leituras.get(where.companyId);
      if (!atual) throw new Error("linha da leitura não existe");
      banco.leituras.set(where.companyId, { ...atual, ...data });
      return banco.leituras.get(where.companyId);
    }),
    findMany: vi.fn(async () => [...banco.leituras.values()].filter((l) => l.status !== "lendo")),
  };
  const prisma = {
    omieStockRead: leitura,
    omieStockPosition: tabela(() => banco.posicoes, (l) => (banco.posicoes = l)),
    omieStockLocation: tabela(() => banco.locais, (l) => (banco.locais = l)),
    omieStockProduct: tabela(() => banco.produtos, (l) => (banco.produtos = l)),
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma)),
  };
  return { getPrisma: () => prisma };
});

// Respostas fictícias, no formato da documentação pública do Omie.
const produto = (extra: object = {}) => ({
  nCodProd: 7100000001,
  cCodInt: "",
  cCodigo: "PRD-001",
  cDescricao: "Caneca de cerâmica azul",
  nPrecoUnitario: 39.9,
  nSaldo: 12,
  nCMC: 14.35,
  nPendente: 2,
  estoque_minimo: 20,
  codigo_local_estoque: 1,
  reservado: 3,
  fisico: 15,
  ...extra,
});
const local = (extra: object = {}) => ({ codigo_local_estoque: 4001, codigo: "DEP", descricao: "Depósito central", tipo: "Próprio", padrao: "S", inativo: "N", ...extra });
const cadastro = (extra: object = {}) => ({ codigo_produto: 7100000001, codigo: "PRD-001", descricao: "Caneca de cerâmica azul", unidade: "UN", ncm: "6912.00.00", descricao_familia: "Louças", inativo: "N", ...extra });
const linha = (extra: Partial<LinhaDoEspelho> = {}): LinhaDoEspelho => ({
  id: "1",
  codigo: "PRD-001",
  descricao: "Caneca",
  saldo: 10,
  reservado: 1,
  fisico: 11,
  cmc: 10,
  estoqueMinimo: 5,
  pendente: 0,
  local: "A",
  unidade: "UN",
  familia: "Louças",
  ...extra,
});

describe("posição de estoque do Omie", () => {
  it("lê o item com os números da documentação, e o local", () => {
    expect(lerItemDoEstoque(produto())).toEqual({
      id: "7100000001",
      codigo: "PRD-001",
      descricao: "Caneca de cerâmica azul",
      saldo: 12,
      reservado: 3,
      fisico: 15,
      cmc: 14.35,
      estoqueMinimo: 20,
      pendente: 2,
      local: "1",
    });
    expect(lerItemDoEstoque(produto({ codigo_local_estoque: 0 }))!.local).toBeNull();
  });

  it("número que falta vira nulo; sem código nem descrição, o item sai", () => {
    const i = lerItemDoEstoque(produto({ nSaldo: undefined, nCMC: "", reservado: "1,5" }))!;
    expect(i.saldo).toBeNull();
    expect(i.cmc).toBeNull();
    expect(i.reservado).toBe(1.5);
    expect(lerItemDoEstoque(produto({ cCodigo: "", cDescricao: "" }))).toBeNull();
    expect(lerItemDoEstoque(produto({ cCodigo: "", cCodInt: "INT-9" }))!.codigo).toBe("INT-9");
  });

  it("lê a página: itens, páginas, registros e a data da posição", () => {
    const p = lerPaginaDoEstoque({ nPagina: 1, nTotPaginas: 4, nRegistros: 2, nTotRegistros: 1800, dDataPosicao: "03/12/2026", produtos: [produto(), produto({ cCodigo: "PRD-002" })] });
    expect(p.itens).toHaveLength(2);
    expect(p.totalDePaginas).toBe(4);
    expect(p.totalDeRegistros).toBe(1800);
    expect(p.dataDaPosicao).toBe("2026-12-03");
    expect(lerPaginaDoEstoque({})).toEqual({ itens: [], totalDePaginas: 1, totalDeRegistros: null, dataDaPosicao: null });
  });

  it("busca por código ou descrição, sem acento nem caixa, com todas as palavras", () => {
    const itens = [lerItemDoEstoque(produto())!, lerItemDoEstoque(produto({ cCodigo: "PRD-002", cDescricao: "Prato fundo" }))!];
    expect(filtrarEstoque(itens, "CERAMICA").map((i) => i.codigo)).toEqual(["PRD-001"]);
    expect(filtrarEstoque(itens, "prd-002").map((i) => i.codigo)).toEqual(["PRD-002"]);
    expect(filtrarEstoque(itens, "caneca prato")).toEqual([]);
    expect(filtrarEstoque(itens, "  ")).toHaveLength(2);
  });

  it("abaixo do mínimo só com mínimo maior que zero e saldo conhecido", () => {
    expect(abaixoDoMinimo({ saldo: 12, estoqueMinimo: 20 })).toBe(true);
    expect(abaixoDoMinimo({ saldo: 20, estoqueMinimo: 20 })).toBe(false);
    expect(abaixoDoMinimo({ saldo: -1, estoqueMinimo: 0 })).toBe(false);
    expect(abaixoDoMinimo({ saldo: null, estoqueMinimo: 5 })).toBe(false);
  });

  it("pagina presa entre a primeira e a última", () => {
    const itens = Array.from({ length: 120 }, (_, i) => i) as unknown as ItemDoEstoque[];
    expect(paginar(itens, 1, 50)).toMatchObject({ pagina: 1, totalDePaginas: 3 });
    expect(paginar(itens, 3, 50).itens).toHaveLength(20);
    expect(paginar(itens, 99, 50).pagina).toBe(3);
    expect(paginar(itens, Number.NaN, 50).pagina).toBe(1);
    expect(paginar([], 2, 50)).toEqual({ itens: [], pagina: 1, totalDePaginas: 1 });
  });

  it("a data no formato do Omie", () => {
    expect(dataParaOOmie("2026-12-03")).toBe("03/12/2026");
  });
});

describe("locais e cadastro do Omie", () => {
  it("lê o local: id, código, padrão e inativo em S/N", () => {
    expect(lerLocalDoEstoque(local())).toEqual({ id: "4001", codigo: "DEP", descricao: "Depósito central", tipo: "Próprio", padrao: true, inativo: false });
    expect(lerLocalDoEstoque(local({ descricao: "", padrao: "N", inativo: "S" }))).toMatchObject({ descricao: "DEP", padrao: false, inativo: true });
    expect(lerLocalDoEstoque(local({ codigo_local_estoque: "" }))).toBeNull();
    expect(lerPaginaDeLocais({ nTotPaginas: 2, locaisEncontrados: [local(), local({ codigo_local_estoque: null })] })).toMatchObject({ totalDePaginas: 2, locais: [{ id: "4001" }] });
  });

  it("lê o produto do cadastro: família, unidade e NCM", () => {
    expect(lerProdutoDoCadastro(cadastro())).toEqual({ id: "7100000001", codigo: "PRD-001", descricao: "Caneca de cerâmica azul", unidade: "UN", familia: "Louças", ncm: "6912.00.00", inativo: false });
    expect(lerProdutoDoCadastro(cadastro({ codigo_produto: undefined }))).toBeNull();
    expect(lerPaginaDeProdutos({ total_de_paginas: 3, produto_servico_cadastro: [cadastro()] })).toMatchObject({ totalDePaginas: 3, produtos: [{ familia: "Louças" }] });
  });

  it("junta o produto dos vários locais: soma as quantidades e faz a média do CMC pelos saldos", () => {
    const [p, outro] = juntarPorProduto([
      linha({ local: "A", saldo: 10, cmc: 10, estoqueMinimo: 5 }),
      linha({ local: "B", saldo: 30, cmc: 20, estoqueMinimo: null, reservado: null }),
      linha({ id: "2", codigo: "PRD-000", descricao: "Arruela", local: "A", saldo: 0, cmc: 3 }),
    ]);
    expect(p.descricao).toBe("Arruela");
    expect(p.cmc).toBe(3);
    expect(outro).toMatchObject({ saldo: 40, estoqueMinimo: 5, reservado: 1, cmc: 17.5, porLocal: [{ local: "A", saldo: 10 }, { local: "B", saldo: 30 }] });
  });
});

describe("espelho do estoque", () => {
  const AGORA = new Date("2026-12-06T13:00:00.000Z");
  const umaPaginaDeLocais = { nTotPaginas: 1, locaisEncontrados: [local(), local({ codigo_local_estoque: 4002, codigo: "LOJA", descricao: "Loja", padrao: "N" }), local({ codigo_local_estoque: 4003, inativo: "S" })] };
  const posicaoDoLocal = (id: number) => ({ nTotPaginas: 1, dDataPosicao: "06/12/2026", produtos: [produto({ codigo_local_estoque: id, nSaldo: id === 4001 ? 40 : 12 })] });
  const umaPaginaDoCadastro = { total_de_paginas: 1, produto_servico_cadastro: [cadastro()] };

  /** O Omie de mentira responde pelo método e, na posição, pelo local pedido. */
  function omieResponde() {
    omie.mockImplementation(async (_cred, _modulo, call, param) => {
      if (call === "ListarLocaisEstoque") return umaPaginaDeLocais;
      if (call === "ListarPosEstoque") return posicaoDoLocal(Number(param.codigo_local_estoque));
      if (call === "ListarProdutos") return umaPaginaDoCadastro;
      throw new Error(`método inesperado ${call}`);
    });
  }

  beforeEach(() => {
    esquecerLeiturasEmAndamento();
    omie.mockReset();
    banco.leituras.clear();
    banco.posicoes = [];
    banco.locais = [];
    banco.produtos = [];
  });

  it("lê os locais ativos, a posição de cada um e o cadastro, e grava o espelho", async () => {
    omieResponde();
    expect(await lerEstoqueDoOmie("tenant-1", "empresa-1", "tela", { agora: AGORA })).toEqual({ ok: true, produtos: 1, locais: 3 });

    const chamadas = omie.mock.calls.map((c) => [c[2], c[3].codigo_local_estoque ?? null]);
    expect(chamadas).toEqual([
      ["ListarLocaisEstoque", null],
      ["ListarPosEstoque", 4001],
      ["ListarPosEstoque", 4002],
      ["ListarProdutos", null],
    ]);
    expect(banco.posicoes.map((p) => [p.omieLocationId, p.balance])).toEqual([
      ["4001", 40],
      ["4002", 12],
    ]);
    expect(banco.locais).toHaveLength(3);
    expect(banco.leituras.get("empresa-1")).toMatchObject({ status: "ok", lastSuccessAt: AGORA, productCount: 1, locationCount: 2, error: null, productsFetchedAt: AGORA });

    const espelho = await espelhoDaEmpresa("tenant-1", "empresa-1", AGORA);
    expect(espelho.leitura).toMatchObject({ lendo: false, lidaEm: AGORA, dataDaPosicao: "2026-12-06", erro: null });
    expect(espelho.linhas[0]).toMatchObject({ local: "4001", saldo: 40, familia: "Louças", unidade: "UN" });
    expect(espelho.locais[0]).toMatchObject({ id: "4001", padrao: true });
  });

  it("o pedido volta antes do Omie, com a leitura já como 'lendo'; quem pede no meio recebe a mesma", async () => {
    let soltarLocais: (corpo: unknown) => void = () => undefined;
    omie.mockImplementationOnce(() => new Promise((resolve) => (soltarLocais = resolve)));

    const pedido = await pedirLeituraDoEstoque("tenant-1", "empresa-1", "botao", { agora: AGORA });
    expect(pedido).toMatchObject({ ok: true, jaLendo: false });
    expect(banco.leituras.get("empresa-1")).toMatchObject({ status: "lendo", trigger: "botao" });
    expect((await espelhoDaEmpresa("tenant-1", "empresa-1", AGORA)).leitura).toMatchObject({ lendo: true });

    const segundo = await pedirLeituraDoEstoque("tenant-1", "empresa-1", "botao", { agora: AGORA });
    expect(segundo).toMatchObject({ ok: true, jaLendo: true });

    omieResponde();
    soltarLocais(umaPaginaDeLocais);
    if (!pedido.ok || !segundo.ok) throw new Error("pedido recusado");
    const [a, b] = await Promise.all([pedido.leitura, segundo.leitura]);
    expect(a).toEqual(b);
    expect(a.ok).toBe(true);
    expect(omie.mock.calls.filter((c) => c[2] === "ListarLocaisEstoque")).toHaveLength(1);
  });

  it("o 'Ler de novo' espera um minuto depois da última leitura", async () => {
    omieResponde();
    await lerEstoqueDoOmie("tenant-1", "empresa-1", "botao", { agora: AGORA });
    const terminou = banco.leituras.get("empresa-1")!.finishedAt as Date;
    const r = await pedirLeituraDoEstoque("tenant-1", "empresa-1", "botao", { agora: new Date(terminou.getTime() + 30_000) });
    expect(r).toMatchObject({ ok: false });
    if (r.ok) throw new Error("devia recusar");
    expect(r.erro).toContain("depois de um minuto");
    expect(await pedirLeituraDoEstoque("tenant-1", "empresa-1", "botao", { agora: new Date(terminou.getTime() + 61_000) })).toMatchObject({ ok: true });
  });

  it("a leitura que falha guarda o erro e deixa a posição anterior", async () => {
    omieResponde();
    await lerEstoqueDoOmie("tenant-1", "empresa-1", "tela", { agora: AGORA });
    omie.mockReset();
    omie.mockResolvedValueOnce(umaPaginaDeLocais).mockRejectedValueOnce(new Error("rede fora"));

    const depois = new Date(AGORA.getTime() + 2 * 60 * 60_000);
    expect(await lerEstoqueDoOmie("tenant-1", "empresa-1", "tela", { agora: depois })).toEqual({ ok: false, erro: "Não deu para ler o estoque no Omie: rede fora" });
    expect(banco.posicoes).toHaveLength(2);
    expect(banco.leituras.get("empresa-1")).toMatchObject({ status: "erro", lastSuccessAt: AGORA, error: "Não deu para ler o estoque no Omie: rede fora" });
    expect((await espelhoDaEmpresa("tenant-1", "empresa-1", depois)).leitura).toMatchObject({ lendo: false, lidaEm: AGORA, erro: "Não deu para ler o estoque no Omie: rede fora" });
  });

  it("sem lista de locais, lê a posição sem local; local sem produto não é erro; o cadastro só é relido depois de 20 horas", async () => {
    omie.mockImplementation(async (_cred, _modulo, call) => {
      if (call === "ListarLocaisEstoque") throw new ErroDoOmie("Não existem registros para a página [1]!", "SOAP-ENV:Client-5113", 500);
      if (call === "ListarPosEstoque") return { nTotPaginas: 1, dDataPosicao: "06/12/2026", produtos: [produto({ codigo_local_estoque: undefined })] };
      return umaPaginaDoCadastro;
    });
    await lerEstoqueDoOmie("tenant-1", "empresa-1", "tela", { agora: AGORA });
    expect(omie.mock.calls.find((c) => c[2] === "ListarPosEstoque")![3]).not.toHaveProperty("codigo_local_estoque");
    expect(banco.posicoes.map((p) => p.omieLocationId)).toEqual(["0"]);

    omie.mockClear();
    await lerEstoqueDoOmie("tenant-1", "empresa-1", "tela", { agora: new Date(AGORA.getTime() + 2 * 60 * 60_000) });
    expect(omie.mock.calls.some((c) => c[2] === "ListarProdutos")).toBe(false);
    expect(banco.produtos).toHaveLength(1);
  });

  it("empresa sem conta não começa a leitura", async () => {
    expect(await pedirLeituraDoEstoque("tenant-1", "sem-conta", "tela", { agora: AGORA })).toMatchObject({ ok: false, semConta: true });
    expect(omie).not.toHaveBeenCalled();
    expect(banco.leituras.has("sem-conta")).toBe(false);
  });

  it("a madrugada só lê entre 2h e 6h de Brasília", async () => {
    omieResponde();
    await lerEstoqueDoOmie("tenant-1", "empresa-1", "tela", { agora: new Date("2026-12-05T20:00:00.000Z") });
    banco.leituras.get("empresa-1")!.finishedAt = new Date("2026-12-05T20:00:00.000Z");
    omie.mockClear();

    expect(await lerEstoquesDaMadrugada(new Date("2026-12-06T04:30:00.000Z"))).toEqual({ foraDoHorario: true }); // 1h30
    expect(await lerEstoquesDaMadrugada(new Date("2026-12-06T09:00:00.000Z"))).toEqual({ foraDoHorario: true }); // 6h
    expect(omie).not.toHaveBeenCalled();
    expect(await lerEstoquesDaMadrugada(new Date("2026-12-06T06:00:00.000Z"))).toEqual({ foraDoHorario: false, lidas: [{ companyId: "empresa-1", ok: true }] }); // 3h
    expect(banco.leituras.get("empresa-1")).toMatchObject({ trigger: "madrugada", status: "ok" });
  });
});
