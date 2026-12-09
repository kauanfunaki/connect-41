import { describe, expect, it } from "vitest";
import {
  aliquotaDoCampo,
  blocosDasOpcoes,
  contasCorrentesDaPagina,
  departamentosDaOS,
  formasDePagamentoDaPagina,
  nbsDoCampo,
  opcoesDaOS,
  opcoesVazias,
  resumoDasRetencoes,
  resumoDoEmail,
  resumoDoPagamento,
  resumoDaReforma,
  resumoDoProjeto,
  resumoDosDadosDaNota,
  resumoDosTributos,
  retencoesEstimadas,
  tributosAproximados,
  ultimaOSDoTomador,
  validarOpcoes,
  type CamposDasOpcoes,
} from "./opcoesDaNfse";

// Os grupos da Nova NFS-e que o BPO usa no Omie (MEL-999, lote 1). Os nomes
// do Omie vêm da documentação pública de servicos/os, relida em 04/12/2026.

function com(parte: Partial<CamposDasOpcoes>): CamposDasOpcoes {
  return { ...opcoesVazias(), ...parte };
}

describe("a validação", () => {
  it("nada informado não vai ao Omie: o pedido sai como antes", () => {
    expect(validarOpcoes(opcoesVazias())).toEqual({ ok: true, opcoes: null });
    expect(validarOpcoes(undefined)).toEqual({ ok: true, opcoes: null });
    expect(validarOpcoes(com({ numeroPedido: "   " }))).toEqual({ ok: true, opcoes: null });
  });

  it("alíquota em vírgula ou ponto, de 0 a 100", () => {
    expect(aliquotaDoCampo("1,5")).toBe(1.5);
    expect(aliquotaDoCampo("2.00%")).toBe(2);
    expect(aliquotaDoCampo("")).toBeNull();
    expect(aliquotaDoCampo("101")).toBeNaN();
    expect(aliquotaDoCampo("abc")).toBeNaN();
  });

  it("imposto retido não sai sem alíquota, e a alíquota ilegível é recusada", () => {
    const base = opcoesVazias();
    const semAliquota = com({ retencoesInformadas: true, retencoes: { ...base.retencoes, IRRF: { retem: true, aliquota: "" } } });
    expect(validarOpcoes(semAliquota)).toEqual({ ok: false, erro: "Informe a alíquota do IRRF retido." });
    const ilegivel = com({ retencoesInformadas: true, retencoes: { ...base.retencoes, PIS: { retem: false, aliquota: "x" } } });
    expect(validarOpcoes(ilegivel)).toMatchObject({ ok: false });
  });

  it("as retenções informadas vão inteiras: retém S/N de cada imposto, e a alíquota quando há", () => {
    const base = opcoesVazias();
    const r = validarOpcoes(com({ retencoesInformadas: true, retencoes: { ...base.retencoes, ISS: { retem: true, aliquota: "5" } } }));
    if (!r.ok || !r.opcoes) throw new Error("devia passar");
    expect(r.opcoes.retencoes).toMatchObject({ ISS: { retem: true, aliquota: 5 }, IRRF: { retem: false, aliquota: null } });
    expect(blocosDasOpcoes(r.opcoes, null).item).toEqual({
      cRetemISS: "S",
      impostos: { nAliqISS: 5, cRetemIRRF: "N", cRetemPIS: "N", cRetemCOFINS: "N", cRetemCSLL: "N", cRetemINSS: "N" },
    });
  });

  it("a condição customizada (999) fica para o lote 2, e conta corrente é código do Omie", () => {
    expect(validarOpcoes(com({ condicaoPagamento: "999" }))).toMatchObject({ ok: false });
    expect(validarOpcoes(com({ contaCorrente: "abc" }))).toMatchObject({ ok: false });
  });

  it("os tamanhos da documentação do Omie", () => {
    expect(validarOpcoes(com({ numeroPedido: "x".repeat(31) }))).toMatchObject({ ok: false });
    expect(validarOpcoes(com({ numeroContrato: "x".repeat(21) }))).toMatchObject({ ok: false });
    expect(validarOpcoes(com({ cidadePrestacao: "x".repeat(41) }))).toMatchObject({ ok: false });
  });

  it("e-mail: cada endereço conferido, e boleto ou Pix, nunca os dois", () => {
    expect(validarOpcoes(com({ emailInformado: true, emailPara: "a@b.com.br; sem-arroba" }))).toEqual({
      ok: false,
      erro: 'E-mail inválido em "Enviar para": sem-arroba',
    });
    const r = validarOpcoes(com({ emailInformado: true, emailPara: "a@b.com.br; c@d.com", emailLink: true, emailCobranca: "boleto" }));
    if (!r.ok || !r.opcoes) throw new Error("devia passar");
    // O separador não está na documentação: vai como a pessoa escreveu.
    expect(blocosDasOpcoes(r.opcoes, null).email).toEqual({ cEnviarPara: "a@b.com.br; c@d.com", cEnvLink: "S", cEnvBoleto: "S", cEnvPix: "N" });
  });

  it("e-mail informado sem endereço usa o do cadastro do cliente", () => {
    const r = validarOpcoes(com({ emailInformado: true, emailLink: true }));
    if (!r.ok || !r.opcoes) throw new Error("devia passar");
    expect(blocosDasOpcoes(r.opcoes, null).email).toEqual({ cEnvLink: "S", cEnvBoleto: "N", cEnvPix: "N" });
  });
});

describe("os blocos do IncluirOS", () => {
  it("condição de pagamento com o nº de parcelas dela; dados da nota nas informações adicionais", () => {
    const r = validarOpcoes(
      com({ condicaoPagamento: "S02", contaCorrente: "427619317", numeroContrato: "18/2026", dadosAdicionais: "Texto da nota", cidadePrestacao: "JOINVILLE (SC)" })
    );
    if (!r.ok || !r.opcoes) throw new Error("devia passar");
    const b = blocosDasOpcoes(r.opcoes, 2);
    expect(b.cabecalho).toEqual({ cCodParc: "S02", nQtdeParc: 2 });
    expect(b.informacoes).toEqual({ nCodCC: 427619317, cNumContrato: "18/2026", cDadosAdicNF: "Texto da nota", cCidPrestServ: "JOINVILLE (SC)" });
    expect(b.email).toBeNull();
    expect(b.item).toEqual({});
    expect(blocosDasOpcoes(r.opcoes, null).cabecalho).toEqual({ cCodParc: "S02" });
  });
});

describe("as listas", () => {
  it("condições de pagamento: a customizada e o código fora do formato ficam de fora", () => {
    const r = formasDePagamentoDaPagina({
      total_de_paginas: 2,
      cadastros: [{ cCodigo: "000", cDescricao: "A Vista", nQtdeParc: 1 }, { cCodigo: "999", cDescricao: "Customizada" }, { cCodigo: "" }],
    });
    expect(r).toEqual({ formas: [{ codigo: "000", descricao: "A Vista", parcelas: 1 }], totalDePaginas: 2 });
  });

  it("contas correntes: só as ativas, com um nome mesmo sem descrição", () => {
    const r = contasCorrentesDaPagina({
      ListarContasCorrentes: [
        { nCodCC: 1, descricao: "Caixa", inativo: "N" },
        { nCodCC: 2, codigo_banco: "001", numero_conta_corrente: "1234-5" },
        { nCodCC: 3, descricao: "Velha", inativo: "S" },
      ],
    });
    expect(r.contas).toEqual([
      { codigo: "1", descricao: "Caixa" },
      { codigo: "2", descricao: "Banco 001 · 1234-5" },
    ]);
  });
});

describe("o preenchimento pela última OS do tomador", () => {
  it("a mais nova não cancelada do tomador — a de outro cliente não serve, mesmo se o filtro for ignorado", () => {
    const corpo = {
      osCadastro: [
        { Cabecalho: { nCodOS: 30, nCodCli: 7 }, InfoCadastro: { cCancelada: "N" } },
        { Cabecalho: { nCodOS: 20, nCodCli: 5 }, InfoCadastro: { cCancelada: "S" } },
        { Cabecalho: { nCodOS: 10, nCodCli: 5 }, InfoCadastro: { cCancelada: "N" } },
        { Cabecalho: { nCodOS: 9, nCodCli: 5 }, InfoCadastro: { cCancelada: "N" } },
      ],
    };
    expect(ultimaOSDoTomador(corpo, "5")).toMatchObject({ Cabecalho: { nCodOS: 10 } });
    expect(ultimaOSDoTomador(corpo, "8")).toBeNull();
    expect(ultimaOSDoTomador({}, "5")).toBeNull();
  });

  it("traz retenções, pagamento, contrato, cidades e e-mail — e não o nº do pedido nem os dados adicionais", () => {
    const r = opcoesDaOS({
      Cabecalho: { nCodOS: 10, cNumOS: "000128", cCodParc: "S02" },
      InformacoesAdicionais: {
        nCodCC: 427619317,
        cNumPedido: "4512",
        cNumContrato: "18/2026",
        cDadosAdicNF: "Da nota anterior",
        cCidPrestServ: "JOINVILLE (SC)",
        DetalhesNfse: { cCidIncidencia: "4209102" },
      },
      Email: { cEnviarPara: "fin@exemplo.com.br", cEnvLink: "S", cEnvBoleto: "N", cEnvPix: "S" },
      ServicosPrestados: [{ cRetemISS: "N", impostos: { nAliqISS: 2, cRetemIRRF: "S", nAliqIRRF: 1.5, cRetemPIS: "N", nAliqPIS: 0.65 } }],
    });
    expect(r?.numeroOS).toBe("000128");
    expect(r?.campos).toMatchObject({
      retencoesInformadas: true,
      condicaoPagamento: "S02",
      contaCorrente: "427619317",
      numeroPedido: "",
      dadosAdicionais: "",
      numeroContrato: "18/2026",
      cidadePrestacao: "JOINVILLE (SC)",
      cidadeIncidencia: "4209102",
      emailInformado: true,
      emailLink: true,
      emailCobranca: "pix",
    });
    expect(r?.campos.retencoes).toMatchObject({ ISS: { retem: false, aliquota: "2,00" }, IRRF: { retem: true, aliquota: "1,50" }, PIS: { retem: false, aliquota: "0,65" } });
  });

  it("retido sem alíquota na OS deixa o grupo no cadastro do serviço; condição customizada não vem", () => {
    const r = opcoesDaOS({ Cabecalho: { nCodOS: 10, cCodParc: "999" }, ServicosPrestados: [{ cRetemISS: "S", impostos: {} }] });
    expect(r?.campos.retencoesInformadas).toBe(false);
    expect(r?.campos.condicaoPagamento).toBe("");
    expect(r?.campos.emailInformado).toBe(false);
  });
});

describe("os resumos na linha e a prévia", () => {
  const base = opcoesVazias();
  const comRetencoes = com({
    retencoesInformadas: true,
    retencoes: { ...base.retencoes, ISS: { retem: true, aliquota: "5,00" }, IRRF: { retem: true, aliquota: "1,50" } },
  });

  it("dizem o que vai sem abrir o grupo", () => {
    expect(resumoDasRetencoes(base)).toBe("do cadastro do serviço");
    expect(resumoDasRetencoes(com({ retencoesInformadas: true }))).toBe("nenhum imposto retido");
    expect(resumoDasRetencoes(comRetencoes)).toBe("ISS 5% e IRRF 1,5% retidos");
    expect(resumoDoPagamento(com({ condicaoPagamento: "S02" }), [{ codigo: "S02", descricao: "Para 30/60 dias", parcelas: 2 }], null)).toBe("Para 30/60 dias");
    expect(resumoDoPagamento(base, null, null)).toBe("o padrão do Omie");
    // O nº do pedido saiu do grupo (MEL-1292): fica à vista no formulário.
    expect(resumoDosDadosDaNota(com({ numeroPedido: "4512", cidadePrestacao: "JOINVILLE (SC)" }))).toBe("JOINVILLE (SC)");
    expect(resumoDoEmail(base)).toBe("o padrão da conta do Omie");
    expect(resumoDoEmail(com({ emailInformado: true, emailPara: "a@b.com; c@d.com", emailLink: true, emailCobranca: "boleto" }))).toBe("2 destinatários · link e boleto");
  });

  it("estimam o valor retido e o líquido", () => {
    expect(retencoesEstimadas(comRetencoes, 450000)).toEqual({
      itens: [
        { imposto: "ISS", centavos: 22500 },
        { imposto: "IRRF", centavos: 6750 },
      ],
      liquidoCentavos: 420750,
    });
    expect(retencoesEstimadas(base, 450000)).toBeNull();
    expect(retencoesEstimadas(comRetencoes, null)).toBeNull();
  });
});

// ─── MEL-1292 (09/12/2026): projeto, departamentos, reforma e tributos aproximados ──

describe("projeto e rateio por departamento (MEL-1292)", () => {
  const linhas = (...l: [string, string][]) => l.map(([codigo, percentual]) => ({ codigo, percentual }));

  it("o rateio fecha 100%, sem linha sem departamento nem departamento repetido", () => {
    expect(validarOpcoes(com({ departamentos: linhas(["301", "60"], ["302", "40"]) }))).toMatchObject({
      ok: true,
      opcoes: { departamentos: [{ codigo: "301", percentual: 60 }, { codigo: "302", percentual: 40 }] },
    });
    expect(validarOpcoes(com({ departamentos: linhas(["301", "60"], ["302", "30"]) }))).toEqual({
      ok: false,
      erro: "Os percentuais do rateio por departamento somam 90,00%: precisam fechar 100%.",
    });
    expect(validarOpcoes(com({ departamentos: linhas(["", "100"]) }))).toEqual({ ok: false, erro: "Escolha o departamento da linha 1 do rateio." });
    expect(validarOpcoes(com({ departamentos: linhas(["301", "50"], ["301", "50"]) }))).toEqual({ ok: false, erro: "O mesmo departamento aparece duas vezes no rateio." });
    expect(validarOpcoes(com({ departamentos: linhas(["301", "0"]) }))).toMatchObject({ ok: false });
    // Linha toda em branco não conta.
    expect(validarOpcoes(com({ departamentos: linhas(["", ""]) }))).toEqual({ ok: true, opcoes: null });
  });

  it("o projeto é o código do Omie (inteiro)", () => {
    expect(validarOpcoes(com({ projeto: "7001" }))).toMatchObject({ ok: true, opcoes: { projeto: "7001" } });
    expect(validarOpcoes(com({ projeto: "Obra" }))).toEqual({ ok: false, erro: "Projeto inválido: escolha na lista do Omie." });
  });

  it("vão no IncluirOS: nCodProj nas informações adicionais e Departamentos só com o percentual", () => {
    const v = validarOpcoes(com({ projeto: "7001", departamentos: linhas(["301", "100"]) }));
    if (!v.ok || !v.opcoes) throw new Error("inválido");
    const b = blocosDasOpcoes(v.opcoes, null);
    expect(b.informacoes).toEqual({ nCodProj: 7001 });
    expect(b.departamentos).toEqual([{ cCodDepto: "301", nPerc: 100, nValorFixo: "N" }]);
    expect(b.item).toEqual({});
  });

  it("a última OS do tomador traz o projeto e o rateio; rateio que não fecha 100% não vira sugestão", () => {
    const os = {
      Cabecalho: { nCodOS: 1, cNumOS: "000001" },
      InformacoesAdicionais: { nCodProj: 7001 },
      Departamentos: [
        { cCodDepto: "301", nPerc: 60, nValor: 900, nValorFixo: "N" },
        { cCodDepto: "302", nPerc: "40", nValorFixo: "N" },
      ],
    };
    const r = opcoesDaOS(os);
    expect(r?.campos.projeto).toBe("7001");
    expect(r?.campos.departamentos).toEqual(linhas(["301", "60,00"], ["302", "40,00"]));
    expect(departamentosDaOS([{ cCodDepto: "301", nPerc: 50 }])).toEqual([]);
    expect(departamentosDaOS({ cCodDepto: "301", nPerc: 100 })).toEqual(linhas(["301", "100,00"]));
  });

  it("o resumo diz o projeto e os departamentos pelo nome", () => {
    const projetos = [{ codigo: "7001", nome: "Obra Centro" }];
    const deps = [
      { codigo: "301", nome: "Operação" },
      { codigo: "302", nome: "Comercial" },
    ];
    expect(resumoDoProjeto(opcoesVazias(), projetos, deps)).toBe("nenhum");
    expect(resumoDoProjeto(com({ projeto: "7001", departamentos: linhas(["301", "60,00"], ["302", "40,00"]) }), projetos, deps)).toBe(
      "Obra Centro · Operação 60% e Comercial 40%"
    );
    expect(resumoDoProjeto(com({ departamentos: linhas(["999", "100,00"]) }), projetos, deps)).toBe("999");
  });
});

describe("reforma tributária (MEL-1292)", () => {
  const reforma = (parte: Partial<CamposDasOpcoes["reforma"]>) => com({ reformaInformada: true, reforma: { ...opcoesVazias().reforma, ...parte } });

  it("NBS com ou sem pontos vira 9 dígitos; CST, cClassTrib e indicador no tamanho da documentação", () => {
    expect(nbsDoCampo("1.0101.11.00")).toBe("101011100");
    expect(nbsDoCampo("12345")).toBeNull();
    expect(validarOpcoes(reforma({ nbs: "1.0101.11.00", cst: "000", classTrib: "000001", aliqIbsUf: "0,1", aliqCbs: "0,9" }))).toMatchObject({
      ok: true,
      opcoes: { reforma: { nbs: "101011100", cst: "000", classTrib: "000001", indOperacao: null, aliqIbsUf: 0.1, aliqIbsMun: null, aliqCbs: 0.9 } },
    });
    expect(validarOpcoes(reforma({ nbs: "123" }))).toMatchObject({ ok: false, erro: expect.stringContaining("NBS inválida") });
    expect(validarOpcoes(reforma({ cst: "01" }))).toMatchObject({ ok: false, erro: expect.stringContaining("CST") });
    expect(validarOpcoes(reforma({ classTrib: "1" }))).toMatchObject({ ok: false, erro: expect.stringContaining("cClassTrib") });
    expect(validarOpcoes(reforma({ indOperacao: "abc" }))).toMatchObject({ ok: false, erro: expect.stringContaining("Indicador de operação") });
    expect(validarOpcoes(reforma({ aliqCbs: "200" }))).toMatchObject({ ok: false, erro: expect.stringContaining("Alíquota da CBS") });
    // Grupo aberto sem nada preenchido: vale o cadastro, como fechado.
    expect(validarOpcoes(reforma({}))).toEqual({ ok: true, opcoes: null });
  });

  it("vai no item: cNbs, e o resto em impostos, junto das retenções; nada dos valores só de consulta", () => {
    const c = reforma({ nbs: "101011100", cst: "000", classTrib: "000001", indOperacao: "100301", aliqIbsMun: "0,1", reducaoCbs: "60" });
    c.retencoesInformadas = true;
    c.retencoes.ISS = { retem: false, aliquota: "5" };
    const v = validarOpcoes(c);
    if (!v.ok || !v.opcoes) throw new Error("inválido");
    const b = blocosDasOpcoes(v.opcoes, null);
    expect(b.item).toMatchObject({ cRetemISS: "N", cNbs: "101011100" });
    expect(b.item.impostos).toMatchObject({ nAliqISS: 5, cCST: "000", cClassTrib: "000001", cIndOPer: "100301", nAliqIbsMun: 0.1, nPercReducaoCbs: 60 });
    expect(Object.keys(b.item.impostos as object)).not.toContain("nValorCbs");
    expect(resumoDaReforma(c)).toBe("NBS 1.0101.11.00 · CST 000 · cClassTrib 000001 · IBS");
    expect(resumoDaReforma(opcoesVazias())).toBe("do cadastro do serviço");
  });
});

describe("tributos aproximados — Lei 12.741/2012 (MEL-1292)", () => {
  const trib = (t: Partial<CamposDasOpcoes["tributos"]>) => com({ tributosInformados: true, tributos: { ...opcoesVazias().tributos, ...t } });

  it("as alíquotas do IBPT vão em impostos; vazio não vai", () => {
    const v = validarOpcoes(trib({ federal: "9,5", municipal: "3,95" }));
    if (!v.ok || !v.opcoes) throw new Error("inválido");
    expect(blocosDasOpcoes(v.opcoes, null).item).toEqual({ impostos: { nAliqFederalIBPT: 9.5, nAliqMunicipalIBPT: 3.95 } });
    expect(validarOpcoes(trib({}))).toEqual({ ok: true, opcoes: null });
    expect(validarOpcoes(trib({ estadual: "x" }))).toMatchObject({ ok: false, erro: expect.stringContaining("estadual") });
  });

  it("o valor aproximado sai da soma das alíquotas sobre a base da nota", () => {
    expect(tributosAproximados(trib({ federal: "9,5", municipal: "3,95" }), 140000)).toEqual({ centavos: 18830, percentual: 13.45 });
    expect(tributosAproximados(opcoesVazias(), 140000)).toBeNull();
    expect(tributosAproximados(trib({ federal: "9,5" }), null)).toBeNull();
    expect(resumoDosTributos(trib({ federal: "9,5", municipal: "3,95" }))).toBe("13,45% (federal 9,5%, municipal 3,95%)");
    expect(resumoDosTributos(opcoesVazias())).toBe("o padrão do Omie");
  });
});
