import { describe, expect, it } from "vitest";

import {
  camposDaConferencia,
  contar,
  contarPendentes,
  dataIso,
  diasDesde,
  exemploSeguro,
  formaDaResposta,
  formaEmTexto,
  itensDoRecebimento,
  lerRecebimento,
  oQueAConferenciaPreenche,
  daNotaQueVieramVazios,
  paginaDeRecebimentos,
  porEtapa,
  relatorioDaConta,
  resultadoVazio,
  resumirEtapas,
  resumoDaCarteira,
  situacaoDoRecebimento,
  trazSituacao,
  SEM_ETAPA,
  type RecebimentoDaLista,
} from "./previaRecebimento";

// Respostas fictícias no formato da documentação pública do recebimentonfe.

function cabec(nIdReceb: number, cEtapa: string, dEmissaoNFe: string, extra: Record<string, unknown> = {}) {
  return {
    nIdReceb,
    nIdFornecedor: 555,
    cNome: "FORNECEDOR FICTICIO LTDA",
    cCNPJ_CPF: "11.222.333/0001-44",
    cChaveNfe: "35261111222333000144550010000012341000012345",
    cEtapa,
    cNumeroNFe: "1234",
    cModeloNFe: "55",
    dEmissaoNFe,
    nValorNFe: 1530.45,
    ...extra,
  };
}

const infoPendente = { cRecebido: "N", cCancelada: "N", cDenegado: "N", cDevolvido: "N", cFaturado: "N", dInc: "01/11/2026" };

/** Um recebimento pendente inteiro, como o ConsultarRecebimento: um item associado e um não. */
function consultaPendente() {
  return {
    cabec: cabec(901, "40", "10/11/2026"),
    itensRecebimento: [
      {
        itensCabec: {
          nSequencia: 1,
          nIdProduto: 777,
          nIdPedido: 0,
          cCodigoProduto: "ABC-1",
          cDescricaoProduto: "PARAFUSO SEXTAVADO",
          cIgnorarItem: "N",
          cAdicionarNovo: "N",
          cAssociarExistente: "S",
          cNCM: "7318.15.00",
          cCFOP: "5.102",
          nQtdeNFe: 10,
          cUnidadeNfe: "UN",
          vTotalItem: 100,
        },
        itensAjustes: { cCFOPEntrada: "1.102", codigo_local_estoque: 0, cUnidade: "UN", nQtdeRecebida: 10 },
        itensInfoAdic: { cCategoriaItem: "" },
        itensCBS: { nAliqCbsReg: 0.9, nValCbs: 0.9 },
        itensIBS: { nAliqIbsUfReg: 0.1, nValIbs: 0.1 },
        itensCbsIbs: { cCstIbsCbs: "000", cClassTrib: "000001", nBaseIbsCbs: 100 },
      },
      {
        itensCabec: {
          nSequencia: 2,
          nIdProduto: 0,
          cCodigoProduto: "XYZ",
          cDescricaoProduto: "ARRUELA",
          cIgnorarItem: "N",
          cAdicionarNovo: "N",
          cAssociarExistente: "N",
          cNCM: "7318.22.00",
          cCFOP: "5.102",
          nQtdeNFe: 5,
          cUnidadeNfe: "UN",
          vTotalItem: 50,
        },
        itensAjustes: { cCFOPEntrada: "", codigo_local_estoque: 0, cUnidade: "", nQtdeRecebida: 0 },
      },
    ],
    infoAdicionais: { cCategCompra: "", nIdConta: 0, dRegistro: "", nIdProjeto: 0, nIdComprador: 0 },
    parcelas: { cCodParcela: "000", nQtdParcela: 1, parcelasLista: [{ dVencimento: "10/12/2026", nSequencia: 1, vParcela: 150, pParcela: 100, cFormaPagamento: "", cTipoDocumento: "" }] },
    categorias: [],
    departamentos: [],
    infoCadastro: infoPendente,
    observacoes: { cObs: "" },
    totais: { vTotalNFe: 150 },
  };
}

function leve(id: string, etapa: string, emissao: string | null, situacao: RecebimentoDaLista["situacao"] = "indefinida", modelo = "55"): RecebimentoDaLista {
  return { id, etapa, modelo, emissao, situacao };
}

describe("datas", () => {
  it("lê dd/mm/aaaa e conta os dias", () => {
    expect(dataIso("05/11/2026")).toBe("2026-11-05");
    expect(dataIso("")).toBeNull();
    expect(dataIso("00/00/0000")).toBeNull();
    expect(dataIso("2026-11-05")).toBeNull();
    expect(diasDesde("2026-11-03", new Date("2026-12-03T15:00:00Z"))).toBe(30);
    expect(diasDesde("2026-12-10", new Date("2026-12-03T15:00:00Z"))).toBe(0);
  });
});

describe("situacaoDoRecebimento", () => {
  it("lê as bandeiras do infoCadastro", () => {
    expect(situacaoDoRecebimento({ infoCadastro: infoPendente })).toBe("pendente");
    expect(situacaoDoRecebimento({ infoCadastro: { ...infoPendente, cRecebido: "S" } })).toBe("concluido");
    expect(situacaoDoRecebimento({ infoCadastro: { ...infoPendente, cCancelada: "S", cRecebido: "S" } })).toBe("cancelado");
    expect(situacaoDoRecebimento({ infoCadastro: { ...infoPendente, cDenegado: "S" } })).toBe("cancelado");
    expect(situacaoDoRecebimento({ infoCadastro: { ...infoPendente, cDevolvido: "S" } })).toBe("devolvido");
    // Sem cExibirDetalhes "S", a listagem não traz o infoCadastro.
    expect(situacaoDoRecebimento({ cabec: {} })).toBe("indefinida");
    expect(situacaoDoRecebimento({ infoCadastro: [infoPendente] })).toBe("pendente");
  });
});

describe("paginaDeRecebimentos", () => {
  it("lê total, páginas e o mínimo de cada recebimento", () => {
    const p = paginaDeRecebimentos({
      nPagina: 1,
      nTotalPaginas: 3,
      nRegistros: 2,
      nTotalRegistros: 250,
      recebimentos: [{ cabec: cabec(10, "40", "01/11/2026") }, { cabec: cabec(11, "", "", { cModeloNFe: "57" }), infoCadastro: { cRecebido: "S" } }],
    });
    expect(p.total).toBe(250);
    expect(p.totalDePaginas).toBe(3);
    expect(p.recebimentos).toEqual([
      { id: "10", etapa: "40", modelo: "55", emissao: "2026-11-01", situacao: "indefinida" },
      { id: "11", etapa: SEM_ETAPA, modelo: "57", emissao: null, situacao: "concluido" },
    ]);
  });

  it("aguenta resposta sem total e com um recebimento só como objeto", () => {
    const p = paginaDeRecebimentos({ recebimentos: { cabec: cabec(1, "50", "01/10/2026") } });
    expect(p.total).toBeNull();
    expect(p.totalDePaginas).toBe(1);
    expect(p.recebimentos).toHaveLength(1);
    expect(paginaDeRecebimentos(null).recebimentos).toEqual([]);
  });

  it("lerRecebimento não guarda dado do fornecedor", () => {
    expect(JSON.stringify(lerRecebimento({ cabec: cabec(1, "40", "01/11/2026") }))).not.toMatch(/FORNECEDOR|11\.222|1530|3526/);
  });
});

describe("resumirEtapas e contarPendentes", () => {
  const agora = new Date("2026-12-03T12:00:00Z");
  const leves = [
    leve("1", "40", "2026-10-01"),
    leve("5", "40", "2026-11-20"),
    leve("3", "40", "2026-11-01", "indefinida", "57"),
    leve("2", "60", "2026-09-01"),
    leve("4", "60", "2026-11-15"),
    leve("6", "60", "2026-11-25"),
    leve("7", "80", "2026-08-01"),
  ];

  it("a etapa toda pendente conta inteira; a mista, só os pendentes da amostra", () => {
    const amostras = new Map<string, RecebimentoDaLista[]>([
      ["40", [leve("1", "40", "2026-10-01", "pendente"), leve("5", "40", "2026-11-20", "pendente"), leve("3", "40", "2026-11-01", "pendente", "57")]],
      // A amostra da 60 cobriu só 2 dos 3: um pendente e um concluído.
      ["60", [leve("2", "60", "2026-09-01", "concluido"), leve("4", "60", "2026-11-15", "pendente")]],
      ["80", [leve("7", "80", "2026-08-01", "cancelado")]],
    ]);
    const etapas = resumirEtapas(leves, amostras);
    expect(etapas.map((e) => [e.etapa, e.total, e.amostra, e.leitura, e.maisAntiga])).toEqual([
      ["40", 3, 3, "pendente", "2026-10-01"],
      ["60", 3, 2, "misto", "2026-09-01"],
      ["80", 1, 1, "cancelado", "2026-08-01"],
    ]);
    expect(etapas[1]!.porSituacao).toEqual({ concluido: 1, pendente: 1 });

    const p = contarPendentes({ etapas, leves, amostras, listagemCompleta: true, agora });
    expect(p.quantidade).toBe(4);
    // A mista teve amostra menor que a etapa: o número é piso.
    expect(p.exato).toBe(false);
    expect(p.maisAntiga).toBe("2026-10-01");
    expect(p.maisAntigaDias).toBe(63);
    // NF-e antes de CT-e, o mais novo primeiro.
    expect(p.paraConsultar).toEqual(["5", "4", "1"]);
  });

  it("etapa sem amostra e listagem cortada tiram a exatidão", () => {
    const amostras = new Map([["40", [leve("1", "40", "2026-10-01", "pendente")]]]);
    const etapas = resumirEtapas([leve("1", "40", "2026-10-01"), leve("9", "50", null)], amostras);
    expect(etapas.find((e) => e.etapa === "50")!.leitura).toBe("sem amostra");
    const p = contarPendentes({ etapas, leves: [leve("1", "40", "2026-10-01"), leve("9", "50", null)], amostras, listagemCompleta: true, agora });
    expect(p).toMatchObject({ quantidade: 1, exato: false });

    const so40 = resumirEtapas([leve("1", "40", "2026-10-01")], amostras);
    expect(contarPendentes({ etapas: so40, leves: [leve("1", "40", "2026-10-01")], amostras, listagemCompleta: false, agora }).exato).toBe(false);
    expect(contarPendentes({ etapas: so40, leves: [leve("1", "40", "2026-10-01")], amostras, listagemCompleta: true, agora }).exato).toBe(true);
  });

  it("sem pendente, nada a consultar", () => {
    const amostras = new Map([["80", [leve("7", "80", "2026-08-01", "concluido")]]]);
    const etapas = resumirEtapas([leve("7", "80", "2026-08-01")], amostras);
    expect(contarPendentes({ etapas, leves: [leve("7", "80", "2026-08-01")], amostras, listagemCompleta: true, agora })).toEqual({
      quantidade: 0,
      exato: true,
      maisAntiga: null,
      maisAntigaDias: null,
      paraConsultar: [],
    });
  });

  it("trazSituacao, porEtapa e contar", () => {
    expect(trazSituacao([])).toBe(false);
    expect(trazSituacao([leve("1", "40", null, "pendente")])).toBe(true);
    expect(trazSituacao([leve("1", "40", null, "pendente"), leve("2", "40", null)])).toBe(false);
    expect([...porEtapa(leves).keys()]).toEqual(["40", "60", "80"]);
    expect(contar(["55", "57", "55"])).toEqual({ "55": 2, "57": 1 });
  });
});

describe("formaDaResposta", () => {
  it("junta todos os itens das listas, conta presença e mascara o exemplo", () => {
    const forma = formaDaResposta(consultaPendente());
    const por = Object.fromEntries(forma.map((l) => [l.caminho, l]));
    expect(por["itensRecebimento"]).toMatchObject({ tipo: "lista (até 2)", ocorrencias: 1 });
    // Os dois itens contam, e não só o primeiro.
    expect(por["itensRecebimento[].itensCabec.nIdProduto"]).toMatchObject({ ocorrencias: 2, preenchidos: 1, exemplo: "999" });
    // O bloco que só o 1º item tem aparece uma vez.
    expect(por["itensRecebimento[].itensCBS"]).toMatchObject({ tipo: "objeto", ocorrencias: 1 });
    expect(por["itensRecebimento[].itensCbsIbs.cClassTrib"]!.exemplo).toBe("999999");
    expect(por["itensRecebimento[].itensCabec.cCFOP"]!.exemplo).toBe("9.999");
    // Abertos: etapa, modelo e bandeiras S/N.
    expect(por["cabec.cEtapa"]!.exemplo).toBe("40");
    expect(por["cabec.cModeloNFe"]!.exemplo).toBe("55");
    expect(por["itensRecebimento[].itensCabec.cAssociarExistente"]!.exemplo).toBe("S");
    // Lista vazia é registrada, sem exemplo.
    expect(por["categorias"]).toMatchObject({ tipo: "lista (até 0)", preenchidos: 0 });
    expect(por["cabec.cNome"]!.exemplo).toBe("xxxxxxxxxx xxxxxxxx xxxx");
    expect(JSON.stringify(forma)).not.toMatch(/FORNECEDOR|PARAFUSO|ARRUELA|11\.222|1530|3526|7318|ABC-1/);
  });

  it("tipos diferentes no mesmo caminho saem juntos", () => {
    const forma = formaDaResposta({ l: [{ a: 1 }, { a: "x" }] });
    expect(forma.find((l) => l.caminho === "l[].a")!.tipo).toBe("number|string");
  });

  it("exemploSeguro e o texto", () => {
    expect(exemploSeguro("cEtapa", "60")).toBe("60");
    expect(exemploSeguro("cQualquer", "n")).toBe("n");
    expect(exemploSeguro("cNome", "Ana 12")).toBe("xxx 99");
    expect(exemploSeguro("cObs", "a".repeat(100))).toHaveLength(60);
    const texto = formaEmTexto(formaDaResposta({ cabec: { cEtapa: "40" }, itens: [{ v: 1 }, { v: 0 }] })).join("\n");
    expect(texto).toMatch(/cabec\.cEtapa\s+string\s+40/);
    expect(texto).toMatch(/itens\[\]\.v\s+number\s+9\s+\(preenchido em 1 de 2\)/);
  });
});

describe("itens e conferência", () => {
  it("diz por item se está associado a produto do Omie, e a ação marcada", () => {
    const itens = itensDoRecebimento(consultaPendente());
    expect(itens.map((i) => [i.sequencia, i.produtoDoOmie, i.pedidoDeCompra, i.acao])).toEqual([
      ["1", true, false, "associar existente"],
      ["2", false, false, "nenhuma marcada"],
    ]);
    expect(itens[0]!.campos["itensCBS"]).toBe(true);
    expect(itens[1]!.campos["itensCBS"]).toBe(false);
    expect(itens[1]!.campos["itensAjustes.cCFOPEntrada"]).toBe(false);
    expect(itensDoRecebimento({})).toEqual([]);
  });

  it("conta o que veio vazio e separa o que é da conferência do que é da nota", () => {
    const campos = camposDaConferencia([consultaPendente()]);
    const por = Object.fromEntries(campos.map((c) => [c.chave, c]));
    expect(por["infoAdicionais.cCategCompra"]).toMatchObject({ nivel: "recebimento", vazios: 1, de: 1 });
    expect(por["parcelas.parcelasLista (vencimentos)"]).toMatchObject({ vazios: 0, de: 1 });
    expect(por["parcelasLista.cFormaPagamento"]).toMatchObject({ vazios: 1 });
    expect(por["itensCabec.nIdProduto (produto do Omie)"]).toMatchObject({ nivel: "item", vazios: 1, de: 2 });
    expect(por["itensAjustes.codigo_local_estoque"]).toMatchObject({ vazios: 2, de: 2 });
    expect(por["itensCabec.cNCM"]).toMatchObject({ origem: "nota", vazios: 0, de: 2 });

    const preencher = oQueAConferenciaPreenche(campos).map((c) => c.chave);
    expect(preencher).toContain("infoAdicionais.cCategCompra");
    expect(preencher).toContain("itensAjustes.cCFOPEntrada");
    expect(preencher).not.toContain("parcelas.parcelasLista (vencimentos)");
    expect(preencher).not.toContain("itensCabec.cNCM");
    // O 2º item veio sem IBS/CBS: é da nota, e aparece à parte.
    expect(daNotaQueVieramVazios(campos).map((c) => c.chave)).toEqual(["itensCBS", "itensIBS", "itensCbsIbs.cClassTrib"]);
    // Sem consulta, nada a preencher.
    expect(oQueAConferenciaPreenche(camposDaConferencia([]))).toEqual([]);
  });
});

describe("relatório", () => {
  it("monta o texto da conta e da carteira sem dado de cliente", () => {
    const r = resultadoVazio("empresa-1", "A", true);
    r.total = 3;
    r.lidos = 3;
    r.porModelo = { "55": 2, "57": 1 };
    r.fonteDaSituacao = "amostra por etapa";
    r.etapas = [{ etapa: "40", total: 3, maisAntiga: "2026-10-01", amostra: 3, porSituacao: { pendente: 3 }, leitura: "pendente" }];
    r.pendentes = { quantidade: 3, exato: true, maisAntiga: "2026-10-01", maisAntigaDias: 63 };
    const consulta = consultaPendente();
    r.consultas = [{ forma: formaDaResposta(consulta), itens: itensDoRecebimento(consulta) }];
    r.conferencia = camposDaConferencia([consulta]);
    const texto = relatorioDaConta(r).join("\n");
    expect(texto).toMatch(/Recebimentos de NF-e: 3/);
    expect(texto).toMatch(/NF-e \(55\): 2 · CT-e \(57\): 1/);
    expect(texto).toMatch(/etapa 40\s+3 .* → pendente/);
    expect(texto).toMatch(/Pendentes de conferência: 3 · o mais antigo emitido há 63 dia\(s\)/);
    expect(texto).toMatch(/item 1: ASSOCIADO a produto do Omie/);
    expect(texto).toMatch(/item 2: SEM produto do Omie/);
    expect(texto).toMatch(/infoAdicionais\.cCategCompra\s+vazio em 1 de 1 recebimentos/);
    expect(texto).not.toMatch(/FORNECEDOR|PARAFUSO|11\.222|1530/);

    const carteira = resumoDaCarteira([r, resultadoVazio("empresa-2", "B", true)]).join("\n");
    expect(carteira).toMatch(/2 conta\(s\).*1 com recebimento/);
    expect(carteira).toMatch(/conta A\s+empresa empresa-1\s+recebimentos 3\s+· pendentes 3, o mais antigo há 63 dia\(s\)/);
    expect(carteira).toMatch(/conta B\s+empresa empresa-2\s+recebimentos não lidos/);
  });

  it("conta sem recebimento e conta com erro", () => {
    const vazia = resultadoVazio("e", "A", false);
    vazia.total = 0;
    expect(relatorioDaConta(vazia).join("\n")).toMatch(/DESLIGADA[\s\S]*Recebimentos de NF-e: 0$/);
    const erro = resultadoVazio("e", "A", true);
    erro.erros.ListarRecebimentos = "Acesso negado";
    expect(relatorioDaConta(erro).join("\n")).toMatch(/ERRO em ListarRecebimentos: Acesso negado[\s\S]*não lidos/);
  });
});
