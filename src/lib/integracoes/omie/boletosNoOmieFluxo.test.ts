import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContext } from "@/lib/auth/context";

// Boletos e PIX pelo Omie (08/12/2026, FUN-1263), com o Omie de bolso do
// localhost (`simuladoDasContas.ts` e `simuladoDosBoletos.ts`) no lugar do
// Omie — nenhuma chamada sai daqui — e o banco do Connect numa memória.

const logAudit = vi.fn<(a: unknown) => Promise<void>>(async () => undefined);
vi.mock("@/lib/audit", () => ({ logAudit: (a: unknown) => logAudit(a) }));
vi.mock("@/lib/modules", () => ({ isModuleEnabled: async () => true, setoresDoModulo: async () => ["bpo"] }));
vi.mock("@/lib/empresas/focoServidor", () => ({ recusaDoFoco: async () => null }));
vi.mock("./emissaoServidor", () => ({
  contaDaEmpresa: async (_t: string, companyId: string) => ({ ok: true, conta: { cred: { appKey: `conta-${companyId}`, appSecret: "s" }, empresa: { id: companyId, nome: "Empresa de teste" } } }),
}));

const fluxo = await import("./boletosNoOmieFluxo");
const { esquecerFilasEPausas } = await import("./fila");
const { novoEstadoDasContas, respostaDasContas, semearDasContas } = await import("./simuladoDasContas");
type Titulo = import("./boletosNoOmieFluxo").TituloDoBoleto;
type Dados = import("./boletosNoOmieFluxo").DadosDosBoletos;
type BoletoNoConnect = import("./boletosNoOmieFluxo").BoletoNoConnect;

// ─── O Omie de bolso ────────────────────────────────────────────────────────

function omie() {
  const estado = novoEstadoDasContas();
  const mov = (id: number, valor: number, venc: string, cc: number) => ({
    detalhes: { nCodTitulo: id, cNatureza: "R", cStatus: "A VENCER", nValorTitulo: valor, dDtVenc: venc, dDtEmissao: "01/12/2026", cCodCateg: "1.01.01", nCodCC: cc, nCodCliente: 9003 },
    resumo: { cLiquidado: "N", nValPago: 0, nValAberto: valor },
  });
  semearDasContas(estado, { movimentos: [mov(555105, 5000, "18/12/2026", 4455001), mov(555106, 2500, "28/12/2026", 4455001), mov(555107, 1800, "30/12/2026", 0), mov(555108, 950, "31/12/2026", 4455002)] });
  const chamadas: { modulo: string; call: string; param: Record<string, unknown> }[] = [];
  const recusar = new Map<string, string>();
  const f = (async (url: string, init: RequestInit) => {
    const modulo = url.replace(/^https?:\/\/[^/]+\/api\/v1\//, "").replace(/\/+$/, "");
    const { call, param } = JSON.parse(String(init.body)) as { call: string; param: Record<string, unknown>[] };
    chamadas.push({ modulo, call, param: param[0]! });
    const responder = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });
    if (recusar.has(call)) return responder({ faultstring: recusar.get(call), faultcode: "SOAP-ENV:Client-8" }, 500);
    const r = respostaDasContas(estado, modulo, call, param[0]!);
    return responder(r.corpo, r.status);
  }) as unknown as typeof fetch;
  const gravacoes = (metodo: string) => chamadas.filter((c) => c.call === metodo);
  return { estado, chamadas, gravacoes, recusar, f };
}

// ─── O banco do Connect, na memória ─────────────────────────────────────────

const CONTA_COM_BOLETO = { id: "banco-1", nome: "Banco simulado 12345-6", omieAccountId: "4455001" };
const CONTA_SEM_COBRANCA = { id: "banco-2", nome: "Banco sem cobrança 99999-0", omieAccountId: "4455002" };

function banco() {
  const titulos = new Map<string, Titulo>();
  const enviados: { entryId: string; para: string }[] = [];
  const base = (id: string, omieTitleId: string, valor: number, venc: string, conta: Titulo["contaCorrente"]): Titulo => ({
    id,
    tenantId: "t-1",
    companyId: "empresa-1",
    empresaNome: "Empresa Simulada",
    kind: "RECEBER",
    omieTitleId,
    omieMovementId: null,
    viradaEm: null,
    contraparte: "CLIENTE GAMA",
    valorCentavos: valor,
    vencimentoKey: venc,
    baixadoCentavos: 0,
    status: "CONFERIDO",
    aprovacao: "NAO_REQUER",
    categoria: { id: "cat-r", nome: "Venda", omieCode: "1.01.01" },
    projeto: null,
    centro: null,
    rateio: [],
    contaCorrente: conta,
    sacado: { nome: "CLIENTE GAMA", email: "financeiro@gama.exemplo" },
    numeroDocumento: "SIM",
    boleto: null,
  });
  titulos.set("e-105", base("e-105", "555105", 500000, "2026-12-18", CONTA_COM_BOLETO));
  titulos.set("e-106", base("e-106", "555106", 250000, "2026-12-28", CONTA_COM_BOLETO));
  titulos.set("e-107", base("e-107", "555107", 180000, "2026-12-30", null));
  titulos.set("e-108", base("e-108", "555108", 95000, "2026-12-31", CONTA_SEM_COBRANCA));
  titulos.set("e-outra", { ...base("e-outra", "555105", 1000, "2026-12-30", CONTA_COM_BOLETO), tenantId: "t-2" });

  const vazio = (): BoletoNoConnect => ({
    situacao: null,
    origem: "CONNECT",
    numero: null,
    numeroBancario: null,
    codigoBarras: null,
    linhaDigitavel: null,
    emissaoKey: null,
    vencimentoKey: null,
    link: null,
    linkAte: null,
    remessaEm: null,
    enviadoEm: null,
    enviadoPara: null,
    pix: null,
  });

  const dados: Dados = {
    titulo: async (tenantId, id) => {
      const t = titulos.get(id);
      return t && t.tenantId === tenantId ? structuredClone(t) : null;
    },
    espelharTitulo: async (p) => {
      const t = titulos.get(p.entryId!)!;
      t.valorCentavos = p.consultado.valorCentavos;
      if (p.consultado.vencimentoKey) t.vencimentoKey = p.consultado.vencimentoKey;
      return { entryId: t.id };
    },
    espelharBoleto: async (p) => {
      const t = titulos.get(p.entryId)!;
      const b = t.boleto ?? vazio();
      if (b.situacao === "CANCELADO" && p.situacao === "GERADO") Object.assign(b, { remessaEm: null, enviadoEm: null, numero: null, codigoBarras: null, linhaDigitavel: null });
      b.situacao = p.situacao;
      if (!t.boleto) b.origem = p.origem;
      if (p.boleto) {
        b.numero = p.boleto.numero ?? b.numero;
        b.numeroBancario = p.boleto.numeroBancario ?? b.numeroBancario;
        b.codigoBarras = p.boleto.codigoBarras ?? b.codigoBarras;
        b.linhaDigitavel = p.boleto.linhaDigitavel ?? b.linhaDigitavel;
        if (p.boleto.link) Object.assign(b, { link: p.boleto.link, linkAte: p.linkAte });
      }
      if (p.vencimentoKey) b.vencimentoKey = p.vencimentoKey;
      if (p.limparRemessa) b.remessaEm = null;
      if (p.jaNaRemessaEm) b.remessaEm = p.jaNaRemessaEm;
      if (p.situacao === "CANCELADO") Object.assign(b, { link: null, linkAte: null });
      t.boleto = b;
    },
    espelharPix: async (p) => {
      const t = titulos.get(p.entryId)!;
      t.boleto = { ...(t.boleto ?? vazio()), pix: { ...p.pix } };
    },
    registrarEnvio: async (p) => {
      enviados.push({ entryId: p.entryId, para: p.para });
    },
    marcarRemessa: async (p) => {
      const feitos: { entryId: string; companyId: string }[] = [];
      for (const id of p.entryIds) {
        const t = titulos.get(id);
        if (t?.tenantId === p.tenantId && t.boleto?.situacao === "GERADO" && !t.boleto.remessaEm) {
          t.boleto.remessaEm = p.agora;
          feitos.push({ entryId: id, companyId: t.companyId });
        }
      }
      return feitos;
    },
    empresasDosTitulos: async (tenantId, ids) => [...new Set(ids.map((id) => titulos.get(id)).filter((t) => t?.tenantId === tenantId).map((t) => t!.companyId))],
  };
  return { dados, titulos, enviados };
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
const enviarEmail = vi.fn<(e: import("./boletosNoOmieFluxo").EmailDoBoleto) => Promise<{ ok: true } | { ok: false; erro: string }>>(async () => ({ ok: true }));
const deps = () => ({ dados: b.dados, hojeKey: "2026-12-08", fetch: o.f, enviarEmail, agora: () => new Date("2026-12-08T15:00:00Z") });

beforeEach(() => {
  esquecerFilasEPausas();
  logAudit.mockClear();
  enviarEmail.mockClear();
  o = omie();
  b = banco();
});

const boletoNoOmie = (id: string) => o.estado.contas.get(id)!.boleto;

async function gerar(entryId: string, quem = ctx()) {
  const previa = await fluxo.prepararBoleto(deps(), quem, entryId);
  if (!previa.ok) throw new Error(previa.erro);
  return { previa, r: await fluxo.gerarBoleto(deps(), quem, entryId, previa.versao) };
}

// ─── Gerar ──────────────────────────────────────────────────────────────────

describe("gerar o boleto pelo Omie", () => {
  it("a prévia diz a conta corrente e o vencimento; gerar chama o GerarBoleto uma vez e o Connect guarda o número, a linha digitável e o link", async () => {
    const { previa, r } = await gerar("e-105");
    expect(previa.previas[0]).toMatchObject({ titulo: "Gerar o boleto no Omie", acao: "conta_receber.boleto.gerar" });
    expect(Object.fromEntries(previa.previas[0]!.mudancas.map((m) => [m.rotulo, m.depois]))).toMatchObject({ "Conta corrente": "Banco simulado 12345-6", Vencimento: "18/12/2026" });
    expect(r).toMatchObject({ ok: true });
    expect(o.gravacoes("GerarBoleto")).toEqual([expect.objectContaining({ modulo: "financas/contareceberboleto", param: { nCodTitulo: 555105 } })]);
    const t = b.titulos.get("e-105")!;
    expect(t.boleto).toMatchObject({ situacao: "GERADO", origem: "CONNECT", numero: boletoNoOmie("555105")!.numero, vencimentoKey: "2026-12-18", remessaEm: null });
    expect(t.boleto!.linhaDigitavel).toMatch(/^\d{5}\.\d{5} \d{5}\.\d{6} \d{5}\.\d{6} \d \d{14}$/);
    expect(t.boleto!.link).toMatch(/^https:\/\/boleto\.simulado\.invalid\//);
    // A releitura é o Consultar do título; a auditoria leva a gravação.
    expect(o.chamadas.at(-1)).toMatchObject({ call: "ConsultarContaReceber" });
    expect(logAudit.mock.calls.at(-1)![0]).toMatchObject({ action: "integration.omie.gravacao", ok: true, entityId: "e-105", metadata: { acao: "conta_receber.boleto.gerar", metodo: "GerarBoleto" } });
  });

  it("não gera em dobro: confirmar a mesma prévia de novo, ou duas abas ao mesmo tempo, chamam o GerarBoleto uma vez só", async () => {
    const previa = await fluxo.prepararBoleto(deps(), ctx(), "e-105");
    if (!previa.ok) throw new Error(previa.erro);
    const [a, c] = await Promise.all([fluxo.gerarBoleto(deps(), ctx(), "e-105", previa.versao), fluxo.gerarBoleto(deps(), ctx(), "e-105", previa.versao)]);
    expect([a.ok, c.ok].sort()).toEqual([false, true]);
    expect([a, c].find((x) => !x.ok)).toMatchObject({ erro: expect.stringMatching(/já tem boleto/) });
    const de_novo = await fluxo.gerarBoleto(deps(), ctx(), "e-105", previa.versao);
    expect(de_novo).toMatchObject({ ok: false });
    expect(o.gravacoes("GerarBoleto")).toHaveLength(1);
    // E o título com boleto nem chega à prévia.
    expect(await fluxo.prepararBoleto(deps(), ctx(), "e-105")).toMatchObject({ ok: false, erro: expect.stringMatching(/já tem boleto/) });
  });

  it("boleto gerado direto no Omie depois da última leitura: o Connect traz o de lá e não gera outro", async () => {
    o.estado.contas.get("555106")!.boleto = { numero: "00000777", numeroBancario: "1", codigoBarras: "", emissao: "07/12/2026", vencimento: "28/12/2026", cancelado: false };
    const { r } = await gerar("e-106");
    expect(r).toMatchObject({ ok: true, mensagem: expect.stringMatching(/já tinha boleto no Omie \(nº 00000777\)/) });
    expect(o.gravacoes("GerarBoleto")).toEqual([]);
    expect(r).toMatchObject({ mensagem: expect.stringMatching(/não entra em "Esperando remessa"/) });
    // Nasceu no Omie: a remessa dele é feita lá (medição de 09/12, D3).
    expect(b.titulos.get("e-106")!.boleto).toMatchObject({ situacao: "GERADO", origem: "OMIE", numero: "00000777", remessaEm: new Date("2026-12-08T15:00:00Z") });
  });

  it("título sem conta corrente é recusado antes do GerarBoleto", async () => {
    expect(await fluxo.prepararBoleto(deps(), ctx(), "e-107")).toMatchObject({ ok: false, erro: expect.stringMatching(/não tem conta corrente com cobrança/) });
    expect(o.gravacoes("GerarBoleto")).toEqual([]);
  });

  it("a conta que não emite boleto não é consultada antes (o bol_sn não diz isso, medição de 09/12): o Omie recusa no GerarBoleto, com o erro dele traduzido", async () => {
    const previa = await fluxo.prepararBoleto(deps(), ctx(), "e-108");
    if (!previa.ok) throw new Error(previa.erro);
    const r = await fluxo.gerarBoleto(deps(), ctx(), "e-108", previa.versao);
    expect(r).toMatchObject({ ok: false, erro: expect.stringMatching(/^O Omie recusou a gravação: A conta corrente do título não está configurada para emitir boletos!/) });
    expect(o.gravacoes("GerarBoleto")).toEqual([expect.objectContaining({ param: { nCodTitulo: 555108 } })]);
    expect(o.chamadas.filter((c) => c.modulo === "geral/contacorrente")).toEqual([]);
    expect(b.titulos.get("e-108")!.boleto).toBeNull();
  });

  it("o erro do Omie volta traduzido, sem o \"ERROR:\", e a recusa fica na auditoria", async () => {
    o.recusar.set("GerarBoleto", "ERROR: Carteira de cobrança não configurada para a conta corrente!");
    const { r } = await gerar("e-105");
    expect(r).toMatchObject({ ok: false, erro: "O Omie recusou a gravação: Carteira de cobrança não configurada para a conta corrente!" });
    expect(b.titulos.get("e-105")!.boleto).toBeNull();
    expect(logAudit.mock.calls.at(-1)![0]).toMatchObject({ action: "integration.omie.gravacao", ok: false });
  });

  it("só conta a receber lida do Omie, em aberto", async () => {
    b.titulos.get("e-105")!.status = "PAGO";
    expect(await fluxo.prepararBoleto(deps(), ctx(), "e-105")).toMatchObject({ ok: false, erro: expect.stringMatching(/já recebido/) });
    b.titulos.get("e-106")!.viradaEm = new Date();
    expect(await fluxo.prepararBoleto(deps(), ctx(), "e-106")).toMatchObject({ ok: false, erro: expect.stringMatching(/não é lida do Omie/) });
  });
});

// ─── Lote ───────────────────────────────────────────────────────────────────

describe("gerar o boleto das marcadas", () => {
  it("as que podem vão; as que não podem ficam de fora com o motivo, e o lote segue", async () => {
    await gerar("e-106");
    o.chamadas.length = 0;
    const previa = await fluxo.prepararLoteDeBoletos(deps(), ctx(), ["e-105", "e-106", "e-107", "e-108"]);
    if (!previa.ok) throw new Error(previa.erro);
    // A conta do SIM-108 não emite boleto, mas quem diz é o Omie no GerarBoleto.
    expect(previa.previas).toHaveLength(2);
    expect(previa.fora.map((x) => [x.id, x.motivo.slice(0, 30)])).toEqual([
      ["e-106", expect.stringMatching(/^Este título já tem boleto/)],
      ["e-107", expect.stringMatching(/^Este título não tem conta corr/)],
    ]);
    const r = await fluxo.gerarLoteDeBoletos(deps(), ctx(), previa.versao);
    expect(r).toEqual({
      ok: true,
      gerados: 1,
      recusados: [{ id: "e-108", contraparte: "CLIENTE GAMA", numero: "SIM", motivo: expect.stringMatching(/não está configurada para emitir boletos/) }],
    });
    expect(b.titulos.get("e-108")!.boleto).toBeNull();
    // Repetir o mesmo lote não gera de novo.
    expect(await fluxo.gerarLoteDeBoletos(deps(), ctx(), previa.versao)).toMatchObject({ ok: true, gerados: 0, recusados: [expect.objectContaining({ id: "e-105" }), expect.objectContaining({ id: "e-108" })] });
    expect(o.gravacoes("GerarBoleto").filter((c) => c.param.nCodTitulo === 555105)).toHaveLength(1);
    expect(o.chamadas.filter((c) => c.modulo === "geral/contacorrente")).toEqual([]);
  });
});

// ─── Prorrogar e cancelar ───────────────────────────────────────────────────

describe("prorrogar e cancelar", () => {
  it("prorrogar muda o vencimento do boleto e do título no Omie, volta o boleto para \"Esperando remessa\" e não repete", async () => {
    await gerar("e-105");
    b.titulos.get("e-105")!.boleto!.remessaEm = new Date();
    const previa = await fluxo.prepararProrrogacao(deps(), ctx(), "e-105", "2027-01-10");
    if (!previa.ok) throw new Error(previa.erro);
    expect(previa.previas[0]!.mudancas.map((m) => [m.antes, m.depois])).toEqual([["18/12/2026", "10/01/2027"]]);
    expect(await fluxo.prorrogarBoleto(deps(), ctx(), "e-105", "2027-01-10", previa.versao)).toMatchObject({ ok: true });
    expect(o.gravacoes("ProrrogarBoleto")).toEqual([expect.objectContaining({ param: { nCodTitulo: 555105, dDtVenc: "10/01/2027" } })]);
    const t = b.titulos.get("e-105")!;
    expect(t.boleto).toMatchObject({ vencimentoKey: "2027-01-10", remessaEm: null });
    expect(t.vencimentoKey).toBe("2027-01-10");
    expect(await fluxo.prorrogarBoleto(deps(), ctx(), "e-105", "2027-01-10", previa.versao)).toMatchObject({ ok: false });
    expect(o.gravacoes("ProrrogarBoleto")).toHaveLength(1);
    expect(await fluxo.prepararProrrogacao(deps(), ctx(), "e-105", "2026-12-01")).toMatchObject({ ok: false, erro: expect.stringMatching(/antes de hoje/) });
  });

  it("cancelar é do administrador do setor; cancela uma vez só e o título continua em aberto", async () => {
    await gerar("e-105");
    expect(await fluxo.prepararCancelamento(deps(), ctx(), "e-105")).toMatchObject({ ok: false, erro: expect.stringMatching(/administrador/) });
    const previa = await fluxo.prepararCancelamento(deps(), adminDoSetor(), "e-105");
    if (!previa.ok) throw new Error(previa.erro);
    expect(previa.previas[0]!.tipo).toBe("desfazer");
    // Usuário comum com a versão na mão também é recusado, na base.
    expect(await fluxo.cancelarBoleto(deps(), ctx(), "e-105", previa.versao)).toMatchObject({ ok: false });
    expect(await fluxo.cancelarBoleto(deps(), adminDoSetor(), "e-105", previa.versao)).toMatchObject({ ok: true });
    expect(await fluxo.cancelarBoleto(deps(), adminDoSetor(), "e-105", previa.versao)).toMatchObject({ ok: false });
    expect(o.gravacoes("CancelarBoleto")).toHaveLength(1);
    expect(b.titulos.get("e-105")!.boleto!.situacao).toBe("CANCELADO");
    expect(o.estado.contas.get("555105")!.cancelada).toBe(false);
    // Cancelado, pode gerar outro.
    const { r } = await gerar("e-105");
    expect(r).toMatchObject({ ok: true });
    expect(o.gravacoes("GerarBoleto")).toHaveLength(2);
  });
});

// ─── PIX ────────────────────────────────────────────────────────────────────

describe("PIX pelo Omie", () => {
  it("gera com o código da prévia (repetir não duplica) e cancela sem excluir a conta a receber", async () => {
    const previa = await fluxo.prepararPix(deps(), ctx(), "e-105");
    if (!previa.ok) throw new Error(previa.erro);
    const codigo = previa.codigos[0]!;
    expect(await fluxo.gerarPix(deps(), ctx(), "e-105", codigo, previa.versao)).toMatchObject({ ok: true });
    expect(o.gravacoes("GerarPix")).toEqual([expect.objectContaining({ param: { cCodIntPix: codigo, nCodTitulo: 555105, vValor: 5000 } })]);
    expect(b.titulos.get("e-105")!.boleto!.pix).toMatchObject({ situacao: "REGISTRADO", codigoDeIntegracao: codigo, copiaCola: expect.stringMatching(/^000201/) });
    // A segunda vez, com a mesma prévia: recusa antes do Omie (já tem PIX).
    expect(await fluxo.gerarPix(deps(), ctx(), "e-105", codigo, previa.versao)).toMatchObject({ ok: false });
    expect(o.gravacoes("GerarPix")).toHaveLength(1);

    const cancelar = await fluxo.prepararCancelarPix(deps(), adminDoSetor(), "e-105");
    if (!cancelar.ok) throw new Error(cancelar.erro);
    expect(await fluxo.cancelarPix(deps(), adminDoSetor(), "e-105", cancelar.versao)).toMatchObject({ ok: true });
    expect(o.gravacoes("CancelarPix")[0]!.param).toMatchObject({ lDel: false });
    expect(o.estado.contas.get("555105")!.cancelada).toBe(false);
    expect(b.titulos.get("e-105")!.boleto!.pix!.situacao).toBe("CANCELADO");
  });

  it("o mesmo código de novo, com o espelho ainda sem o PIX (a releitura falhou), vira \"já existia\" e não cria outro", async () => {
    const previa = await fluxo.prepararPix(deps(), ctx(), "e-106");
    if (!previa.ok) throw new Error(previa.erro);
    await fluxo.gerarPix(deps(), ctx(), "e-106", previa.codigos[0]!, previa.versao);
    b.titulos.get("e-106")!.boleto = null;
    const r = await fluxo.gerarPix(deps(), ctx(), "e-106", previa.codigos[0]!, previa.versao);
    expect(r).toMatchObject({ ok: true, mensagem: expect.stringMatching(/nada foi duplicado/) });
    expect(o.estado.contas.get("555106")!.pix).toHaveLength(1);
  });
});

// ─── Mandar ao cliente, abrir o PDF ─────────────────────────────────────────

describe("mandar ao cliente", () => {
  it("manda o link, a linha digitável e o PIX pelo e-mail do escritório e fica na auditoria", async () => {
    await gerar("e-105");
    const r = await fluxo.enviarAoCliente(deps(), ctx(), "e-105", "financeiro@gama.exemplo; pagar@gama.exemplo");
    expect(r).toMatchObject({ ok: true, mensagem: "Mandado para financeiro@gama.exemplo, pagar@gama.exemplo." });
    const t = b.titulos.get("e-105")!;
    expect(enviarEmail.mock.calls[0]![0]).toMatchObject({
      tenantId: "t-1",
      para: ["financeiro@gama.exemplo", "pagar@gama.exemplo"],
      empresaNome: "Empresa Simulada",
      sacadoNome: "CLIENTE GAMA",
      valorCentavos: 500000,
      vencimentoKey: "2026-12-18",
      linhaDigitavel: t.boleto!.linhaDigitavel,
      linkDoBoleto: t.boleto!.link,
    });
    // O link guardado ainda vale: não pede outro ao Omie.
    expect(o.gravacoes("ObterBoleto")).toEqual([]);
    expect(b.enviados).toEqual([{ entryId: "e-105", para: "financeiro@gama.exemplo, pagar@gama.exemplo" }]);
    expect(logAudit.mock.calls.at(-1)![0]).toMatchObject({ action: "finance.boleto_enviado", ok: true, entityId: "e-105" });
  });

  it("e-mail inválido, título sem boleto e outro escritório são recusados sem enviar", async () => {
    expect(await fluxo.enviarAoCliente(deps(), ctx(), "e-105", "a@b.c")).toMatchObject({ ok: false, erro: expect.stringMatching(/Gere o boleto/) });
    await gerar("e-105");
    expect(await fluxo.enviarAoCliente(deps(), ctx(), "e-105", "sem-arroba")).toMatchObject({ ok: false, erro: expect.stringMatching(/inválido/) });
    expect(await fluxo.enviarAoCliente(deps(), ctx({ tenantId: "t-2", homeTenantId: "t-2" }), "e-105", "a@b.com")).toMatchObject({ ok: false, erro: "Lançamento não encontrado." });
    expect(enviarEmail).not.toHaveBeenCalled();
  });

  it("com o link vencido, \"Abrir PDF\" pede outro ao Omie (ObterBoleto)", async () => {
    await gerar("e-105");
    b.titulos.get("e-105")!.boleto!.linkAte = new Date("2026-12-01T00:00:00Z");
    const r = await fluxo.obterBoleto(deps(), ctx(), "e-105");
    expect(r).toMatchObject({ ok: true, link: expect.stringMatching(/^https:\/\//) });
    expect(o.gravacoes("ObterBoleto")).toHaveLength(1);
  });
});

// ─── Esperando remessa ──────────────────────────────────────────────────────

describe("esperando remessa", () => {
  it("marcar tira da lista os boletos gerados, uma vez só, com auditoria", async () => {
    await gerar("e-105");
    expect(await fluxo.marcarRemessa(deps(), ctx(), ["e-105", "e-106"])).toEqual({ ok: true, marcados: 1 });
    expect(b.titulos.get("e-105")!.boleto!.remessaEm).not.toBeNull();
    expect(logAudit.mock.calls.at(-1)![0]).toMatchObject({ action: "finance.boleto_remessa", entityId: "e-105" });
    expect(await fluxo.marcarRemessa(deps(), ctx(), ["e-105"])).toEqual({ ok: true, marcados: 0 });
  });
});

// ─── Permissão ──────────────────────────────────────────────────────────────

describe("permissão", () => {
  it("outro setor, Diretoria e assinatura em leitura são recusados antes do Omie", async () => {
    for (const quem of [ctx({ sectors: ["fiscal"] }), ctx({ role: "READONLY", sectors: [] }), ctx({ subscriptionReadOnly: true })]) {
      expect(await fluxo.prepararBoleto(deps(), quem, "e-105")).toMatchObject({ ok: false });
      expect(await fluxo.prepararPix(deps(), quem, "e-105")).toMatchObject({ ok: false });
      expect(await fluxo.marcarRemessa(deps(), quem, ["e-105"])).toMatchObject({ ok: false });
    }
    expect(o.chamadas).toEqual([]);
  });
});
