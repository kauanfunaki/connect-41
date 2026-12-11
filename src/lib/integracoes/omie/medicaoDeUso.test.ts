import { describe, expect, it } from "vitest";

import { ErroDoOmie } from "./cliente";
import {
  bancoPorConta,
  CAMPOS_DA_OS,
  COLUNAS_DO_CSV,
  CONTA_NAO_ACHADA,
  csvDaCarteira,
  distribuicaoEmTexto,
  FREQUENCIA_DO_CONTRATO,
  maisComum,
  medirBaixas,
  medirContasAReceber,
  medirContasCorrentes,
  medirContratos,
  medirTitulos,
  paginaDaListagem,
  somarDistribuicoes,
  codigosParaConsultar,
  contarPorEtapa,
  ehListaVazia,
  estoqueDaPagina,
  etapasDosPedidos,
  janelaDeDias,
  juntarOS,
  medirOS,
  mesDaData,
  notasDeSaidaDesde,
  paginaDeOS,
  percentual,
  preenchido,
  resultadoVazio,
  resumoDaCarteira,
  resumoEmTexto,
  semDados,
  tabelaDaEmpresa,
  totalDaListagem,
  trazOsBlocos,
} from "./medicaoDeUso";

/** Uma OS no formato do ConsultarOS, só com o mínimo que o Connect manda. */
function osMinima(nCodOS: number, extra: Record<string, unknown> = {}) {
  return {
    Cabecalho: { nCodOS, cNumOS: "000001", nCodCli: 123, cEtapa: "50", nQtdeParc: 1, cCodParc: "000", nCodVend: 0, nCodCtr: 0 },
    InformacoesAdicionais: { cCodCateg: "1.01.02", nCodCC: 0, cNumPedido: "", dDataRps: "", DetalhesNfse: { cCidIncidencia: "" } },
    Email: { cEnviarPara: "", cEnvBoleto: "N", cEnvPix: "N", cEnvLink: "N" },
    Departamentos: [],
    Parcelas: [{ nParcela: 1, nValor: 100 }],
    ServicosPrestados: [{ nCodServico: 9, nQtde: 1, nValUnit: 100, cRetemISS: "N", nValorDesconto: 0, impostos: { nAliqISS: 0, cRetemIRRF: "N" } }],
    InfoCadastro: { cFaturada: "S", cCancelada: "N", dDtFat: "10/11/2026" },
    ...extra,
  };
}

describe("preenchido", () => {
  it("vazio, zero e N não contam", () => {
    for (const v of [null, undefined, "", "  ", 0, "0", "0,00", "000", "00/00/0000", "N", "n", [], {}, [{ a: "" }], false]) {
      expect(preenchido(v), JSON.stringify(v)).toBe(false);
    }
  });
  it("texto, número e S contam", () => {
    for (const v of ["S", "abc", 12, "1,5", "01", "10/11/2026", [{ a: "x" }], { a: 1 }, true]) {
      expect(preenchido(v), JSON.stringify(v)).toBe(true);
    }
  });
});

describe("mesDaData", () => {
  it("lê dd/mm/aaaa", () => {
    expect(mesDaData("05/11/2026")).toBe("2026-11");
    expect(mesDaData("")).toBeNull();
    expect(mesDaData("00/00/0000")).toBeNull();
    expect(mesDaData("2026-11-05")).toBeNull();
  });
});

describe("medirOS", () => {
  it("a OS mínima do Connect não conta campo nenhum", () => {
    const m = medirOS([osMinima(1)], "ListarOS");
    expect(m.osLidas).toBe(1);
    expect(m.canceladas).toBe(0);
    expect(Object.values(m.campos).every((n) => n === 0)).toBe(true);
    expect(Object.keys(m.campos)).toEqual(CAMPOS_DA_OS.map((c) => c.chave));
  });

  it("conta cada campo preenchido, por OS", () => {
    const cheia = osMinima(2, {
      Cabecalho: { nCodOS: 2, cCodParc: "A03", nQtdeParc: 3, nCodVend: 77, nCodCtr: 88 },
      Departamentos: [{ cCodDep: "D1", nPerc: 100 }],
      Email: { cEnviarPara: "fulano@exemplo.com", cEnvBoleto: "S", cEnvPix: "S", cEnvLink: "S" },
      InformacoesAdicionais: {
        nCodCC: 5,
        cNumPedido: "P1",
        cNumContrato: "C1",
        cContato: "Contato",
        cDadosAdicNF: "Obs",
        nCodProj: 6,
        cCidPrestServ: "SAO PAULO (SP)",
        dDataRps: "28/10/2026",
        DetalhesNfse: { cCidIncidencia: "SAO PAULO (SP)" },
      },
      Parcelas: [{ nParcela: 1 }, { nParcela: 2 }],
      ServicosPrestados: [
        {
          nQtde: 2,
          cTribServ: "01",
          cRetemISS: "S",
          nValorDesconto: 10,
          DeducoesIss: [{ nValorDeducao: 5 }],
          cDadosAdicItem: "x",
          cNbs: "1.0101",
          impostos: { nAliqISS: 2, cRetemIRRF: "S", cRetemPIS: "S", cRetemCOFINS: "S", cRetemCSLL: "S", cRetemINSS: "S", cCST: "00", cClassTrib: "000001" },
        },
        { nQtde: 1 },
      ],
      InfoCadastro: { cCancelada: "S", dDtFat: "03/11/2026" },
    });
    const m = medirOS([cheia, osMinima(1)], "ConsultarOS");
    expect(m.fonte).toBe("ConsultarOS");
    expect(m.osLidas).toBe(2);
    expect(m.canceladas).toBe(1);
    for (const c of CAMPOS_DA_OS) expect(m.campos[c.chave], c.chave).toBe(1);
    // dDataRps de outubro, faturada em novembro: competência diferente.
    expect(m.dataRps).toEqual({ comAsDuasDatas: 1, mesDiferente: 1 });
  });

  it("lê defensivamente: blocos ausentes, objeto no lugar de lista", () => {
    const m = medirOS([{}, null, { ServicosPrestados: { nQtde: 3 } }], "ListarOS");
    expect(m.osLidas).toBe(3);
    expect(m.campos["ServicosPrestados.nQtde ≠ 1"]).toBe(1);
    expect(m.campos["ServicosPrestados com mais de 1 item"]).toBe(0);
  });

  it('código "00" (CST, tributação) conta como preenchido', () => {
    const os = osMinima(4, { ServicosPrestados: [{ nQtde: 1, cTribServ: "00", impostos: { cCST: "00" } }] });
    const m = medirOS([os], "ListarOS");
    expect(m.campos["ServicosPrestados.cTribServ"]).toBe(1);
    expect(m.campos["ServicosPrestados.impostos.cCST"]).toBe(1);
  });

  it("dDataRps no mesmo mês do faturamento não conta como competência diferente", () => {
    const os = osMinima(3, { InformacoesAdicionais: { dDataRps: "01/11/2026" } });
    expect(medirOS([os], "ListarOS").dataRps).toEqual({ comAsDuasDatas: 1, mesDiferente: 0 });
  });
});

describe("OS da listagem", () => {
  it("paginaDeOS lê a lista e as páginas", () => {
    expect(paginaDeOS({ total_de_paginas: 4, osCadastro: [{ a: 1 }] })).toEqual({ oss: [{ a: 1 }], totalDePaginas: 4 });
    expect(paginaDeOS({})).toEqual({ oss: [], totalDePaginas: 1 });
  });

  it("juntarOS tira repetidas, põe a mais nova primeiro e corta", () => {
    const os = (n: string) => ({ Cabecalho: { nCodOS: n } });
    const r = juntarOS([[os("9"), os("100")], [os("100"), os("55")]], 2);
    expect(r.map((o) => (o.Cabecalho as { nCodOS: string }).nCodOS)).toEqual(["100", "55"]);
  });

  it("trazOsBlocos e codigosParaConsultar", () => {
    expect(trazOsBlocos([])).toBe(true);
    expect(trazOsBlocos([{ Cabecalho: {} }])).toBe(false);
    expect(trazOsBlocos([{ Cabecalho: {}, ServicosPrestados: [] }])).toBe(true);
    expect(codigosParaConsultar([{ Cabecalho: { nCodOS: 12 } }, { Cabecalho: { nCodOS: "0" } }, {}])).toEqual([12]);
  });
});

describe("totais das listagens", () => {
  it("usa o campo de total, senão o tamanho da lista como piso", () => {
    expect(totalDaListagem({ nTotalRegistros: "42", pedidos_pesquisa: [1] }, ["nTotalRegistros"], "pedidos_pesquisa")).toEqual({ total: 42, piso: false });
    expect(totalDaListagem({ recebimentos: [1, 2] }, ["nTotalRegistros"], "recebimentos")).toEqual({ total: 2, piso: true });
    expect(totalDaListagem(null, ["total_de_registros"], "cadastros")).toEqual({ total: 0, piso: true });
  });

  it("etapas dos pedidos de venda", () => {
    const corpo = { pedido_venda_produto: [{ cabecalho: { etapa: "60" } }, { cabecalho: { etapa: "10" } }, { cabecalho: { etapa: "60" } }, {}] };
    const etapas = etapasDosPedidos(corpo);
    expect(contarPorEtapa(etapas)).toEqual({ "(sem etapa)": 1, "10": 1, "60": 2 });
    expect(etapasDosPedidos({})).toEqual([]);
  });

  it("estoque: total e com saldo na página", () => {
    const corpo = { nTotRegistros: 300, produtos: [{ nSaldo: 5 }, { nSaldo: 0 }, { nSaldo: -2 }, { fisico: 1 }, {}] };
    expect(estoqueDaPagina(corpo)).toEqual({ total: 300, lidosNaPagina: 5, comSaldoNaPagina: 3 });
    expect(estoqueDaPagina({})).toEqual({ total: 0, lidosNaPagina: 0, comSaldoNaPagina: 0 });
  });

  it("NF-e de saída desde a data, na página sem filtro", () => {
    const corpo = {
      nfCadastro: [
        { ide: { tpNF: "1", dEmi: "01/11/2026" } },
        { ide: { tpNF: "0", dEmi: "01/11/2026" } },
        { ide: { tpNF: "1", dEmi: "01/01/2026" } },
        { ide: { tpNF: "1" } },
      ],
    };
    expect(notasDeSaidaDesde(corpo, "2026-09-04")).toBe(1);
  });

  it("janela de 90 dias em Brasília", () => {
    const j = janelaDeDias(new Date("2026-12-03T15:00:00Z"), 90);
    expect(j).toEqual({ de: "04/09/2026", ate: "03/12/2026", desde: "2026-09-04" });
  });
});

describe("erros", () => {
  it("lista vazia conta zero; outro erro não", () => {
    expect(ehListaVazia(new ErroDoOmie("Não existem registros para a página [1]!", "SOAP-ENV:Client-5113", 500))).toBe(true);
    expect(ehListaVazia(new ErroDoOmie("Nenhuma ordem de produção encontrada.", null, 500))).toBe(true);
    expect(ehListaVazia(new ErroDoOmie("Tag [X] não faz parte da estrutura", null, 500))).toBe(false);
    expect(ehListaVazia(new Error("Não existem registros para a página [1]!"))).toBe(false);
  });

  it("semDados tira e-mail e sequência longa de dígitos", () => {
    expect(semDados("Cliente 12.345.678/0001-90 com e-mail a@b.com inválido")).toBe("Cliente 9…9 com e-mail x@x inválido");
    expect(semDados("Página [1]")).toBe("Página [1]");
  });
});

describe("relatório", () => {
  it("percentual", () => {
    expect(percentual(1, 3)).toBe("33%");
    expect(percentual(0, 0)).toBe("—");
  });

  it("tabela da empresa e resumo da carteira", () => {
    const a = resultadoVazio("emp-a", "A", true);
    a.nfse = medirOS([osMinima(1, { Email: { cEnvBoleto: "S" } })], "ListarOS");
    a.pedidosDeVenda = { total: 4, lidos: 4, porEtapa: { "10": 1, "60": 3 } };
    a.nfeDeSaida90Dias = { total: 7, soPrimeiraPagina: false };
    a.pedidosDeCompra = 0;
    a.recebimentosDeNfe = 2;
    a.estoque = { total: 10, lidosNaPagina: 10, comSaldoNaPagina: 4 };
    a.ordensDeProducao = 0;

    const b = resultadoVazio("emp-b", "B", false);
    b.erros.ListarOS = "API bloqueada";
    b.pedidosDeVenda.total = 0;

    const tabela = tabelaDaEmpresa(a).join("\n");
    expect(tabela).toContain("Empresa emp-a");
    expect(tabela).toMatch(/Email\.cEnvBoleto\s+1 {2}\(100%\)/);
    expect(tabela).toContain("10: 1 · 60: 3");
    expect(tabela).toContain("com saldo ≠ 0 na 1ª página: 4 de 10");
    expect(tabelaDaEmpresa(b).join("\n")).toContain("não medido (API bloqueada)");

    const resumo = resumoDaCarteira([a, b]);
    expect(resumo.contas).toBe(2);
    const linha = (item: string) => resumo.linhas.find((l) => l.item === item);
    expect(linha("NFS-e: Email.cEnvBoleto")).toEqual({ item: "NFS-e: Email.cEnvBoleto", usam: 1, medidas: 1 });
    expect(linha("NF-e: pedidos de venda")).toEqual({ item: "NF-e: pedidos de venda", usam: 1, medidas: 2 });
    expect(linha("Produção: ordens de produção")).toEqual({ item: "Produção: ordens de produção", usam: 0, medidas: 1 });
    expect(resumoEmTexto(resumo).join("\n")).toContain("(1 não medida(s))");
  });
});

// ─── 08/12/2026 (MEL-1150): contratos, títulos, baixas, bancos e boletos ────
// Fixtures montadas pela documentação de cada método (sem rede, sem dado real).

describe("páginas e distribuições", () => {
  it("paginaDaListagem lê itens, páginas e total pelos nomes de cada método", () => {
    expect(paginaDaListagem({ nTotPaginas: "3", nTotRegistros: 250, movimentos: [{}, {}] }, "movimentos", ["nTotPaginas"], ["nTotRegistros"])).toEqual({
      itens: [{}, {}],
      totalDePaginas: 3,
      total: 250,
    });
    expect(paginaDaListagem(null, "movimentos", ["nTotPaginas"], ["nTotRegistros"])).toEqual({ itens: [], totalDePaginas: 1, total: null });
  });

  it("maisComum, somarDistribuicoes e distribuicaoEmTexto", () => {
    expect(maisComum({ "10": 2, "5": 2, "20": 1 })).toBe("10");
    expect(maisComum({})).toBeNull();
    expect(somarDistribuicoes([{ a: 1 }, { a: 2, b: 1 }])).toEqual({ a: 3, b: 1 });
    expect(distribuicaoEmTexto({ "01": 1, "03": 4 }, (k) => FREQUENCIA_DO_CONTRATO[k])).toBe("03 (trimestral): 4 · 01 (mensal): 1");
    expect(distribuicaoEmTexto({})).toBe("—");
  });
});

/** Um contrato no formato do ListarContratos. */
function contrato(cCodSit: string, extra: { cTipoFat?: string; nDiaFat?: number; dVigFinal?: string; boleto?: boolean; projeto?: number } = {}) {
  return {
    cabecalho: { nCodCtr: 1, cNumCtr: "CT-1", cCodSit, cTipoFat: extra.cTipoFat ?? "01", nDiaFat: extra.nDiaFat ?? 10, dVigInicial: "01/01/2026", dVigFinal: extra.dVigFinal ?? "" },
    infAdic: { nCodProj: extra.projeto ?? 0 },
    emailCliente: { cEnviarBoleto: extra.boleto ? "S" : "N" },
  };
}

describe("medirContratos", () => {
  it("conta situação e, dos ativos, frequência, dia, boleto, projeto e vigência vencida", () => {
    const m = medirContratos(
      [
        contrato("10", { boleto: true, projeto: 7 }),
        contrato("10", { dVigFinal: "30/06/2026" }),
        contrato("10", { cTipoFat: "03", nDiaFat: 5, dVigFinal: "31/12/2027" }),
        contrato("99"),
        contrato("90"),
        {},
      ],
      40,
      "2026-12-08"
    );
    expect(m.total).toBe(40);
    expect(m.lidos).toBe(6);
    expect(m.porSituacao).toEqual({ "10": 3, "99": 1, "90": 1, "(vazio)": 1 });
    expect(m.ativos).toBe(3);
    expect(m.ativosComVigenciaVencida).toBe(1);
    expect(m.frequenciaDosAtivos).toEqual({ "01": 2, "03": 1 });
    expect(m.diaDeFaturamentoDosAtivos).toEqual({ "10": 2, "5": 1 });
    expect(m.ativosQueEnviamBoleto).toBe(1);
    expect(m.ativosComProjeto).toBe(1);
  });

  it("sem total na resposta, o total é o lido", () => {
    expect(medirContratos([], null, "2026-12-08")).toMatchObject({ total: 0, ativos: 0 });
  });
});

/** Um movimento (título) no formato do ListarMovimentos. */
function movimento(detalhes: Record<string, unknown>, resumo: Record<string, unknown> = {}) {
  return { detalhes: { nCodTitulo: 1, cNatureza: "R", ...detalhes }, resumo: { cLiquidado: "N", ...resumo } };
}

describe("medirTitulos", () => {
  it("conta contrato, projeto, boleto, liquidados, tipo de documento e origem", () => {
    const m = medirTitulos(
      [
        movimento({ nCodCtr: 55, cNumBoleto: "00012", cTipo: "BOL", cOrigem: "CTRR" }),
        movimento({ cNumCtr: "CT-9", cTipo: "PIX", cOrigem: "MANR" }),
        movimento({ cNatureza: "P", cCodProjeto: "123", cOrigem: "MANP" }, { cLiquidado: "S" }),
        movimento({ cNatureza: "P", nCodCtr: 0, cNumCtr: "", cCodProjeto: "0" }),
        { detalhes: { nCodTitulo: 0, cNatureza: "R" } },
        {},
      ],
      812
    );
    expect(m).toEqual({
      total: 812,
      lidos: 4,
      aReceber: 2,
      aPagar: 2,
      comContrato: 2,
      aReceberComContrato: 2,
      comProjeto: 1,
      aReceberComBoleto: 1,
      liquidados: 1,
      tiposDeDocumentoAReceber: { BOL: 1, PIX: 1 },
      origens: { CTRR: 1, MANR: 1, MANP: 1, "(vazio)": 1 },
    });
  });
});

describe("medirBaixas", () => {
  it("conta natureza, conciliadas e origem", () => {
    const m = medirBaixas(
      [
        { detalhes: { cNatureza: "R", dDtConcilia: "05/12/2026", cOrigem: "BXRC" } },
        { detalhes: { cNatureza: "P", dDtConcilia: "", cOrigem: "BXPG" } },
        { detalhes: { cNatureza: "P", cOrigem: "BXPG" } },
      ],
      3
    );
    expect(m).toEqual({ total: 3, lidas: 3, deRecebimento: 1, dePagamento: 2, conciliadas: 1, origens: { BXRC: 1, BXPG: 2 } });
  });
});

/** Uma conta no formato do ListarContasCorrentes — sem agência nem número. */
const contaCorrente = (nCodCC: number, tipo: string, banco: string, extra: Record<string, unknown> = {}) => ({
  nCodCC,
  tipo_conta_corrente: tipo,
  codigo_banco: banco,
  inativo: "N",
  cobr_sn: "N",
  bol_sn: "N",
  pix_sn: "N",
  cnab_esp: "",
  ...extra,
});

const CONTAS = [
  contaCorrente(1, "CX", "999"),
  contaCorrente(2, "CC", "341", { cobr_sn: "S", bol_sn: "S", cnab_esp: "DM" }),
  contaCorrente(3, "CC", "237", { pix_sn: "S" }),
  contaCorrente(4, "CC", "1", { bol_sn: "S" }),
  contaCorrente(5, "CC", "33", { inativo: "S", cobr_sn: "S" }),
  contaCorrente(6, "CR", "341"),
];

describe("medirContasCorrentes e bancoPorConta", () => {
  it("bancos das ativas em banco, cobrança, boleto, PIX e CNAB", () => {
    const m = medirContasCorrentes(CONTAS);
    expect(m.total).toBe(6);
    expect(m.ativas).toBe(5);
    expect(m.porTipo).toEqual({ CX: 1, CC: 3, CR: 1 });
    // Caixinha e cartão de crédito não entram em bancos; a inativa também não.
    expect(m.bancos).toEqual({ "341": 1, "237": 1, "001": 1 });
    expect(m.comCobranca).toBe(1);
    expect(m.comBoleto).toBe(2);
    expect(m.comPix).toBe(1);
    expect(m.comEspecieCnab).toBe(1);
    expect(m.bancosComCobranca).toEqual({ "341": 1, "001": 1 });
  });

  it("bancoPorConta leva todas, até a inativa", () => {
    const mapa = bancoPorConta(CONTAS);
    expect(mapa.get("5")).toBe("033");
    expect(mapa.get("4")).toBe("001");
    expect(mapa.size).toBe(6);
  });
});

describe("medirContasAReceber", () => {
  it("boleto gerado, banco do boleto e tipo de documento; cancelada fica de fora", () => {
    const m = medirContasAReceber(
      [
        { status_titulo: "A VENCER", id_conta_corrente: 2, codigo_tipo_documento: "BOL", boleto: { cGerado: "S", cNumBoleto: "1" } },
        { status_titulo: "RECEBIDO", id_conta_corrente: 2, codigo_tipo_documento: "BOL", boleto: { cGerado: "N", cNumBoleto: "77" } },
        { status_titulo: "ATRASADO", id_conta_corrente: 4, codigo_tipo_documento: "BOL", boleto: { cGerado: "S" } },
        { status_titulo: "EM ABERTO", id_conta_corrente: 999, boleto: { cGerado: "S" } },
        { status_titulo: "A VENCER", id_conta_corrente: 3, codigo_tipo_documento: "PIX", boleto: { cGerado: "N" } },
        { status_titulo: "CANCELADO", id_conta_corrente: 2, boleto: { cGerado: "S" } },
      ],
      120,
      bancoPorConta(CONTAS)
    );
    expect(m.total).toBe(120);
    expect(m.lidas).toBe(6);
    expect(m.canceladas).toBe(1);
    expect(m.comBoletoGerado).toBe(4);
    expect(m.bancosDosBoletos).toEqual({ "341": 2, "001": 1, [CONTA_NAO_ACHADA]: 1 });
    expect(m.tiposDeDocumento).toEqual({ BOL: 3, PIX: 1, "(vazio)": 1 });
  });
});

describe("relatório com contratos, títulos, baixas, bancos e boletos", () => {
  function contaCheia(id: string, letra: string) {
    const r = resultadoVazio(id, letra, true);
    r.ordensDeProducao = 3;
    r.estruturas = 12;
    r.contratos = medirContratos([contrato("10", { boleto: true }), contrato("10", { cTipoFat: "03", nDiaFat: 5 }), contrato("99")], 3, "2026-12-08");
    r.titulos = medirTitulos([movimento({ nCodCtr: 1, cNumBoleto: "9", cTipo: "BOL" }), movimento({ cNatureza: "P", cCodProjeto: "4" })], 2);
    r.baixas = medirBaixas([{ detalhes: { cNatureza: "R", dDtConcilia: "01/12/2026", cOrigem: "BXRC" } }], 1);
    r.contasCorrentes = medirContasCorrentes(CONTAS);
    r.contasAReceber = medirContasAReceber([{ id_conta_corrente: 2, codigo_tipo_documento: "BOL", boleto: { cGerado: "S" } }], 1, bancoPorConta(CONTAS));
    return r;
  }

  it("a tabela da empresa traz as seções novas", () => {
    const tabela = tabelaDaEmpresa(contaCheia("emp-a", "A")).join("\n");
    expect(tabela).toMatch(/Estruturas de produto \(total\)\s+12/);
    expect(tabela).toContain("B5 · Contratos de serviço");
    expect(tabela).toContain("10 (ativo): 2 · 99 (cancelado): 1");
    expect(tabela).toContain("01 (mensal): 1 · 03 (trimestral): 1");
    expect(tabela).toMatch(/de contrato \(nCodCtr\/cNumCtr\)\s+1 {2}\(50%\)/);
    expect(tabela).toMatch(/com projeto \(cCodProjeto\)\s+1 {2}\(50%\)/);
    expect(tabela).toMatch(/conciliadas no Omie \(dDtConcilia\)\s+1 {2}\(100%\)/);
    expect(tabela).toContain("001 (Banco do Brasil): 1 · 237 (Bradesco): 1 · 341 (Itaú): 1");
    expect(tabela).toMatch(/com boleto gerado \(boleto\.cGerado\)\s+1 de 1/);
  });

  it("conta não medida mostra o motivo, e o resumo soma a carteira", () => {
    const b = resultadoVazio("emp-b", "B", true);
    b.erros.ListarContratos = "Tag inválida";
    b.contasCorrentes = medirContasCorrentes([contaCorrente(9, "CC", "341")]);
    expect(tabelaDaEmpresa(b).join("\n")).toContain("não medido (Tag inválida)");

    const resumo = resumoDaCarteira([contaCheia("emp-a", "A"), b]);
    const linha = (item: string) => resumo.linhas.find((l) => l.item === item);
    expect(linha("Contratos: algum contrato ativo")).toMatchObject({ usam: 1, medidas: 1 });
    expect(linha("Títulos: algum título com projeto (90 dias)")).toMatchObject({ usam: 1, medidas: 1 });
    expect(linha("Bancos: conta que emite boleto (bol_sn)")).toMatchObject({ usam: 1, medidas: 2 });
    expect(linha("Produção: estruturas de produto")).toMatchObject({ usam: 1, medidas: 1 });
    expect(resumo.agregados.contasDoOmiePorBanco).toEqual({ "341": 2, "237": 1, "001": 1 });
    expect(resumo.agregados.contasDoOmieComCobrancaPorBanco).toEqual({ "341": 1, "001": 1 });
    expect(resumo.agregados.titulosComProjeto).toBe(1);
    expect(resumo.agregados.titulosLidos).toBe(2);
    const texto = resumoEmTexto(resumo).join("\n");
    expect(texto).toMatch(/Títulos com projeto\s+1 de 2 {2}\(50%\)/);
    expect(texto).toContain("Contas do Omie por banco");
  });

  it("CSV: uma linha por conta, sem nome, com BOM e separador ;", () => {
    const csv = csvDaCarteira([contaCheia("emp-a", "A")]);
    expect(csv.startsWith("﻿")).toBe(true);
    const [cabecalho, linha] = csv.slice(1).trim().split("\r\n");
    const colunas = cabecalho.split(";");
    expect(colunas).toEqual(COLUNAS_DO_CSV.map((c) => c.coluna));
    const valores = Object.fromEntries(colunas.map((c, i) => [c, linha.split(";")[i]]));
    expect(valores.empresa_id).toBe("emp-a");
    expect(valores.contratos_ativos).toBe("2");
    expect(valores.bancos).toBe("001=1 | 237=1 | 341=1");
    expect(valores.contas_a_receber_com_boleto).toBe("1");
    expect(valores.nao_medido).toBe("");
  });
});
