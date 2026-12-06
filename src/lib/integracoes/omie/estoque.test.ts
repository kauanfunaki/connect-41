import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { abaixoDoMinimo, dataParaOOmie, filtrarEstoque, lerItemDoEstoque, lerPaginaDoEstoque, paginar, type ItemDoEstoque } from "./estoque";
import { esquecerEstoquesGuardados, posicaoDoEstoque, posicaoGuardadaDaEmpresa, PRAZO_DA_LEITURA_MS } from "./estoqueServidor";
import { chamarOmieNaFila } from "./fila";

// A leitura do estoque (`estoqueServidor.ts`) com a conta e o Omie de mentira:
// nenhuma chamada sai daqui, e o banco não é tocado.
vi.mock("./emissaoServidor", () => ({
  contaDaEmpresa: vi.fn(async (_tenantId: string, companyId: string) => ({
    ok: true,
    conta: { cred: { appKey: "chave-de-teste", appSecret: "segredo-de-teste" }, empresa: { id: companyId, nome: "Empresa de teste", razaoSocial: "Empresa de teste", cnpj: null, documento: null } },
  })),
}));
vi.mock("./fila", () => ({ chamarOmieNaFila: vi.fn(), idDaConta: () => "conta-de-teste" }));
const omie = vi.mocked(chamarOmieNaFila);

// Respostas fictícias, no formato da documentação pública do ListarPosEstoque.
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

describe("posição de estoque do Omie", () => {
  it("lê o item com os números da documentação", () => {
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
    });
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

// Uma leitura por vez e o prazo (06/12/2026, BUG-1146).
describe("leitura do estoque no Omie", () => {
  // Com o relógio de mentira, o vi.waitFor andaria o relógio; aqui só as promessas andam.
  const esvaziarMicrotarefas = async () => {
    for (let i = 0; i < 20; i++) await Promise.resolve();
  };
  const umaPagina = { nPagina: 1, nTotPaginas: 1, nRegistros: 1, nTotRegistros: 1, dDataPosicao: "06/12/2026", produtos: [produto()] };

  beforeEach(() => {
    esquecerEstoquesGuardados();
    omie.mockReset();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("duas aberturas ao mesmo tempo e o 'Ler de novo' no meio fazem uma leitura só no Omie", async () => {
    let responder: (corpo: unknown) => void = () => undefined;
    omie.mockImplementation(() => new Promise((resolve) => (responder = resolve)));

    const primeira = posicaoDoEstoque("tenant-1", "empresa-1");
    const segunda = posicaoDoEstoque("tenant-1", "empresa-1");
    const deNovo = posicaoDoEstoque("tenant-1", "empresa-1", { deNovo: true });
    await vi.waitFor(() => expect(omie).toHaveBeenCalledTimes(1));
    responder(umaPagina);

    const [a, b, c] = await Promise.all([primeira, segunda, deNovo]);
    expect(omie).toHaveBeenCalledTimes(1);
    for (const r of [a, b, c]) expect(r).toMatchObject({ ok: true, lidaAgora: true });
    if (!a.ok || !b.ok) throw new Error("leitura falhou");
    expect(b.posicao).toBe(a.posicao);
    expect(a.posicao.itens.map((i) => i.codigo)).toEqual(["PRD-001"]);

    // Terminada, a próxima abertura usa a guardada, sem chamar o Omie.
    expect(await posicaoDoEstoque("tenant-1", "empresa-1")).toMatchObject({ ok: true, lidaAgora: false });
    expect(omie).toHaveBeenCalledTimes(1);
  });

  it("empresas diferentes não esperam uma pela outra", async () => {
    omie.mockResolvedValue(umaPagina);
    await Promise.all([posicaoDoEstoque("tenant-1", "empresa-1"), posicaoDoEstoque("tenant-1", "empresa-2")]);
    expect(omie).toHaveBeenCalledTimes(2);
  });

  it("a leitura que falha não fica presa: a próxima tenta de novo", async () => {
    omie.mockRejectedValueOnce(new Error("rede fora")).mockResolvedValueOnce(umaPagina);
    expect(await posicaoDoEstoque("tenant-1", "empresa-1")).toMatchObject({ ok: false, erro: "Não deu para ler o estoque no Omie: rede fora" });
    expect(await posicaoDoEstoque("tenant-1", "empresa-1")).toMatchObject({ ok: true, lidaAgora: true });
    expect(omie).toHaveBeenCalledTimes(2);
  });

  it("passou do prazo, a tela recebe o aviso; quem chega depois não pede de novo a página que ainda está no Omie", async () => {
    vi.useFakeTimers();
    omie.mockImplementation(() => new Promise(() => undefined));

    const leitura = posicaoDoEstoque("tenant-1", "empresa-1");
    await esvaziarMicrotarefas();
    expect(omie).toHaveBeenCalledTimes(1);
    expect(omie.mock.calls[0][4]).toEqual({ timeoutMs: 30_000 });
    await vi.advanceTimersByTimeAsync(PRAZO_DA_LEITURA_MS);

    const r = await leitura;
    expect(r.ok).toBe(false);
    if (r.ok) throw new Error("não devia ler");
    expect(r.erro).toContain(`${PRAZO_DA_LEITURA_MS / 1000} segundos`);

    expect(await posicaoDoEstoque("tenant-1", "empresa-1")).toMatchObject({ ok: false });
    expect(omie).toHaveBeenCalledTimes(1);
  });

  it("a página seguinte só pede o que resta do prazo", async () => {
    vi.useFakeTimers();
    omie.mockImplementationOnce(async () => {
      await new Promise((resolve) => setTimeout(resolve, 70_000));
      return { ...umaPagina, nTotPaginas: 2 };
    });
    omie.mockImplementationOnce(() => new Promise(() => undefined));

    const leitura = posicaoDoEstoque("tenant-1", "empresa-1");
    await vi.advanceTimersByTimeAsync(70_000);
    await esvaziarMicrotarefas();
    expect(omie).toHaveBeenCalledTimes(2);
    expect(omie.mock.calls[1][4]).toEqual({ timeoutMs: PRAZO_DA_LEITURA_MS - 70_000 });
    await vi.advanceTimersByTimeAsync(PRAZO_DA_LEITURA_MS - 70_000);
    expect(await leitura).toMatchObject({ ok: false });
  });

  it("a guardada da empresa, para mostrar enquanto lê, sabe quando venceu", async () => {
    omie.mockResolvedValue(umaPagina);
    const agora = new Date("2026-12-06T13:00:00.000Z");
    expect(posicaoGuardadaDaEmpresa("empresa-1", agora)).toBeNull();
    await posicaoDoEstoque("tenant-1", "empresa-1", { agora });
    expect(posicaoGuardadaDaEmpresa("empresa-1", new Date(agora.getTime() + 60_000))).toMatchObject({ vencida: false });
    expect(posicaoGuardadaDaEmpresa("empresa-1", new Date(agora.getTime() + 10 * 60_000))).toMatchObject({ vencida: true });
    expect(posicaoGuardadaDaEmpresa("outra-empresa", agora)).toBeNull();
  });
});
