import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// O caminho inteiro da emissão com o banco simulado e um Omie de mentira —
// nenhuma chamada sai daqui. As respostas do Omie seguem a documentação
// (13/10/2026); quando a prévia mostrar a resposta real, os casos se ajustam.

type Linha = Record<string, unknown> & { id: string };

const banco = {
  conexoes: [] as { tenantId: string; instanceKey: string; enabled: boolean; configEnc: string }[],
  empresas: [] as { id: string; tenantId: string; name: string; displayName: string | null; cnpj: string | null; cpf: string | null }[],
  emissoes: [] as Linha[],
  documentos: [] as Linha[],
  // Os cadastros do Omie espelhados no Connect (MEL-1292).
  categorias: [] as { name: string; omieCode: string | null; companyId: string | null }[],
  projetos: [] as { name: string; omieCode: string | null }[],
  centros: [] as { name: string; omieCode: string | null }[],
};
let proximoId = 1;

function bate(linha: Record<string, unknown>, where: Record<string, unknown>): boolean {
  return Object.entries(where).every(([k, v]) => {
    if (v && typeof v === "object" && !Array.isArray(v) && !(v instanceof Date)) {
      const o = v as Record<string, unknown>;
      if ("in" in o) return (o.in as unknown[]).includes(linha[k]);
      if ("gte" in o) return (linha[k] as Date) >= (o.gte as Date);
      if ("startsWith" in o) return String(linha[k]).startsWith(String(o.startsWith));
      return true;
    }
    return String(linha[k]) === String(v);
  });
}

const prisma = {
  tenantIntegration: {
    findUnique: vi.fn(async ({ where }: { where: { tenantId_integrationCode_instanceKey: { tenantId: string; instanceKey: string } } }) => {
      const w = where.tenantId_integrationCode_instanceKey;
      return banco.conexoes.find((c) => c.tenantId === w.tenantId && c.instanceKey === w.instanceKey) ?? null;
    }),
    findMany: vi.fn(async ({ where }: { where: { tenantId: string } }) => banco.conexoes.filter((c) => c.tenantId === where.tenantId)),
  },
  company: {
    findFirst: vi.fn(async ({ where }: { where: { id: string; tenantId: string } }) => banco.empresas.find((e) => e.id === where.id && e.tenantId === where.tenantId) ?? null),
    findMany: vi.fn(async ({ where }: { where: { id: { in: string[] } } }) => banco.empresas.filter((e) => where.id.in.includes(e.id))),
  },
  omieEmissao: {
    findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => banco.emissoes.find((e) => bate(e, where)) ?? null),
    create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
      const linha = { id: `emissao-${proximoId++}`, createdAt: new Date(), omieCodigoOS: null, omieNumeroOS: null, nfseNumero: null, fiscalDocumentId: null, ...data };
      banco.emissoes.push(linha);
      return linha;
    }),
    update: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
      const linha = banco.emissoes.find((e) => e.id === where.id)!;
      for (const [k, v] of Object.entries(data)) {
        if (k === "consultas") continue;
        if (k === "fiscalDocument") linha.fiscalDocumentId = (v as { connect: { id: string } }).connect.id;
        else linha[k] = v;
      }
      return linha;
    }),
    updateMany: vi.fn(async ({ where, data }: { where: Record<string, unknown>; data: Record<string, unknown> }) => {
      const alvo = banco.emissoes.filter((e) => bate(e, where));
      for (const l of alvo) Object.assign(l, data);
      return { count: alvo.length };
    }),
    findMany: vi.fn(async () => banco.emissoes.filter((e) => e.estado === "PROCESSANDO" || e.estado === "ENVIANDO")),
  },
  fiscalDocument: {
    findFirst: vi.fn(async ({ where }: { where: Record<string, unknown> }) => banco.documentos.find((d) => bate(d, where)) ?? null),
    create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => {
      const linha = { id: `doc-${proximoId++}`, ...data };
      banco.documentos.push(linha);
      return linha;
    }),
    findUnique: vi.fn(async () => null),
    updateMany: vi.fn(async ({ where, data }: { where: { id: string }; data: Record<string, unknown> }) => {
      const d = banco.documentos.find((x) => x.id === where.id);
      if (d) Object.assign(d, data);
      return { count: d ? 1 : 0 };
    }),
  },
  user: { findMany: vi.fn(async () => []) },
  financeCategory: { findMany: vi.fn(async () => banco.categorias) },
  financeProject: { findMany: vi.fn(async () => banco.projetos) },
  costCenter: { findMany: vi.fn(async () => banco.centros) },
};
vi.mock("@/lib/prisma", () => ({ getPrisma: () => prisma }));
// A configuração "cifrada" do teste é o JSON puro.
vi.mock("@/lib/integracoes/data", () => ({ lerConfig: (enc: string) => JSON.parse(enc) as Record<string, string> }));
vi.mock("./sincronizacao", () => ({ empresasDoGrupo: async () => ({ cnpjs: new Set(), porCnpj: new Map() }) }));

// ─── O Omie de mentira ──────────────────────────────────────────────────────

type Chamada = { call: string; appKey: string; param: Record<string, unknown> };
let chamadas: Chamada[] = [];
let respostas: Record<string, (param: Record<string, unknown>) => { status?: number; corpo?: unknown; falhaDeRede?: boolean }> = {};

const CNPJ_DA_CONTA = "11222333000181";

// Como na prévia real da MULTI (13/10/2026): o serviço sem categoria nem código
// municipal no cadastro, e a OS anterior com os dois.
function omiePadrao() {
  respostas = {
    ListarEmpresas: () => ({ corpo: { empresas_cadastro: [{ cnpj: "11.222.333/0001-81", razao_social: "ER DIAS COMERCIAL LTDA" }] } }),
    ListarClientes: () => ({
      corpo: {
        total_de_paginas: 1,
        clientes_cadastro: [
          { codigo_cliente_omie: 2485994, razao_social: "TOMADOR UM LTDA", cnpj_cpf: "98.765.432/0001-10", inativo: "N", bloquear_faturamento: "N" },
          { codigo_cliente_omie: 3000001, razao_social: "TOMADOR BLOQUEADO LTDA", cnpj_cpf: "55.444.333/0001-22", inativo: "N", bloquear_faturamento: "S" },
        ],
      },
    }),
    ListarCadastroServico: () => ({
      corpo: { nTotPaginas: 1, cadastros: [{ intListar: { nCodServ: 2342423 }, cabecalho: { cDescricao: "Manutenção", cCodCateg: "", cCodServMun: "", cCodLC116: "" }, info: { inativo: "N" } }] },
    }),
    ListarOS: () => ({
      corpo: {
        pagina: 1,
        osCadastro: [
          {
            Cabecalho: { nCodOS: 3100000002, cNumOS: "000122" },
            InfoCadastro: { cFaturada: "S", cCancelada: "N" },
            InformacoesAdicionais: { cCodCateg: "1.01.02" },
            ServicosPrestados: [{ nCodServico: 2342423, cCodServMun: "010701", cCodServLC116: "1.07" }],
          },
        ],
      },
    }),
    // MEL-999: as listas do grupo Pagamento, na forma da documentação (04/12/2026).
    ListarFormasPagVendas: () => ({
      corpo: {
        pagina: 1,
        total_de_paginas: 1,
        cadastros: [
          { cCodigo: "000", cDescricao: "A Vista", nQtdeParc: 1 },
          { cCodigo: "S02", cDescricao: "Para 30/60 dias", nQtdeParc: 2 },
          { cCodigo: "999", cDescricao: "Parcelas customizadas", nQtdeParc: 0 },
        ],
      },
    }),
    ListarContasCorrentes: () => ({
      corpo: {
        pagina: 1,
        total_de_paginas: 1,
        ListarContasCorrentes: [
          { nCodCC: 427619317, descricao: "Banco principal", tipo_conta_corrente: "CC", inativo: "N" },
          { nCodCC: 427619318, descricao: "Conta antiga", tipo_conta_corrente: "CC", inativo: "S" },
        ],
      },
    }),
    IncluirOS: (p) => ({ corpo: { cCodIntOS: (p.Cabecalho as { cCodIntOS: string }).cCodIntOS, nCodOS: 3156789012, cNumOS: "000123", cCodStatus: "0", cDescStatus: "OS cadastrada." } }),
    FaturarOS: () => ({ corpo: { nCodOS: 3156789012, cCodStatus: "0", cDescStatus: "OS faturada." } }),
    StatusOS: () => ({
      corpo: {
        nCodOS: 3156789012,
        cNumOS: "000123",
        cEtapa: "60",
        cFaturada: "S",
        cCancelada: "N",
        cAmbiente: "P",
        dDtFat: "13/10/2026",
        cHrFat: "10:00:00",
        ListaRpsNfse: [{ cStatusLote: "004", cStatusRps: "004", nNfse: "456", cCodVerif: "AB12", cCNPJ: CNPJ_DA_CONTA, danfe: "https://app.omie.com.br/nfse/456.pdf", xml_distr: "" }],
      },
    }),
    CancelarOS: () => ({ corpo: { nCodOS: 3156789012, cCodStatus: "0", cDescStatus: "OS cancelada." } }),
  };
}

const fetchFalso = vi.fn(async (_url: string, init: RequestInit) => {
  const corpo = JSON.parse(String(init.body)) as { call: string; app_key: string; param: Record<string, unknown>[] };
  chamadas.push({ call: corpo.call, appKey: corpo.app_key, param: corpo.param[0] });
  const r = respostas[corpo.call]?.(corpo.param[0]) ?? { status: 500, corpo: { faultstring: `método ${corpo.call} não simulado` } };
  if (r.falhaDeRede) throw new TypeError("fetch failed");
  return new Response(JSON.stringify(r.corpo ?? {}), { status: r.status ?? 200 });
});

const { emitirNfse, acompanharEmissoes, cancelarEmissao, esquecerListas, listasParaEmitir, opcoesDoTomador, outrasEmpresasDaMesmaConta } = await import(
  "./emissaoServidor"
);
const { esquecerFilasEPausas } = await import("./fila");

const PEDIDO = {
  tomadorCodigo: "2485994",
  servicoCodigo: "2342423",
  valorCentavos: 1000,
  competencia: "2026-10",
  descricao: null,
  categoria: "1.01.02",
  codigoServicoMunicipal: null,
  codigoLC116: null,
};
const AGORA = new Date("2026-10-13T15:00:00Z");

function conta(companyId: string, appKey: string) {
  return { tenantId: "t1", instanceKey: `empresa:${companyId}`, enabled: true, configEnc: JSON.stringify({ appKey, appSecret: "s" }) };
}

beforeEach(() => {
  vi.stubGlobal("fetch", fetchFalso);
  chamadas = [];
  proximoId = 1;
  omiePadrao();
  // ER DIAS é a dona da conta; ELIO RUBENS foi cadastrada com a mesma App Key (13/10/2026).
  banco.conexoes = [conta("erdias", "chave-compartilhada"), conta("elio", "chave-compartilhada")];
  banco.empresas = [
    { id: "erdias", tenantId: "t1", name: "ER DIAS COMERCIAL LTDA", displayName: null, cnpj: "11.222.333/0001-81", cpf: null },
    { id: "elio", tenantId: "t1", name: "ELIO RUBENS TONDIN FERREIRA DIAS", displayName: null, cnpj: null, cpf: "123.456.789-09" },
  ];
  banco.emissoes = [];
  banco.documentos = [];
  banco.categorias = [];
  banco.projetos = [];
  banco.centros = [];
});

afterEach(() => {
  vi.unstubAllGlobals();
  esquecerListas();
  esquecerFilasEPausas();
});

describe("as listas do formulário", () => {
  it("trazem as categorias, os projetos e os departamentos espelhados, sem chamar o Omie por eles (MEL-1292)", async () => {
    banco.categorias = [
      { name: "Receita padrão", omieCode: "1.01.02", companyId: null },
      { name: "Serviços prestados", omieCode: "1.01.02", companyId: "erdias" },
      { name: "Revenda", omieCode: "1.01.10", companyId: null },
    ];
    banco.projetos = [{ name: "Obra Centro", omieCode: "7001" }];
    banco.centros = [{ name: "Comercial", omieCode: "302" }, { name: "Operação", omieCode: "301" }];
    const r = await listasParaEmitir("t1", "erdias");
    if (!r.ok) throw new Error(r.erro);
    // A da empresa vence a do padrão com o mesmo código; a ordem é a do código.
    expect(r.listas.categorias).toEqual([
      { codigo: "1.01.02", nome: "Serviços prestados" },
      { codigo: "1.01.10", nome: "Revenda" },
    ]);
    expect(r.listas.projetos).toEqual([{ codigo: "7001", nome: "Obra Centro" }]);
    expect(r.listas.departamentos.map((d) => d.nome)).toEqual(["Comercial", "Operação"]);
    expect(chamadas.map((c) => c.call)).not.toContain("ListarProjetos");
    expect(chamadas.map((c) => c.call)).not.toContain("ListarDepartamentos");
  });

  it("sugerem a categoria e os códigos da última OS, e deixam o tomador bloqueado de fora", async () => {
    const r = await listasParaEmitir("t1", "erdias");
    if (!r.ok) throw new Error(r.erro);
    expect(chamadas.find((c) => c.call === "ListarOS")!.param).toMatchObject({ pagina: 1, ordem_decrescente: "S" });
    expect(r.listas.categoriaSugerida).toEqual({ codigo: "1.01.02", numeroOS: "000122" });
    expect(r.listas.servicos[0]).toMatchObject({ categoria: null, codigoMunicipal: null, naUltimaOS: { codigoMunicipal: "010701", codigoLC116: "1.07", numeroOS: "000122" } });
    expect(r.listas.clientes.map((c) => c.codigo)).toEqual(["2485994"]);
    expect(r.listas.clientesBloqueados).toBe(1);
  });

  it("o ListarOS que falha só tira a sugestão — o formulário abre e pede a categoria", async () => {
    respostas.ListarOS = () => ({ status: 500, corpo: { faultstring: "ERROR: Não existem registros para a página [1]!" } });
    const r = await listasParaEmitir("t1", "erdias");
    expect(r).toMatchObject({ ok: true, listas: { categoriaSugerida: null } });
  });

  it("Omie sem serviço ou sem cliente cadastrado abre o formulário com a lista vazia, sem erro", async () => {
    const vazia = () => ({ status: 500, corpo: { faultstring: "ERROR: Não existem registros para a página [1]!" } });
    respostas.ListarCadastroServico = vazia;
    respostas.ListarClientes = vazia;
    const r = await listasParaEmitir("t1", "erdias");
    if (!r.ok) throw new Error(r.erro);
    expect(r.listas).toMatchObject({ servicos: [], clientes: [], clientesBloqueados: 0, clientesCortados: false, servicosCortados: false });
    expect(chamadas.filter((c) => c.call === "ListarCadastroServico")).toHaveLength(1);
  });

  it("outro erro do Omie na lista de serviços continua barrando, com a mensagem dele", async () => {
    respostas.ListarCadastroServico = () => ({ status: 500, corpo: { faultstring: "ERROR: Chave de acesso inválida" } });
    const r = await listasParaEmitir("t1", "erdias");
    expect(r).toMatchObject({ ok: false });
    if (!r.ok) expect(r.erro).toContain("Chave de acesso inválida");
  });
});

describe("os grupos de pagamento e a última OS do tomador (MEL-999)", () => {
  it("as listas trazem as condições de pagamento (sem a customizada) e as contas ativas", async () => {
    const r = await listasParaEmitir("t1", "erdias");
    if (!r.ok) throw new Error(r.erro);
    expect(r.listas.formasDePagamento).toEqual([
      { codigo: "000", descricao: "A Vista", parcelas: 1 },
      { codigo: "S02", descricao: "Para 30/60 dias", parcelas: 2 },
    ]);
    expect(r.listas.contasCorrentes).toEqual([{ codigo: "427619317", descricao: "Banco principal" }]);
  });

  it("lista de pagamento que falha vira nula, e o formulário abre do mesmo jeito", async () => {
    respostas.ListarFormasPagVendas = () => ({ status: 500, corpo: { faultstring: "ERROR: sem permissão" } });
    const r = await listasParaEmitir("t1", "erdias");
    if (!r.ok) throw new Error(r.erro);
    expect(r.listas.formasDePagamento).toBeNull();
    expect(r.listas.contasCorrentes).toHaveLength(1);
  });

  it("lê a última OS não cancelada do tomador, pelo filtro de cliente", async () => {
    respostas.ListarOS = () => ({
      corpo: {
        osCadastro: [
          { Cabecalho: { nCodOS: 3100000009, cNumOS: "000130", nCodCli: 2485994 }, InfoCadastro: { cCancelada: "S" }, ServicosPrestados: [{ cRetemISS: "N" }] },
          { Cabecalho: { nCodOS: 3100000008, cNumOS: "000129", nCodCli: 9999999 }, InfoCadastro: { cCancelada: "N" }, ServicosPrestados: [{ cRetemISS: "S" }] },
          {
            Cabecalho: { nCodOS: 3100000007, cNumOS: "000128", nCodCli: 2485994, cCodParc: "S02" },
            InfoCadastro: { cCancelada: "N" },
            InformacoesAdicionais: { nCodCC: 427619317, cCidPrestServ: "FLORIANOPOLIS (SC)" },
            Email: { cEnviarPara: "fin@exemplo.com.br", cEnvLink: "S", cEnvBoleto: "S", cEnvPix: "N" },
            ServicosPrestados: [{ cRetemISS: "S", impostos: { nAliqISS: 5, cRetemIRRF: "S", nAliqIRRF: 1.5 } }],
          },
        ],
      },
    });
    const r = await opcoesDoTomador("t1", "erdias", "2485994");
    expect(chamadas.find((c) => c.call === "ListarOS")!.param).toMatchObject({ filtrar_por_cliente: 2485994, ordem_decrescente: "S" });
    if (!r.ok || !r.ultimaOS) throw new Error("sem OS");
    expect(r.ultimaOS.numeroOS).toBe("000128");
    expect(r.ultimaOS.campos).toMatchObject({
      retencoesInformadas: true,
      condicaoPagamento: "S02",
      contaCorrente: "427619317",
      cidadePrestacao: "FLORIANOPOLIS (SC)",
      emailInformado: true,
      emailPara: "fin@exemplo.com.br",
      emailCobranca: "boleto",
    });
    expect(r.ultimaOS.campos.retencoes.ISS).toEqual({ retem: true, aliquota: "5,00" });
    expect(r.ultimaOS.campos.retencoes.IRRF).toEqual({ retem: true, aliquota: "1,50" });
  });

  it("listagem sem o item da OS pergunta pela OS inteira", async () => {
    respostas.ListarOS = () => ({ corpo: { osCadastro: [{ Cabecalho: { nCodOS: 3100000007, cNumOS: "000128", nCodCli: 2485994 }, InfoCadastro: { cCancelada: "N" } }] } });
    respostas.ConsultarOS = () => ({
      corpo: { Cabecalho: { nCodOS: 3100000007, cNumOS: "000128", nCodCli: 2485994 }, ServicosPrestados: [{ cRetemISS: "S", impostos: { nAliqISS: 2 } }] },
    });
    const r = await opcoesDoTomador("t1", "erdias", "2485994");
    expect(chamadas.find((c) => c.call === "ConsultarOS")!.param).toEqual({ nCodOS: 3100000007 });
    if (!r.ok || !r.ultimaOS) throw new Error("sem OS");
    expect(r.ultimaOS.campos.retencoes.ISS).toEqual({ retem: true, aliquota: "2,00" });
  });

  it("tomador sem OS no Omie: nada a sugerir, sem erro", async () => {
    respostas.ListarOS = () => ({ status: 500, corpo: { faultstring: "ERROR: Não existem registros para a página [1]!" } });
    expect(await opcoesDoTomador("t1", "erdias", "2485994")).toEqual({ ok: true, ultimaOS: null });
  });
});

describe("emitir", () => {
  it("com as opções do MEL-999: condição e parcelas da lista, conta, dados da nota, e-mail e retenções no item", async () => {
    const { validarPedido } = await import("./emissao");
    const { opcoesVazias } = await import("./opcoesDaNfse");
    const opcoes = opcoesVazias();
    opcoes.retencoesInformadas = true;
    opcoes.retencoes.ISS = { retem: true, aliquota: "5" };
    opcoes.retencoes.IRRF = { retem: true, aliquota: "1,5" };
    opcoes.condicaoPagamento = "S02";
    opcoes.contaCorrente = "427619317";
    opcoes.numeroPedido = "4512";
    opcoes.cidadeIncidencia = "FLORIANOPOLIS (SC)";
    opcoes.emailInformado = true;
    opcoes.emailPara = "fin@exemplo.com.br";
    opcoes.emailCobranca = "pix";
    const v = validarPedido(
      { ...PEDIDO, valorCentavos: 1000, descricao: "", codigoServicoMunicipal: "", codigoLC116: "", opcoes },
      "2026-10"
    );
    if (!v.ok) throw new Error(v.erro);
    await emitirNfse({ tenantId: "t1", companyId: "erdias", userId: "u1", pedido: v.pedido, agora: AGORA });
    const incluir = chamadas.find((c) => c.call === "IncluirOS")!;
    expect(incluir.param).toEqual({
      Cabecalho: { cCodIntOS: banco.emissoes[0].id, nCodCli: 2485994, dDtPrevisao: "13/10/2026", cEtapa: "10", cCodParc: "S02", nQtdeParc: 2 },
      InformacoesAdicionais: { cCodCateg: "1.01.02", nCodCC: 427619317, cNumPedido: "4512", DetalhesNfse: { cCidIncidencia: "FLORIANOPOLIS (SC)" } },
      Email: { cEnviarPara: "fin@exemplo.com.br", cEnvLink: "N", cEnvBoleto: "N", cEnvPix: "S" },
      ServicosPrestados: [
        {
          nCodServico: 2342423,
          nQtde: 1,
          nValUnit: 10,
          cRetemISS: "S",
          impostos: { nAliqISS: 5, cRetemIRRF: "S", nAliqIRRF: 1.5, cRetemPIS: "N", cRetemCOFINS: "N", cRetemCSLL: "N", cRetemINSS: "N" },
        },
      ],
    });
  });

  it("com os campos do MEL-1292: desconto, projeto, rateio por departamento, reforma tributária e tributos aproximados", async () => {
    const { validarPedido } = await import("./emissao");
    const { opcoesVazias } = await import("./opcoesDaNfse");
    const opcoes = opcoesVazias();
    opcoes.numeroPedido = "PED-77";
    opcoes.projeto = "7001";
    opcoes.departamentos = [
      { codigo: "301", percentual: "60" },
      { codigo: "302", percentual: "40,00" },
    ];
    opcoes.reformaInformada = true;
    opcoes.reforma = { ...opcoes.reforma, nbs: "1.0101.11.00", cst: "000", classTrib: "000001", aliqCbs: "0,9", reducaoIbsUf: "" };
    opcoes.tributosInformados = true;
    opcoes.tributos = { federal: "9,5", estadual: "", municipal: "3,95" };
    const v = validarPedido(
      { ...PEDIDO, valorCentavos: 150000, descontoCentavos: 10000, descricao: "", codigoServicoMunicipal: "", codigoLC116: "", opcoes },
      "2026-10"
    );
    if (!v.ok) throw new Error(v.erro);
    await emitirNfse({ tenantId: "t1", companyId: "erdias", userId: "u1", pedido: v.pedido, agora: AGORA });
    const incluir = chamadas.find((c) => c.call === "IncluirOS")!;
    expect(incluir.param).toEqual({
      Cabecalho: { cCodIntOS: banco.emissoes[0].id, nCodCli: 2485994, dDtPrevisao: "13/10/2026", cEtapa: "10", nQtdeParc: 1 },
      InformacoesAdicionais: { cCodCateg: "1.01.02", cNumPedido: "PED-77", nCodProj: 7001 },
      Departamentos: [
        { cCodDepto: "301", nPerc: 60, nValorFixo: "N" },
        { cCodDepto: "302", nPerc: 40, nValorFixo: "N" },
      ],
      ServicosPrestados: [
        {
          nCodServico: 2342423,
          nQtde: 1,
          nValUnit: 1500,
          cTpDesconto: "V",
          nValorDesconto: 100,
          cNbs: "101011100",
          impostos: { cCST: "000", cClassTrib: "000001", nAliqCbs: 0.9, nAliqFederalIBPT: 9.5, nAliqMunicipalIBPT: 3.95 },
        },
      ],
    });
  });

  it("cria a OS com o id da emissão, fatura em seguida e fica processando", async () => {
    const r = await emitirNfse({ tenantId: "t1", companyId: "erdias", userId: "u1", pedido: PEDIDO, agora: AGORA });
    expect(r).toMatchObject({ ok: true, estado: "PROCESSANDO", mensagem: "OS faturada." });
    expect(chamadas.map((c) => c.call)).toEqual([
      "ListarEmpresas",
      "ListarClientes",
      "ListarCadastroServico",
      "ListarOS",
      "ListarFormasPagVendas",
      "ListarContasCorrentes",
      "IncluirOS",
      "FaturarOS",
    ]);
    const incluir = chamadas.find((c) => c.call === "IncluirOS")!;
    expect(incluir.param).toEqual({
      Cabecalho: { cCodIntOS: banco.emissoes[0].id, nCodCli: 2485994, dDtPrevisao: "13/10/2026", cEtapa: "10", nQtdeParc: 1 },
      // A categoria do pedido — o serviço não tem no cadastro.
      InformacoesAdicionais: { cCodCateg: "1.01.02" },
      ServicosPrestados: [{ nCodServico: 2342423, nQtde: 1, nValUnit: 10 }],
    });
    expect(chamadas.find((c) => c.call === "FaturarOS")!.param).toEqual({ nCodOS: 3156789012 });
    expect(banco.emissoes[0]).toMatchObject({ estado: "PROCESSANDO", omieCodigoOS: "3156789012", omieNumeroOS: "000123", pedidoPorId: "u1", valor: "10.00" });
  });

  it("os códigos de serviço informados vão no item da OS", async () => {
    await emitirNfse({ tenantId: "t1", companyId: "erdias", userId: "u1", pedido: { ...PEDIDO, codigoServicoMunicipal: "010701", codigoLC116: "1.07" }, agora: AGORA });
    expect(chamadas.find((c) => c.call === "IncluirOS")!.param.ServicosPrestados).toEqual([
      { nCodServico: 2342423, nQtde: 1, nValUnit: 10, cCodServMun: "010701", cCodServLC116: "1.07" },
    ]);
  });

  it("sem categoria, nada sai — nem linha, nem chamada ao Omie", async () => {
    const r = await emitirNfse({ tenantId: "t1", companyId: "erdias", userId: "u1", pedido: { ...PEDIDO, categoria: " " }, agora: AGORA });
    expect(r).toEqual({ ok: false, erro: "Informe a categoria no Omie: a ordem de serviço não sai sem ela." });
    expect(chamadas).toHaveLength(0);
    expect(banco.emissoes).toHaveLength(0);
  });

  it("tomador com faturamento bloqueado no Omie é recusado com o motivo", async () => {
    const r = await emitirNfse({ tenantId: "t1", companyId: "erdias", userId: "u1", pedido: { ...PEDIDO, tomadorCodigo: "3000001" }, agora: AGORA });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro).toContain("faturamento bloqueado");
    expect(banco.emissoes).toHaveLength(0);
    expect(chamadas.map((c) => c.call)).not.toContain("IncluirOS");
  });

  it("a outra empresa cadastrada com a mesma chave não emite — a nota sairia pelo CNPJ da conta", async () => {
    const r = await emitirNfse({ tenantId: "t1", companyId: "elio", userId: "u1", pedido: PEDIDO, agora: AGORA });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro).toContain("ER DIAS COMERCIAL LTDA");
    expect(banco.emissoes).toHaveLength(0);
    expect(chamadas.map((c) => c.call)).not.toContain("IncluirOS");
    expect(await outrasEmpresasDaMesmaConta("t1", "elio")).toEqual(["ER DIAS COMERCIAL LTDA"]);
  });

  it("as duas empresas leem as listas da mesma conta uma vez só", async () => {
    await emitirNfse({ tenantId: "t1", companyId: "elio", userId: "u1", pedido: PEDIDO, agora: AGORA });
    await emitirNfse({ tenantId: "t1", companyId: "erdias", userId: "u1", pedido: PEDIDO, agora: AGORA });
    expect(chamadas.filter((c) => c.call === "ListarClientes")).toHaveLength(1);
    expect(chamadas.filter((c) => c.call === "ListarOS")).toHaveLength(1);
  });

  it("atualizar as listas antes de 60 s não repete a consulta ao Omie", async () => {
    await listasParaEmitir("t1", "erdias");
    await listasParaEmitir("t1", "erdias", true);
    expect(chamadas.filter((c) => c.call === "ListarOS")).toHaveLength(1);
    expect(chamadas.filter((c) => c.call === "ListarClientes")).toHaveLength(1);
  });

  it("recusa do Omie na OS: rejeitada com a mensagem como veio, e sem faturar", async () => {
    respostas.IncluirOS = () => ({ status: 500, corpo: { faultstring: "ERROR: Categoria [1.01.02] não cadastrada!", faultcode: "SOAP-ENV:Client-103" } });
    const r = await emitirNfse({ tenantId: "t1", companyId: "erdias", userId: "u1", pedido: PEDIDO, agora: AGORA });
    expect(r).toMatchObject({ ok: true, estado: "REJEITADA", mensagem: "ERROR: Categoria [1.01.02] não cadastrada!" });
    expect(chamadas.map((c) => c.call)).not.toContain("FaturarOS");
  });

  it("sem resposta na OS: fica enviando, para o acompanhamento perguntar — sem repetir o pedido", async () => {
    respostas.IncluirOS = () => ({ falhaDeRede: true });
    const r = await emitirNfse({ tenantId: "t1", companyId: "erdias", userId: "u1", pedido: PEDIDO, agora: AGORA });
    expect(r).toMatchObject({ ok: true, estado: "ENVIANDO" });
    expect(chamadas.filter((c) => c.call === "IncluirOS")).toHaveLength(1);
    expect(chamadas.map((c) => c.call)).not.toContain("FaturarOS");
  });

  it("recusa no faturamento: rejeitada, dizendo que a OS ficou no Omie sem nota", async () => {
    respostas.FaturarOS = () => ({ status: 500, corpo: { faultstring: "ERROR: Certificado digital vencido" } });
    const r = await emitirNfse({ tenantId: "t1", companyId: "erdias", userId: "u1", pedido: PEDIDO, agora: AGORA });
    expect(r).toMatchObject({ ok: true, estado: "REJEITADA" });
    if (r.ok) expect(r.mensagem).toContain("ficou criada no Omie, sem nota");
    expect(banco.emissoes[0].omieCodigoOS).toBe("3156789012");
  });

  it("bloqueio do Omie: a primeira fica rejeitada com a mensagem, e a próxima nem vira linha até a pausa passar", async () => {
    respostas.IncluirOS = () => ({ status: 425, corpo: { faultstring: "API bloqueada por consumo indevido." } });
    const primeira = await emitirNfse({ tenantId: "t1", companyId: "erdias", userId: "u1", pedido: PEDIDO, agora: AGORA });
    expect(primeira).toMatchObject({ ok: true, estado: "REJEITADA" });
    const segunda = await emitirNfse({ tenantId: "t1", companyId: "erdias", userId: "u1", pedido: { ...PEDIDO, valorCentavos: 2000 }, agora: AGORA });
    expect(segunda.ok).toBe(false);
    if (!segunda.ok) expect(segunda.erro).toContain("pausa");
    expect(banco.emissoes).toHaveLength(1);
    expect(chamadas.filter((c) => c.call === "IncluirOS")).toHaveLength(1);
  });

  it("clique duplo não vira duas notas", async () => {
    await emitirNfse({ tenantId: "t1", companyId: "erdias", userId: "u1", pedido: PEDIDO, agora: AGORA });
    const segunda = await emitirNfse({ tenantId: "t1", companyId: "erdias", userId: "u1", pedido: PEDIDO, agora: AGORA });
    expect(segunda.ok).toBe(false);
    expect(chamadas.filter((c) => c.call === "IncluirOS")).toHaveLength(1);
  });
});

describe("acompanhar", () => {
  it("nota autorizada: guarda o número e entra no acervo com origem OMIE e a dedupKey de NFS-e", async () => {
    await emitirNfse({ tenantId: "t1", companyId: "erdias", userId: "u1", pedido: PEDIDO, agora: AGORA });
    const resumo = await acompanharEmissoes(new Date(AGORA.getTime() + 10 * 60_000));
    expect(resumo).toMatchObject({ consultadas: 1, autorizadas: 1, falhas: [] });
    expect(chamadas.filter((c) => c.call === "StatusOS")[0].param).toEqual({ nCodOS: 3156789012 });
    expect(banco.documentos).toHaveLength(1);
    expect(banco.documentos[0]).toMatchObject({
      dedupKey: `NFSE:${CNPJ_DA_CONTA}::456:2026-10`,
      origin: "OMIE",
      type: "NFSE",
      companyId: "erdias",
      issuerDocument: CNPJ_DA_CONTA,
      recipientDocument: "98765432000110",
      situation: "AUTORIZADA",
      renderizavel: false,
    });
    // O link da nota é o `danfe` — a resposta real não tem `cUrlNfse`.
    expect(banco.emissoes[0]).toMatchObject({ estado: "AUTORIZADA", nfseNumero: "456", nfseUrl: "https://app.omie.com.br/nfse/456.pdf", fiscalDocumentId: banco.documentos[0].id });
  });

  it("a nota que o SPED já trouxe é reconhecida, não duplicada — mesmo com série", async () => {
    banco.documentos.push({ id: "do-sped", tenantId: "t1", type: "NFSE", issuerDocument: CNPJ_DA_CONTA, number: "456", competence: "2026-10", series: "A1", origin: "SPED" });
    await emitirNfse({ tenantId: "t1", companyId: "erdias", userId: "u1", pedido: PEDIDO, agora: AGORA });
    await acompanharEmissoes(new Date(AGORA.getTime() + 10 * 60_000));
    expect(banco.documentos).toHaveLength(1);
    expect(banco.emissoes[0].fiscalDocumentId).toBe("do-sped");
  });

  it("homologação não entra no acervo", async () => {
    const statusNormal = respostas.StatusOS;
    respostas.StatusOS = (p) => {
      const r = statusNormal(p);
      return { corpo: { ...(r.corpo as object), cAmbiente: "H" } };
    };
    await emitirNfse({ tenantId: "t1", companyId: "erdias", userId: "u1", pedido: PEDIDO, agora: AGORA });
    await acompanharEmissoes(new Date(AGORA.getTime() + 10 * 60_000));
    expect(banco.documentos).toHaveLength(0);
    expect(banco.emissoes[0]).toMatchObject({ estado: "AUTORIZADA", ambiente: "H" });
    expect(String(banco.emissoes[0].mensagem)).toContain("homologação");
  });

  it("ENVIANDO que o Omie não conhece: rejeitada, nada foi emitido", async () => {
    respostas.IncluirOS = () => ({ falhaDeRede: true });
    await emitirNfse({ tenantId: "t1", companyId: "erdias", userId: "u1", pedido: PEDIDO, agora: AGORA });
    respostas.StatusOS = () => ({ status: 500, corpo: { faultstring: "ERROR: Ordem de Serviço não cadastrada para o Código de Integração [x]" } });
    await acompanharEmissoes(new Date(AGORA.getTime() + 10 * 60_000));
    // Sem o código da OS, a pergunta vai pelo código de integração.
    expect(chamadas.filter((c) => c.call === "StatusOS")[0].param).toEqual({ cCodIntOS: banco.emissoes[0].id });
    expect(banco.emissoes[0].estado).toBe("REJEITADA");
    expect(String(banco.emissoes[0].mensagem)).toContain("nada foi emitido");
  });

  it("ENVIANDO cuja OS existe sem faturamento: rejeitada, e o cron não fatura sozinho", async () => {
    respostas.IncluirOS = () => ({ falhaDeRede: true });
    await emitirNfse({ tenantId: "t1", companyId: "erdias", userId: "u1", pedido: PEDIDO, agora: AGORA });
    respostas.StatusOS = () => ({ corpo: { nCodOS: 3156789012, cNumOS: "000123", cFaturada: "N", cCancelada: "N", ListaRpsNfse: [] } });
    await acompanharEmissoes(new Date(AGORA.getTime() + 10 * 60_000));
    expect(chamadas.map((c) => c.call)).not.toContain("FaturarOS");
    expect(banco.emissoes[0]).toMatchObject({ estado: "REJEITADA", omieCodigoOS: "3156789012" });
  });
});

describe("cancelar", () => {
  it("nota autorizada: cancela na prefeitura e marca a nota do acervo", async () => {
    await emitirNfse({ tenantId: "t1", companyId: "erdias", userId: "u1", pedido: PEDIDO, agora: AGORA });
    await acompanharEmissoes(new Date(AGORA.getTime() + 10 * 60_000));
    const r = await cancelarEmissao({ tenantId: "t1", emissaoId: banco.emissoes[0].id, userId: "u2" });
    expect(r).toEqual({ ok: true, naPrefeitura: true, mensagem: "OS cancelada." });
    expect(chamadas.find((c) => c.call === "CancelarOS")!.param).toEqual({ nCodOS: 3156789012, cCancelarNfse: "S" });
    expect(banco.emissoes[0]).toMatchObject({ estado: "CANCELADA", canceladaPorId: "u2" });
    expect(banco.documentos[0].situation).toBe("CANCELADA");
  });

  it("recusa do Omie no cancelamento não muda nada aqui", async () => {
    await emitirNfse({ tenantId: "t1", companyId: "erdias", userId: "u1", pedido: PEDIDO, agora: AGORA });
    await acompanharEmissoes(new Date(AGORA.getTime() + 10 * 60_000));
    respostas.CancelarOS = () => ({ status: 500, corpo: { faultstring: "ERROR: Prazo de cancelamento expirado" } });
    const r = await cancelarEmissao({ tenantId: "t1", emissaoId: banco.emissoes[0].id, userId: "u2" });
    expect(r).toEqual({ ok: false, erro: "ERROR: Prazo de cancelamento expirado" });
    expect(banco.emissoes[0].estado).toBe("AUTORIZADA");
    expect(banco.documentos[0].situation).toBe("AUTORIZADA");
  });

  it("o que ainda está em voo não se cancela", async () => {
    await emitirNfse({ tenantId: "t1", companyId: "erdias", userId: "u1", pedido: PEDIDO, agora: AGORA });
    const r = await cancelarEmissao({ tenantId: "t1", emissaoId: banco.emissoes[0].id, userId: "u2" });
    expect(r.ok).toBe(false);
    expect(chamadas.map((c) => c.call)).not.toContain("CancelarOS");
  });
});

describe("buscar tomador fora da lista", () => {
  // A lista parou no teto de páginas (a MULTI tem 1.401 clientes, 28/10/2026):
  // a página 1 se repete e o total diz 15.
  function listaCortada(achados: (filtro: Record<string, unknown>) => unknown[] | null) {
    respostas.ListarClientes = (p) => {
      const filtro = p.clientesFiltro as Record<string, unknown> | undefined;
      if (!filtro) {
        return {
          corpo: {
            total_de_paginas: 15,
            clientes_cadastro: [{ codigo_cliente_omie: 2485994, razao_social: "TOMADOR UM LTDA", cnpj_cpf: "98.765.432/0001-10", inativo: "N", bloquear_faturamento: "N" }],
          },
        };
      }
      const lista = achados(filtro);
      if (!lista) return { status: 500, corpo: { faultstring: "ERROR: Não existem registros para a página [1]!" } };
      return { corpo: { total_de_paginas: 1, clientes_cadastro: lista } };
    };
  }
  const DOIS = { codigo_cliente_omie: 4100002, razao_social: "TOMADOR DOIS LTDA", nome_fantasia: "Dois", cnpj_cpf: "12.345.678/0001-95", inativo: "N", bloquear_faturamento: "N" };

  it("acha pela razão social e o achado pode ser emitido", async () => {
    const { buscarTomadores } = await import("./emissaoServidor");
    listaCortada((f) => (f.razao_social ? [DOIS] : null));
    const listas = await listasParaEmitir("t1", "erdias");
    expect(listas).toMatchObject({ ok: true, listas: { clientesCortados: true } });

    const r = await buscarTomadores("t1", "erdias", "  tomador dois ");
    expect(r).toEqual({ ok: true, clientes: [{ codigo: "4100002", nome: "TOMADOR DOIS LTDA", documento: "12345678000195", cidade: null }], bloqueados: 0 });
    const busca = chamadas.filter((c) => c.call === "ListarClientes" && c.param.clientesFiltro);
    expect(busca.map((c) => c.param.clientesFiltro)).toEqual([{ razao_social: "tomador dois" }]);

    const e = await emitirNfse({ tenantId: "t1", companyId: "erdias", userId: "u1", pedido: { ...PEDIDO, tomadorCodigo: "4100002" }, agora: AGORA });
    expect(e).toMatchObject({ ok: true, estado: "PROCESSANDO" });
    expect(chamadas.map((c) => c.call)).not.toContain("ConsultarCliente");
  });

  it("sem achado na razão social, tenta o nome fantasia", async () => {
    const { buscarTomadores } = await import("./emissaoServidor");
    listaCortada((f) => (f.nome_fantasia ? [DOIS] : null));
    const r = await buscarTomadores("t1", "erdias", "Dois");
    expect(r).toMatchObject({ ok: true, clientes: [{ codigo: "4100002" }] });
    const filtros = chamadas.filter((c) => c.param.clientesFiltro).map((c) => c.param.clientesFiltro);
    expect(filtros).toEqual([{ razao_social: "Dois" }, { nome_fantasia: "Dois" }]);
  });

  it("CNPJ completo vai pelo documento, formatado; nada achado não é erro", async () => {
    const { buscarTomadores } = await import("./emissaoServidor");
    listaCortada(() => null);
    const r = await buscarTomadores("t1", "erdias", "12345678000195");
    expect(r).toEqual({ ok: true, clientes: [], bloqueados: 0 });
    const filtros = chamadas.filter((c) => c.param.clientesFiltro).map((c) => c.param.clientesFiltro);
    expect(filtros).toEqual([{ cnpj_cpf: "12.345.678/0001-95" }]);
  });

  it("termo curto não chega ao Omie", async () => {
    const { buscarTomadores } = await import("./emissaoServidor");
    const r = await buscarTomadores("t1", "erdias", "ab");
    expect(r.ok).toBe(false);
    expect(chamadas).toEqual([]);
  });

  it("tomador fora das listas guardadas é conferido no Omie antes de emitir, e o bloqueado é recusado", async () => {
    listaCortada(() => null);
    respostas.ConsultarCliente = () => ({ corpo: { ...DOIS, bloquear_faturamento: "S" } });
    const e = await emitirNfse({ tenantId: "t1", companyId: "erdias", userId: "u1", pedido: { ...PEDIDO, tomadorCodigo: "4100002" }, agora: AGORA });
    expect(e.ok).toBe(false);
    expect(chamadas.find((c) => c.call === "ConsultarCliente")!.param).toEqual({ codigo_cliente_omie: 4100002 });
    expect(chamadas.map((c) => c.call)).not.toContain("IncluirOS");
  });

  it("tomador conferido no Omie e liberado é emitido", async () => {
    listaCortada(() => null);
    respostas.ConsultarCliente = () => ({ corpo: DOIS });
    const e = await emitirNfse({ tenantId: "t1", companyId: "erdias", userId: "u1", pedido: { ...PEDIDO, tomadorCodigo: "4100002" }, agora: AGORA });
    expect(e).toMatchObject({ ok: true, estado: "PROCESSANDO" });
    expect(banco.emissoes[0]).toMatchObject({ tomadorCodigoOmie: "4100002", tomadorNome: "TOMADOR DOIS LTDA" });
  });
});
