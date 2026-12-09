import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContext } from "@/lib/auth/context";

// Contratos de Serviço gravando no Omie (08/12/2026, FUN-1262), com o Omie de
// bolso do localhost (`simuladoDosContratos.ts`) no lugar do Omie — nenhuma
// chamada sai daqui — e o banco do Connect numa memória.

const logAudit = vi.fn<(a: unknown) => Promise<void>>(async () => undefined);
vi.mock("@/lib/audit", () => ({ logAudit: (a: unknown) => logAudit(a) }));
const modulo = { ligado: true, setores: ["bpo"] };
vi.mock("@/lib/modules", () => ({ isModuleEnabled: async () => modulo.ligado, setoresDoModulo: async () => modulo.setores }));
vi.mock("@/lib/empresas/focoServidor", () => ({ recusaDoFoco: async () => null }));
vi.mock("./emissaoServidor", () => ({
  contaDaEmpresa: async (_t: string, companyId: string) => ({ ok: true, conta: { cred: { appKey: `conta-${companyId}`, appSecret: "s" }, empresa: { id: companyId, nome: "Empresa de teste" } } }),
}));

const fluxo = await import("./contratosNoOmieFluxo");
const { esquecerFilasEPausas } = await import("./fila");
const { esquecerFornecedores } = await import("./contasNoOmieFluxo");
const { novoEstadoDosContratos, respostaDosContratos, semearDosContratos } = await import("./simuladoDosContratos");
const { novoEstadoDasContas, respostaDasContas, semearDasContas } = await import("./simuladoDasContas");
const { contratoNaTela } = await import("./contratos");
type Dados = import("./contratosNoOmieFluxo").DadosDosContratos;
type ContratoNoConnect = import("./contratosNoOmieFluxo").ContratoNoConnect;
type ContratoDoOmie = import("./contratos").ContratoDoOmie;
type Formulario = import("./contratos").FormularioDoContrato;

const HOJE = "2026-12-08";
const AGORA = new Date("2026-12-08T15:00:00Z");

// ─── O Omie de bolso ────────────────────────────────────────────────────────

const cadastro = (id: number, situacao: string, dia: number) => ({
  cabecalho: { nCodCtr: id, cCodIntCtr: "", nCodCli: 9003, cNumCtr: `CT-${id}`, cCodSit: situacao, dVigInicial: "01/01/2026", dVigFinal: "31/12/2027", nDiaFat: dia, nValTotMes: 1500, cTipoFat: "01" },
  departamentos: [],
  infAdic: { cCodCateg: "1.01.01" },
  vencTextos: { cTpVenc: "001", nDias: 10 },
  itensContrato: [{ itemCabecalho: { codItem: id + 1000, seq: 1, codServico: 630001, quant: 1, valorUnit: 1500, valorTotal: 1500 }, itemDescrServ: { descrCompleta: "Manutenção" } }],
  emailCliente: { cEnviarBoleto: "S", cEnviarPix: "N", cEnviarLinkNfse: "S", cEnviarRecibo: "N", cUtilizarEmails: "" },
  observacoes: { cObsContrato: "" },
});

function omie() {
  const contratos = novoEstadoDosContratos();
  semearDosContratos(contratos, { contratoCadastro: [cadastro(610001, "10", 5), cadastro(610002, "00", 10), cadastro(610003, "10", 20)] });
  const contas = novoEstadoDasContas();
  semearDasContas(contas, { movimentos: [] });
  const chamadas: { modulo: string; call: string; param: Record<string, unknown> }[] = [];
  const recusar = new Map<string, string>();
  const f = (async (url: string, init: RequestInit) => {
    const modulo = url.replace(/^https?:\/\/[^/]+\/api\/v1\//, "").replace(/\/+$/, "");
    const { call, param } = JSON.parse(String(init.body)) as { call: string; param: Record<string, unknown>[] };
    chamadas.push({ modulo, call, param: param[0]! });
    const responder = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
    if (recusar.has(call)) return responder({ faultstring: recusar.get(call), faultcode: "SOAP-ENV:Client-8" }, 500);
    if (modulo === "geral/clientes") {
      return responder({ pagina: 1, total_de_paginas: 1, clientes_cadastro_resumido: [{ codigo_cliente: 9003, razao_social: "CLIENTE GAMA", cnpj_cpf: "33.444.555/0001-00" }] });
    }
    const r = modulo.startsWith("financas/") ? respostaDasContas(contas, modulo, call, param[0]!) : respostaDosContratos(contratos, contas, modulo, call, param[0]!, AGORA);
    return responder(r.corpo, r.status);
  }) as unknown as typeof fetch;
  const escritas = () => chamadas.filter((c) => /^(Incluir|Alterar|Upsert|Ativar|Suspender|Reativar|Faturar)/.test(c.call));
  return { contratos, contas, chamadas, escritas, recusar, f };
}

// ─── O banco do Connect, na memória ─────────────────────────────────────────

const CAT = { id: "cat-1", nome: "Prestação de serviços", omieCode: "1.01.01" };
const PROJ = { id: "p-1", nome: "Obra Centro", omieCode: "7001" };
const CENTRO = { id: "c-1", nome: "Operação", omieCode: "301" };

function banco() {
  const espelho = new Map<string, { contrato: ContratoDoOmie; cliente: string; faturadoNoMes: string | null }>();
  const dados: Dados = {
    empresa: async (t, c) => (t === "t-1" && c === "empresa-1" ? { nome: "Empresa Simulada" } : null),
    contrato: async (t, c, id): Promise<ContratoNoConnect | null> => {
      const e = espelho.get(id);
      if (!e || t !== "t-1" || c !== "empresa-1") return null;
      return { companyId: c, empresaNome: "Empresa Simulada", contrato: structuredClone(e.contrato), cliente: e.cliente, clienteDocumento: null, frequenciaRotulo: "Mensal", faturadoNoMes: e.faturadoNoMes };
    },
    cadastros: async (_t, _c, q) => ({
      categoria: q.categoriaId === "cat-1" ? CAT : q.categoriaId === "cat-solta" ? { id: "cat-solta", nome: "Só do Connect", omieCode: null } : null,
      projeto: q.projetoId === "p-1" ? PROJ : null,
      centros: new Map((q.centroIds ?? []).filter((id) => id === "c-1").map((id) => [id, CENTRO])),
    }),
    contaCorrente: async () => null,
    contraparte: async (_t, _c, id) => (id === "cli-1" ? { nome: "CLIENTE GAMA", documento: "33444555000100" } : id === "cli-sem-doc" ? { nome: "Sem doc", documento: null } : null),
    nomesPorCodigo: async () => ({ categorias: new Map([["1.01.01", CAT.nome]]), projetos: new Map([["7001", PROJ.nome]]), centros: new Map([["301", CENTRO.nome]]), contas: new Map() }),
    espelharContrato: async (p) => {
      const atual = espelho.get(p.contrato.id);
      espelho.set(p.contrato.id, { contrato: p.contrato, cliente: p.cliente?.nome ?? atual?.cliente ?? "?", faturadoNoMes: atual?.faturadoNoMes ?? null });
    },
    marcarFaturados: async (p) => {
      for (const id of p.ids) {
        const e = espelho.get(id);
        if (e) e.faturadoNoMes = p.mes;
      }
    },
  };
  return { espelho, dados };
}

const ctx = (extra: Partial<AuthContext> = {}): AuthContext =>
  ({ userId: "u-1", tenantId: "t-1", homeTenantId: "t-1", role: "SECTOR_USER", sectors: ["bpo"], subscriptionReadOnly: false, canSelfRegularizeSubscription: false, activeSector: null, ...extra }) as AuthContext;

const form = (extra: Partial<Formulario> = {}): Formulario => ({
  companyId: "empresa-1",
  contraparteId: "cli-1",
  numero: "CT-NOVO",
  diaDoFaturamento: "10",
  frequencia: "01",
  vigenciaInicio: "2027-01-01",
  vigenciaFim: "",
  vencimentoTipo: "dias",
  vencimentoDias: "5",
  categoriaId: "cat-1",
  projetoId: "p-1",
  centroId: "c-1",
  contaBancariaId: null,
  itens: [{ servico: "630001", descricao: "Manutenção", quantidade: "1", valorUnitario: "1.500,00" }],
  email: { boleto: true, pix: false, linkNfse: true, recibo: false, enderecos: "" },
  observacao: "",
  ...extra,
});

let o: ReturnType<typeof omie>;
let b: ReturnType<typeof banco>;
const deps = (extra: Partial<import("./contratosNoOmieFluxo").DependenciasDosContratos> = {}) => ({ dados: b.dados, hojeKey: HOJE, faturarLigado: true, fetch: o.f, ...extra });

/** O espelho começa com a leitura do Omie de bolso. */
async function lerTudo() {
  const r = respostaDosContratos(o.contratos, o.contas, "servicos/contrato", "ListarContratos", {}, AGORA);
  const { lerPaginaDeContratos } = await import("./contratos");
  for (const c of lerPaginaDeContratos(r.corpo).contratos) await b.dados.espelharContrato({ tenantId: "t-1", companyId: "empresa-1", contrato: c, cliente: { nome: "CLIENTE GAMA", documento: null } });
}

beforeEach(async () => {
  esquecerFilasEPausas();
  esquecerFornecedores();
  logAudit.mockClear();
  modulo.ligado = true;
  modulo.setores = ["bpo"];
  o = omie();
  b = banco();
  await lerTudo();
});

// ─── Incluir ────────────────────────────────────────────────────────────────

describe("incluir o contrato no Omie", () => {
  it("a prévia não chama o Omie; a gravação leva o código de integração, o cliente achado pelo CNPJ, o projeto e o departamento, e relê", async () => {
    const p = await fluxo.prepararInclusaoDoContrato(deps(), ctx(), form());
    expect(p.ok).toBe(true);
    if (!p.ok) return;
    expect(o.chamadas).toHaveLength(0);
    expect(p.codigos[0]).toMatch(/^C41[0-9A-Z]{17}$/);
    expect(p.previas[0]!.mudancas.find((m) => m.campo === "projeto")?.depois).toBe("Obra Centro");

    const r = await fluxo.incluirContratoNoOmie(deps(), ctx(), form(), p.codigos[0]!);
    expect(r).toMatchObject({ ok: true });
    const inc = o.chamadas.find((c) => c.call === "IncluirContrato")!;
    expect(inc.modulo).toBe("servicos/contrato");
    expect(inc.param.cabecalho).toMatchObject({ cCodIntCtr: p.codigos[0], cCodSit: "00", nCodCli: 9003, cNumCtr: "CT-NOVO", nDiaFat: 10 });
    expect(inc.param.infAdic).toMatchObject({ nCodProj: 7001, cCodCateg: "1.01.01" });
    expect(inc.param.departamentos).toEqual([{ cCodDep: "301", nPerDep: 100 }]);
    expect(o.chamadas.some((c) => c.call === "ConsultarContrato")).toBe(true);
    // O contrato novo está no espelho, com o nome do cliente do Connect.
    const novo = [...b.espelho.values()].find((e) => e.contrato.codigoDeIntegracao === p.codigos[0]);
    expect(novo).toMatchObject({ cliente: "CLIENTE GAMA", contrato: { situacaoCodigo: "00", projetoCodigo: "7001" } });
    // E na auditoria, com a ação e os campos da prévia.
    expect(logAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "integration.omie.gravacao", ok: true, metadata: expect.objectContaining({ acao: "contrato.incluir", metodo: "IncluirContrato" }) }));
  });

  it("confirmar duas vezes a mesma prévia não cria dois contratos: a segunda é 'já existia'", async () => {
    const p = await fluxo.prepararInclusaoDoContrato(deps(), ctx(), form());
    if (!p.ok) throw new Error(p.erro);
    const r1 = await fluxo.incluirContratoNoOmie(deps(), ctx(), form(), p.codigos[0]!);
    const r2 = await fluxo.incluirContratoNoOmie(deps(), ctx(), form(), p.codigos[0]!);
    expect(r1.ok && r2.ok).toBe(true);
    if (r2.ok) expect(r2.mensagem).toMatch(/nada foi duplicado/);
    expect([...o.contratos.contratos.values()].filter((c) => (c.cadastro.cabecalho as { cCodIntCtr: string }).cCodIntCtr === p.codigos[0])).toHaveLength(1);
  });

  it("sem o código da prévia, cliente sem documento ou fora do Omie, ou categoria sem código: recusa antes de gravar", async () => {
    expect(await fluxo.incluirContratoNoOmie(deps(), ctx(), form(), "qualquer")).toMatchObject({ ok: false, erro: expect.stringMatching(/código da prévia/) });
    expect(await fluxo.prepararInclusaoDoContrato(deps(), ctx(), form({ contraparteId: "cli-sem-doc" }))).toMatchObject({ ok: false, erro: expect.stringMatching(/CNPJ ou CPF/) });
    expect(await fluxo.prepararInclusaoDoContrato(deps(), ctx(), form({ categoriaId: "cat-solta" }))).toMatchObject({ ok: false, erro: expect.stringMatching(/não tem o código do Omie/) });
    expect(o.escritas()).toHaveLength(0);
  });

  it("o erro do Omie aparece traduzido e a recusa fica na auditoria", async () => {
    const p = await fluxo.prepararInclusaoDoContrato(deps(), ctx(), form({ numero: "ERRO" }));
    if (!p.ok) throw new Error(p.erro);
    const r = await fluxo.incluirContratoNoOmie(deps(), ctx(), form({ numero: "ERRO" }), p.codigos[0]!);
    expect(r).toMatchObject({ ok: false, erro: expect.stringMatching(/^O Omie recusou a gravação: O número do contrato/) });
    expect(logAudit).toHaveBeenCalledWith(expect.objectContaining({ ok: false, metadata: expect.objectContaining({ resultado: "recusado" }) }));
  });
});

// ─── Alterar e situação ─────────────────────────────────────────────────────

describe("alterar, ativar, suspender e reativar", () => {
  const alterar = (extra: Partial<Formulario> = {}) =>
    form({ contratoId: "610001", contraparteId: null, numero: "CT-610001", diaDoFaturamento: "12", vigenciaInicio: "2026-01-01", vigenciaFim: "2027-12-31", vencimentoDias: "10", projetoId: null, centroId: null, itens: [{ codigo: "611001", servico: "630001", descricao: "Manutenção", quantidade: "1", valorUnitario: "1500" }], ...extra });

  it("a prévia mostra só o que muda; a gravação vai pelo nCodCtr e relê", async () => {
    const p = await fluxo.prepararAlteracaoDoContrato(deps(), ctx(), alterar());
    if (!p.ok) throw new Error(p.erro);
    expect(p.previas[0]!.mudancas.map((m) => m.campo)).toEqual(["dia"]);
    const r = await fluxo.alterarContratoNoOmie(deps(), ctx(), alterar(), p.versao);
    expect(r.ok).toBe(true);
    const alt = o.chamadas.find((c) => c.call === "AlterarContrato")!;
    expect(alt.param.cabecalho).toMatchObject({ nCodCtr: 610001, nDiaFat: 12 });
    expect(b.espelho.get("610001")!.contrato.diaDoFaturamento).toBe(12);
  });

  it("acrescenta serviço e o projeto; tirar serviço do contrato é no Omie", async () => {
    const mais = alterar({ projetoId: "p-1", itens: [{ codigo: "611001", servico: "630001", descricao: "Manutenção", quantidade: "1", valorUnitario: "1500" }, { servico: "630002", descricao: "Consultoria", quantidade: "1", valorUnitario: "200" }] });
    const p = await fluxo.prepararAlteracaoDoContrato(deps(), ctx(), mais);
    if (!p.ok) throw new Error(p.erro);
    expect(await fluxo.alterarContratoNoOmie(deps(), ctx(), mais, p.versao)).toMatchObject({ ok: true });
    expect(b.espelho.get("610001")!.contrato.itens).toHaveLength(2);
    expect(b.espelho.get("610001")!.contrato.projetoCodigo).toBe("7001");
    expect(await fluxo.prepararAlteracaoDoContrato(deps(), ctx(), alterar({ itens: [{ servico: "630002", descricao: "Outro", quantidade: "1", valorUnitario: "1" }] }))).toMatchObject({
      ok: false,
      erro: expect.stringMatching(/tirar um serviço/),
    });
  });

  it("a versão da prévia: o contrato mudou no meio, recusa sem gravar", async () => {
    const p = await fluxo.prepararAlteracaoDoContrato(deps(), ctx(), alterar());
    if (!p.ok) throw new Error(p.erro);
    b.espelho.get("610001")!.contrato.numero = "MUDOU";
    expect(await fluxo.alterarContratoNoOmie(deps(), ctx(), alterar(), p.versao)).toMatchObject({ ok: false, erro: expect.stringMatching(/mudou desde a prévia/) });
    expect(o.escritas()).toHaveLength(0);
  });

  it("ativa o em preparação, suspende o ativo, reativa o suspenso — e recusa o que não vale", async () => {
    const ativar = await fluxo.prepararSituacaoDoContrato(deps(), ctx(), { companyId: "empresa-1", contratoId: "610002", acao: "ativar" });
    if (!ativar.ok) throw new Error(ativar.erro);
    expect(ativar.previas[0]!.mudancas[0]).toMatchObject({ antes: "Em preparação", depois: "Ativo" });
    expect(await fluxo.mudarSituacaoNoOmie(deps(), ctx(), { companyId: "empresa-1", contratoId: "610002", acao: "ativar" }, ativar.versao)).toMatchObject({ ok: true });
    expect(o.chamadas.find((c) => c.call === "AtivarContrato")).toMatchObject({ modulo: "servicos/contratofat", param: { nCodCtr: 610002 } });
    expect(b.espelho.get("610002")!.contrato.situacaoCodigo).toBe("10");

    const suspender = await fluxo.prepararSituacaoDoContrato(deps(), ctx(), { companyId: "empresa-1", contratoId: "610002", acao: "suspender" });
    if (!suspender.ok) throw new Error(suspender.erro);
    await fluxo.mudarSituacaoNoOmie(deps(), ctx(), { companyId: "empresa-1", contratoId: "610002", acao: "suspender" }, suspender.versao);
    expect(b.espelho.get("610002")!.contrato.situacaoCodigo).toBe("90");

    const reativar = await fluxo.prepararSituacaoDoContrato(deps(), ctx(), { companyId: "empresa-1", contratoId: "610002", acao: "reativar" });
    if (!reativar.ok) throw new Error(reativar.erro);
    await fluxo.mudarSituacaoNoOmie(deps(), ctx(), { companyId: "empresa-1", contratoId: "610002", acao: "reativar" }, reativar.versao);
    expect(b.espelho.get("610002")!.contrato.situacaoCodigo).toBe("10");

    expect(await fluxo.prepararSituacaoDoContrato(deps(), ctx(), { companyId: "empresa-1", contratoId: "610001", acao: "ativar" })).toMatchObject({ ok: false });
  });
});

// ─── Faturar ────────────────────────────────────────────────────────────────

describe("faturar agora e o lote do mês", () => {
  it("desligado (a NFS-e em pausa): recusa antes de qualquer chamada", async () => {
    expect(await fluxo.prepararFaturamentoDoContrato(deps({ faturarLigado: false }), ctx(), { companyId: "empresa-1", contratoId: "610001" })).toMatchObject({ ok: false, erro: expect.stringMatching(/pausa/) });
    expect(await fluxo.faturarLoteNoOmie(deps({ faturarLigado: false }), ctx(), "empresa-1", "610001")).toMatchObject({ ok: false, erro: expect.stringMatching(/pausa/) });
    expect(o.chamadas).toHaveLength(0);
  });

  it("fatura o contrato a faturar, marca o mês e a conta a receber nasce ligada a ele; a segunda vez é recusada", async () => {
    const p = await fluxo.prepararFaturamentoDoContrato(deps(), ctx(), { companyId: "empresa-1", contratoId: "610001" });
    if (!p.ok) throw new Error(p.erro);
    const r = await fluxo.faturarContratoNoOmie(deps(), ctx(), { companyId: "empresa-1", contratoId: "610001" }, p.versao);
    expect(r).toMatchObject({ ok: true });
    expect(o.chamadas.map((c) => c.call)).toEqual(["ObterContratos", "FaturarContrato", "ConsultarContrato"]);
    expect(b.espelho.get("610001")!.faturadoNoMes).toBe("2026-12");
    const titulos = respostaDasContas(o.contas, "financas/mf", "ListarMovimentos", {}).corpo as { movimentos: { detalhes: Record<string, unknown> }[] };
    expect(titulos.movimentos.map((m) => m.detalhes)).toEqual([expect.objectContaining({ cNatureza: "R", nCodCtr: 610001, cNumCtr: "CT-610001", nValorTitulo: 1500 })]);

    // De novo no mesmo mês: o espelho já diz faturado.
    expect(await fluxo.prepararFaturamentoDoContrato(deps(), ctx(), { companyId: "empresa-1", contratoId: "610001" })).toMatchObject({ ok: false, erro: expect.stringMatching(/já faturou/) });
  });

  it("o contrato que o Omie não tem a faturar (dia ainda não chegou) é recusado na conferência, sem faturar", async () => {
    const p = await fluxo.prepararFaturamentoDoContrato(deps(), ctx(), { companyId: "empresa-1", contratoId: "610003" });
    if (!p.ok) throw new Error(p.erro);
    expect(await fluxo.faturarContratoNoOmie(deps(), ctx(), { companyId: "empresa-1", contratoId: "610003" }, p.versao)).toMatchObject({ ok: false, erro: expect.stringMatching(/não tem este contrato a faturar/) });
    expect(o.escritas()).toHaveLength(0);
  });

  it("o lote: a prévia lista o que o Omie vai faturar; confirmar fatura e marca; confirmar de novo não fatura duas vezes", async () => {
    const p = await fluxo.prepararLoteDosContratos(deps(), ctx(), "empresa-1");
    if (!p.ok) throw new Error(p.erro);
    expect(p.versao).toBe("610001");
    expect(p.previas[0]!.titulo).toBe("Faturar 1 contrato do mês no Omie");
    const r1 = await fluxo.faturarLoteNoOmie(deps(), ctx(), "empresa-1", p.versao);
    expect(r1).toMatchObject({ ok: true, mensagem: expect.stringMatching(/1 contrato/) });
    expect(o.chamadas.find((c) => c.call === "FaturarLoteContrato")!.param.cCodIntLote).toBe(p.codigos[0]);
    expect(b.espelho.get("610001")!.faturadoNoMes).toBe("2026-12");
    const r2 = await fluxo.faturarLoteNoOmie(deps(), ctx(), "empresa-1", p.versao);
    expect(r2).toMatchObject({ ok: true, mensagem: expect.stringMatching(/nada foi faturado de novo/) });
    expect(o.chamadas.filter((c) => c.call === "FaturarLoteContrato")).toHaveLength(2);
    expect(respostaDasContas(o.contas, "financas/mf", "ListarMovimentos", {}).corpo).toMatchObject({ nRegistros: 1 });
  });
});

// ─── Permissão e isolamento ─────────────────────────────────────────────────

describe("quem grava", () => {
  it("pessoa de outro setor, Diretoria e módulo desligado são recusados antes de qualquer chamada", async () => {
    const outro = ctx({ sectors: ["fiscal"] });
    expect(await fluxo.prepararInclusaoDoContrato(deps(), outro, form())).toMatchObject({ ok: false, erro: expect.stringMatching(/setor que opera/) });
    expect(await fluxo.prepararSituacaoDoContrato(deps(), ctx({ role: "READONLY", sectors: [] }), { companyId: "empresa-1", contratoId: "610002", acao: "ativar" })).toMatchObject({ ok: false });
    modulo.ligado = false;
    expect(await fluxo.prepararFaturamentoDoContrato(deps(), ctx(), { companyId: "empresa-1", contratoId: "610001" })).toMatchObject({ ok: false, erro: expect.stringMatching(/não está ligado/) });
    // A confirmação também passa pela porta (a base), mesmo com a versão certa.
    modulo.ligado = true;
    const p = await fluxo.prepararSituacaoDoContrato(deps(), ctx(), { companyId: "empresa-1", contratoId: "610002", acao: "ativar" });
    if (!p.ok) throw new Error(p.erro);
    expect(await fluxo.mudarSituacaoNoOmie(deps(), outro, { companyId: "empresa-1", contratoId: "610002", acao: "ativar" }, p.versao)).toMatchObject({ ok: false });
    expect(o.chamadas).toHaveLength(0);
  });

  it("o contrato de outro escritório não existe para quem pede", async () => {
    expect(await fluxo.prepararSituacaoDoContrato(deps(), ctx({ tenantId: "t-2" }), { companyId: "empresa-1", contratoId: "610002", acao: "ativar" })).toMatchObject({ ok: false });
    expect(await fluxo.prepararAlteracaoDoContrato(deps(), ctx(), { ...form({ contratoId: "610001" }), companyId: "empresa-de-outro" })).toMatchObject({ ok: false });
    expect(o.chamadas).toHaveLength(0);
  });

  it("a tela do contrato lê o espelho (próximo faturamento depois de faturado)", () => {
    const e = b.espelho.get("610001")!;
    const naTela = contratoNaTela(e.contrato, { cliente: e.cliente, clienteDocumento: null, frequenciaRotulo: "Mensal", faturadoNoMes: "2026-12" }, HOJE);
    expect(naTela.proximo).toEqual({ dataKey: "2027-01-05", atrasado: false });
  });
});
