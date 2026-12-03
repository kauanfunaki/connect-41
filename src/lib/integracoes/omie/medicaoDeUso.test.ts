import { describe, expect, it } from "vitest";

import { ErroDoOmie } from "./cliente";
import {
  CAMPOS_DA_OS,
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
