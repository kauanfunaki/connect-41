import { beforeEach, describe, expect, it, vi } from "vitest";
import { chamarOmieNaFila } from "./fila";
import { ErroDoOmie } from "./cliente";

// O espelho dos Contratos de serviço (08/12/2026, FUN-1262): a leitura do Omie
// (pelo Omie de bolso do localhost) e o banco de mentira — nenhuma conta do
// Omie e nenhum banco de verdade são tocados.

vi.mock("./emissaoServidor", () => ({
  contaDaEmpresa: vi.fn(async (_t: string, companyId: string) =>
    companyId === "sem-conta" ? { ok: false, erro: "Esta empresa não tem conta do Omie cadastrada." } : { ok: true, conta: { cred: { appKey: "chave", appSecret: "segredo" }, empresa: { id: companyId, nome: "Empresa" } } }
  ),
}));
vi.mock("./fila", () => ({ chamarOmieNaFila: vi.fn(), idDaConta: () => "conta-de-teste", pausaPedidaPeloOmie: () => null }));
const omie = vi.mocked(chamarOmieNaFila);

type Linha = Record<string, unknown>;
const banco = vi.hoisted(() => ({ leituras: new Map<string, Linha>(), contratos: [] as Linha[], contas: [] as Linha[] }));

vi.mock("@/lib/prisma", () => {
  const casa = (l: Linha, where: Linha) => Object.entries(where).every(([k, v]) => (v && typeof v === "object" && "in" in (v as Linha) ? ((v as { in: unknown[] }).in).includes(l[k]) : v && typeof v === "object" ? true : l[k] === v));
  const leitura = {
    findUnique: vi.fn(async ({ where }: { where: { companyId: string } }) => banco.leituras.get(where.companyId) ?? null),
    findFirst: vi.fn(async ({ where }: { where: { companyId: string; tenantId: string } }) => {
      const l = banco.leituras.get(where.companyId);
      return l && l.tenantId === where.tenantId ? l : null;
    }),
    upsert: vi.fn(async ({ where, create, update }: { where: { companyId: string }; create: Linha; update: Linha }) => {
      const atual = banco.leituras.get(where.companyId);
      const nova = atual ? { ...atual, ...update } : { truncated: false, contractCount: 0, lastSuccessAt: null, finishedAt: null, error: null, ...create };
      banco.leituras.set(where.companyId, nova);
      return nova;
    }),
    update: vi.fn(async ({ where, data }: { where: { companyId: string }; data: Linha }) => {
      const atual = banco.leituras.get(where.companyId);
      if (!atual) throw new Error("linha da leitura não existe");
      banco.leituras.set(where.companyId, { ...atual, ...data });
      return banco.leituras.get(where.companyId);
    }),
  };
  const contratos = {
    deleteMany: vi.fn(async ({ where }: { where: Linha }) => {
      banco.contratos = banco.contratos.filter((l) => !casa(l, where));
      return { count: 0 };
    }),
    createMany: vi.fn(async ({ data }: { data: Linha[] }) => {
      banco.contratos.push(...data);
      return { count: data.length };
    }),
    findMany: vi.fn(async ({ where }: { where: Linha }) => banco.contratos.filter((l) => casa(l, where))),
    findFirst: vi.fn(async ({ where }: { where: Linha }) => banco.contratos.find((l) => casa(l, where)) ?? null),
    upsert: vi.fn(async ({ where, create, update }: { where: { companyId_omieContractId: Linha }; create: Linha; update: Linha }) => {
      const atual = banco.contratos.find((l) => casa(l, where.companyId_omieContractId));
      if (atual) Object.assign(atual, update);
      else banco.contratos.push({ ...create });
      return atual ?? create;
    }),
    updateMany: vi.fn(async ({ where, data }: { where: Linha; data: Linha }) => {
      for (const l of banco.contratos.filter((x) => casa(x, where))) Object.assign(l, data);
      return { count: 1 };
    }),
  };
  const vazio = { findMany: vi.fn(async () => []) };
  const prisma = {
    omieServiceContractRead: leitura,
    omieServiceContract: contratos,
    financeEntry: { findMany: vi.fn(async ({ where }: { where: Linha }) => banco.contas.filter((l) => l.tenantId === where.tenantId && l.companyId === where.companyId && l.omieContractId)) },
    financeCategory: vazio,
    financeProject: vazio,
    costCenter: vazio,
    bankAccount: vazio,
    company: { findFirst: vi.fn(async () => ({ name: "Empresa", displayName: null })) },
    $transaction: vi.fn(async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma)),
  };
  return { getPrisma: () => prisma };
});

const { lerContratosDoOmie, espelhoDosContratos, esquecerLeiturasDosContratos, dadosDosContratos } = await import("./contratosServidor");
const { novoEstadoDosContratos, respostaDosContratos, semearDosContratos } = await import("./simuladoDosContratos");
const { lerContrato } = await import("./contratos");

const AGORA = new Date("2026-12-08T15:00:00Z");

const cadastro = (id: number, situacao: string, cliente = 9003) => ({
  cabecalho: { nCodCtr: id, nCodCli: cliente, cNumCtr: `CT-${id}`, cCodSit: situacao, dVigInicial: "01/01/2026", dVigFinal: "", nDiaFat: 5, nValTotMes: 1500, cTipoFat: "03" },
  infAdic: { cCodCateg: "1.01.01", nCodProj: 7002 },
  itensContrato: [{ itemCabecalho: { codItem: 1, codServico: 630001, quant: 1, valorUnit: 1500 }, itemDescrServ: { descrCompleta: "Manutenção" } }],
});

function omieDeBolso() {
  const estado = novoEstadoDosContratos();
  semearDosContratos(estado, { contratoCadastro: [cadastro(610001, "10"), cadastro(610002, "00")] });
  estado.contratos.get("610001")!.faturadoEm = "2026-12-05";
  omie.mockImplementation(async (_cred, modulo, call, param) => {
    if (modulo === "geral/clientes") return { total_de_paginas: 1, clientes_cadastro_resumido: [{ codigo_cliente: 9003, razao_social: "CLIENTE GAMA", cnpj_cpf: "33.444.555/0001-00" }] };
    if (modulo === "servicos/contratotpfat") return { total_de_paginas: 1, cadastros: [{ cCodigo: "03", cDescricao: "Trimestral da empresa" }] };
    const r = respostaDosContratos(estado, null, modulo, call, param, AGORA);
    if (r.status !== 200) throw new ErroDoOmie(String((r.corpo as { faultstring: string }).faultstring), null, 500);
    return r.corpo;
  });
  return estado;
}

beforeEach(() => {
  esquecerLeiturasDosContratos();
  banco.leituras.clear();
  banco.contratos = [];
  banco.contas = [];
  omie.mockReset();
});

describe("a leitura dos contratos", () => {
  it("lê os contratos, o nome da frequência, o cliente e os já faturados no mês, e grava o espelho", async () => {
    omieDeBolso();
    const r = await lerContratosDoOmie("t1", "e1", "botao", { agora: AGORA });
    expect(r).toEqual({ ok: true, contratos: 2 });
    expect(omie.mock.calls.map((c) => c[2])).toEqual(["ListarContratos", "ListarTipoFatContrato", "ObterContratos", "ListarClientesResumido"]);
    const um = banco.contratos.find((l) => l.omieContractId === "610001")!;
    expect(um).toMatchObject({ tenantId: "t1", companyId: "e1", customerName: "CLIENTE GAMA", customerDocument: "33444555000100", status: "10", frequencyLabel: "Trimestral da empresa", lastBilledMonth: "2026-12", omieProjectId: "7002" });
    expect(banco.leituras.get("e1")).toMatchObject({ status: "ok", contractCount: 2, error: null });
  });

  it("com os clientes da leitura das contas, não lê os clientes de novo", async () => {
    omieDeBolso();
    await lerContratosDoOmie("t1", "e1", "madrugada", { agora: AGORA, clientes: new Map([["9003", { nome: "DA LEITURA", documento: null }]]) });
    expect(omie.mock.calls.map((c) => c[2])).not.toContain("ListarClientesResumido");
    expect(banco.contratos[0]).toMatchObject({ customerName: "DA LEITURA" });
  });

  it("sem conta do Omie, ou o Omie falhou: a leitura diz o motivo e os contratos de antes ficam", async () => {
    expect(await lerContratosDoOmie("t1", "sem-conta", "tela")).toMatchObject({ ok: false, erro: expect.stringMatching(/conta do Omie/) });
    omieDeBolso();
    await lerContratosDoOmie("t1", "e1", "tela", { agora: AGORA });
    omie.mockRejectedValueOnce(new ErroDoOmie("ERROR: Falha no Omie", null, 500));
    const r = await lerContratosDoOmie("t1", "e1", "madrugada", { agora: AGORA });
    expect(r).toMatchObject({ ok: false, erro: expect.stringMatching(/Falha no Omie/) });
    expect(banco.contratos).toHaveLength(2);
    expect(banco.leituras.get("e1")).toMatchObject({ status: "erro" });
  });

  it("o botão espera o minuto do Omie", async () => {
    omieDeBolso();
    await lerContratosDoOmie("t1", "e1", "botao", { agora: AGORA });
    banco.leituras.get("e1")!.finishedAt = new Date();
    expect(await lerContratosDoOmie("t1", "e1", "botao")).toMatchObject({ ok: false, erro: expect.stringMatching(/um minuto/) });
  });

  it("a leitura de uma empresa de outro escritório não toca a linha de lá", async () => {
    omieDeBolso();
    await lerContratosDoOmie("t1", "e1", "tela", { agora: AGORA });
    expect(await lerContratosDoOmie("t2", "e1", "tela", { agora: AGORA })).toMatchObject({ ok: false, erro: "Empresa não encontrada." });
  });
});

describe("o espelho para a tela", () => {
  it("os contratos com o próximo faturamento, os títulos ligados e só do escritório e da empresa", async () => {
    omieDeBolso();
    await lerContratosDoOmie("t1", "e1", "tela", { agora: AGORA });
    banco.contas = [
      { id: "c1", tenantId: "t1", companyId: "e1", omieContractId: "610001", dueDate: new Date("2026-11-15T12:00:00Z"), issueDate: null, amount: { toString: () => "1500.00" }, status: "PAGO", documentNumber: "SIM-1", description: null },
      { id: "c2", tenantId: "t2", companyId: "e1", omieContractId: "610001", dueDate: new Date("2026-11-15T12:00:00Z"), issueDate: null, amount: { toString: () => "9.00" }, status: "PAGO", documentNumber: null, description: null },
    ];
    const e = await espelhoDosContratos("t1", "e1", AGORA);
    expect(e.leitura).toMatchObject({ lendo: false, erro: null, gatilho: "tela" });
    const um = e.contratos.find((c) => c.id === "610001")!;
    expect(um).toMatchObject({ situacao: "ativo", cliente: "CLIENTE GAMA", frequenciaRotulo: "Trimestral da empresa", faturadoNoMes: "2026-12" });
    expect(um.proximo?.dataKey).toBe("2027-03-05");
    expect(e.titulos.get("610001")).toEqual([expect.objectContaining({ id: "c1", valorCentavos: 150000, situacao: "PAGO" })]);
    expect((await espelhoDosContratos("t2", "e1", AGORA)).contratos).toEqual([]);
  });

  it("a gravação relida entra no espelho sem perder o nome do cliente; marcar faturado", async () => {
    omieDeBolso();
    await lerContratosDoOmie("t1", "e1", "tela", { agora: AGORA });
    const alterado = lerContrato({ ...cadastro(610002, "10"), cabecalho: { ...cadastro(610002, "10").cabecalho, nDiaFat: 9 } })!;
    await dadosDosContratos.espelharContrato({ tenantId: "t1", companyId: "e1", contrato: alterado });
    const c = await dadosDosContratos.contrato("t1", "e1", "610002");
    expect(c).toMatchObject({ cliente: "CLIENTE GAMA", contrato: { diaDoFaturamento: 9, situacaoCodigo: "10" } });
    await dadosDosContratos.marcarFaturados({ tenantId: "t1", companyId: "e1", ids: ["610002"], mes: "2026-12" });
    expect((await dadosDosContratos.contrato("t1", "e1", "610002"))?.faturadoNoMes).toBe("2026-12");
    expect(await dadosDosContratos.contrato("t2", "e1", "610002")).toBeNull();
  });
});
