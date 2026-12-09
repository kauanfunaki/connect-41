import { describe, expect, it } from "vitest";
import {
  acoesDaSituacao,
  contratoDaConsulta,
  contratoNaTela,
  contratosDaEtapa,
  contratosDoRecorte,
  FATURAR_CONTRATOS_NO_OMIE,
  lerFiltroDosContratos,
  lerPaginaDeContratos,
  lerTiposDeFaturamento,
  mesesDaFrequencia,
  paramDoContrato,
  previaDaAlteracaoDoContrato,
  previaDaInclusaoDoContrato,
  previaDaSituacao,
  previaDoLote,
  proximoFaturamento,
  resumoDosContratos,
  situacaoDoContrato,
  validadoDoLido,
  validarContrato,
  valoresDoContrato,
  type ContratoDoOmie,
  type FormularioDoContrato,
} from "./contratos";
import { mapearMovimento } from "./financeiro";
import { resumoDaResposta } from "./gravacao";

// Contratos de Serviço do Omie (08/12/2026, FUN-1262): as regras puras. Os
// nomes dos campos vêm da documentação pública; nada visto numa resposta real.

const cadastro = (cab: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) => ({
  cabecalho: { nCodCtr: 610001, cCodIntCtr: "", nCodCli: 9003, cNumCtr: "CT-1", cCodSit: "10", dVigInicial: "01/01/2026", dVigFinal: "31/12/2027", nDiaFat: 5, nValTotMes: 1500, cTipoFat: "01", ...cab },
  departamentos: [{ cCodDep: "301", cDesDep: "Operação", nPerDep: 100, nValDep: 1500 }],
  infAdic: { cCodCateg: "1.01.01", nCodProj: 7002, nCodCC: 4455001 },
  vencTextos: { cTpVenc: "002", nDiaFixo: 15 },
  itensContrato: [{ itemCabecalho: { codItem: 620001, seq: 1, codServico: 630001, quant: 1, valorUnit: 1500, valorTotal: 1500 }, itemDescrServ: { descrCompleta: "Manutenção mensal" } }],
  emailCliente: { cEnviarBoleto: "S", cEnviarPix: "N", cEnviarLinkNfse: "S", cEnviarRecibo: "N", cUtilizarEmails: "financeiro@exemplo.com.br" },
  observacoes: { cObsContrato: "Teste" },
  ...extra,
});

const lido = (cab: Record<string, unknown> = {}) => lerPaginaDeContratos({ total_de_paginas: 1, contratoCadastro: [cadastro(cab)] }).contratos[0]!;

describe("a leitura do Omie", () => {
  it("lê o contratoCadastro com serviços, departamento, projeto, vencimento e e-mail", () => {
    const c = lido();
    expect(c).toMatchObject({
      id: "610001",
      numero: "CT-1",
      clienteCodigo: "9003",
      situacaoCodigo: "10",
      vigenciaInicio: "2026-01-01",
      vigenciaFim: "2027-12-31",
      diaDoFaturamento: 5,
      frequencia: "01",
      valorMensalCentavos: 150000,
      categoria: "1.01.01",
      projetoCodigo: "7002",
      contaCorrente: "4455001",
      vencimento: { tipo: "fixo", diaFixo: 15 },
      email: { boleto: true, pix: false, linkNfse: true, recibo: false, enderecos: "financeiro@exemplo.com.br" },
      observacao: "Teste",
    });
    expect(c.itens).toEqual([{ codigo: "620001", seq: 1, servico: "630001", descricao: "Manutenção mensal", quantidade: 1, valorUnitarioCentavos: 150000, valorTotalCentavos: 150000 }]);
    expect(c.departamentos).toEqual([{ codigo: "301", descricao: "Operação", percentual: 100, valorCentavos: 150000 }]);
  });

  it("contrato sem nCodCtr sai; sem nValTotMes, o valor é a soma dos itens", () => {
    expect(lerPaginaDeContratos({ contratoCadastro: [cadastro({ nCodCtr: 0 })] }).contratos).toEqual([]);
    expect(lido({ nValTotMes: null }).valorMensalCentavos).toBe(150000);
  });

  it("a consulta, embrulhada ou não, e o tipo de faturamento", () => {
    expect(contratoDaConsulta(cadastro())?.id).toBe("610001");
    expect(contratoDaConsulta({ contratoCadastro: [cadastro({ nCodCtr: 7 })] })?.id).toBe("7");
    expect(lerTiposDeFaturamento({ cadastros: [{ cCodigo: "01", cDescricao: "Mensal" }] }).tipos.get("01")).toBe("Mensal");
    expect(contratosDaEtapa({ cEtapa: "30", listaContratos: [{ nCodCtr: 1, cNumCtr: "a" }, { nCodCtr: 0 }] })).toEqual(["1"]);
  });

  it("a situação e a frequência pelo código do Omie", () => {
    expect(["00", "10", "90", "99", "55"].map(situacaoDoContrato)).toEqual(["preparacao", "ativo", "suspenso", "cancelado", "outra"]);
    expect(["01", "02", "03", "06", "12", "xx"].map(mesesDaFrequencia)).toEqual([1, 2, 3, 6, 12, 1]);
  });

  it("o título do ListarMovimentos traz o contrato (nCodCtr e cNumCtr); sem o campo, a conta fica como está", () => {
    const base = { nCodTitulo: 1, cNatureza: "R", cStatus: "AVENCER", nValorTitulo: 10, dDtVenc: "10/12/2026", dDtEmissao: "01/12/2026" };
    const com = mapearMovimento({ detalhes: { ...base, nCodCtr: 610001, cNumCtr: "CT-1" }, resumo: {} });
    expect(com).toMatchObject({ contratoCodigo: "610001", contratoNumero: "CT-1" });
    const zero = mapearMovimento({ detalhes: { ...base, nCodCtr: 0 }, resumo: {} });
    expect(zero).toMatchObject({ contratoCodigo: null, contratoNumero: null });
    const sem = mapearMovimento({ detalhes: base, resumo: {} });
    expect("contratoCodigo" in sem).toBe(false);
  });

  it("a resposta do lote entra no resumo da gravação (nIdLoteFat, nQtdeFat, cDesStatus)", () => {
    expect(resumoDaResposta({ nQtdeFat: 2, nIdLoteFat: 77, cCodStatus: "0", cDesStatus: "Lote faturado" })).toEqual({
      codigoStatus: "0",
      descricaoStatus: "Lote faturado",
      codigos: { nQtdeFat: "2", nIdLoteFat: "77" },
    });
  });
});

describe("o próximo faturamento", () => {
  const c = (extra: Partial<ContratoDoOmie> = {}) => ({ situacaoCodigo: "10", diaDoFaturamento: 5, frequencia: "01", vigenciaInicio: "2026-01-01", vigenciaFim: null, ...extra });

  it("mensal: o dia deste mês, atrasado se passou sem faturar; faturado, o mês que vem", () => {
    expect(proximoFaturamento(c(), "2026-12-03", null)).toEqual({ dataKey: "2026-12-05", atrasado: false });
    expect(proximoFaturamento(c(), "2026-12-08", null)).toEqual({ dataKey: "2026-12-05", atrasado: true });
    expect(proximoFaturamento(c(), "2026-12-08", "2026-12")).toEqual({ dataKey: "2027-01-05", atrasado: false });
  });

  it("trimestral conta a partir do mês do início da vigência; dia 31 cai no último dia do mês", () => {
    expect(proximoFaturamento(c({ frequencia: "03", vigenciaInicio: "2026-02-01" }), "2026-12-08", null)?.dataKey).toBe("2027-02-05");
    expect(proximoFaturamento(c({ frequencia: "03", vigenciaInicio: "2026-03-01" }), "2026-12-08", null)?.dataKey).toBe("2026-12-05");
    expect(proximoFaturamento(c({ diaDoFaturamento: 31 }), "2027-02-01", null)?.dataKey).toBe("2027-02-28");
  });

  it("vigência que começa depois: o primeiro dia dentro dela; acabou ou não está ativo: nenhum", () => {
    expect(proximoFaturamento(c({ vigenciaInicio: "2027-01-10" }), "2026-12-08", null)?.dataKey).toBe("2027-02-05");
    expect(proximoFaturamento(c({ vigenciaFim: "2026-12-01" }), "2026-12-08", "2026-12")).toBeNull();
    expect(proximoFaturamento(c({ situacaoCodigo: "90" }), "2026-12-08", null)).toBeNull();
    expect(proximoFaturamento(c({ diaDoFaturamento: null }), "2026-12-08", null)).toBeNull();
  });
});

describe("a lista e o resumo", () => {
  const hoje = "2026-12-08";
  const naTela = (cab: Record<string, unknown>, faturado: string | null = null, cliente = "Cliente Alfa") =>
    contratoNaTela(lido(cab), { cliente, clienteDocumento: null, frequenciaRotulo: null, faturadoNoMes: faturado }, hoje);
  const contratos = [
    naTela({ nCodCtr: 1, nDiaFat: 5 }),
    naTela({ nCodCtr: 2, nDiaFat: 20, dVigFinal: "31/01/2027" }, null, "Cliente Beta"),
    naTela({ nCodCtr: 3, nDiaFat: 5 }, "2026-12", "Cliente Gama"),
    naTela({ nCodCtr: 4, cCodSit: "00" }),
    naTela({ nCodCtr: 5, cCodSit: "90", nValTotMes: 999 }),
  ];

  it("conta por situação, soma os ativos e separa o que fatura no mês, o atrasado e a vigência acabando", () => {
    const r = resumoDosContratos(contratos, hoje);
    expect(r.porSituacao).toEqual({ preparacao: 1, ativo: 3, suspenso: 1, cancelado: 0, outra: 0 });
    expect(r.ativosCentavos).toBe(450000);
    expect(r.aFaturarNoMes).toBe(2);
    expect(r.atrasados).toBe(1);
    expect(r.venceEmBreve).toBe(1);
    expect(contratos[1]!.frequenciaRotulo).toBe("Mensal");
  });

  it("recorta pela situação, pelo prazo e pela busca, ativos primeiro", () => {
    expect(contratosDoRecorte(contratos, lerFiltroDosContratos({}), hoje).map((c) => c.id)).toEqual(["1", "2", "3", "4", "5"]);
    expect(contratosDoRecorte(contratos, lerFiltroDosContratos({ situacao: "suspenso" }), hoje).map((c) => c.id)).toEqual(["5"]);
    expect(contratosDoRecorte(contratos, lerFiltroDosContratos({ prazo: "atrasados" }), hoje).map((c) => c.id)).toEqual(["1"]);
    expect(contratosDoRecorte(contratos, lerFiltroDosContratos({ q: "beta" }), hoje).map((c) => c.id)).toEqual(["2"]);
    expect(lerFiltroDosContratos({ situacao: "qualquer", prazo: "x" })).toEqual({ situacao: null, prazo: null, busca: "" });
  });

  it("as ações de situação que valem para cada uma", () => {
    expect(acoesDaSituacao("preparacao")).toEqual(["ativar"]);
    expect(acoesDaSituacao("ativo")).toEqual(["suspender"]);
    expect(acoesDaSituacao("suspenso")).toEqual(["reativar"]);
    expect(acoesDaSituacao("cancelado")).toEqual([]);
  });
});

describe("o formulário, os parâmetros e a prévia", () => {
  const form = (extra: Partial<FormularioDoContrato> = {}): FormularioDoContrato => ({
    companyId: "e1",
    numero: " CT-9 ",
    diaDoFaturamento: "10",
    frequencia: "01",
    vigenciaInicio: "2027-01-01",
    vigenciaFim: "",
    vencimentoTipo: "dias",
    vencimentoDias: "5",
    categoriaId: "cat",
    projetoId: null,
    centroId: null,
    contaBancariaId: null,
    itens: [{ servico: "630001", descricao: "Manutenção", quantidade: "2", valorUnitario: "1.250,50" }],
    email: { boleto: true, pix: false, linkNfse: true, recibo: false, enderecos: "a@b.com.br; c@d.com" },
    observacao: "",
    ...extra,
  });

  it("valida e normaliza", () => {
    const r = validarContrato(form());
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.dados).toMatchObject({ numero: "CT-9", diaDoFaturamento: 10, vigenciaFim: null, vencimento: { tipo: "dias", valor: 5 } });
    expect(r.dados.itens[0]).toEqual({ codigo: null, servico: "630001", descricao: "Manutenção", quantidade: 2, valorUnitarioCentavos: 125050 });
    expect(r.dados.email.enderecos).toBe("a@b.com.br, c@d.com");
  });

  it("recusa o que o Omie recusaria, dizendo o campo", () => {
    expect(validarContrato(form({ diaDoFaturamento: "32" }))).toEqual({ ok: false, erro: "Dia do faturamento: de 1 a 31." });
    expect(validarContrato(form({ vigenciaFim: "2026-01-01" }))).toEqual({ ok: false, erro: "O fim da vigência é antes do início." });
    expect(validarContrato(form({ itens: [] }))).toEqual({ ok: false, erro: "Inclua pelo menos um serviço." });
    expect(validarContrato(form({ itens: [{ servico: "", descricao: "x", quantidade: "1", valorUnitario: "1" }] })).ok).toBe(false);
    expect(validarContrato(form({ email: { boleto: false, pix: false, linkNfse: false, recibo: false, enderecos: "sem-arroba" } }))).toEqual({ ok: false, erro: "E-mail ilegível: sem-arroba." });
  });

  it("a inclusão leva o código de integração, nasce em preparação e leva projeto e departamento", () => {
    const r = validarContrato(form());
    if (!r.ok) throw new Error(r.erro);
    const p = paramDoContrato({ tipo: "incluir", codigoDeIntegracao: "C41AAAAAAAAAAAAAAAAA" }, r.dados, { clienteCodigo: "9003", categoria: "1.01.01", projeto: "7002", departamento: "301", contaCorrente: "4455001" });
    expect(p.cabecalho).toEqual({ cCodIntCtr: "C41AAAAAAAAAAAAAAAAA", cCodSit: "00", nCodCli: 9003, cNumCtr: "CT-9", dVigInicial: "01/01/2027", dVigFinal: "", nDiaFat: 10, cTipoFat: "01" });
    expect(p.infAdic).toEqual({ cCodCateg: "1.01.01", nCodProj: 7002, nCodCC: 4455001 });
    expect(p.departamentos).toEqual([{ cCodDep: "301", nPerDep: 100 }]);
    expect(p.vencTextos).toEqual({ cTpVenc: "001", nDias: 5 });
    expect(p.itensContrato).toEqual([{ itemCabecalho: { seq: 1, codServico: 630001, quant: 2, valorUnit: 1250.5, cNaoGerarFinanceiro: "N" }, itemDescrServ: { descrCompleta: "Manutenção" } }]);
    expect(p.emailCliente).toMatchObject({ cEnviarBoleto: "S", cEnviarLinkNfse: "S", cEnviarPix: "N" });
  });

  it("a alteração vai pelo nCodCtr, sem mexer na situação, e o item que existe leva o codItem", () => {
    const r = validarContrato(form({ itens: [{ codigo: "620001", servico: "630001", descricao: "Manutenção", quantidade: "1", valorUnitario: "10" }] }));
    if (!r.ok) throw new Error(r.erro);
    const p = paramDoContrato({ tipo: "alterar", id: "610001" }, r.dados, { clienteCodigo: "9003", categoria: "1.01.01", projeto: null, departamento: null, contaCorrente: null });
    expect(p.cabecalho).toMatchObject({ nCodCtr: 610001 });
    expect(p.cabecalho).not.toHaveProperty("cCodSit");
    expect(p.cabecalho).not.toHaveProperty("cCodIntCtr");
    expect((p.itensContrato as { itemCabecalho: Record<string, unknown> }[])[0]!.itemCabecalho.codItem).toBe(620001);
    expect(p.departamentos).toEqual([]);
  });

  it("a prévia da inclusão mostra os campos e avisa que nasce em preparação; a da alteração, só o que muda", () => {
    const r = validarContrato(form());
    if (!r.ok) throw new Error(r.erro);
    const nomes = { cliente: "Cliente Alfa", categoria: "Prestação de serviços", projeto: "Obra", departamento: null, contaCorrente: null, frequencia: "Mensal" };
    const inc = previaDaInclusaoDoContrato({ codigoDeIntegracao: "C41AAAAAAAAAAAAAAAAA", dados: r.dados, nomes });
    expect(inc.tipo).toBe("incluir");
    expect(inc.mudancas.find((m) => m.campo === "situacao")?.depois).toBe("Em preparação");
    expect(inc.mudancas.find((m) => m.campo === "valorMensal")?.depois).toMatch(/2\.501,00/);
    expect(inc.avisos[0]).toMatch(/preparação/);

    const antes = valoresDoContrato(validadoDoLido(lido()), { ...nomes, frequencia: "Mensal" });
    const alt = previaDaAlteracaoDoContrato({ codigoDeIntegracao: "", antes, dados: { ...validadoDoLido(lido()), diaDoFaturamento: 12, vencimento: { tipo: "fixo", valor: 15 } } as never, nomes });
    expect(alt.mudancas.map((m) => m.campo)).toEqual(["dia"]);
    expect(alt.mudancas[0]).toMatchObject({ antes: "dia 5", depois: "dia 12" });
  });

  it("a prévia da situação e a do lote", () => {
    const s = previaDaSituacao({ acao: "suspender", codigoDeIntegracao: "", registro: "x", de: "ativo", proximo: null });
    expect(s.mudancas).toEqual([{ campo: "situacao", rotulo: "Situação", antes: "Ativo", depois: "Suspenso" }]);
    const l = previaDoLote({ codigoDeIntegracao: "C41", contratos: [{ registro: "A", valorCentavos: 100 }, { registro: "B", valorCentavos: 200 }], mes: "2026-12" });
    expect(l.titulo).toBe("Faturar 2 contratos do mês no Omie");
    expect(l.tipo).toBe("faturar");
  });

  it("faturar pelo Connect nasce desligado (a NFS-e em pausa, decisão C5)", () => {
    expect(FATURAR_CONTRATOS_NO_OMIE).toBe(false);
  });
});
