import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  abaixoDoMinimo,
  dataParaOOmie,
  datasDoPeriodo,
  filtrarEstoque,
  juntarPorProduto,
  lerItemDoEstoque,
  lerLocalDoEstoque,
  lerMovimento,
  lerPaginaDeLocais,
  lerPaginaDeMovimentos,
  lerPaginaDeProdutos,
  lerPaginaDoEstoque,
  lerPeriodo,
  lerProdutoDoCadastro,
  lerRecorte,
  linhasDoLocal,
  contagemDosRecortes,
  paginar,
  parteDoTotal,
  pedidoMaiorQueOSaldo,
  produtoEmDia,
  produtosQuePedemAtencao,
  recortarPosicao,
  resumoDoEstoque,
  resumoPorLocal,
  situacaoDoProduto,
  valorEmEstoque,
  type ItemDoEstoque,
  type LinhaDoEspelho,
} from "./estoque";
import {
  esquecerExtratos,
  esquecerLeiturasEmAndamento,
  espelhoDaEmpresa,
  extratoDoProduto,
  lerEstoqueDoOmie,
  lerEstoquesDaMadrugada,
  pedirLeituraDoEstoque,
} from "./estoqueServidor";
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
    findFirst: vi.fn(async ({ where }: { where: Linha }) => lista().find((l) => Object.entries(where).every(([k, v]) => l[k] === v)) ?? null),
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
    // O fim da leitura vai para a tela (o minuto do Omie e a duração da anterior).
    expect(espelho.leitura?.terminouEm).toBeInstanceOf(Date);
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

// As telas no jeito do Omie (passo 3): recortes, totais, locais, período e extrato.
describe("telas do estoque", () => {
  it("recorta por local, com saldo e abaixo do mínimo, e soma o valor em estoque", () => {
    const linhas = [
      linha({ id: "1", local: "A", saldo: 10, cmc: 2, estoqueMinimo: 20 }),
      linha({ id: "2", local: "A", saldo: 0, cmc: 5, estoqueMinimo: null }),
      linha({ id: "1", local: "B", saldo: 5, cmc: 2, estoqueMinimo: null }),
    ];
    expect(linhasDoLocal(linhas, "B")).toHaveLength(1);
    expect(linhasDoLocal(linhas, null)).toHaveLength(3);
    const produtos = juntarPorProduto(linhas);
    expect(recortarPosicao(produtos, { situacao: "", saldo: "com-saldo" }).map((p) => p.id)).toEqual(["1"]);
    expect(recortarPosicao(produtos, { situacao: "abaixo-do-minimo", saldo: "" }).map((p) => p.id)).toEqual(["1"]);
    expect(valorEmEstoque({ saldo: -3, cmc: 2 })).toBeNull();
    expect(resumoPorLocal(linhas).get("A")).toEqual({ produtosComSaldo: 1, valor: 20 });
  });
});

// O que pede atenção (08/12/2026, BUG-1200, escolha E1 = A): a coluna
// Situação, os recortes do painel, o resumo acima das abas e os atalhos.
describe("o que pede atenção no estoque", () => {
  const p = (extra: Partial<ItemDoEstoque> = {}) => ({ saldo: 10, estoqueMinimo: 5, pendente: 0, cmc: 2, ...extra });

  it("a situação: negativo antes de abaixo do mínimo, e o mínimo só quando o Omie o diz", () => {
    expect(situacaoDoProduto(p({ saldo: -4, estoqueMinimo: 20 }))).toBe("negativo");
    expect(situacaoDoProduto(p({ saldo: -4, estoqueMinimo: null }))).toBe("negativo");
    expect(situacaoDoProduto(p({ saldo: 8, estoqueMinimo: 20 }))).toBe("abaixo-do-minimo");
    expect(situacaoDoProduto(p({ saldo: 8, estoqueMinimo: 0 }))).toBe("ok");
    expect(situacaoDoProduto(p({ saldo: 20, estoqueMinimo: 20 }))).toBe("ok");
    expect(situacaoDoProduto(p({ saldo: null }))).toBe("ok");
  });

  it("pedido maior que o saldo: precisa de pedido de verdade e do saldo", () => {
    expect(pedidoMaiorQueOSaldo(p({ saldo: 3, pendente: 5 }))).toBe(true);
    expect(pedidoMaiorQueOSaldo(p({ saldo: -1, pendente: 1 }))).toBe(true);
    expect(pedidoMaiorQueOSaldo(p({ saldo: 5, pendente: 5 }))).toBe(false);
    expect(pedidoMaiorQueOSaldo(p({ saldo: 0, pendente: 0 }))).toBe(false);
    expect(pedidoMaiorQueOSaldo(p({ saldo: null, pendente: 5 }))).toBe(false);
    expect(pedidoMaiorQueOSaldo(p({ saldo: 3, pendente: null }))).toBe(false);
    expect(produtoEmDia(p())).toBe(true);
    expect(produtoEmDia(p({ pendente: 50 }))).toBe(false);
  });

  const produtos = [
    { id: "ok", ...p() },
    { id: "minimo", ...p({ saldo: 2 }) },
    { id: "negativo", ...p({ saldo: -3 }) },
    { id: "pedido", ...p({ saldo: 7, pendente: 9 }) },
    { id: "zerado", ...p({ saldo: 0, estoqueMinimo: null }) },
    { id: "minimo-e-pedido", ...p({ saldo: 1, pendente: 4 }) },
  ];

  it("os recortes do painel: situação e saldo, juntos, e a contagem de cada opção", () => {
    const ids = (r: Parameters<typeof recortarPosicao>[1]) => recortarPosicao(produtos, r).map((x) => x.id);
    expect(ids({ situacao: "abaixo-do-minimo", saldo: "" })).toEqual(["minimo", "minimo-e-pedido"]);
    expect(ids({ situacao: "negativo", saldo: "" })).toEqual(["negativo"]);
    expect(ids({ situacao: "pedido-maior", saldo: "" })).toEqual(["pedido", "minimo-e-pedido"]);
    expect(ids({ situacao: "ok", saldo: "" })).toEqual(["ok", "zerado"]);
    expect(ids({ situacao: "", saldo: "zerado" })).toEqual(["zerado"]);
    expect(ids({ situacao: "ok", saldo: "com-saldo" })).toEqual(["ok"]);
    expect(ids({ situacao: "", saldo: "" })).toHaveLength(6);
    expect(contagemDosRecortes(produtos)).toEqual({ "abaixo-do-minimo": 2, negativo: 1, "pedido-maior": 2, ok: 2, "com-saldo": 4, zerado: 1 });
  });

  it("lê o recorte da URL, e o ?recorte= de antes ainda vale", () => {
    expect(lerRecorte({ situacao: "negativo", saldo: "zerado" })).toEqual({ situacao: "negativo", saldo: "zerado" });
    expect(lerRecorte({ situacao: "outra", saldo: "outro" })).toEqual({ situacao: "", saldo: "" });
    expect(lerRecorte({ recorte: "abaixo-do-minimo" })).toEqual({ situacao: "abaixo-do-minimo", saldo: "" });
    expect(lerRecorte({ recorte: "com-saldo" })).toEqual({ situacao: "", saldo: "com-saldo" });
    expect(lerRecorte({ recorte: "com-saldo", saldo: "zerado" })).toEqual({ situacao: "", saldo: "zerado" });
  });

  it("o resumo acima das abas não conta o negativo também como abaixo do mínimo", () => {
    expect(resumoDoEstoque(produtos)).toEqual({ produtos: 6, comSaldo: 4, zerados: 1, negativos: 1, abaixoDoMinimo: 2, pedidoMaior: 2, valor: 2 * (10 + 2 + 7 + 1) });
    expect(resumoDoEstoque([])).toMatchObject({ produtos: 0, valor: 0 });
  });

  it("os atalhos da aba Movimentos: o mais grave primeiro, na ordem da lista, até o limite", () => {
    expect(produtosQuePedemAtencao(produtos, 10).map((x) => x.id)).toEqual(["negativo", "minimo", "minimo-e-pedido", "pedido"]);
    expect(produtosQuePedemAtencao(produtos, 2).map((x) => x.id)).toEqual(["negativo", "minimo"]);
    expect(produtosQuePedemAtencao(produtos, 0)).toEqual([]);
  });

  it("a parte de cada local no valor, em por cento inteiro", () => {
    expect(parteDoTotal(401_920, 482_310)).toBe(83);
    expect(parteDoTotal(0, 100)).toBe(0);
    expect(parteDoTotal(10, 0)).toBe(0);
    expect(parteDoTotal(-5, 100)).toBe(0);
    expect(parteDoTotal(100, 100)).toBe(100);
  });
});

describe("o extrato do produto", () => {
  it("o período do extrato em datas de São Paulo", () => {
    expect(lerPeriodo(undefined)).toBe("30");
    expect(lerPeriodo("mes-anterior")).toBe("mes-anterior");
    expect(datasDoPeriodo("30", "2026-12-06")).toEqual({ de: "2026-11-07", ate: "2026-12-06" });
    expect(datasDoPeriodo("7", "2026-12-06")).toEqual({ de: "2026-11-30", ate: "2026-12-06" });
    expect(datasDoPeriodo("mes", "2026-12-06")).toEqual({ de: "2026-12-01", ate: "2026-12-06" });
    expect(datasDoPeriodo("mes-anterior", "2026-03-15")).toEqual({ de: "2026-02-01", ate: "2026-02-28" });
  });

  it("lê o movimento: o sentido pelo tipo ou pelo sinal, a data e o cancelamento", () => {
    const venda = lerMovimento({ idMov: 9, dtMov: "04/12/2026", desOrigem: "Venda", numDoc: "1180", tipo: "S", qtde: 20, saldo: 40, cmc: 0.12, codigo_local_estoque: 4001, cancelamento: "N" }, 0);
    expect(venda).toEqual({ id: "9", data: "2026-12-04", origem: "Venda", documento: "1180", quantidade: -20, saldo: 40, cmc: 0.12, valor: null, local: "4001", cancelado: false });
    expect(lerMovimento({ tipo: "E", qtde: "100" }, 3)).toMatchObject({ id: "mov-3", quantidade: 100, origem: "Movimento" });
    expect(lerMovimento({ qtde: -5, cancelamento: "S" }, 0)).toMatchObject({ quantidade: -5, cancelado: true });
    expect(lerPaginaDeMovimentos({ nTotPaginas: 2, movProdutoListar: [{ idMov: 1 }] })).toMatchObject({ totalDePaginas: 2, movimentos: [{ id: "1" }] });
  });

  describe("extrato do produto", () => {
    const umaPagina = { nTotPaginas: 1, movProdutoListar: [{ idMov: 1, dtMov: "02/12/2026", desOrigem: "Compra", tipo: "E", qtde: 100, saldo: 140 }] };

    beforeEach(() => {
      esquecerExtratos();
      omie.mockReset();
      banco.posicoes = [{ tenantId: "tenant-1", companyId: "empresa-1", omieProductId: "7100000001", omieLocationId: "4001" }];
    });

    it("lê no Omie com o produto, o período e o local, e guarda por 2 minutos", async () => {
      omie.mockResolvedValue(umaPagina);
      const agora = new Date();
      const r = await extratoDoProduto("tenant-1", "empresa-1", "7100000001", { de: "2026-11-07", ate: "2026-12-06" }, "4001", agora);
      expect(r).toMatchObject({ ok: true, extrato: { movimentos: [{ origem: "Compra", quantidade: 100 }], cortado: false } });
      expect(omie.mock.calls[0][2]).toBe("ListarMovimentoEstoque");
      expect(omie.mock.calls[0][3]).toMatchObject({ idProd: 7100000001, dDtInicial: "07/11/2026", dDtFinal: "06/12/2026", codigo_local_estoque: 4001 });

      await extratoDoProduto("tenant-1", "empresa-1", "7100000001", { de: "2026-11-07", ate: "2026-12-06" }, "4001", new Date(agora.getTime() + 60_000));
      expect(omie).toHaveBeenCalledTimes(1);
    });

    it("produto fora do espelho da empresa não vai ao Omie", async () => {
      expect(await extratoDoProduto("tenant-1", "empresa-1", "999", { de: "2026-11-07", ate: "2026-12-06" }, null)).toMatchObject({ ok: false });
      expect(await extratoDoProduto("tenant-1", "empresa-1", "abc", { de: "2026-11-07", ate: "2026-12-06" }, null)).toMatchObject({ ok: false });
      expect(omie).not.toHaveBeenCalled();
    });

    it("sem movimento no período é lista vazia; erro do Omie vira aviso", async () => {
      omie.mockRejectedValueOnce(new ErroDoOmie("Não existem registros para a página [1]!", "SOAP-ENV:Client-5113", 500));
      expect(await extratoDoProduto("tenant-1", "empresa-1", "7100000001", { de: "2026-11-01", ate: "2026-11-30" }, null)).toMatchObject({ ok: true, extrato: { movimentos: [] } });
      omie.mockRejectedValueOnce(new Error("rede fora"));
      expect(await extratoDoProduto("tenant-1", "empresa-1", "7100000001", { de: "2026-10-01", ate: "2026-10-31" }, null)).toEqual({ ok: false, erro: "Não deu para ler o extrato no Omie: rede fora" });
    });
  });
});
