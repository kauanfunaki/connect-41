import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  avisoDeContaEmDobro,
  buscarNotas,
  contagemDasNotas,
  diasAntes,
  filtroDaLeitura,
  inicioDaJanela,
  lerPaginaDeRecebimentos,
  lerRecebimentoDoOmie,
  lerRecorteDasNotas,
  notasNaTela,
  precisaDeLeituraCompleta,
  recortarNotas,
  resumoDasNotas,
  situacaoDaNota,
  type ContextoDasNotas,
  type Recebimento,
} from "./recebimentos";
import { comprasDoRelatorio, espelhoDasNotas, esquecerLeiturasDasNotas, lerNotasDaMadrugada, lerNotasDoOmie, pedirLeituraDasNotas } from "./recebimentosServidor";
import { ErroDoOmie } from "./cliente";
import { chamarOmieNaFila } from "./fila";

// As notas de entrada do Omie (08/12/2026, módulo 5 do plano do BPO). As
// respostas são as do Omie simulado (scripts/omie-simulado, dados inventados),
// no formato da documentação pública de produtos/recebimentonfe: nenhuma conta
// do Omie e nenhum banco são tocados — a conta, a fila e o Prisma são de mentira.

vi.mock("./emissaoServidor", () => ({
  contaDaEmpresa: vi.fn(async (_tenantId: string, companyId: string) =>
    companyId === "sem-conta"
      ? { ok: false, erro: "Esta empresa não tem conta do Omie cadastrada." }
      : { ok: true, conta: { cred: { appKey: "chave-de-teste", appSecret: "segredo-de-teste" }, empresa: { id: companyId, nome: "Empresa de teste" } } }
  ),
}));
vi.mock("./fila", () => ({ chamarOmieNaFila: vi.fn(), idDaConta: () => "conta-de-teste", pausaPedidaPeloOmie: () => null }));
vi.mock("./viradaServidor", () => ({ empresaLidaDoOmie: vi.fn(async () => banco.lidaDoOmie) }));
const omie = vi.mocked(chamarOmieNaFila);

type Linha = Record<string, unknown>;
const banco = vi.hoisted(() => ({
  lidaDoOmie: true,
  leituras: new Map<string, Linha>(),
  notas: [] as Linha[],
  itens: [] as Linha[],
  pedidos: [] as Linha[],
  categorias: [] as Linha[],
  documentos: [] as Linha[],
}));

/** O `where` simples do Prisma: igualdade, `in`, `not`, `gte`/`lte` e o filtro pela nota do item. */
function bate(l: Linha, where: Linha): boolean {
  return Object.entries(where).every(([k, v]) => {
    if (k === "receipt") {
      const nota = banco.notas.find((n) => n.id === l.receiptId);
      return !!nota && bate(nota, v as Linha);
    }
    if (v && typeof v === "object" && !(v instanceof Date)) {
      const o = v as { in?: unknown[]; not?: unknown; gte?: Date; lte?: Date };
      if (o.in) return o.in.includes(l[k]);
      if ("not" in o) return l[k] !== o.not;
      const d = l[k] as Date | null;
      if (!d) return false;
      if (o.gte && d < o.gte) return false;
      if (o.lte && d > o.lte) return false;
      return true;
    }
    return l[k] === v;
  });
}

vi.mock("@/lib/prisma", () => {
  const tabela = (lista: () => Linha[], trocar: (l: Linha[]) => void, comId = false) => ({
    deleteMany: vi.fn(async ({ where }: { where: Linha }) => {
      const antes = lista().length;
      trocar(lista().filter((l) => !bate(l, where)));
      return { count: antes - lista().length };
    }),
    createMany: vi.fn(async ({ data }: { data: Linha[] }) => {
      trocar([...lista(), ...data.map((d, n) => (comId && !d.id ? { id: `id-${lista().length + n}`, ...d } : d))]);
      return { count: data.length };
    }),
    count: vi.fn(async ({ where }: { where: Linha }) => lista().filter((l) => bate(l, where)).length),
  });
  const notas = {
    ...tabela(
      () => banco.notas,
      (l) => (banco.notas = l)
    ),
    findMany: vi.fn(async ({ where }: { where: Linha }) =>
      banco.notas.filter((l) => bate(l, where)).map((n) => ({ ...n, items: banco.itens.filter((i) => i.receiptId === n.id).sort((a, b) => Number(a.sequence) - Number(b.sequence)) }))
    ),
  };
  const leitura = {
    findUnique: vi.fn(async ({ where }: { where: { companyId: string } }) => banco.leituras.get(where.companyId) ?? null),
    findFirst: vi.fn(async ({ where }: { where: { companyId: string; tenantId: string } }) => {
      const l = banco.leituras.get(where.companyId);
      return l && l.tenantId === where.tenantId ? l : null;
    }),
    upsert: vi.fn(async ({ where, create, update }: { where: { companyId: string }; create: Linha; update: Linha }) => {
      const atual = banco.leituras.get(where.companyId);
      const nova = atual ? { ...atual, ...update } : { truncated: false, receiptCount: 0, itemCount: 0, lastSuccessAt: null, lastFullAt: null, finishedAt: null, error: null, ...create };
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
    omieGoodsReceiptRead: leitura,
    omieGoodsReceipt: notas,
    omieGoodsReceiptItem: tabela(
      () => banco.itens,
      (l) => (banco.itens = l)
    ),
    purchaseOrder: { findMany: vi.fn(async ({ where }: { where: Linha }) => banco.pedidos.filter((l) => bate(l, where))) },
    financeCategory: { findMany: vi.fn(async ({ where }: { where: Linha }) => banco.categorias.filter((l) => bate(l, where))) },
    fiscalDocument: {
      findMany: vi.fn(async ({ where }: { where: Linha }) => banco.documentos.filter((l) => bate(l, where)).map((d) => ({ id: d.id, accessKey: d.accessKey, _count: { financeEntries: d.contas } }))),
    },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma)),
  };
  return { getPrisma: () => prisma };
});

const SIMULADO = JSON.parse(readFileSync(path.join(process.cwd(), "scripts/omie-simulado/produtos/recebimentonfe/ListarRecebimentos.json"), "utf8")) as { recebimentos: Linha[] };
const AGORA = new Date("2026-12-08T13:00:00.000Z"); // 10:00 em Brasília
const HOJE = "2026-12-08";

// ─── A tradução das respostas ────────────────────────────────────────────────

describe("recebimentos de NF-e do Omie", () => {
  it("lê a listagem com os detalhes: cabeçalho, itens, parcelas e a situação", () => {
    const { recebimentos, totalDePaginas } = lerPaginaDeRecebimentos(SIMULADO);
    expect(totalDePaginas).toBe(1);
    expect(recebimentos).toHaveLength(8);
    const r = recebimentos[0]!;
    expect(r).toMatchObject({
      id: "6100001",
      etapa: "40",
      situacao: "a-conferir",
      fornecedorId: "7700001",
      fornecedor: "Aços Exemplo Ltda (simulado)",
      documento: "99999999000100",
      numero: "4101",
      serie: "1",
      modelo: "55",
      emissao: "2026-12-05",
      valor: 3870.5,
      categoria: "2.04.01",
      incluidaEm: "2026-12-06",
      recebidaEm: null,
      itensVieram: true,
    });
    expect(r.chave).toHaveLength(44);
    expect(r.parcelas).toEqual([
      { vencimento: "2027-01-05", centavos: 193525 },
      { vencimento: "2027-02-05", centavos: 193525 },
    ]);
    expect(r.itens[0]).toMatchObject({ id: "1", sequencia: 1, produtoId: null, codigo: "CH-3MM", cfop: "5102", cfopDeEntrada: null, quantidade: 12, precoUnitario: 245.5, valor: 2946, categoria: "2.04.01", pedidoId: "8801", pedidoNumero: "PC-0315", ignorado: false });
    expect(r.itens[1]).toMatchObject({ produtoId: "9200101", cfopDeEntrada: "1102" });
    expect(recebimentos.map((x) => x.situacao)).toEqual(["a-conferir", "a-conferir", "concluido", "concluido", "concluido", "cancelado", "concluido", "devolvido"]);
    expect(recebimentos[6]!.itens[1]!.ignorado).toBe(true);
  });

  it("registro sem id sai; campo que falta vira nulo; sem itensRecebimento é marcado", () => {
    expect(lerRecebimentoDoOmie({ cabec: { nIdReceb: 0 } })).toBeNull();
    const r = lerRecebimentoDoOmie({ cabec: { nIdReceb: "55", cChaveNfe: "123" } })!;
    expect(r).toMatchObject({ id: "55", numero: "55", fornecedor: "Fornecedor sem nome", chave: null, emissao: null, valor: null, situacao: "a-conferir", itensVieram: false, itens: [] });
    // O objeto sozinho no lugar da lista, e o valor com vírgula.
    const um = lerRecebimentoDoOmie({ cabec: { nIdReceb: 1 }, itensRecebimento: { itensCabec: { nSequencia: 3, vTotalItem: "1.234,56" } } })!;
    expect(um.itens).toEqual([expect.objectContaining({ id: "seq-3", sequencia: 3, valor: 1234.56, descricao: "Item 3" })]);
  });

  it("a situação pelas bandeiras do infoCadastro", () => {
    expect(situacaoDaNota({ infoCadastro: { cRecebido: "S" } })).toBe("concluido");
    expect(situacaoDaNota({ infoCadastro: { cCancelada: "S", cRecebido: "S" } })).toBe("cancelado");
    expect(situacaoDaNota({ infoCadastro: { cDenegado: "S" } })).toBe("cancelado");
    expect(situacaoDaNota({ infoCadastro: { cDevolvido: "S" } })).toBe("devolvido");
    expect(situacaoDaNota({ infoCadastro: { cRecebido: "N" } })).toBe("a-conferir");
    // Sem infoCadastro (não deveria, com os detalhes): conta como a conferir.
    expect(situacaoDaNota({})).toBe("a-conferir");
  });

  it("a janela e o filtro da leitura", () => {
    expect(inicioDaJanela(HOJE)).toBe("2024-01-01");
    expect(filtroDaLeitura({ completa: true, hojeKey: HOJE })).toEqual({ dtEmissaoDe: "01/01/2024", dtEmissaoAte: "08/12/2026" });
    expect(filtroDaLeitura({ completa: false, hojeKey: HOJE, desdeKey: "2026-12-06" })).toEqual({ dtAltDe: "06/12/2026", dtAltAte: "08/12/2026" });
    expect(precisaDeLeituraCompleta(null, AGORA)).toBe(true);
    expect(precisaDeLeituraCompleta(new Date(AGORA.getTime() - 6 * 86_400_000), AGORA)).toBe(false);
    expect(precisaDeLeituraCompleta(new Date(AGORA.getTime() - 7 * 86_400_000), AGORA)).toBe(true);
    expect(diasAntes("2026-03-01", 1)).toBe("2026-02-28");
  });
});

// ─── A conta em dobro ────────────────────────────────────────────────────────

describe("aviso de conta em dobro (a trava do #838)", () => {
  const lancada = { documentoId: "d1", contasDoConnect: 1 };
  it("a conferir com conta lançada no Connect: perigo, para estornar antes de concluir", () => {
    const a = avisoDeContaEmDobro("a-conferir", lancada, true);
    expect(a?.tom).toBe("perigo");
    expect(a?.texto).toContain("sairia em dobro");
  });
  it("concluída: atenção, para conferir em Contas a pagar", () => {
    expect(avisoDeContaEmDobro("concluido", lancada, true)?.tom).toBe("atencao");
  });
  it("sem aviso: sem conta do Connect, sem a nota no acervo, empresa que virou, cancelada", () => {
    expect(avisoDeContaEmDobro("a-conferir", { documentoId: "d1", contasDoConnect: 0 }, true)).toBeNull();
    expect(avisoDeContaEmDobro("a-conferir", null, true)).toBeNull();
    expect(avisoDeContaEmDobro("a-conferir", lancada, false)).toBeNull();
    expect(avisoDeContaEmDobro("cancelado", lancada, true)).toBeNull();
  });
});

// ─── A tela ──────────────────────────────────────────────────────────────────

describe("a tela: fila, recortes e resumo", () => {
  const recebimentos = lerPaginaDeRecebimentos(SIMULADO).recebimentos;
  const ctx: ContextoDasNotas = {
    hojeKey: HOJE,
    acervo: new Map([["35261299999999000100550010000041011000000000", { documentoId: "doc-1", contasDoConnect: 1 }]]),
    empresaLidaDoOmie: true,
    pedidosEmAberto: new Map([["8801", "PC-0315"]]),
  };
  const notas = notasNaTela(recebimentos, ctx);

  it("a fila a conferir primeiro, da mais antiga; depois as outras, da mais nova", () => {
    const ordem = notas.map((n) => `${n.situacao}:${n.numero}`);
    expect(ordem.slice(0, 2)).toEqual(["a-conferir:4102", "a-conferir:4101"]);
    expect(ordem.slice(2, 6)).toEqual(["concluido:4103", "concluido:4104", "concluido:4107", "concluido:4105"]);
    expect(ordem.slice(6)).toEqual(["devolvido:4108", "cancelado:4106"]);
  });

  it("o que a nota diz na tela: parada, sem produto, pedido e o aviso", () => {
    const n4101 = notas.find((n) => n.numero === "4101")!;
    expect(n4101).toMatchObject({ dias: 3, parada: false, semProduto: 1 });
    expect(n4101.pedidos).toEqual([{ id: "8801", numero: "PC-0315", emAberto: true }]);
    expect(n4101.aviso?.tom).toBe("perigo");
    const n4102 = notas.find((n) => n.numero === "4102")!;
    expect(n4102).toMatchObject({ dias: 18, parada: true, semProduto: 0, aviso: null, pedidos: [] });
    // O item ignorado não conta como "sem produto".
    expect(notas.find((n) => n.numero === "4107")!.semProduto).toBe(0);
  });

  it("o recorte pela situação (padrão: a conferir), etapa e alerta", () => {
    expect(lerRecorteDasNotas({})).toEqual({ situacao: "a-conferir", etapa: null, alerta: null });
    expect(lerRecorteDasNotas({ situacao: "todas", etapa: "40", alerta: "dobro" })).toEqual({ situacao: "todas", etapa: "40", alerta: "dobro" });
    expect(lerRecorteDasNotas({ situacao: "x", etapa: "4'0", alerta: "y" })).toEqual({ situacao: "a-conferir", etapa: null, alerta: null });
    expect(recortarNotas(notas, lerRecorteDasNotas({})).map((n) => n.numero)).toEqual(["4102", "4101"]);
    expect(recortarNotas(notas, lerRecorteDasNotas({ etapa: "50" })).map((n) => n.numero)).toEqual(["4102"]);
    expect(recortarNotas(notas, lerRecorteDasNotas({ situacao: "concluido" }))).toHaveLength(4);
    expect(recortarNotas(notas, lerRecorteDasNotas({ situacao: "todas", alerta: "dobro" })).map((n) => n.numero)).toEqual(["4101"]);
    expect(recortarNotas(notas, lerRecorteDasNotas({ alerta: "parada" })).map((n) => n.numero)).toEqual(["4102"]);
    expect(recortarNotas(notas, lerRecorteDasNotas({ alerta: "sem-produto" })).map((n) => n.numero)).toEqual(["4101"]);
  });

  it("a busca: número, fornecedor, produto, pedido e CNPJ", () => {
    expect(buscarNotas(notas, "4105").map((n) => n.numero)).toEqual(["4105"]);
    expect(buscarNotas(notas, "tintas modelo").map((n) => n.numero).sort()).toEqual(["4102", "4104"]);
    expect(buscarNotas(notas, "thinner").map((n) => n.numero)).toEqual(["4104"]);
    expect(buscarNotas(notas, "pc-0315").map((n) => n.numero)).toEqual(["4101"]);
    expect(buscarNotas(notas, "99.999.999/0003").map((n) => n.numero).sort()).toEqual(["4105", "4106", "4108"]);
    expect(buscarNotas(notas, "  ")).toHaveLength(8);
  });

  it("o resumo: a fila por etapa, as concluídas de 30 dias e os alertas", () => {
    const r = resumoDasNotas(notas, HOJE);
    expect(r.aConferir).toEqual({ n: 2, centavos: 387050 + 128000 });
    expect(r.porEtapa).toEqual([
      { etapa: "40", n: 1, centavos: 387050 },
      { etapa: "50", n: 1, centavos: 128000 },
    ]);
    // Só a 4103 foi recebida nos últimos 30 dias (12/11).
    expect(r.concluidas).toEqual({ n: 1, centavos: 541000 });
    expect(r.alertas).toEqual({ dobro: 1, "sem-produto": 1, parada: 1 });
  });

  it("as contagens do painel: por situação e as etapas da situação escolhida", () => {
    const c = contagemDasNotas(notas, "a-conferir");
    expect(c.porSituacao).toEqual({ "a-conferir": 2, concluido: 4, devolvido: 1, cancelado: 1 });
    expect(c.todas).toBe(8);
    expect(c.etapas).toEqual([
      ["40", 1],
      ["50", 1],
    ]);
    expect(contagemDasNotas(notas, "todas").etapas.map(([e]) => e)).toEqual(["40", "50", "60", "80"]);
  });
});

// ─── O espelho no banco ──────────────────────────────────────────────────────

describe("espelho das notas de entrada", () => {
  beforeEach(() => {
    banco.lidaDoOmie = true;
    banco.leituras.clear();
    banco.notas = [];
    banco.itens = [];
    banco.pedidos = [];
    banco.categorias = [];
    banco.documentos = [];
    omie.mockReset();
    esquecerLeiturasDasNotas();
  });

  const responder = (corpo: unknown = SIMULADO) =>
    omie.mockImplementation(async (_cred, _modulo, call) => {
      if (call === "ListarRecebimentos") return corpo;
      throw new ErroDoOmie(`método inesperado ${call}`, null, 500);
    });

  it("a primeira leitura é completa: a janela inteira, com os detalhes, e grava notas e itens", async () => {
    responder();
    const r = await lerNotasDoOmie("t1", "e1", "tela", { agora: AGORA });
    expect(r).toEqual({ ok: true, notas: 8, itens: 13, completa: true });
    expect(banco.notas).toHaveLength(8);
    expect(banco.itens.every((i) => banco.notas.some((n) => n.id === i.receiptId))).toBe(true);
    expect(banco.leituras.get("e1")).toMatchObject({ status: "ok", receiptCount: 8, itemCount: 13, truncated: false, error: null, lastSuccessAt: AGORA, lastFullAt: AGORA });
    expect(omie.mock.calls[0]!.slice(1, 4)).toEqual([
      "produtos/recebimentonfe",
      "ListarRecebimentos",
      { nPagina: 1, nRegistrosPorPagina: 50, cExibirDetalhes: "S", dtEmissaoDe: "01/01/2024", dtEmissaoAte: "08/12/2026" },
    ]);
    // Só leitura: nenhum método de gravação.
    expect(omie.mock.calls.every((c) => /^(Listar|Consultar)/.test(String(c[2])))).toBe(true);
  });

  it("depois, só o que mudou: troca as notas que vieram e mantém as outras", async () => {
    responder();
    await lerNotasDoOmie("t1", "e1", "tela", { agora: AGORA });
    const depois = new Date(AGORA.getTime() + 86_400_000);
    const mudada = { ...SIMULADO.recebimentos[0], infoCadastro: { cRecebido: "S", dRec: "09/12/2026" } };
    responder({ nPagina: 1, nTotalPaginas: 1, recebimentos: [mudada] });
    const r = await lerNotasDoOmie("t1", "e1", "madrugada", { agora: depois });
    expect(r).toMatchObject({ ok: true, notas: 8, itens: 13, completa: false });
    expect(omie.mock.calls.at(-1)![3]).toMatchObject({ dtAltDe: "07/12/2026", dtAltAte: "09/12/2026" });
    expect(banco.notas.filter((n) => n.omieReceiptId === "6100001")).toEqual([expect.objectContaining({ status: "concluido" })]);
    expect(banco.leituras.get("e1")).toMatchObject({ lastSuccessAt: depois, lastFullAt: AGORA });
  });

  it("nota sem itens na lista: o ConsultarRecebimento dela; se falhar, fica marcada", async () => {
    const semItens = { cabec: { nIdReceb: 9, cNumeroNFe: "9" }, infoCadastro: { cRecebido: "N" } };
    const outra = { cabec: { nIdReceb: 10, cNumeroNFe: "10" }, infoCadastro: { cRecebido: "N" } };
    omie.mockImplementation(async (_c, _m, call, param) => {
      if (call === "ListarRecebimentos") return { nTotalPaginas: 1, recebimentos: [semItens, outra] };
      if (call === "ConsultarRecebimento" && (param as { nIdReceb: number }).nIdReceb === 9) return { ...semItens, itensRecebimento: [{ itensCabec: { nIdItem: 1, nSequencia: 1, cDescricaoProduto: "Parafuso", vTotalItem: 10 } }] };
      throw new ErroDoOmie("falhou", null, 500);
    });
    const r = await lerNotasDoOmie("t1", "e1", "tela", { agora: AGORA });
    expect(r).toMatchObject({ ok: true, notas: 2, itens: 1 });
    expect(banco.notas.find((n) => n.omieReceiptId === "9")).toMatchObject({ itemsMissing: false });
    expect(banco.notas.find((n) => n.omieReceiptId === "10")).toMatchObject({ itemsMissing: true });
  });

  it("lista sem registros não é erro", async () => {
    omie.mockRejectedValue(new ErroDoOmie("Não existem registros para a página [1]!", "SOAP-ENV:Client-5113", 500));
    expect(await lerNotasDoOmie("t1", "e1", "tela", { agora: AGORA })).toEqual({ ok: true, notas: 0, itens: 0, completa: true });
  });

  it("erro do Omie: a leitura fica em erro e as notas anteriores ficam", async () => {
    banco.notas = [{ id: "x", tenantId: "t1", companyId: "e1", omieReceiptId: "1" }];
    omie.mockRejectedValue(new ErroDoOmie("A chave de acesso está inválida", "SOAP-ENV:Client-5113", 500));
    const r = await lerNotasDoOmie("t1", "e1", "tela", { agora: AGORA });
    expect(r.ok).toBe(false);
    expect(String(banco.leituras.get("e1")?.error)).toContain("Não deu para ler as notas de entrada no Omie");
    expect(banco.notas).toHaveLength(1);
  });

  it("sem conta do Omie não chama nada; o botão espera o minuto; outro tenant não serve", async () => {
    expect(await pedirLeituraDasNotas("t1", "sem-conta", "tela", { agora: AGORA })).toMatchObject({ ok: false, semConta: true });
    banco.leituras.set("e1", { tenantId: "t1", companyId: "e1", status: "ok", trigger: "madrugada", finishedAt: new Date(AGORA.getTime() - 20_000) });
    const r = await pedirLeituraDasNotas("t1", "e1", "botao", { agora: AGORA });
    expect(r.ok ? "" : r.erro).toContain("Tente de novo às 10:00");
    banco.leituras.set("e2", { tenantId: "outro", companyId: "e2", status: "ok", trigger: "tela", finishedAt: null });
    expect(await pedirLeituraDasNotas("t1", "e2", "tela", { agora: AGORA })).toEqual({ ok: false, erro: "Empresa não encontrada." });
    expect(omie).not.toHaveBeenCalled();
  });

  it("de madrugada só entre 2h e 6h", async () => {
    expect(await lerNotasDaMadrugada(AGORA)).toEqual({ foraDoHorario: true });
    responder();
    banco.leituras.set("e1", { tenantId: "t1", companyId: "e1", status: "ok", trigger: "tela", finishedAt: new Date("2026-12-07T12:00:00.000Z") });
    expect(await lerNotasDaMadrugada(new Date("2026-12-08T06:30:00.000Z"))).toEqual({ foraDoHorario: false, lidas: [{ companyId: "e1", ok: true }] });
  });

  it("o espelho para a tela: as notas de volta, o acervo, os pedidos e as categorias", async () => {
    responder();
    await lerNotasDoOmie("t1", "e1", "tela", { agora: AGORA });
    banco.pedidos = [{ tenantId: "t1", companyId: "e1", omieOrderId: "8801", number: "PC-0315" }];
    banco.categorias = [{ tenantId: "t1", companyId: "e1", omieCode: "2.04.01", name: "Compra de matéria-prima - aço" }];
    banco.documentos = [{ tenantId: "t1", companyId: "e1", id: "doc-1", accessKey: "35261299999999000100550010000041011000000000", contas: 1 }];

    const e = await espelhoDasNotas("t1", "e1", AGORA);
    expect(e.leitura).toMatchObject({ lendo: false, erro: null, gatilho: "tela" });
    expect(e.recebimentos).toHaveLength(8);
    const original = lerPaginaDeRecebimentos(SIMULADO).recebimentos.find((r) => r.id === "6100003")!;
    const doBanco = e.recebimentos.find((r) => r.id === "6100003")!;
    const { semItens, ...semMarca } = doBanco;
    expect(semItens).toBe(false);
    expect(semMarca as Recebimento).toEqual(original);
    expect(e.acervo.get("35261299999999000100550010000041011000000000")).toEqual({ documentoId: "doc-1", contasDoConnect: 1 });
    expect(e.pedidosEmAberto.get("8801")).toBe("PC-0315");
    expect(e.categorias.get("2.04.01")).toBe("Compra de matéria-prima - aço");

    // Empresa que virou: o acervo nem é consultado.
    banco.lidaDoOmie = false;
    expect((await espelhoDasNotas("t1", "e1", AGORA)).acervo.size).toBe(0);
    // Outro tenant não vê.
    expect((await espelhoDasNotas("t2", "e1", AGORA)).recebimentos).toEqual([]);
  });

  it("o relatório: só as concluídas do período, e quantas ainda a conferir", async () => {
    responder();
    await lerNotasDoOmie("t1", "e1", "tela", { agora: AGORA });
    const d = await comprasDoRelatorio("t1", "e1", "2026-01-01", "2026-12-31", AGORA);
    expect(d.concluidas.map((r) => r.numero).sort()).toEqual(["4103", "4104", "4107"]);
    expect(d.aConferir).toBe(2);
  });
});
