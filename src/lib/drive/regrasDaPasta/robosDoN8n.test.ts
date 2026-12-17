import { describe, expect, it } from "vitest";
import { lerRespostaDoContrato, nomeDoContrato, problemaDoContrato } from "./contrato";
import { lerFolha } from "./folha";
import type { NfeLida } from "./nfe";
import type { NfseLida } from "./nfse";
import {
  cfopDoServico,
  juntarComALeituraPronta,
  lerRespostaDaNota,
  nomeDaNotaRecebida,
  notaDaLeituraPronta,
  pedidoDaNotaRecebida,
  problemaDaNotaRecebida,
  valorNoTexto,
} from "./notaRecebida";
import { abaDoLido } from "./planilhaDoLido";
import { nomeComPrefixo } from "./regras";
import { lerRecibos, nomeDosRecibos, problemaDosRecibos } from "./rpa";
import { TIPOS_DE_REGRA, DEFINICAO_DO_TIPO } from "./tipos";

// As regras que substituem os fluxos do n8n, com documentos inventados (o
// repositório é público). A IA nunca é chamada aqui: a resposta dela é a entrada.

const CNPJ_A = "11222333000181";
const CNPJ_B = "12345678000195";

describe("Folha de pagamento", () => {
  const FOLHA = [
    "Empresa: 12 - EMPRESA EXEMPLO LTDA CNPJ/CEI: 11.222.333/0001-81 IE: 123.456-7",
    "ESPELHO DA FOLHA",
    "1 MARIA DA SILVA 101 30 Admitido em 01/02/2020",
    "1 Salário 30,00 2.000,00 9.101 I.N.S.S. 9,00 180,00",
    "201 Vale Transporte 6,00 120,00 211 Despesa Odontológica 25,00",
    "Total de proventos -> 2.000,00 Total de descontos -> 325,00 Líquido -> 1.675,00",
    "CPF 111.444.777-35 PIS 123.45678.90-1 CTPS 1",
    "Cargo AUXILIAR ADMINISTRATIVO",
    "DP 1",
    "22 JOÃO SOUZA7 4 Admitido em 05/03/2021",
    "602 D.S.R. Faltas Dias 1,00 60,00",
    "Total de proventos -> 1.500,00 Líquido -> 1.440,00",
    "PIS . . . CTPS",
    "RESUMO GERAL",
    "9.101 I.N.S.S. 999,00",
  ].join("\n");

  it("cada funcionário com proventos, descontos e líquido", () => {
    const f = lerFolha(FOLHA);
    expect(f).toMatchObject({ empresa: "EMPRESA EXEMPLO LTDA", cnpj: "11.222.333/0001-81", ie: "123.456-7" });
    expect(f.funcionarios).toHaveLength(2);
    expect(f.funcionarios[0]).toEqual({
      codigo: "1",
      nome: "MARIA DA SILVA",
      cpf: "111.444.777-35",
      pis: "123.45678.90-1",
      cargo: "AUXILIAR ADMINISTRATIVO",
      proventos: "2.000,00",
      liquido: "1.675,00",
      descontos: { "9.101 - I.N.S.S.": "180,00", "201 - Vale Transporte": "120,00", "211 - Despesa Odontológica": "25,00" },
    });
  });

  it("o resumo do fim não entra no último, e o DSR sai (no fluxo, a coluna vinha vazia)", () => {
    const [, joao] = lerFolha(FOLHA).funcionarios;
    expect(joao).toMatchObject({ nome: "JOÃO SOUZA", pis: "", liquido: "1.440,00", descontos: { "602 - D.S.R. Faltas Dias": "60,00" } });
    expect(Object.keys(joao.descontos)).toHaveLength(1);
  });

  it("PDF de outra coisa: nenhum funcionário", () => {
    expect(lerFolha("Contrato de locação").funcionarios).toEqual([]);
  });

  it("a planilha tem uma linha por funcionário, com as colunas da planilha de hoje", () => {
    const aba = abaDoLido("folha", [{ arquivo: "folha.pdf", lidoEm: "2026-12-05", dados: lerFolha(FOLHA) }])!;
    const coluna = (nome: string) => aba.colunas.findIndex((c) => c.nome === nome);
    expect(aba.linhas).toHaveLength(2);
    expect(aba.linhas[0]).toHaveLength(aba.colunas.length);
    expect(aba.linhas[0][coluna("9.101 - I.N.S.S.")]).toBe(18000);
    expect(aba.linhas[1][coluna("Valor Líquido")]).toBe(144000);
    expect(aba.linhas[1][coluna("201 - Vale Transporte")]).toBeNull();
  });
});

describe("Recibos de autônomo (RPA)", () => {
  const recibo = (m: { liquido?: string; nome?: string; data?: string } = {}) =>
    [
      `Empresa : 176 - EMPRESA EXEMPLO LTDA Data do serviço : ${m.data ?? "05/11/2026"}`,
      "Endereço : RUA EXEMPLO, 10",
      "CNPJ/CEI : 11.222.333/0001-81",
      "RECIBO DE PRESTAÇÃO DE SERVIÇOS",
      "Honorário Autônomo 1.000,00",
      "Inss Contribuinte Individual 110,00",
      "1.000,00 110,00",
      `Líquido >>> ${m.liquido ?? "890,00"}`,
      `Nome : ${m.nome ?? "CARLOS EXEMPLO"} Inscrição do INSS: 1`,
      "CPF : 111.444.777-35",
    ].join("\n");

  it("lê cada recibo e o nome vem com o mês e a quantidade", () => {
    const recibos = lerRecibos(`${recibo()}\n${recibo({ nome: "ANA EXEMPLO" })}`);
    expect(recibos).toHaveLength(2);
    expect(recibos[0]).toEqual({ empresa: "EMPRESA EXEMPLO LTDA", cnpj: "11.222.333/0001-81", autonomo: "CARLOS EXEMPLO", cpf: "111.444.777-35", data: "05/11/2026", bruto: "1.000,00", descontos: "110,00", liquido: "890,00" });
    expect(problemaDosRecibos(recibos)).toBeNull();
    expect(nomeComPrefixo("", nomeDosRecibos(recibos))).toBe("RPA - NOVEMBRO - 2 Recibos.pdf");
    expect(nomeDosRecibos(recibos.slice(1))[2]).toBe("1 Recibo");
  });

  it("um recibo que não fecha segura o arquivo e diz qual", () => {
    const recibos = lerRecibos(`${recibo()}\n${recibo({ liquido: "1.500,00" })}`);
    expect(problemaDosRecibos(recibos)).toMatch(/^No recibo 2 de 2, não achei o valor bruto/);
    expect(problemaDosRecibos(lerRecibos("outra coisa"))).toContain("nenhum recibo");
  });

  it("sem a linha dos totais, o desconto é a diferença; e o nome pode estar no rodapé", () => {
    const texto = recibo({ nome: "" }).replace("1.000,00 110,00\n", "").replace("Nome :  Inscrição do INSS: 1", "Nome :\nCURITIBA, 5 de novembro de 2026.\nPEDRO EXEMPLO DA COSTA 123.4 Inscrição do INSS: 1");
    expect(lerRecibos(texto)[0]).toMatchObject({ descontos: "110,00", autonomo: "PEDRO EXEMPLO DA COSTA" });
  });

  it("a planilha tem uma linha por recibo", () => {
    const aba = abaDoLido("rpa", [{ arquivo: "rpa.pdf", lidoEm: "2026-12-05", dados: { recibos: lerRecibos(recibo()) } }])!;
    expect(aba.linhas).toEqual([["rpa.pdf", 1, "EMPRESA EXEMPLO LTDA", "11.222.333/0001-81", "CARLOS EXEMPLO", "111.444.777-35", "2026-11-05", 100000, 11000, 89000, "2026-12-05"]]);
  });
});

const SEM_NFE: NfeLida = { chave: null, numero: null, emitente: { nome: null, documento: null }, destinatario: { nome: null, documento: null }, valor: null, cancelada: false };
const SEM_NFSE: NfseLida = { numero: null, prestador: { nome: null, documento: null }, tomador: { nome: null, documento: null }, cidade: null, valor: null, valorBruto: null, cancelada: false };
const EMPRESA = { nome: "Empresa Exemplo Ltda", documento: CNPJ_B, uf: "PR" };

describe("Notas recebidas", () => {
  const resposta = (m: Record<string, unknown> = {}) => ({
    tipo: "NFS-e", numero: "000123", serie: "", fornecedor: "Fornecedor  Exemplo Ltda", documento: "11.222.333/0001-81", uf: "sp", municipio: "São Paulo", endereco: "Rua X, 1",
    emissao: "2026-11-05", entrada: "", valorBruto: 1500, valorTotal: 1425.5, aliquotaIss: 5, valorIss: 75, ...m,
  });
  const TEXTO = "NFS-e nº 123 Valor dos serviços 1.500,00 Valor líquido R$ 1.425,50";

  it("arruma a resposta e monta o nome como o robô, com o começo escolhido na regra", () => {
    const n = lerRespostaDaNota(resposta());
    expect(n).toMatchObject({ numero: "123", fornecedor: "Fornecedor Exemplo Ltda", documento: CNPJ_A, uf: "SP", emissao: "05/11/2026", entrada: "05/11/2026", valorBruto: 150000, valorTotal: 142550 });
    expect(problemaDaNotaRecebida(n, EMPRESA, TEXTO)).toBeNull();
    expect(nomeComPrefixo("MATRIZ", nomeDaNotaRecebida(n))).toBe("MATRIZ - NFS 123 - Fornecedor Exemplo Ltda.pdf");
    expect(nomeComPrefixo("", nomeDaNotaRecebida(lerRespostaDaNota(resposta({ tipo: "Recibo" }))))).toBe("DOC 123 - Fornecedor Exemplo Ltda.pdf");
  });

  it("o que a IA leu e não está no PDF vai para revisão", () => {
    expect(problemaDaNotaRecebida(lerRespostaDaNota(resposta({ numero: "124" })), EMPRESA, TEXTO)).toContain("124");
    expect(problemaDaNotaRecebida(lerRespostaDaNota(resposta({ valorTotal: 1425.05 })), EMPRESA, TEXTO)).toContain("1.425,05");
    // Escaneado: sem texto, não há com o que conferir.
    expect(problemaDaNotaRecebida(lerRespostaDaNota(resposta({ numero: "124" })), EMPRESA, "")).toBeNull();
  });

  it("o fornecedor não pode ser a própria empresa, nem por uma filial nem pelo nome", () => {
    expect(problemaDaNotaRecebida(lerRespostaDaNota(resposta({ documento: CNPJ_B })), EMPRESA, TEXTO)).toContain("própria empresa");
    expect(problemaDaNotaRecebida(lerRespostaDaNota(resposta({ documento: "", fornecedor: "EMPRESA EXEMPLO LTDA." })), EMPRESA, TEXTO)).toContain("própria empresa");
    expect(pedidoDaNotaRecebida(EMPRESA)).toContain("Empresa Exemplo Ltda");
    expect(pedidoDaNotaRecebida(null)).not.toContain("null");
  });

  it("resposta vazia ou torta: diz o que falta; CNPJ com dígito errado é descartado", () => {
    expect(problemaDaNotaRecebida(lerRespostaDaNota(null), EMPRESA, TEXTO)).toBe("Não achei o número, o fornecedor e o valor total na nota.");
    expect(lerRespostaDaNota(resposta({ documento: "11222333000182" })).documento).toBeNull();
    expect(lerRespostaDaNota(resposta({ valorTotal: "1425", valorBruto: -1 })).valorTotal).toBeNull();
  });

  it("a leitura pronta basta sozinha na NFS-e nacional, e manda no número e no CNPJ da NF-e", () => {
    const nfse = { ...SEM_NFSE, numero: "988", prestador: { nome: "Prestador", documento: CNPJ_A }, valor: "10,00" };
    expect(notaDaLeituraPronta(SEM_NFE, nfse)).toMatchObject({ tipo: "NFS-e", numero: "988", valorTotal: 1000, semIa: true });
    expect(notaDaLeituraPronta(SEM_NFE, SEM_NFSE)).toBeNull();
    const nfe = { ...SEM_NFE, chave: `4126${"11"}${CNPJ_A}55003000001234112345678${"0"}`.slice(0, 44), numero: "1234", emitente: { nome: null, documento: CNPJ_A } };
    expect(juntarComALeituraPronta(lerRespostaDaNota(resposta({ numero: "9" })), nfe, SEM_NFSE)).toMatchObject({ tipo: "NF-e", numero: "1234", serie: "3", documento: CNPJ_A });
  });

  it("acha o valor inteiro, não um pedaço de outro", () => {
    expect(valorNoTexto(39000, "Total R$ 390,00")).toBe(true);
    expect(valorNoTexto(39000, "Total R$ 1.390,00")).toBe(false);
    expect(valorNoTexto(123456, "1234,56")).toBe(true);
    expect(valorNoTexto(39000, "390,000")).toBe(false);
  });

  it("o CFOP do serviço: dentro ou fora do estado da empresa", () => {
    const n = lerRespostaDaNota(resposta());
    expect(cfopDoServico(n, EMPRESA)).toBe("2933");
    expect(cfopDoServico({ ...n, uf: "PR" }, EMPRESA)).toBe("1933");
    expect(cfopDoServico({ ...n, tipo: "NF-e" }, EMPRESA)).toBeNull();
    expect(cfopDoServico(n, { ...EMPRESA, uf: null })).toBeNull();
  });

  it("a planilha mantém o leiaute de hoje a partir do CPF/CNPJ", () => {
    const dados = { ...lerRespostaDaNota(resposta()), cfop: "2933" };
    const aba = abaDoLido("nota-recebida", [{ arquivo: "x.pdf", lidoEm: "2026-12-05", dados }, { arquivo: "y.pdf", lidoEm: "2026-12-05", dados: { recibos: [] } }])!;
    expect(aba.linhas).toHaveLength(1);
    expect(aba.linhas[0]).toHaveLength(aba.colunas.length);
    const i = aba.colunas.findIndex((c) => c.nome === "CPF/CNPJ");
    expect(aba.colunas.slice(i, i + 13).map((c) => c.nome)).toEqual(["CPF/CNPJ", "Razão Social", "UF", "Município", "Endereço", "Número Documento", "Série", "Data de Emissão", "Data de Entrada", "Situação (0- Regular / 2- Cancelada)", "Acumulador", "CFOP", "Valor Serviços"]);
    expect(aba.linhas[0].slice(i, i + 13)).toEqual(["11.222.333/0001-81", "Fornecedor Exemplo Ltda", "SP", "São Paulo", "Rua X, 1", "123", null, "2026-11-05", "2026-11-05", 0, "99", "2933", 150000]);
    expect(aba.linhas[0][0]).toBe("SIM");
  });
});

describe("Contratos", () => {
  const resposta = { locador: "Imobiliária Exemplo Ltda", documentoDoLocador: CNPJ_A, locatario: "Empresa Exemplo Ltda", documentoDoLocatario: "123", valorMensal: 390, formaDePagamento: "pix", vigencia: "12 meses a contar da assinatura" };
  const TEXTO = "LOCADOR: IMOBILIÁRIA EXEMPLO\nLTDA, CNPJ … LOCATÁRIO: Empresa Exemplo Ltda. Aluguel mensal de R$ 390,00 (trezentos e noventa reais).";

  it("o nome com as partes e o valor; o CNPJ errado fica vazio", () => {
    const c = lerRespostaDoContrato(resposta);
    expect(problemaDoContrato(c, TEXTO)).toBeNull();
    expect(c.documentoDoLocatario).toBeNull();
    expect(nomeComPrefixo("", nomeDoContrato(c))).toBe("CONTRATO - Imobiliária Exemplo Ltda - Empresa Exemplo Ltda - R$ 390,00.pdf");
  });

  it("valor ou nome que não está no contrato, ou campo que falta: revisão", () => {
    expect(problemaDoContrato(lerRespostaDoContrato({ ...resposta, valorMensal: 400 }), TEXTO)).toContain("R$ 400,00");
    expect(problemaDoContrato(lerRespostaDoContrato({ ...resposta, locador: "Outra Pessoa" }), TEXTO)).toContain("Outra Pessoa");
    expect(problemaDoContrato(lerRespostaDoContrato({ ...resposta, vigencia: "" }), TEXTO)).toBe("Não achei a vigência no contrato.");
  });
});

describe("a planilha do que a regra leu", () => {
  it("existe nos tipos que prometem, e só neles", () => {
    for (const t of TIPOS_DE_REGRA) expect(abaDoLido(t, []) !== null, t).toBe(DEFINICAO_DO_TIPO[t].planilha);
    expect(abaDoLido("nfs", [{ arquivo: "a.pdf", lidoEm: "2026-12-05", dados: { numero: "1", prestador: "P", prestadorDocumento: CNPJ_A, tomador: "T", cidade: "PINHAIS", valor: "10,00", cancelada: false } }])!.linhas[0]).toEqual(["a.pdf", "1", "P", "11.222.333/0001-81", "T", "", "PINHAIS", 1000, "NAO", "2026-12-05"]);
  });
});
