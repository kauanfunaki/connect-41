import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContext } from "@/lib/auth/context";
import { formatarReaisDeCentavos } from "@/lib/format";

// Contas a pagar e a receber gravando no Omie (08/12/2026, MEL-1150 fase 2,
// módulo 4), com o Omie de bolso do localhost (`simuladoDasContas.ts`) no lugar
// do Omie — nenhuma chamada sai daqui — e o banco do Connect numa memória.

const logAudit = vi.fn<(a: unknown) => Promise<void>>(async () => undefined);
vi.mock("@/lib/audit", () => ({ logAudit: (a: unknown) => logAudit(a) }));
vi.mock("@/lib/modules", () => ({ isModuleEnabled: async () => true, setoresDoModulo: async () => ["bpo"] }));
vi.mock("@/lib/empresas/focoServidor", () => ({ recusaDoFoco: async () => null }));
vi.mock("./emissaoServidor", () => ({
  contaDaEmpresa: async (_t: string, companyId: string) => ({ ok: true, conta: { cred: { appKey: `conta-${companyId}`, appSecret: "s" }, empresa: { id: companyId, nome: "Empresa de teste" } } }),
}));

const fluxo = await import("./contasNoOmieFluxo");
const { esquecerFilasEPausas } = await import("./fila");
const { novoEstadoDasContas, respostaDasContas, semearDasContas } = await import("./simuladoDasContas");
const { tituloDaConsulta } = await import("./contasNoOmie");
type Titulo = import("./contasNoOmieFluxo").TituloNoConnect;
type Baixa = import("./contasNoOmieFluxo").BaixaNoConnect;
type Dados = import("./contasNoOmieFluxo").DadosDasContasNoOmie;

// ─── O Omie de bolso ────────────────────────────────────────────────────────

const DOC_FORNECEDOR = "11222333000181";

function omie() {
  const estado = novoEstadoDasContas();
  semearDasContas(estado, {
    movimentos: [
      mov(555101, "P", 1200, "15/12/2026", 7001),
      mov(555103, "P", 3000, "20/12/2026", 7002),
      mov(555104, "P", 450, "22/12/2026", 0),
      mov(555105, "R", 5000, "18/12/2026", 0),
    ],
  });
  const chamadas: { modulo: string; call: string; param: Record<string, unknown> }[] = [];
  const recusar = new Map<string, string>();
  const f = (async (url: string, init: RequestInit) => {
    const modulo = url.replace(/^https?:\/\/[^/]+\/api\/v1\//, "").replace(/\/+$/, "");
    const { call, param } = JSON.parse(String(init.body)) as { call: string; param: Record<string, unknown>[] };
    chamadas.push({ modulo, call, param: param[0]! });
    const responder = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
    if (recusar.has(call)) return responder({ faultstring: recusar.get(call), faultcode: "SOAP-ENV:Client-8" }, 500);
    if (modulo === "geral/clientes") {
      return responder({ pagina: 1, total_de_paginas: 1, clientes_cadastro_resumido: [{ codigo_cliente: 9001, razao_social: "FORNECEDOR ALFA", cnpj_cpf: "11.222.333/0001-81" }] });
    }
    const r = respostaDasContas(estado, modulo, call, param[0]!);
    return responder(r.corpo, r.status);
  }) as unknown as typeof fetch;
  const escritas = () => chamadas.filter((c) => /^(Incluir|Alterar|Lancar|Cancelar)/.test(c.call));
  return { estado, chamadas, escritas, recusar, f };
}

function mov(id: number, natureza: "P" | "R", valor: number, venc: string, projeto: number) {
  return {
    detalhes: { nCodTitulo: id, cNatureza: natureza, cStatus: "A VENCER", nValorTitulo: valor, dDtVenc: venc, dDtEmissao: "01/12/2026", cCodCateg: natureza === "P" ? "2.01.01" : "1.01.01", nCodCC: 4455001, cCodProjeto: projeto, nCodCliente: 9001 },
    resumo: { cLiquidado: "N", nValPago: 0, nValAberto: valor },
  };
}

// ─── O banco do Connect, na memória ─────────────────────────────────────────

const CATEGORIA = { id: "cat-1", nome: "Material de obra", omieCode: "2.01.01" };
const CATEGORIA_SEM_OMIE = { id: "cat-2", nome: "Só do Connect", omieCode: null };
const PROJETOS = { "p-1": { id: "p-1", nome: "Obra Centro", omieCode: "7001" }, "p-2": { id: "p-2", nome: "Contrato Manutenção", omieCode: "7002" } } as Record<string, { id: string; nome: string; omieCode: string | null }>;
const CENTROS = { "c-1": { id: "c-1", nome: "Operação", omieCode: "301" }, "c-2": { id: "c-2", nome: "Comercial", omieCode: "302" } } as Record<string, { id: string; nome: string; omieCode: string | null }>;

function banco() {
  const titulos = new Map<string, Titulo>();
  const baixas = new Map<string, Baixa & { omieBaixaId: string | null }>();
  let n = 0;
  const base = (id: string, omieTitleId: string, kind: "PAGAR" | "RECEBER", valor: number, venc: string): Titulo => ({
    id,
    tenantId: "t-1",
    companyId: "empresa-1",
    empresaNome: "Empresa Simulada",
    kind,
    omieTitleId,
    omieMovementId: null,
    viradaEm: null,
    contraparte: "FORNECEDOR ALFA",
    valorCentavos: valor,
    vencimentoKey: venc,
    baixadoCentavos: 0,
    status: "CONFERIDO",
    aprovacao: "NAO_REQUER",
    categoria: CATEGORIA,
    projeto: null,
    centro: null,
    rateio: [],
  });
  titulos.set("e-101", { ...base("e-101", "555101", "PAGAR", 120000, "2026-12-15"), projeto: PROJETOS["p-1"]! });
  titulos.set("e-103", { ...base("e-103", "555103", "PAGAR", 300000, "2026-12-20"), projeto: PROJETOS["p-2"]! });
  titulos.set("e-104", base("e-104", "555104", "PAGAR", 45000, "2026-12-22"));
  titulos.set("e-105", base("e-105", "555105", "RECEBER", 500000, "2026-12-18"));
  titulos.set("e-manual", { ...base("e-manual", "", "PAGAR", 1000, "2026-12-22"), omieTitleId: null });

  const recalcular = (entryId: string) => {
    const t = titulos.get(entryId)!;
    t.baixadoCentavos = [...baixas.values()].filter((b) => b.entryId === entryId).reduce((s, b) => s + b.principalCentavos, 0);
    t.status = t.baixadoCentavos >= t.valorCentavos ? "PAGO" : "CONFERIDO";
  };

  const dados: Dados = {
    titulo: async (tenantId, id) => {
      const t = titulos.get(id);
      return t && t.tenantId === tenantId ? structuredClone(t) : null;
    },
    baixa: async (tenantId, id) => {
      const b = baixas.get(id);
      return b && titulos.get(b.entryId)?.tenantId === tenantId ? { ...b } : null;
    },
    guardarCodigoDaBaixa: async (_t, id, codigo) => {
      baixas.get(id)!.omieBaixaId = codigo;
    },
    contaCorrente: async (_t, _c, id) => (id === "banco-1" ? { nome: "Banco simulado 12345-6", omieAccountId: "4455001" } : id === "banco-solto" ? { nome: "Caixinha", omieAccountId: null } : null),
    cadastros: async (_t, _c, q) => ({
      categoria: q.categoriaId === "cat-1" ? CATEGORIA : q.categoriaId === "cat-2" ? CATEGORIA_SEM_OMIE : null,
      projeto: q.projetoId ? (PROJETOS[q.projetoId] ?? null) : null,
      centros: new Map((q.centroIds ?? []).filter((id) => CENTROS[id]).map((id) => [id, CENTROS[id]!])),
    }),
    contraparte: async (_t, _c, id) => (id === "forn-1" ? { nome: "FORNECEDOR ALFA", documento: DOC_FORNECEDOR } : id === "forn-sem-doc" ? { nome: "Sem documento", documento: null } : null),
    empresa: async () => ({ nome: "Empresa Simulada", lidaDoOmie: true }),
    espelharTitulo: async (p) => {
      const c = p.consultado;
      let id = p.entryId ?? [...titulos.values()].find((t) => t.omieTitleId === c.codigoOmie)?.id ?? null;
      if (!id) {
        id = `nova-${++n}`;
        titulos.set(id, { ...base(id, c.codigoOmie, p.kind, c.valorCentavos, c.vencimentoKey!), contraparte: "FORNECEDOR ALFA" });
      }
      const t = titulos.get(id)!;
      t.valorCentavos = c.valorCentavos;
      if (c.vencimentoKey) t.vencimentoKey = c.vencimentoKey;
      if (c.projetoCodigo) t.projeto = Object.values(PROJETOS).find((x) => x.omieCode === c.projetoCodigo) ?? t.projeto;
      if (c.departamentos.length >= 2) {
        const soma = c.departamentos.reduce((s, d) => s + d.percentual, 0);
        t.rateio = c.departamentos.map((d) => ({ categoria: t.categoria, centro: Object.values(CENTROS).find((x) => x.omieCode === d.codigo) ?? null, projeto: t.projeto, centavos: Math.round((c.valorCentavos * d.percentual) / soma) }));
      }
      recalcular(id);
      return { entryId: id };
    },
    espelharBaixa: async (p) => {
      if (p.codigoDaBaixa && [...baixas.values()].some((b) => b.entryId === p.entryId && b.omieBaixaId === p.codigoDaBaixa)) return;
      const id = `b-${++n}`;
      baixas.set(id, { id, entryId: p.entryId, origem: "OMIE", omieBaixaId: p.codigoDaBaixa, principalCentavos: p.principalCentavos, caixaCentavos: p.principalCentavos + p.jurosCentavos + p.multaCentavos - p.descontoCentavos, dataKey: p.dataKey, conta: "Banco simulado", conciliada: false });
      recalcular(p.entryId);
    },
    espelharDesfazer: async (p) => {
      const b = baixas.get(p.paymentId);
      if (!b) return;
      baixas.delete(p.paymentId);
      recalcular(b.entryId);
    },
  };
  return { dados, titulos, baixas };
}

// ─── Quem ───────────────────────────────────────────────────────────────────

const ctx = (c: Partial<AuthContext> = {}): AuthContext => ({
  userId: "u-1",
  tenantId: "t-1",
  homeTenantId: "t-1",
  role: "SECTOR_USER",
  sectors: ["bpo"],
  subscriptionReadOnly: false,
  canSelfRegularizeSubscription: false,
  activeSector: null,
  ...c,
});
const adminDoSetor = () => ctx({ role: "SECTOR_ADMIN" });

let o: ReturnType<typeof omie>;
let b: ReturnType<typeof banco>;
const deps = () => ({ dados: b.dados, hojeKey: "2026-12-08", fetch: o.f });

beforeEach(() => {
  esquecerFilasEPausas();
  fluxo.esquecerFornecedores();
  logAudit.mockClear();
  o = omie();
  b = banco();
});

const contaNoOmie = (id: string) => o.estado.contas.get(id)!;

// ─── Incluir ────────────────────────────────────────────────────────────────

describe("incluir no Omie", () => {
  const pedido = (extra: Partial<import("./contasNoOmieFluxo").PedidoDeInclusao> = {}) => ({
    companyId: "empresa-1",
    kind: "PAGAR" as const,
    contraparteId: "forn-1",
    vencimento: "2026-12-30",
    valor: "1.000,00",
    categoriaId: "cat-1",
    projetoId: "p-1",
    departamentos: [
      { centroId: "c-1", valor: "600,00" },
      { centroId: "c-2", valor: "400,00" },
    ],
    contaBancariaId: "banco-1",
    numeroDocumento: "NF 123",
    parcelas: 1,
    ...extra,
  });

  it("com projeto e rateio: a prévia diz tudo, o Omie recebe codigo_projeto e a distribuição, e a conta nasce no Connect com o código de lá", async () => {
    const previa = await fluxo.prepararInclusaoNoOmie(deps(), ctx(), pedido());
    expect(previa.ok).toBe(true);
    if (!previa.ok) return;
    expect(previa.empresa).toBe("Empresa Simulada");
    const campos = Object.fromEntries(previa.previas[0]!.mudancas.map((m) => [m.rotulo, m.depois]));
    expect(campos).toMatchObject({ Fornecedor: "FORNECEDOR ALFA", Projeto: "Obra Centro", Departamento: "Operação 60% · Comercial 40%", Categoria: "Material de obra" });
    expect(o.chamadas).toEqual([]);

    const r = await fluxo.incluirNoOmie(deps(), ctx(), pedido(), previa.codigos);
    expect(r).toMatchObject({ ok: true, incluidas: 1 });
    const inclusao = o.chamadas.find((c) => c.call === "IncluirContaPagar")!;
    expect(inclusao.param).toMatchObject({
      codigo_lancamento_integracao: previa.codigos[0],
      codigo_cliente_fornecedor: 9001,
      data_vencimento: "30/12/2026",
      valor_documento: 1000,
      codigo_categoria: "2.01.01",
      codigo_projeto: 7001,
      id_conta_corrente: 4455001,
      distribuicao: [
        { cCodDep: "301", nValDep: 600, nPerDep: 60 },
        { cCodDep: "302", nValDep: 400, nPerDep: 40 },
      ],
    });
    // A releitura é o Consultar do título novo; a conta do Connect nasce com o código do Omie.
    expect(o.chamadas.at(-1)).toMatchObject({ call: "ConsultarContaPagar" });
    const nova = [...b.titulos.values()].find((t) => t.id.startsWith("nova-"))!;
    expect(nova).toMatchObject({ omieTitleId: "900001", valorCentavos: 100000, projeto: { id: "p-1" } });
    expect(nova.rateio.map((l) => [l.centro?.id, l.centavos])).toEqual([
      ["c-1", 60000],
      ["c-2", 40000],
    ]);
    expect(logAudit.mock.calls[0]![0]).toMatchObject({ action: "integration.omie.gravacao", ok: true, metadata: { acao: "conta_pagar.incluir", metodo: "IncluirContaPagar" } });
  });

  it("em parcelas: uma conta por parcela no Omie, mês a mês, e confirmar a mesma prévia de novo não duplica", async () => {
    const previa = await fluxo.prepararInclusaoNoOmie(deps(), ctx(), pedido({ parcelas: 3, valor: "1.000,00", departamentos: [] }));
    if (!previa.ok) throw new Error(previa.erro);
    expect(previa.previas.map((p) => p.titulo)).toEqual([1, 2, 3].map((n) => `Incluir a conta a pagar no Omie — parcela ${n}/3`));
    const primeira = await fluxo.incluirNoOmie(deps(), ctx(), pedido({ parcelas: 3, departamentos: [] }), previa.codigos);
    expect(primeira).toMatchObject({ ok: true, incluidas: 3 });
    const incluidas = o.chamadas.filter((c) => c.call === "IncluirContaPagar").map((c) => [c.param.data_vencimento, c.param.valor_documento, c.param.numero_parcela]);
    expect(incluidas).toEqual([
      ["30/12/2026", 333.34, "001/003"],
      ["30/01/2027", 333.33, "002/003"],
      ["28/02/2027", 333.33, "003/003"],
    ]);
    const segunda = await fluxo.incluirNoOmie(deps(), ctx(), pedido({ parcelas: 3, departamentos: [] }), previa.codigos);
    expect(segunda).toMatchObject({ ok: true, incluidas: 3, mensagem: expect.stringMatching(/nada foi duplicado/) });
    expect([...o.estado.contas.keys()].filter((k) => Number(k) >= 900001)).toHaveLength(3);
    expect([...b.titulos.values()].filter((t) => t.id.startsWith("nova-"))).toHaveLength(3);
  });

  it("recusa antes do Omie o que ele não aceitaria: categoria sem código do Omie, fornecedor sem documento, conta corrente sem par", async () => {
    expect(await fluxo.prepararInclusaoNoOmie(deps(), ctx(), pedido({ categoriaId: "cat-2" }))).toMatchObject({ ok: false, erro: expect.stringMatching(/não existe no Omie/) });
    expect(await fluxo.prepararInclusaoNoOmie(deps(), ctx(), pedido({ contraparteId: "forn-sem-doc" }))).toMatchObject({ ok: false, erro: expect.stringMatching(/sem CNPJ ou CPF/) });
    expect(await fluxo.prepararInclusaoNoOmie(deps(), ctx(), pedido({ contaBancariaId: "banco-solto" }))).toMatchObject({ ok: false, erro: expect.stringMatching(/não está ligada/) });
    expect(await fluxo.prepararInclusaoNoOmie(deps(), ctx(), pedido({ departamentos: [{ centroId: "c-1", valor: "100,00" }, { centroId: "c-2", valor: "100,00" }] }))).toMatchObject({
      ok: false,
      erro: expect.stringMatching(/somam/),
    });
    expect(o.chamadas).toEqual([]);
  });
});

// ─── Editar ─────────────────────────────────────────────────────────────────

describe("editar no Omie", () => {
  const pedido = (extra: Partial<import("./contasNoOmieFluxo").PedidoDeAlteracao> = {}) => ({
    entryId: "e-101",
    vencimento: "2026-12-28",
    valor: "1.500,00",
    categoriaId: "cat-1",
    projetoId: "p-2",
    departamentos: [{ centroId: "c-1", valor: "" }],
    ...extra,
  });

  it("muda vencimento, valor, departamento e projeto no Omie, só o que mudou, e o Connect relê", async () => {
    const previa = await fluxo.prepararAlteracaoNoOmie(deps(), ctx(), pedido());
    if (!previa.ok) throw new Error(previa.erro);
    expect(previa.previas[0]!.mudancas.map((m) => [m.rotulo, m.antes, m.depois])).toEqual([
      ["Vencimento", "15/12/2026", "28/12/2026"],
      ["Valor", formatarReaisDeCentavos(120000), formatarReaisDeCentavos(150000)],
      ["Departamento", null, "Operação"],
      ["Projeto", "Obra Centro", "Contrato Manutenção"],
    ]);
    const r = await fluxo.alterarNoOmie(deps(), ctx(), pedido(), previa.versao);
    expect(r).toMatchObject({ ok: true });
    const alteracao = o.chamadas.find((c) => c.call === "AlterarContaPagar")!;
    // A categoria não mudou: não vai.
    expect(alteracao.param).toEqual({
      codigo_lancamento_omie: 555101,
      data_vencimento: "28/12/2026",
      valor_documento: 1500,
      codigo_projeto: 7002,
      distribuicao: [{ cCodDep: "301", nValDep: 1500, nPerDep: 100 }],
    });
    // Antes de gravar, o título foi conferido no Omie; depois, relido.
    expect(o.chamadas.map((c) => c.call)).toEqual(["ListarMovimentos", "AlterarContaPagar", "ConsultarContaPagar"]);
    expect(contaNoOmie("555101").cadastro).toMatchObject({ valor_documento: 1500, codigo_projeto: 7002 });
    expect(b.titulos.get("e-101")).toMatchObject({ valorCentavos: 150000, vencimentoKey: "2026-12-28", projeto: { id: "p-2" } });
  });

  it("o título mudou no Omie depois da prévia: recusa sem gravar e diz o que mudou", async () => {
    const previa = await fluxo.prepararAlteracaoNoOmie(deps(), ctx(), pedido());
    if (!previa.ok) throw new Error(previa.erro);
    contaNoOmie("555101").cadastro.valor_documento = 1300;
    const r = await fluxo.alterarNoOmie(deps(), ctx(), pedido(), previa.versao);
    expect(r).toMatchObject({ ok: false, erro: expect.stringMatching(/mudou no Omie.*valor lá é R\$\s1\.300,00/) });
    expect(o.escritas()).toEqual([]);
    expect(logAudit).not.toHaveBeenCalled();
  });

  it("a conta mudou no Connect depois da prévia (outra aba): recusa pela versão, antes do Omie", async () => {
    const previa = await fluxo.prepararAlteracaoNoOmie(deps(), ctx(), pedido());
    if (!previa.ok) throw new Error(previa.erro);
    b.titulos.get("e-101")!.vencimentoKey = "2026-12-16";
    expect(await fluxo.alterarNoOmie(deps(), ctx(), pedido(), previa.versao)).toMatchObject({ ok: false, erro: expect.stringMatching(/mudou desde a prévia/) });
    expect(o.chamadas).toEqual([]);
  });

  it("conta do Connect (não veio do Omie) não vai por aqui", async () => {
    expect(await fluxo.prepararAlteracaoNoOmie(deps(), ctx(), pedido({ entryId: "e-manual" }))).toMatchObject({ ok: false, erro: expect.stringMatching(/não é lida do Omie/) });
  });
});

// ─── Baixar e desfazer ──────────────────────────────────────────────────────

describe("baixa e desfazer no Omie", () => {
  const pedido = (extra: Partial<import("./contasNoOmieFluxo").PedidoDeBaixa> = {}) => ({
    entryId: "e-103",
    data: "2026-12-08",
    valor: "1.000,00",
    juros: "10,00",
    desconto: "",
    multa: "",
    contaBancariaId: "banco-1",
    observacao: "parcial",
    ...extra,
  });

  it("dá baixa parcial no Omie com a conta corrente, juros e o código da baixa, espelha com o código de lá, e desfaz (administrador do setor)", async () => {
    const previa = await fluxo.prepararBaixaNoOmie(deps(), ctx(), pedido());
    if (!previa.ok) throw new Error(previa.erro);
    expect(previa.previas[0]!.avisos[0]).toMatch(/Baixa parcial/);
    const r = await fluxo.baixarNoOmie(deps(), ctx(), pedido(), previa.versao);
    expect(r).toMatchObject({ ok: true, mensagem: "Gravado no Omie: Pagamento lançado com sucesso! (Omie simulado)" });
    const lancamento = o.chamadas.find((c) => c.call === "LancarPagamento")!;
    expect(lancamento.param).toEqual({
      codigo_lancamento: 555103,
      codigo_baixa_integracao: previa.codigos[0],
      codigo_conta_corrente: 4455001,
      valor: 1000,
      juros: 10,
      multa: 0,
      desconto: 0,
      data: "08/12/2026",
      observacao: "parcial",
    });
    const baixa = [...b.baixas.values()][0]!;
    expect(baixa).toMatchObject({ entryId: "e-103", origem: "OMIE", principalCentavos: 100000, caixaCentavos: 101000, omieBaixaId: expect.stringMatching(/^\d+$/) });
    expect(b.titulos.get("e-103")).toMatchObject({ baixadoCentavos: 100000, status: "CONFERIDO" });

    // Desfazer: o usuário comum não pode; o administrador do setor, sim.
    expect(await fluxo.prepararDesfazerNoOmie(deps(), ctx(), baixa.id)).toMatchObject({ ok: false, erro: expect.stringMatching(/administrador/) });
    const desfazer = await fluxo.prepararDesfazerNoOmie(deps(), adminDoSetor(), baixa.id);
    if (!desfazer.ok) throw new Error(desfazer.erro);
    expect(await fluxo.desfazerNoOmie(deps(), ctx(), baixa.id, desfazer.versao)).toMatchObject({ ok: false, erro: expect.stringMatching(/administrador/) });
    expect(o.chamadas.some((c) => c.call === "CancelarPagamento")).toBe(false);
    // Outra consulta igual ao Omie em menos de um minuto: o fluxo usa pedidos diferentes, e o Omie de bolso não pede intervalo.
    const desfeito = await fluxo.desfazerNoOmie(deps(), adminDoSetor(), baixa.id, desfazer.versao);
    expect(desfeito).toMatchObject({ ok: true });
    expect(o.chamadas.find((c) => c.call === "CancelarPagamento")!.param).toEqual({ codigo_baixa: Number(baixa.omieBaixaId) });
    expect(b.baixas.size).toBe(0);
    expect(b.titulos.get("e-103")).toMatchObject({ baixadoCentavos: 0 });
    expect(logAudit.mock.calls.map((c) => (c[0] as { metadata: { acao: string } }).metadata.acao)).toEqual(["conta_pagar.baixar", "conta_pagar.desfazer_baixa"]);
  });

  it("a baixa que veio do Omie sem o código de lá: a prévia do desfazer acha o código entre as baixas do título", async () => {
    // Paga no Omie e espelhada pela leitura, sem código (o título pago chega numa baixa só).
    const previa = await fluxo.prepararBaixaNoOmie(deps(), ctx(), pedido({ valor: "3.000,00", juros: "" }));
    if (!previa.ok) throw new Error(previa.erro);
    await fluxo.baixarNoOmie(deps(), ctx(), pedido({ valor: "3.000,00", juros: "" }), previa.versao);
    const baixa = [...b.baixas.values()][0]!;
    const codigoNoOmie = baixa.omieBaixaId;
    baixa.omieBaixaId = null;
    const desfazer = await fluxo.prepararDesfazerNoOmie(deps(), adminDoSetor(), baixa.id);
    expect(desfazer.ok).toBe(true);
    expect(b.baixas.get(baixa.id)!.omieBaixaId).toBe(codigoNoOmie);
    expect(o.chamadas.at(-1)).toMatchObject({ call: "ListarMovimentos", param: { cTpLancamento: "BX", nCodTitulo: 555103 } });
  });

  it("título pago no Omie no meio-tempo: recusa, sem lançar outra baixa", async () => {
    const previa = await fluxo.prepararBaixaNoOmie(deps(), ctx(), pedido({ valor: "3.000,00", juros: "" }));
    if (!previa.ok) throw new Error(previa.erro);
    // Alguém baixou lá, e a leitura ainda não trouxe.
    contaNoOmie("555103").baixas.push({ codigo_baixa: 1, codigo_baixa_integracao: "", valor: 3000, juros: 0, multa: 0, desconto: 0, data: "07/12/2026", conta: 4455001, cancelada: false });
    const r = await fluxo.baixarNoOmie(deps(), ctx(), pedido({ valor: "3.000,00", juros: "" }), previa.versao);
    expect(r).toMatchObject({ ok: false, erro: expect.stringMatching(/mudou no Omie desde a última leitura: lá ele está quitado/) });
    expect(o.escritas()).toEqual([]);
    expect(contaNoOmie("555103").baixas).toHaveLength(1);
  });

  it("a mesma baixa confirmada duas vezes (clique duplo): uma baixa só no Omie e no Connect", async () => {
    const previa = await fluxo.prepararBaixaNoOmie(deps(), ctx(), pedido());
    if (!previa.ok) throw new Error(previa.erro);
    const [a, c] = await Promise.all([fluxo.baixarNoOmie(deps(), ctx(), pedido(), previa.versao), fluxo.baixarNoOmie(deps(), ctx(), pedido(), previa.versao)]);
    expect([a.ok, c.ok].sort()).toEqual([false, true]);
    expect(contaNoOmie("555103").baixas).toHaveLength(1);
    expect(b.baixas.size).toBe(1);
  });

  it("erro do Omie vem traduzido, sem o 'ERROR:', e nada entra no espelho", async () => {
    o.recusar.set("LancarPagamento", "ERROR: A conta corrente informada está inativa para lançamentos!");
    const previa = await fluxo.prepararBaixaNoOmie(deps(), ctx(), pedido());
    if (!previa.ok) throw new Error(previa.erro);
    expect(await fluxo.baixarNoOmie(deps(), ctx(), pedido(), previa.versao)).toEqual({ ok: false, erro: "O Omie recusou a gravação: A conta corrente informada está inativa para lançamentos!" });
    expect(b.baixas.size).toBe(0);
    expect(logAudit.mock.calls[0]![0]).toMatchObject({ ok: false, metadata: { resultado: "recusado" } });
  });

  it("sem permissão recusa antes do Omie: outro setor, Diretoria, assinatura em leitura", async () => {
    for (const quem of [ctx({ sectors: ["fiscal"] }), ctx({ role: "READONLY", sectors: [] }), ctx({ subscriptionReadOnly: true })]) {
      expect(await fluxo.prepararBaixaNoOmie(deps(), quem, pedido())).toMatchObject({ ok: false });
      const previa = await fluxo.prepararBaixaNoOmie(deps(), ctx(), pedido());
      if (!previa.ok) throw new Error(previa.erro);
      expect(await fluxo.baixarNoOmie(deps(), quem, pedido(), previa.versao)).toMatchObject({ ok: false, erro: expect.stringMatching(/setor que opera/) });
    }
    expect(o.chamadas).toEqual([]);
  });

  it("conta bancária sem conta corrente do Omie é recusada na prévia", async () => {
    expect(await fluxo.prepararBaixaNoOmie(deps(), ctx(), pedido({ contaBancariaId: "banco-solto" }))).toMatchObject({ ok: false, erro: expect.stringMatching(/não está ligada/) });
  });
});

// ─── Baixa em lote ──────────────────────────────────────────────────────────

describe("baixa em lote no Omie", () => {
  const lote = { entryIds: ["e-101", "e-103", "e-104"], data: "2026-12-08", contas: { "empresa-1": "banco-1" }, observacao: null };

  it("baixa cada título pelo saldo; duas abas confirmando o mesmo lote não duplicam nenhuma baixa", async () => {
    const previa = await fluxo.prepararLoteNoOmie(deps(), ctx(), lote);
    if (!previa.ok) throw new Error(previa.erro);
    expect(previa.previas).toHaveLength(3);
    const [a, c] = await Promise.all([fluxo.baixarLoteNoOmie(deps(), ctx(), lote, previa.versao), fluxo.baixarLoteNoOmie(deps(), ctx(), lote, previa.versao)]);
    if (!a.ok || !c.ok) throw new Error("lote recusado");
    expect(a.baixadas + c.baixadas).toBe(3);
    expect(a.recusadas.length + c.recusadas.length).toBe(3);
    for (const id of ["555101", "555103", "555104"]) expect(contaNoOmie(id).baixas.filter((x) => !x.cancelada)).toHaveLength(1);
    expect(o.chamadas.filter((x) => x.call === "LancarPagamento")).toHaveLength(3);
    expect(b.baixas.size).toBe(3);
    for (const id of ["e-101", "e-103", "e-104"]) expect(b.titulos.get(id)!.status).toBe("PAGO");
  });

  it("um título que mudou no Omie fica de fora com o motivo; os outros seguem", async () => {
    const previa = await fluxo.prepararLoteNoOmie(deps(), ctx(), lote);
    if (!previa.ok) throw new Error(previa.erro);
    contaNoOmie("555104").cadastro.data_vencimento = "30/12/2026";
    const r = await fluxo.baixarLoteNoOmie(deps(), ctx(), lote, previa.versao);
    expect(r).toMatchObject({ ok: true, baixadas: 2, recusadas: [{ id: "e-104", motivo: expect.stringMatching(/vencimento lá é 30\/12\/2026/) }] });
  });
});

// ─── A consulta ─────────────────────────────────────────────────────────────

describe("o Omie de bolso responde no formato da documentação", () => {
  it("Consultar traz status_titulo e info.dAlt; o Connect lê", () => {
    const r = respostaDasContas(o.estado, "financas/contapagar", "ConsultarContaPagar", { codigo_lancamento_omie: 555101 });
    expect(tituloDaConsulta(r.corpo)).toMatchObject({ codigoOmie: "555101", valorCentavos: 120000, vencimentoKey: "2026-12-15", projetoCodigo: "7001", situacao: "ABERTO", alteradoEm: expect.stringMatching(/^\d{2}\/\d{2}\/\d{4} /) });
  });
});
