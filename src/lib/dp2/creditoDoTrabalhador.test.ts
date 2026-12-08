// Importação do consignado pelo arquivo do Crédito do Trabalhador (funcionalidade-911).
// Dados fictícios, no leiaute oficial do MTE (v1.0 e v1.4).

import { describe, expect, it } from "vitest";
import { lerCompetencia, lerJsonDoCreditoDoTrabalhador, lerTabelaDoCreditoDoTrabalhador, lerValor, preverConsignados, REGRAS_A_CONFIRMAR, type ContratoExistente, type LeituraDoArquivo } from "./creditoDoTrabalhador";
import { tabelaDoTexto } from "./importacaoPorPlanilha";

const CABECALHO_V10 =
  "ifConcessora.codigo;ifConcessora.descricao;contrato;cpf;matricula;inscricaoEmpregador.codigo;inscricaoEmpregador.descricao;numeroInscricaoEmpregador;nomeTrabalhador;nomeEmpregador;dataInicioContrato;dataFimContrato;competenciaInicioDesconto;competenciaFimDesconto;totalParcelas;valorParcela;valorEmprestimo;valorLiberado;qtdPagamentos;qtdEscrituracoes;categoriaTrabalhador.codigo;categoriaTrabalhador.descricao;competencia;inscricaoEstabelecimento.codigo;inscricaoEstabelecimento.descricao;numeroInscricaoEstabelecimento";
const CABECALHO_V14 = `${CABECALHO_V10};dataAdmissao`;

/** Uma linha do arquivo (v1.0), com os campos que importam. */
const linhaV10 = (o: { banco?: string; contrato: string; cpf: string; nome: string; inicio: string; fim: string; parcelas: number; parcela: string; competencia?: string }) =>
  [o.banco ?? "341", `BANCO ${o.banco ?? "341"} DE TESTE`, o.contrato, o.cpf, "", "1", "CNPJ", "11222333000181", o.nome, "EMPRESA DE TESTE", "10/01/2026", "", o.inicio, o.fim, o.parcelas, o.parcela, "2400", "2376", "", "", "101", "Empregado - Geral", o.competencia ?? "12/2026", "1", "CNPJ", "11222333000181"].join(";");

const ok = (l: LeituraDoArquivo) => {
  if (!l.ok) throw new Error(l.erro);
  return l;
};

describe("leitura do arquivo", () => {
  it("competência e valor no formato do arquivo (e do Excel brasileiro)", () => {
    expect(lerCompetencia("12/2026")).toBe("2026-12");
    expect(lerCompetencia("1/2027")).toBe("2027-01");
    expect(lerCompetencia("13/2026")).toBeNull();
    expect(lerValor("100")).toBe(100);
    expect(lerValor("1000.5")).toBe(1000.5);
    expect(lerValor("1.000,50")).toBe(1000.5);
    expect(lerValor("150,7")).toBe(150.7);
    expect(lerValor("")).toBeNull();
  });

  it("CSV v1.0: separado por ponto e vírgula, colunas pelo nome; CPF sem os zeros à esquerda volta a ter 11 dígitos", () => {
    const csv = [CABECALHO_V10, linhaV10({ contrato: "000123456789", cpf: "1234567890", nome: "PESSOA UM", inicio: "01/2026", fim: "12/2026", parcelas: 12, parcela: "200" })].join("\n");
    const l = ok(lerTabelaDoCreditoDoTrabalhador(tabelaDoTexto(csv)));
    expect(l.problemas).toEqual([]);
    expect(l.contratos).toEqual([
      {
        linha: 2,
        cpf: "01234567890",
        nome: "PESSOA UM",
        matricula: null,
        instituicao: "341",
        nomeDaInstituicao: "BANCO 341 DE TESTE",
        contrato: "000123456789",
        valorParcela: 200,
        parcelas: 12,
        primeira: "2026-01",
        ultima: "2026-12",
        competencia: "2026-12",
      },
    ]);
  });

  it("CSV v1.4: texto entre aspas e a coluna dataAdmissao no fim", () => {
    const linha = `${linhaV10({ banco: "001", contrato: "AB-77", cpf: '"00987654321"', nome: "PESSOA DOIS", inicio: "11/2026", fim: "10/2027", parcelas: 12, parcela: "150.25" })};"02/03/2020"`;
    const l = ok(lerTabelaDoCreditoDoTrabalhador(tabelaDoTexto([CABECALHO_V14, linha].join("\r\n"))));
    expect(l.contratos[0]).toMatchObject({ cpf: "00987654321", instituicao: "001", contrato: "AB-77", valorParcela: 150.25, primeira: "2026-11", ultima: "2027-10" });
  });

  it("JSON com as chaves achatadas, como o portal baixa, e também aninhadas", () => {
    const achatado = JSON.stringify([{ "ifConcessora.codigo": "104", "ifConcessora.descricao": "CAIXA DE TESTE", contrato: "9001", cpf: "11122233344", nomeTrabalhador: "PESSOA TRÊS", competenciaInicioDesconto: "12/2026", competenciaFimDesconto: "11/2027", totalParcelas: 12, valorParcela: 99.9, competencia: "12/2026" }]);
    const aninhado = JSON.stringify([{ ifConcessora: { codigo: 104, descricao: "CAIXA DE TESTE" }, contrato: "9001", cpf: "11122233344", competenciaInicioDesconto: "12/2026", totalParcelas: 12, valorParcela: 99.9 }]);
    expect(ok(lerJsonDoCreditoDoTrabalhador(achatado)).contratos[0]).toMatchObject({ instituicao: "104", contrato: "9001", valorParcela: 99.9, parcelas: 12, primeira: "2026-12", competencia: "2026-12" });
    expect(ok(lerJsonDoCreditoDoTrabalhador(aninhado)).contratos[0]).toMatchObject({ instituicao: "104", nomeDaInstituicao: "CAIXA DE TESTE", contrato: "9001" });
  });

  it("recusa o que não é o arquivo e aponta a linha com problema", () => {
    expect(lerTabelaDoCreditoDoTrabalhador(tabelaDoTexto("CPF;Rubrica;Valor\n123;001;10"))).toMatchObject({ ok: false, erro: expect.stringContaining("faltam as colunas") });
    expect(lerJsonDoCreditoDoTrabalhador("isto não é json")).toMatchObject({ ok: false });
    const csv = [CABECALHO_V10, linhaV10({ contrato: "1", cpf: "11122233344", nome: "A", inicio: "01/2026", fim: "", parcelas: 0, parcela: "10" }), linhaV10({ contrato: "2", cpf: "11122233344", nome: "A", inicio: "2026", fim: "", parcelas: 5, parcela: "10" })].join("\n");
    expect(ok(lerTabelaDoCreditoDoTrabalhador(tabelaDoTexto(csv))).problemas).toEqual([
      { linha: 2, problema: "Total de parcelas fora de 1 a 120." },
      { linha: 3, problema: "Competência de início do desconto inválida (mm/aaaa)." },
    ]);
  });
});

describe("prévia da importação", () => {
  const pessoas = [
    { id: "p1", nome: "Pessoa Um", cpf: "012.345.678-90" },
    { id: "p2", nome: "Pessoa Dois", cpf: "00987654321" },
    { id: "p3", nome: "Pessoa Três", cpf: "11122233344" },
  ];
  const existente = (o: Partial<ContratoExistente> & { id: string; personId: string; contrato: string }): ContratoExistente => ({
    instituicao: "341",
    nomeDaInstituicao: "BANCO 341 DE TESTE",
    valorParcela: 200,
    parcelas: 12,
    primeira: "2026-01",
    encerrado: false,
    ...o,
  });
  const arquivo = [
    CABECALHO_V10,
    // Pessoa Um: o mesmo contrato já cadastrado, igual.
    linhaV10({ contrato: "000123456789", cpf: "1234567890", nome: "PESSOA UM", inicio: "01/2026", fim: "12/2026", parcelas: 12, parcela: "200" }),
    // Pessoa Dois: contrato novo.
    linhaV10({ banco: "001", contrato: "AB77", cpf: "00987654321", nome: "PESSOA DOIS", inicio: "11/2026", fim: "10/2027", parcelas: 12, parcela: "150.25" }),
    // Pessoa Três: contrato cadastrado com a parcela antiga (renegociado no portal).
    linhaV10({ contrato: "X9", cpf: "11122233344", nome: "PESSOA TRÊS", inicio: "06/2026", fim: "05/2028", parcelas: 24, parcela: "80" }),
    // CPF de fora da empresa.
    linhaV10({ contrato: "Z1", cpf: "55566677788", nome: "PESSOA DE FORA", inicio: "12/2026", fim: "11/2027", parcelas: 12, parcela: "50" }),
    // A mesma linha da Pessoa Dois, repetida.
    linhaV10({ banco: "001", contrato: "AB77", cpf: "00987654321", nome: "PESSOA DOIS", inicio: "11/2026", fim: "10/2027", parcelas: 12, parcela: "150.25" }),
  ].join("\n");
  const existentes = [
    existente({ id: "c1", personId: "p1", contrato: "000123456789" }),
    existente({ id: "c3", personId: "p3", contrato: "x9", valorParcela: 95, parcelas: 24, primeira: "2026-06" }),
    // Pessoa Um tem outro contrato, ativo e com parcela em 12/2026, que não veio: quitado no portal.
    existente({ id: "c4", personId: "p1", contrato: "OUTRO1", primeira: "2026-07", valorParcela: 60 }),
    // Contrato que já terminou antes de 12/2026: não vem no arquivo e não é "ausente".
    existente({ id: "c5", personId: "p2", contrato: "VELHO", primeira: "2025-01", parcelas: 6 }),
    // Contrato já encerrado no Connect: fica como está.
    existente({ id: "c6", personId: "p2", contrato: "ENCERRADO", encerrado: true }),
  ];
  const previa = preverConsignados(ok(lerTabelaDoCreditoDoTrabalhador(tabelaDoTexto(arquivo))), pessoas, existentes, null);

  it("a competência vem do arquivo", () => {
    expect(previa.competencia).toBe("2026-12");
  });

  it("casa pelo CPF e pelo número do contrato: igual, novo, atualiza, sem par e repetido", () => {
    expect(previa.linhas.map((l) => [l.linha, l.acao, l.pessoa])).toEqual([
      [2, "IGUAL", "Pessoa Um"],
      [3, "CRIAR", "Pessoa Dois"],
      [4, "ATUALIZAR", "Pessoa Três"],
      [5, "SEM_PAR", "PESSOA DE FORA"],
      [6, "PROBLEMA", "Pessoa Dois"],
    ]);
    // O número do contrato casa sem diferença de maiúsculas (x9 = X9): não duplica.
    expect(previa.linhas[2]).toMatchObject({ existenteId: "c3", detalhe: "Parcela 95,00 → 80,00." });
    expect(previa.linhas[4].detalhe).toContain("repetido");
  });

  it("o contrato ativo que deveria descontar na competência e não veio fica para encerrar", () => {
    expect(previa.ausentes).toEqual([{ existenteId: "c4", personId: "p1", pessoa: "Pessoa Um", instituicao: "341", nomeDaInstituicao: "BANCO 341 DE TESTE", contrato: "OUTRO1", valorParcela: 60 }]);
  });

  it("contrato encerrado no Connect que volta no arquivo: volta a descontar", () => {
    const csv = [CABECALHO_V10, linhaV10({ contrato: "ENCERRADO", cpf: "00987654321", nome: "PESSOA DOIS", inicio: "01/2026", fim: "12/2026", parcelas: 12, parcela: "200" })].join("\n");
    const p = preverConsignados(ok(lerTabelaDoCreditoDoTrabalhador(tabelaDoTexto(csv))), pessoas, existentes, null);
    expect(p.linhas[0]).toMatchObject({ acao: "ATUALIZAR", existenteId: "c6", detalhe: "Volta a descontar (estava encerrado)." });
  });

  it("avisa quando o início e o número de parcelas não batem com a competência do arquivo", () => {
    const csv = [CABECALHO_V10, linhaV10({ contrato: "N1", cpf: "00987654321", nome: "PESSOA DOIS", inicio: "01/2027", fim: "12/2027", parcelas: 12, parcela: "10" })].join("\n");
    const p = preverConsignados(ok(lerTabelaDoCreditoDoTrabalhador(tabelaDoTexto(csv))), pessoas, [], null);
    expect(p.linhas[0]).toMatchObject({ acao: "CRIAR", detalhe: expect.stringContaining("não haveria parcela em 12/2026") });
  });

  describe("as duas regras que aguardam o aval do Kauan (REGRAS_A_CONFIRMAR)", () => {
    const leitura = ok(lerTabelaDoCreditoDoTrabalhador(tabelaDoTexto(arquivo)));

    it("hoje: quem não veio fica para encerrar e a parcela diferente atualiza", () => {
      expect(REGRAS_A_CONFIRMAR).toEqual({ encerrarQuemNaoVeio: true, parcelaDiferenteAtualiza: true });
      expect(previa.regras).toEqual(REGRAS_A_CONFIRMAR);
    });

    it("parcelaDiferenteAtualiza desligada: o Connect mantém o contrato e só avisa a diferença", () => {
      const p = preverConsignados(leitura, pessoas, existentes, null, { encerrarQuemNaoVeio: true, parcelaDiferenteAtualiza: false });
      expect(p.linhas[2]).toMatchObject({ acao: "IGUAL", existenteId: "c3", detalhe: expect.stringContaining("o Connect mantém o que tem") });
      expect(p.linhas[2].detalhe).toContain("parcela 95,00 → 80,00");
    });

    it("encerrarQuemNaoVeio desligada: a prévia ainda lista quem não veio, e a regra vai junto para a tela e a gravação", () => {
      const p = preverConsignados(leitura, pessoas, existentes, null, { encerrarQuemNaoVeio: false, parcelaDiferenteAtualiza: true });
      expect(p.ausentes.map((x) => x.contrato)).toEqual(["OUTRO1"]);
      expect(p.regras.encerrarQuemNaoVeio).toBe(false);
    });
  });

  it("sem a competência no arquivo, vale a informada na tela", () => {
    const json = JSON.stringify([{ "ifConcessora.codigo": "341", contrato: "J1", cpf: "00987654321", competenciaInicioDesconto: "12/2026", totalParcelas: 3, valorParcela: 10 }]);
    expect(preverConsignados(ok(lerJsonDoCreditoDoTrabalhador(json)), pessoas, [], "2027-01").competencia).toBe("2027-01");
  });
});

describe("resposta da API da Dataprev (funcionalidade-1105)", () => {
  // O formato da homologação da Dataprev em 08/12/2026: lista achatada, código do banco e valores como números.
  const resposta = JSON.stringify([
    {
      "ifConcessora.codigo": 104,
      "ifConcessora.descricao": "Banco XYZ",
      contrato: "C52998224725_1",
      cpf: "52998224725",
      matricula: "MAT123456",
      "inscricaoEmpregador.codigo": 1,
      numeroInscricaoEmpregador: "31052957",
      nomeTrabalhador: "Trabalhador Teste",
      dataInicioContrato: "10/10/2026",
      competenciaInicioDesconto: "11/2026",
      competenciaFimDesconto: "10/2027",
      totalParcelas: 12,
      valorParcela: 350,
      valorEmprestimo: 3500,
      competencia: "11/2026",
    },
    { "ifConcessora.codigo": 1, "ifConcessora.descricao": "Banco do Brasil", contrato: "C2", cpf: "529982247", competenciaInicioDesconto: "11/2026", totalParcelas: 24, valorParcela: 120.5, competencia: "11/2026" },
  ]);

  it("lê como o arquivo do Emprega Brasil", () => {
    const r = lerJsonDoCreditoDoTrabalhador(resposta);
    if (!r.ok) throw new Error(r.erro);
    expect(r.problemas).toEqual([]);
    expect(r.contratos[0]).toMatchObject({ cpf: "52998224725", instituicao: "104", nomeDaInstituicao: "Banco XYZ", contrato: "C52998224725_1", valorParcela: 350, parcelas: 12, primeira: "2026-11", ultima: "2027-10", competencia: "2026-11" });
    expect(r.contratos[1]).toMatchObject({ cpf: "00529982247", instituicao: "001", valorParcela: 120.5 });
  });

  it("sem contratos (código LF) é a lista vazia", () => {
    expect(lerJsonDoCreditoDoTrabalhador("[]")).toEqual({ ok: false, erro: "O arquivo não tem contratos." });
  });
});
