import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  buscarOrdens,
  consumoPorUnidade,
  contagemDasOrdens,
  etapaDaOrdem,
  faltaComprar,
  filtrarEstruturas,
  lerEstrutura,
  lerFiltroDaMateria,
  lerOrdemDeProducao,
  lerPaginaDeEstruturas,
  lerPaginaDeOrdens,
  lerRecorteDasOrdens,
  ordemAtrasada,
  ordenarOrdens,
  ordensNaTela,
  recortarMaterias,
  recortarOrdens,
  resumoDaProducao,
  situacaoDaMateria,
  type EstruturaDoProduto,
  type OrdemDeProducao,
} from "./producao";
import { espelhoDaProducao, esquecerLeiturasDaProducao, lerProducaoDoOmie, lerProducoesDaMadrugada, pedirLeituraDaProducao, semRegistros } from "./producaoServidor";
import { ErroDoOmie } from "./cliente";
import { chamarOmieNaFila } from "./fila";

// A Produção do cliente (08/12/2026, FUN-1227). As respostas abaixo são
// fictícias, no formato da documentação pública do Omie (produtos/op e
// geral/malha, lida em 08/12/2026): nenhuma conta do Omie e nenhum banco são
// tocados — a conta, a fila e o Prisma são de mentira.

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

type Linha = Record<string, unknown>;
const banco = vi.hoisted(() => ({
  leituras: new Map<string, Linha>(),
  ordens: [] as Linha[],
  itens: [] as Linha[],
  produtosDoEstoque: [] as Linha[],
  posicoes: [] as Linha[],
  leiturasDoEstoque: [] as Linha[],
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
    findMany: vi.fn(async ({ where }: { where: Linha }) => lista().filter((l) => l.companyId === where.companyId && l.tenantId === where.tenantId)),
    findFirst: vi.fn(async ({ where }: { where: Linha }) => lista().find((l) => Object.entries(where).every(([k, v]) => l[k] === v)) ?? null),
  });
  const leitura = {
    findUnique: vi.fn(async ({ where }: { where: { companyId: string } }) => banco.leituras.get(where.companyId) ?? null),
    findFirst: vi.fn(async ({ where }: { where: { companyId: string; tenantId: string } }) => {
      const l = banco.leituras.get(where.companyId);
      return l && l.tenantId === where.tenantId ? l : null;
    }),
    upsert: vi.fn(async ({ where, create, update }: { where: { companyId: string }; create: Linha; update: Linha }) => {
      const atual = banco.leituras.get(where.companyId);
      const nova = atual ? { ...atual, ...update } : { truncated: false, orderCount: 0, structureCount: 0, lastSuccessAt: null, finishedAt: null, error: null, ...create };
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
    omieProductionRead: leitura,
    omieProductionOrder: tabela(() => banco.ordens, (l) => (banco.ordens = l)),
    omieProductStructureItem: tabela(() => banco.itens, (l) => (banco.itens = l)),
    omieStockProduct: tabela(() => banco.produtosDoEstoque, (l) => (banco.produtosDoEstoque = l)),
    omieStockPosition: tabela(() => banco.posicoes, (l) => (banco.posicoes = l)),
    omieStockRead: tabela(() => banco.leiturasDoEstoque, (l) => (banco.leiturasDoEstoque = l)),
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma)),
  };
  return { getPrisma: () => prisma };
});

// ─── Respostas fictícias, no formato da documentação ─────────────────────────

const cadastroDaOrdem = (extra: { identificacao?: object; infAdicionais?: object; outrasInf?: object } = {}) => ({
  identificacao: {
    nCodOP: 8100000001,
    cCodIntOP: "",
    cNumOP: "2026/00026",
    nCodProduto: 7100000010,
    dDtPrevisao: "15/12/2026",
    nQtde: 100,
    codigo_local_estoque: 4001,
    cReservado: "N",
    ...extra.identificacao,
  },
  infAdicionais: { dDtInicio: "01/12/2026", dDtConclusao: "15/12/2026", nCodProjeto: 0, cEtapa: "20", ...extra.infAdicionais },
  observacoes: { cObs: "Lote para a feira" },
  outrasInf: { cConcluida: "N", dConclusao: "", hConclusao: "", dInclusao: "28/11/2026", hInclusao: "09:10:00", ...extra.outrasInf },
});

const estruturaDoOmie = (extra: { ident?: object; itens?: object[] } = {}) => ({
  ident: { idProduto: 7100000010, codProduto: "PA-001", descrProduto: "Banqueta de madeira", unidProduto: "UN", descrFamilia: "Móveis", tipoProduto: "04", ...extra.ident },
  observacoes: { obsRelevantes: "" },
  custoProducao: { vMOD: 0, vGGF: 0 },
  itens: extra.itens ?? [
    { idMalha: 9001, idProdMalha: 7100000020, codProdMalha: "MP-010", descrProdMalha: "Tábua de pinus", quantProdMalha: 2, unidProdMalha: "UN", percPerdaProdMalha: 10 },
    { idMalha: 9002, idProdMalha: 7100000021, codProdMalha: "MP-011", descrProdMalha: "Parafuso 4x40", quantProdMalha: 8, unidProdMalha: "UN", percPerdaProdMalha: 0 },
  ],
});

const ordem = (extra: Partial<OrdemDeProducao> = {}): OrdemDeProducao => ({
  id: "1",
  numero: "2026/00001",
  produtoId: "P",
  quantidade: 10,
  etapaDoOmie: "10",
  concluida: false,
  previsao: "2026-12-20",
  inicio: null,
  concluidaEm: null,
  incluidaEm: null,
  local: null,
  reservada: false,
  observacao: null,
  ...extra,
});

const receita = (produtoId: string, itens: Partial<EstruturaDoProduto["itens"][number]>[]): EstruturaDoProduto => ({
  produtoId,
  codigo: `PA-${produtoId}`,
  descricao: `Produto ${produtoId}`,
  unidade: "UN",
  familia: null,
  itens: itens.map((i, n) => ({ id: `${produtoId}-${n}`, componenteId: "C", codigo: "MP", descricao: "Matéria", unidade: "KG", quantidade: 1, perda: null, ...i })),
});

// ─── A tradução das respostas ────────────────────────────────────────────────

describe("ordens de produção do Omie", () => {
  it("lê a ordem pelos nomes da documentação", () => {
    expect(lerOrdemDeProducao(cadastroDaOrdem())).toEqual({
      id: "8100000001",
      numero: "2026/00026",
      produtoId: "7100000010",
      quantidade: 100,
      etapaDoOmie: "20",
      concluida: false,
      previsao: "2026-12-15",
      inicio: "2026-12-01",
      concluidaEm: null,
      incluidaEm: "2026-11-28",
      local: "4001",
      reservada: false,
      observacao: "Lote para a feira",
    });
  });

  it("sem o id da ordem ou do produto, sai; o número que falta vira o código de integração", () => {
    expect(lerOrdemDeProducao(cadastroDaOrdem({ identificacao: { nCodOP: 0 } }))).toBeNull();
    expect(lerOrdemDeProducao(cadastroDaOrdem({ identificacao: { nCodProduto: "" } }))).toBeNull();
    expect(lerOrdemDeProducao(cadastroDaOrdem({ identificacao: { cNumOP: "", cCodIntOP: "OP-7" } }))?.numero).toBe("OP-7");
    expect(lerOrdemDeProducao({})).toBeNull();
  });

  it("a página traz as ordens e o total de páginas", () => {
    const p = lerPaginaDeOrdens({ pagina: 1, total_de_paginas: 3, registros: 2, total_de_registros: 250, cadastros: [cadastroDaOrdem(), { identificacao: {} }] });
    expect(p.ordens).toHaveLength(1);
    expect(p.totalDePaginas).toBe(3);
    expect(lerPaginaDeOrdens({}).totalDePaginas).toBe(1);
  });

  it("as etapas do quadro: 10 aberta, 20 a 59 em produção, 60 em diante ou cConcluida concluída", () => {
    expect(etapaDaOrdem({ etapaDoOmie: "10", concluida: false })).toBe("aberta");
    expect(etapaDaOrdem({ etapaDoOmie: null, concluida: false })).toBe("aberta");
    expect(etapaDaOrdem({ etapaDoOmie: "20", concluida: false })).toBe("em-producao");
    expect(etapaDaOrdem({ etapaDoOmie: "40", concluida: false })).toBe("em-producao");
    expect(etapaDaOrdem({ etapaDoOmie: "60", concluida: false })).toBe("concluida");
    expect(etapaDaOrdem({ etapaDoOmie: "80", concluida: false })).toBe("concluida");
    expect(etapaDaOrdem({ etapaDoOmie: "20", concluida: true })).toBe("concluida");
    expect(etapaDaOrdem({ etapaDoOmie: "x", concluida: false })).toBe("aberta");
  });

  it("atrasada: em aberto com a previsão antes de hoje", () => {
    expect(ordemAtrasada(ordem({ previsao: "2026-12-07" }), "2026-12-08")).toBe(true);
    expect(ordemAtrasada(ordem({ previsao: "2026-12-08" }), "2026-12-08")).toBe(false);
    expect(ordemAtrasada(ordem({ previsao: "2026-12-01", etapaDoOmie: "60" }), "2026-12-08")).toBe(false);
    expect(ordemAtrasada(ordem({ previsao: null }), "2026-12-08")).toBe(false);
  });

  it("na ordem do quadro: abertas, em produção e concluídas; a previsão mais perto primeiro, a conclusão mais recente primeiro", () => {
    const ordenadas = ordenarOrdens([
      ordem({ numero: "C1", etapaDoOmie: "60", concluidaEm: "2026-12-01" }),
      ordem({ numero: "P2", etapaDoOmie: "20", previsao: "2026-12-30" }),
      ordem({ numero: "A2", previsao: null }),
      ordem({ numero: "C2", etapaDoOmie: "60", concluidaEm: "2026-12-05" }),
      ordem({ numero: "A1", previsao: "2026-12-10" }),
      ordem({ numero: "P1", etapaDoOmie: "30", previsao: "2026-12-11" }),
    ]);
    expect(ordenadas.map((o) => o.numero)).toEqual(["A1", "A2", "P1", "P2", "C2", "C1"]);
  });
});

describe("estruturas do produto do Omie", () => {
  it("lê o produto e os itens pelos nomes da documentação", () => {
    const e = lerEstrutura(estruturaDoOmie());
    expect(e).toMatchObject({ produtoId: "7100000010", codigo: "PA-001", descricao: "Banqueta de madeira", unidade: "UN", familia: "Móveis", itensVieram: true });
    expect(e?.itens[0]).toEqual({ id: "9001", componenteId: "7100000020", codigo: "MP-010", descricao: "Tábua de pinus", unidade: "UN", quantidade: 2, perda: 10 });
  });

  it("a lista sem os itens avisa (para o ConsultarEstrutura); item sem componente sai", () => {
    expect(lerEstrutura(estruturaDoOmie({ itens: [] }))?.itensVieram).toBe(false);
    const e = lerEstrutura(estruturaDoOmie({ itens: [{ idMalha: 1, idProdMalha: 0 }, { idProdMalha: 55, quantProdMalha: "1,5" }] }));
    expect(e?.itens).toEqual([{ id: "55-1", componenteId: "55", codigo: "", descricao: "Produto 55", unidade: null, quantidade: 1.5, perda: null }]);
    expect(lerEstrutura({ ident: {} })).toBeNull();
  });

  it("a página usa nPagina/nTotPaginas", () => {
    const p = lerPaginaDeEstruturas({ nPagina: 1, nTotPaginas: 2, nRegistros: 1, nTotRegistros: 51, produtosEncontrados: [estruturaDoOmie()] });
    expect(p.estruturas).toHaveLength(1);
    expect(p.totalDePaginas).toBe(2);
  });

  it("o consumo por unidade soma a perda", () => {
    expect(consumoPorUnidade({ quantidade: 2, perda: 10 })).toBeCloseTo(2.2);
    expect(consumoPorUnidade({ quantidade: 8, perda: null })).toBe(8);
    expect(consumoPorUnidade({ quantidade: 8, perda: -5 })).toBe(8);
    expect(consumoPorUnidade({ quantidade: null, perda: 10 })).toBeNull();
  });

  it("a busca acha pelo produto e pela matéria-prima, sem acento", () => {
    const e = lerEstrutura(estruturaDoOmie())!;
    expect(filtrarEstruturas([e], "banqueta")).toHaveLength(1);
    expect(filtrarEstruturas([e], "tabua")).toHaveLength(1);
    expect(filtrarEstruturas([e], "mp-011")).toHaveLength(1);
    expect(filtrarEstruturas([e], "cadeira")).toHaveLength(0);
  });
});

// ─── O "Falta comprar" ───────────────────────────────────────────────────────

describe("falta comprar", () => {
  const estruturas = [
    receita("A", [
      { componenteId: "M1", descricao: "Tábua", quantidade: 2, perda: 10 },
      { componenteId: "M2", descricao: "Parafuso", quantidade: 8 },
    ]),
    receita("B", [{ componenteId: "M1", descricao: "Tábua", quantidade: 1 }]),
  ];

  it("as ordens em aberto vezes a receita, com a perda, contra o saldo", () => {
    const materias = faltaComprar(
      [
        ordem({ id: "1", produtoId: "A", quantidade: 10, etapaDoOmie: "10" }),
        ordem({ id: "2", produtoId: "A", quantidade: 5, etapaDoOmie: "20" }),
        ordem({ id: "3", produtoId: "B", quantidade: 4 }),
        // Concluída: já consumiu, não entra.
        ordem({ id: "4", produtoId: "A", quantidade: 100, etapaDoOmie: "60" }),
        // Sem estrutura lida: não entra.
        ordem({ id: "5", produtoId: "Z", quantidade: 100 }),
        // Sem quantidade: não entra.
        ordem({ id: "6", produtoId: "A", quantidade: null }),
      ],
      estruturas,
      new Map([
        ["M1", 20],
        ["M2", 500],
      ])
    );
    // M1: (10 + 5) × 2 × 1,1 = 33, mais 4 × 1 = 37; saldo 20 → faltam 17.
    expect(materias.find((m) => m.componenteId === "M1")).toMatchObject({ precisa: 37, saldo: 20, falta: 17, ordens: 3 });
    // M2: 15 × 8 = 120; saldo 500 → coberta.
    expect(materias.find((m) => m.componenteId === "M2")).toMatchObject({ precisa: 120, saldo: 500, falta: 0, ordens: 2 });
    // A que falta primeiro.
    expect(materias.map((m) => m.componenteId)).toEqual(["M1", "M2"]);
  });

  it("saldo negativo não ajuda; fora do estoque lido falta inteiro; sem arredondamento de ponto flutuante", () => {
    const materias = faltaComprar(
      [ordem({ produtoId: "A", quantidade: 3 })],
      [
        receita("A", [
          { componenteId: "M1", descricao: "Tinta", quantidade: 0.1 },
          { componenteId: "M2", descricao: "Verniz", quantidade: 0.2 },
          { componenteId: "M3", descricao: "Lixa", quantidade: 1 },
        ]),
      ],
      new Map<string, number | null>([
        ["M1", -2],
        ["M3", 3],
      ])
    );
    const por = (id: string) => materias.find((m) => m.componenteId === id)!;
    expect(por("M1")).toMatchObject({ precisa: 0.3, saldo: -2, falta: 0.3 });
    expect(situacaoDaMateria(por("M1"))).toBe("falta");
    expect(por("M2")).toMatchObject({ precisa: 0.6, saldo: null, falta: 0.6 });
    expect(situacaoDaMateria(por("M2"))).toBe("fora-do-estoque");
    expect(por("M3")).toMatchObject({ precisa: 3, saldo: 3, falta: 0 });
    expect(situacaoDaMateria(por("M3"))).toBe("coberta");
    expect(materias.map((m) => m.componenteId)).toEqual(["M1", "M2", "M3"]);
  });

  it("o filtro da situação", () => {
    const materias = faltaComprar([ordem({ produtoId: "A", quantidade: 1 })], [receita("A", [{ componenteId: "M1" }, { componenteId: "M2", descricao: "Outra" }])], new Map([["M2", 10]]));
    expect(recortarMaterias(materias, "fora-do-estoque").map((m) => m.componenteId)).toEqual(["M1"]);
    expect(recortarMaterias(materias, "coberta").map((m) => m.componenteId)).toEqual(["M2"]);
    expect(recortarMaterias(materias, "").length).toBe(2);
    expect(lerFiltroDaMateria("falta")).toBe("falta");
    expect(lerFiltroDaMateria("outra")).toBe("");
  });
});

describe("a tela: ordens, recortes e resumo", () => {
  const nomes = new Map([["A", { codigo: "PA-A", descricao: "Banqueta", unidade: "UN" }]]);
  const ordens = ordensNaTela(
    [
      ordem({ id: "1", numero: "2026/1", produtoId: "A", previsao: "2026-12-01" }),
      ordem({ id: "2", numero: "2026/2", produtoId: "A", etapaDoOmie: "20" }),
      ordem({ id: "3", numero: "2026/3", produtoId: "Z", etapaDoOmie: "60", concluidaEm: "2026-12-02" }),
      ordem({ id: "4", numero: "2026/4", produtoId: "Z" }),
    ],
    nomes,
    new Set(["A"]),
    "2026-12-08"
  );

  it("o nome do produto, a etapa, a atrasada e a estrutura", () => {
    expect(ordens.map((o) => [o.numero, o.etapa, o.atrasada, o.temEstrutura])).toEqual([
      ["2026/1", "aberta", true, true],
      ["2026/4", "aberta", false, false],
      ["2026/2", "em-producao", false, true],
      ["2026/3", "concluida", false, false],
    ]);
    expect(ordens[0].produto.descricao).toBe("Banqueta");
    expect(ordens[1].produto.descricao).toContain("fora do cadastro lido");
  });

  it("os recortes do painel e as contagens", () => {
    expect(contagemDasOrdens(ordens)).toEqual({ aberta: 2, "em-producao": 1, concluida: 1, atrasada: 1, "sem-estrutura": 1 });
    expect(recortarOrdens(ordens, { etapa: "aberta", prazo: "" }).map((o) => o.numero)).toEqual(["2026/1", "2026/4"]);
    expect(recortarOrdens(ordens, { etapa: "", prazo: "atrasada" }).map((o) => o.numero)).toEqual(["2026/1"]);
    // A concluída sem estrutura não pede nada: fica fora do "sem estrutura".
    expect(recortarOrdens(ordens, { etapa: "", prazo: "sem-estrutura" }).map((o) => o.numero)).toEqual(["2026/4"]);
    expect(lerRecorteDasOrdens({ etapa: "em-producao", prazo: "atrasada" })).toEqual({ etapa: "em-producao", prazo: "atrasada" });
    expect(lerRecorteDasOrdens({ etapa: "outra", prazo: "x" })).toEqual({ etapa: "", prazo: "" });
  });

  it("a busca pelo número e pelo produto", () => {
    expect(buscarOrdens(ordens, "2026/2").map((o) => o.numero)).toEqual(["2026/2"]);
    expect(buscarOrdens(ordens, "BANQUETA").length).toBe(2);
  });

  it("o resumo acima das abas", () => {
    const materias = faltaComprar(ordens, [receita("A", [{ componenteId: "M1", quantidade: 1 }])], new Map([["M1", 5]]));
    expect(resumoDaProducao(ordens, 1, materias)).toEqual({
      abertas: 2,
      emProducao: 1,
      concluidas: 1,
      atrasadas: 1,
      semEstrutura: 1,
      estruturas: 1,
      materias: 1,
      faltando: 1,
      foraDoEstoque: 0,
    });
  });
});

// ─── O espelho no banco (a leitura, com o Omie e o banco de mentira) ─────────

const AGORA = new Date("2026-12-08T13:00:00.000Z"); // 10:00 em São Paulo

function responderOmie(opcoes: { estruturasSemItens?: boolean; concluidasVazias?: boolean } = {}) {
  omie.mockImplementation(async (_cred, servico, metodo, parametros) => {
    const p = parametros as Record<string, unknown>;
    if (servico === "produtos/op" && metodo === "ListarOrdemProducao") {
      if (p.cConcluida === "N") {
        return { pagina: 1, total_de_paginas: 1, registros: 2, total_de_registros: 2, cadastros: [cadastroDaOrdem(), cadastroDaOrdem({ identificacao: { nCodOP: 8100000002, cNumOP: "2026/00027", nQtde: 50 }, infAdicionais: { cEtapa: "10" } })] };
      }
      if (opcoes.concluidasVazias) throw new ErroDoOmie("Não existem registros para a página [1]!", "SOAP-ENV:Client-5113", 500);
      return {
        pagina: 1,
        total_de_paginas: 1,
        cadastros: [
          cadastroDaOrdem({ identificacao: { nCodOP: 8100000003, cNumOP: "2026/00020" }, infAdicionais: { cEtapa: "60" }, outrasInf: { cConcluida: "S", dConclusao: "05/12/2026" } }),
          // A mesma ordem das abertas (a conclusão planejada cai na janela): vale uma.
          cadastroDaOrdem(),
        ],
      };
    }
    if (servico === "geral/malha" && metodo === "ListarEstruturas") {
      return { nPagina: 1, nTotPaginas: 1, produtosEncontrados: [estruturaDoOmie(opcoes.estruturasSemItens ? { itens: [] } : {})] };
    }
    if (servico === "geral/malha" && metodo === "ConsultarEstrutura") {
      return estruturaDoOmie();
    }
    throw new Error(`chamada inesperada: ${servico} ${metodo}`);
  });
}

describe("espelho da produção", () => {
  beforeEach(() => {
    banco.leituras.clear();
    banco.ordens = [];
    banco.itens = [];
    banco.produtosDoEstoque = [];
    banco.posicoes = [];
    banco.leiturasDoEstoque = [];
    omie.mockReset();
    esquecerLeiturasDaProducao();
  });

  it("lê as abertas e as concluídas de 90 dias, sem repetir, e as estruturas, e grava", async () => {
    responderOmie();
    const r = await lerProducaoDoOmie("t1", "e1", "botao", { agora: AGORA });
    expect(r).toEqual({ ok: true, ordens: 3, estruturas: 1 });
    expect(banco.ordens.map((o) => o.number).sort()).toEqual(["2026/00020", "2026/00026", "2026/00027"]);
    expect(banco.itens).toHaveLength(2);
    expect(banco.leituras.get("e1")).toMatchObject({ status: "ok", orderCount: 3, structureCount: 1, truncated: false, error: null, lastSuccessAt: AGORA });

    const chamadas = omie.mock.calls.map((c) => [c[1], c[2], c[3]]);
    expect(chamadas[0]).toEqual(["produtos/op", "ListarOrdemProducao", expect.objectContaining({ pagina: 1, registros_por_pagina: 100, cConcluida: "N" })]);
    expect(chamadas[1]).toEqual(["produtos/op", "ListarOrdemProducao", expect.objectContaining({ dDtConclusaoDe: "10/09/2026", dDtConclusaoAte: "08/12/2026" })]);
    expect(chamadas[2]).toEqual(["geral/malha", "ListarEstruturas", { nPagina: 1, nRegPorPagina: 50 }]);
    // Só leitura: nenhum método de gravação.
    expect(omie.mock.calls.every((c) => /^(Listar|Consultar)/.test(String(c[2])))).toBe(true);
  });

  it("lista sem registros não é erro; estrutura sem itens vai pelo ConsultarEstrutura", async () => {
    responderOmie({ concluidasVazias: true, estruturasSemItens: true });
    const r = await lerProducaoDoOmie("t1", "e1", "tela", { agora: AGORA });
    expect(r).toEqual({ ok: true, ordens: 2, estruturas: 1 });
    expect(omie.mock.calls.some((c) => c[2] === "ConsultarEstrutura" && (c[3] as { idProduto: number }).idProduto === 7100000010)).toBe(true);
    expect(banco.itens).toHaveLength(2);
  });

  it("erro do Omie: a leitura fica em erro e as ordens anteriores ficam", async () => {
    banco.ordens = [{ tenantId: "t1", companyId: "e1", omieOrderId: "1", number: "antiga" }];
    omie.mockRejectedValue(new ErroDoOmie("A chave de acesso está inválida", "SOAP-ENV:Client-5113", 500));
    const r = await lerProducaoDoOmie("t1", "e1", "tela", { agora: AGORA });
    expect(r.ok).toBe(false);
    expect(banco.leituras.get("e1")).toMatchObject({ status: "erro" });
    expect(String(banco.leituras.get("e1")?.error)).toContain("Não deu para ler a produção no Omie");
    expect(banco.ordens).toHaveLength(1);
  });

  it("sem conta do Omie, não chama nada", async () => {
    const r = await pedirLeituraDaProducao("t1", "sem-conta", "tela", { agora: AGORA });
    expect(r).toMatchObject({ ok: false, semConta: true });
    expect(omie).not.toHaveBeenCalled();
  });

  it("o botão espera o minuto do Omie depois da última", async () => {
    banco.leituras.set("e1", { tenantId: "t1", companyId: "e1", status: "ok", trigger: "madrugada", finishedAt: new Date(AGORA.getTime() - 20_000) });
    const r = await pedirLeituraDaProducao("t1", "e1", "botao", { agora: AGORA });
    expect(r).toMatchObject({ ok: false });
    expect(r.ok ? "" : r.erro).toContain("Tente de novo às 10:00");
    expect(omie).not.toHaveBeenCalled();
  });

  it("a linha da leitura de outro tenant não serve", async () => {
    banco.leituras.set("e1", { tenantId: "outro", companyId: "e1", status: "ok", trigger: "tela", finishedAt: null });
    const r = await pedirLeituraDaProducao("t1", "e1", "tela", { agora: AGORA });
    expect(r).toEqual({ ok: false, erro: "Empresa não encontrada." });
  });

  it("de madrugada só entre 2h e 6h", async () => {
    expect(await lerProducoesDaMadrugada(AGORA)).toEqual({ foraDoHorario: true });
    responderOmie();
    banco.leituras.set("e1", { tenantId: "t1", companyId: "e1", status: "ok", trigger: "tela", finishedAt: new Date("2026-12-07T12:00:00.000Z") });
    const r = await lerProducoesDaMadrugada(new Date("2026-12-08T06:30:00.000Z")); // 03:30
    expect(r).toEqual({ foraDoHorario: false, lidas: [{ companyId: "e1", ok: true }] });
  });

  it("o espelho para a tela junta as estruturas, os nomes e o saldo do estoque já lido", async () => {
    responderOmie();
    await lerProducaoDoOmie("t1", "e1", "botao", { agora: AGORA });
    banco.produtosDoEstoque = [{ tenantId: "t1", companyId: "e1", omieProductId: "7100000099", code: "X-1", description: "Do cadastro", unit: "CX" }];
    banco.posicoes = [
      { tenantId: "t1", companyId: "e1", omieProductId: "7100000020", code: "MP-010", description: "Tábua de pinus", balance: { toString: () => "30" } },
      { tenantId: "t1", companyId: "e1", omieProductId: "7100000020", code: "MP-010", description: "Tábua de pinus", balance: { toString: () => "12.5" } },
      { tenantId: "t1", companyId: "e1", omieProductId: "7100000021", code: "MP-011", description: "Parafuso", balance: null },
    ];
    banco.leiturasDoEstoque = [{ tenantId: "t1", companyId: "e1", lastSuccessAt: AGORA }];

    const e = await espelhoDaProducao("t1", "e1", AGORA);
    expect(e.leitura).toMatchObject({ lendo: false, erro: null, gatilho: "botao" });
    expect(e.ordens).toHaveLength(3);
    expect(e.estruturas).toHaveLength(1);
    expect(e.estruturas[0].itens.map((i) => i.componenteId)).toEqual(["7100000020", "7100000021"]);
    expect(e.nomes.get("7100000010")?.descricao).toBe("Banqueta de madeira");
    expect(e.nomes.get("7100000099")).toEqual({ codigo: "X-1", descricao: "Do cadastro", unidade: "CX" });
    expect(e.saldos.get("7100000020")).toBe(42.5);
    expect(e.saldos.get("7100000021")).toBeNull();
    expect(e.estoqueLidoEm).toEqual(AGORA);

    // A conta da tela, de ponta a ponta: 100 + 50 em aberto × 2 × 1,1 = 330 tábuas contra 42,5.
    const materias = faltaComprar(e.ordens, e.estruturas, e.saldos);
    expect(materias.find((m) => m.componenteId === "7100000020")).toMatchObject({ precisa: 330, falta: 287.5 });
  });

  it("outro tenant não vê o espelho", async () => {
    responderOmie();
    await lerProducaoDoOmie("t1", "e1", "botao", { agora: AGORA });
    const e = await espelhoDaProducao("t2", "e1", AGORA);
    expect(e.leitura).toBeNull();
    expect(e.ordens).toEqual([]);
  });

  it("o 'sem registros' do Omie", () => {
    expect(semRegistros(new ErroDoOmie("Não existem registros para a página [1]!", "SOAP-ENV:Client-5113", 500))).toBe(true);
    expect(semRegistros(new ErroDoOmie("Nenhuma ordem de produção encontrada", "SOAP-ENV:Client-5113", 500))).toBe(true);
    expect(semRegistros(new ErroDoOmie("A chave de acesso está inválida", "SOAP-ENV:Client-5113", 500))).toBe(false);
    expect(semRegistros(new Error("Não existem registros para a página [1]!"))).toBe(false);
  });
});
