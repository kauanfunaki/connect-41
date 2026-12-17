import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { strFromU8, unzipSync } from "fflate";
import { PlanilhaRecusada, txtDasAbas, txtDoDominio, valorEmCentavos, type CelulaDoTxt } from "./dominioTxt";
import { FaturaRecusada, contasDasFaturas, lerFaturas } from "./faturaDeTransporte";
import { ModeloRecusado, lerFrota, preencherModeloDoOmie } from "./modeloDoOmie";
import { completarPelosRotulos, lerNfseDoXml, lerPelosRotulos } from "./nfseExtra";
import { montarNome } from "./regras";
import { linhasComoPyMuPdf, textoComoN8n } from "./textoNaOrdem";
import { donoDoXml } from "./xmlPorCnpj";

// As regras que substituem os robôs do Victor, com documentos inventados: o
// repositório é público. Os CNPJs têm dígito verificador calculado.

const CNPJ_A = "11222333000181";
const CNPJ_B = "12345678000195";

const NFSE = `<?xml version="1.0" encoding="utf-8"?>
<NFSe xmlns="http://www.sped.fazenda.gov.br/nfse" versao="1.01"><infNFSe Id="NFS1">
  <xLocPrestacao>Pinhais</xLocPrestacao><nNFSe>476</nNFSe>
  <emit><CNPJ>${CNPJ_A}</CNPJ><xNome>Prestador Exemplo Ltda</xNome></emit>
  <valores><vLiq>3249.00</vLiq></valores>
  <DPS><infDPS><nDPS>471</nDPS>
    <toma><CNPJ>${CNPJ_B}</CNPJ><xNome>Tomador Exemplo SA</xNome></toma>
    <valores><vServPrest><vServ>3420.00</vServ></vServPrest></valores>
  </infDPS></DPS>
</infNFSe></NFSe>`;

describe("NFS-e em XML e o padrão número, CNPJ e valor", () => {
  it("lê o número da nota (não o da DPS), o tomador e o valor bruto (não o líquido)", () => {
    const r = lerNfseDoXml(NFSE);
    if (!r.ok) throw new Error(r.motivo);
    expect(r.nota).toMatchObject({ numero: "476", cidade: "PINHAIS", valorBruto: "3.420,00", tomador: { documento: CNPJ_B }, prestador: { documento: CNPJ_A } });
    expect(montarNome("nfse-cnpj-valor", r.nota, ".xml")).toBe(`476 - ${CNPJ_B} - R$ 3.420,00.xml`);
    expect(montarNome("nfs-cidade-valor", r.nota, ".xml")).toBe("NFS - 476 PINHAIS - 3.420,00.xml");
  });

  it("campo que falta, repetido ou inválido fica vazio: nunca o da DPS nem o do prestador", () => {
    const ler = (de: string, para: string) => {
      const r = lerNfseDoXml(NFSE.replace(de, para));
      return r.ok ? r.nota : null;
    };
    expect(ler("<nNFSe>476</nNFSe>", "")!.numero).toBeNull();
    expect(ler("<nNFSe>476</nNFSe>", "<nNFSe>476</nNFSe><nNFSe>476</nNFSe>")!.numero).toBeNull();
    expect(ler(`<toma><CNPJ>${CNPJ_B}</CNPJ>`, "<toma><CNPJ>12345678000196</CNPJ>")!.tomador.documento).toBeNull();
    expect(ler("3420.00", "3420,00")!.valorBruto).toBeNull();
  });

  it("XML de outra coisa, quebrado ou com DTD é recusado com motivo", () => {
    for (const xml of ["", "<NFSe>", "<DPS/>", NFSE.replace("<NFSe ", '<!DOCTYPE NFSe [<!ENTITY n "1">]><NFSe ')]) expect(lerNfseDoXml(xml).ok).toBe(false);
  });

  it("pelos rótulos do PDF: o CNPJ do tomador e o valor da operação", () => {
    const texto = ["Número da NFS-e", "290", "PRESTADOR DO SERVIÇO", "11.222.333/0001-81", "TOMADOR / ADQUIRENTE", "12.345.678/0001-95", "SERVIÇO PRESTADO", "VALOR DA OPERAÇÃO / SERVIÇO", "R$ 4,00", "VALOR TOTAL DA NFS-e", "R$ 3,80"].join("\n");
    expect(lerPelosRotulos(texto)).toEqual({ numero: "290", cnpjDoTomador: CNPJ_B, valorBruto: "4,00" });
  });

  it("dois valores para o mesmo campo: não escolhe nenhum", () => {
    expect(lerPelosRotulos("VALOR TOTAL DA NFS-e R$ 10,00\nVALOR TOTAL DA NFS-e R$ 20,00").valorBruto).toBeNull();
    expect(lerPelosRotulos("TOTAL R$ ,51000").valorBruto).toBe("0,51");
  });

  it("os rótulos só completam o que faltou no DANFSe", () => {
    const nota = { numero: "988", prestador: { nome: null, documento: CNPJ_A }, tomador: { nome: "X", documento: null }, cidade: null, valor: "10,00", valorBruto: null, cancelada: false };
    expect(completarPelosRotulos(nota, "Número da NFS-e\n5\nTOMADOR\n12.345.678/0001-95")).toMatchObject({ numero: "988", tomador: { nome: "X", documento: CNPJ_B }, valorBruto: "10,00" });
  });
});

describe("Separar XMLs por empresa e mês", () => {
  it("NF-e, CT-e e MDF-e pelo emitente; o evento pelo autor e a data dele", () => {
    const doc = (raiz: string, inf: string) => `<${raiz}><${inf}><ide><dhEmi>2026-11-30T23:10:00-03:00</dhEmi></ide><emit><CNPJ>${CNPJ_A}</CNPJ></emit><dest><CNPJ>${CNPJ_B}</CNPJ></dest></${inf}></${raiz}>`;
    for (const [raiz, inf, tipo] of [["NFe", "infNFe", "NF-e"], ["CTe", "infCte", "CT-e"], ["MDFe", "infMDFe", "MDF-e"]]) {
      expect(donoDoXml(doc(raiz, inf))).toEqual({ ok: true, documento: CNPJ_A, mes: "2026-11", tipo });
    }
    const evento = `<procEventoNFe><evento><infEvento><CNPJ>${CNPJ_A}</CNPJ><dhEvento>2026-12-01T08:00:00-03:00</dhEvento></infEvento></evento></procEventoNFe>`;
    expect(donoDoXml(evento)).toEqual({ ok: true, documento: CNPJ_A, mes: "2026-12", tipo: "evento" });
  });

  it("aceita o CNPJ com letras, o CPF e a data antiga", () => {
    expect(donoDoXml("<NFe><infNFe><ide><dEmi>2013-01-05</dEmi></ide><emit><CNPJ>12ABC34501DE35</CNPJ></emit></infNFe></NFe>")).toMatchObject({ documento: "12ABC34501DE35", mes: "2013-01" });
    expect(donoDoXml("<NFe><infNFe><ide><dhEmi>2026-01-05</dhEmi></ide><emit><CPF>11144477735</CPF></emit></infNFe></NFe>")).toMatchObject({ documento: "11144477735" });
  });

  it("sem emitente, sem data ou de outro documento: diz o motivo", () => {
    const motivo = (xml: string) => {
      const r = donoDoXml(xml);
      return r.ok ? null : r.motivo;
    };
    expect(motivo("<NFe><infNFe><ide><dhEmi>2026-01-05</dhEmi></ide><emit/></infNFe></NFe>")).toContain("não diz o CNPJ");
    expect(motivo(`<NFe><infNFe><emit><CNPJ>${CNPJ_A}</CNPJ></emit></infNFe></NFe>`)).toContain("data de emissão");
    expect(motivo(NFSE)).toContain("Não reconheci");
  });
});

// ─── Domínio ─────────────────────────────────────────────────────────────────

function planilha(comPlano = false): CelulaDoTxt[][] {
  const g: CelulaDoTxt[][] = Array.from({ length: 15 }, () => Array(8).fill(null));
  const col = comPlano ? 3 : 2;
  g[2][0] = "Código Empresa:";
  g[2][col] = 6;
  g[5][0] = "Competência:";
  g[5][col] = "10/2026";
  g[8][0] = "Tipo de Cálculo";
  g[8][1] = "Código Empregado";
  g[8][2] = comPlano ? "Código Dependente" : "Nome dos Colaboradores";
  if (comPlano) {
    g[8][3] = "Nome dos Colaboradores";
    g[9].splice(4, 2, 150, 8111);
    g[10].splice(4, 2, "Não", "Sim");
    g[11][5] = "11.111.111/0001-11";
    g[12].splice(0, 6, 11, 8, null, "Exemplo", 5, 10);
    g[13].splice(2, 4, 1, "Dependente", null, 20);
  } else {
    g[9].splice(3, 2, 150, 37);
    g[10].splice(0, 5, 11, 8, "Exemplo", 5, "1.234,56");
  }
  return g;
}
const gerar = (g: CelulaDoTxt[][]) => txtDasAbas([{ nome: "PLANILHA", linhas: g }]);

describe("Planilha de lançamentos em TXT do Domínio", () => {
  it("os registros 10 nas posições do leiaute", () => {
    const txt = gerar(planilha());
    expect(txt.conteudo).toBe("1000000000082026100150110000005000000000006\r\n1000000000082026100037110001234560000000006\r\n");
    expect(txt).toMatchObject({ empresa: 6, mes: "2026-10", modelo: "Sem plano", lancamentos: 2 });
  });

  it("com plano: o total do titular e dos dependentes, a operadora e cada um", () => {
    expect(gerar(planilha(true)).conteudo.split("\r\n")).toEqual([
      "1000000000082026100150110000005000000000006",
      "1000000000082026108111110000030000000000006",
      "2011111111000111",
      "25T0000000008000001000",
      "25D0000000001000002000",
      "",
    ]);
  });

  it("recusa a planilha inteira, com a linha, quando há dúvida", () => {
    const casos: [number, number, CelulaDoTxt, RegExp][] = [
      [2, 2, null, /Código Empresa/],
      [5, 2, "13/2026", /Competência/],
      [10, 0, 70, /Linha 11: o tipo de cálculo 70/],
      [10, 1, 0, /sem o código do empregado/],
      [10, 3, -1, /Linha 11, coluna 4/],
      [10, 3, 1.234, /duas casas/],
      [9, 3, "código da rubrica", /código da rubrica/],
      [8, 0, "Outra coisa", /modelo do Domínio mudaram/],
    ];
    for (const [r, c, valor, frase] of casos) {
      const g = planilha();
      g[r][c] = valor;
      expect(() => gerar(g), String(frase)).toThrow(frase);
    }
    const repetida = planilha();
    repetida[11] = [...repetida[10]];
    expect(() => gerar(repetida)).toThrow(/repetida/);
    expect(() => txtDasAbas([{ nome: "A", linhas: planilha() }, { nome: "B", linhas: planilha() }])).toThrow(/uma aba/);
    const juntos = planilha(true);
    juntos[12][2] = 1;
    expect(() => gerar(juntos)).toThrow(/é do empregado|separe o titular/);
  });

  it("o que vem depois do TOTAL não conta", () => {
    const g = planilha();
    g[11][0] = "TOTAL";
    g[11][3] = 999;
    expect(gerar(g).lancamentos).toBe(2);
  });

  it("o valor não perde nem inventa centavo", () => {
    const v = (x: CelulaDoTxt) => valorEmCentavos(x, "x");
    expect([5, 5.5, 5.1, "5,00", "1.234,56", "0,01", 0.01, "5.00", 0, null].map(v)).toEqual([500, 550, 510, 500, 123456, 1, 1, 500, 0, 0]);
    expect(() => v("R$ 5,00")).toThrow(PlanilhaRecusada);
    expect(() => v(10_000_000)).toThrow(/nove posições/);
  });

  it("lê o .xlsx de verdade e recusa fórmula nos lançamentos, mas não no rodapé", async () => {
    const arquivo = async (mexer: (aba: ExcelJS.Worksheet) => void = () => {}) => {
      const livro = new ExcelJS.Workbook();
      const aba = livro.addWorksheet("PLANILHA");
      planilha().forEach((linha, r) => linha.forEach((v, c) => v !== null && (aba.getCell(r + 1, c + 1).value = v as string | number)));
      mexer(aba);
      return new Uint8Array(await livro.xlsx.writeBuffer());
    };
    expect(txtDoDominio(await arquivo()).conteudo).toBe(gerar(planilha()).conteudo);
    await expect(arquivo((a) => (a.getCell("D11").value = { formula: "2+3", result: 5 })).then(txtDoDominio)).rejects.toThrow(/linha 11 tem fórmula/);
    const comRodape = await arquivo((a) => {
      a.getCell("A13").value = "TOTAL";
      a.getCell("D13").value = { formula: "SUM(D11:D12)", result: 5 };
    });
    expect(txtDoDominio(comRodape).lancamentos).toBe(2);
    expect(() => txtDoDominio(new TextEncoder().encode("não é planilha"))).toThrow(PlanilhaRecusada);
  });
});

// ─── Faturas de transporte → Omie ────────────────────────────────────────────

function pagina(m: { total?: string; ctes?: string[][]; obs?: string } = {}): string[] {
  const ctes = m.ctes ?? [
    ["13/10/26", "ABC1234", "999", "100 / 1", "CT", "50,00", "0,00", "10,00"],
    ["13/10/26", "ABC1D23", "101 / 2", "CT", "50,00", "0,00", "20,00"],
  ];
  return [
    "TRANSPORTADORA EXEMPLO",
    "DATA DA EMISSÃO: 14/10/2026",
    ...["VENCIMENTO", "FATURA", "VALOR", "900", m.total ?? "30,00", "900 / 1", "x", "20/10/26"],
    ...(m.obs ? [m.obs] : []),
    "NOME DO SACADO:",
    "CLIENTE EXEMPLO",
    "12.345.678/0001-95",
    "D E T A L H A M E N T O",
    ...ctes.flat(),
    "TOTAL => 30,00",
    "Recorte Aqui",
  ];
}

describe("Faturas de transporte", () => {
  it("uma conta por CT-e, com o cliente sacado, a parcela e a placa na frota", () => {
    const contas = contasDasFaturas(lerFaturas([pagina()]), new Map([["ABC1234", "PLACA - ABC1234 - CAVALO"]]));
    expect(contas).toEqual([
      { cliente: "12.345.678/0001-95", emissao: "2026-10-13", vencimento: "2026-10-20", centavos: 1000, departamento: "PLACA - ABC1234 - CAVALO", observacoes: "FATURA 900", parcela: 1, cte: "100" },
      { cliente: "12.345.678/0001-95", emissao: "2026-10-13", vencimento: "2026-10-20", centavos: 2000, departamento: "AGREGADOS", observacoes: "FATURA 900", parcela: 2, cte: "101" },
    ]);
  });

  it("sem CT-e detalhado, uma linha pelo total, com a observação", () => {
    const [conta] = contasDasFaturas(lerFaturas([pagina({ ctes: [], obs: "OBS.: ref. operação 2" })]), new Map());
    expect(conta).toMatchObject({ emissao: "2026-10-14", centavos: 3000, cte: "", observacoes: "FATURA 900 OBS.: ref. operação 2", parcela: 1 });
  });

  it("a soma que não bate, ou a página de outro desenho, recusa o PDF inteiro", () => {
    expect(() => contasDasFaturas(lerFaturas([pagina({ total: "31,00" })]), new Map())).toThrow(/não bate/);
    expect(() => lerFaturas([pagina(), ["outra coisa"]])).toThrow(FaturaRecusada);
  });
});

describe("O modelo do Omie", () => {
  const TITULOS: Record<number, string> = {
    3: "Cliente *", 4: "Categoria *", 5: "Conta Corrente *", 6: "Valor da Conta *", 8: "Projeto", 9: "Data de Emissão *", 10: "Data de Registro *", 11: "Data de Vencimento *",
    19: "Observações", 20: "Tipo de Documento", 21: "Número do Documento", 22: "Parcela", 23: "Total de Parcelas", 25: "Nota Fiscal", 42: "Departamento (100%)",
  };
  async function modelo(linhas = 3, aba = "Omie_Contas_Receber") {
    const livro = new ExcelJS.Workbook();
    const folha = livro.addWorksheet(aba);
    for (const [c, t] of Object.entries(TITULOS)) {
      folha.getCell(5, Number(c)).value = t;
      for (let r = 6; r < 6 + linhas; r++) folha.getCell(r, Number(c)).alignment = { horizontal: "center" };
    }
    livro.addWorksheet("Config").getCell("A1").value = "dado fictício";
    return new Uint8Array(await livro.xlsx.writeBuffer());
  }
  const dados = { categoria: "Vendas & Serviços", conta: "Conta Exemplo", projeto: "Filial" };

  it("preenche só a aba das contas, e o resto do arquivo sai igual", async () => {
    const original = await modelo();
    const pronta = preencherModeloDoOmie(original, contasDasFaturas(lerFaturas([pagina()]), new Map()), dados);
    const livro = new ExcelJS.Workbook();
    await livro.xlsx.load(pronta.buffer.slice(pronta.byteOffset, pronta.byteOffset + pronta.byteLength) as ArrayBuffer);
    const folha = livro.getWorksheet("Omie_Contas_Receber")!;
    expect(["C6", "D6", "F7", "H6", "T6", "U6", "V7", "Y6", "AP6"].map((c) => folha.getCell(c).value)).toEqual(["12.345.678/0001-95", "Vendas & Serviços", 20, "Filial", "CT-e", "100", 2, "100", "AGREGADOS"]);
    expect(folha.getCell("W6").value).toBeNull();
    const [antes, depois] = [unzipSync(original), unzipSync(pronta)];
    expect(Object.keys(depois).sort()).toEqual(Object.keys(antes).sort());
    const mudou = Object.keys(antes).filter((k) => strFromU8(antes[k]) !== strFromU8(depois[k]));
    expect(mudou).toEqual(["xl/worksheets/sheet1.xml"]);
  });

  it("modelo de outra coisa, sem coluna ou sem linhas: diz o que falta", async () => {
    const contas = contasDasFaturas(lerFaturas([pagina()]), new Map());
    const recusa = (m: Uint8Array) => () => preencherModeloDoOmie(m, contas, dados);
    expect(recusa(new Uint8Array([1, 2]))).toThrow(ModeloRecusado);
    expect(recusa(await modelo(3, "Outra"))).toThrow(/não tem a aba/);
    expect(recusa(await modelo(1))).toThrow(/linhas prontas/);
  });

  it("a frota: só placa ativa", async () => {
    const livro = new ExcelJS.Workbook();
    livro.addWorksheet("Placas").addRows([["Descrição", "Situação"], ["PLACA - ABC1234 - CAVALO", "Ativo"], ["PLACA - DEF5678 - BAÚ", "Inativo"], ["sem placa", "Ativo"]]);
    expect([...lerFrota(new Uint8Array(await livro.xlsx.writeBuffer()))]).toEqual([["ABC1234", "PLACA - ABC1234 - CAVALO"]]);
  });
});

describe("o texto na ordem do arquivo", () => {
  const p = (str: string, x: number, y: number, width = str.length * 5) => ({ str, x, y, width, fontSize: 10 });
  it("como o PyMuPDF: junto vira palavra, perto vira espaço, longe vira outra linha", () => {
    expect(linhasComoPyMuPdf([p("FAT", 0, 100), p("URA", 15, 100), p("900", 34, 100), p("30,00", 200, 100), p(" ", 0, 90), p("abaixo", 0, 80)])).toEqual(["FATURA 900", "30,00", "abaixo"]);
  });
  it("como o n8n: linha nova só quando a altura muda, sem pôr espaço", () => {
    expect(textoComoN8n([[p("A", 0, 10), p("B", 90, 10), p("C", 0, 5)], [p("D", 0, 10)]])).toBe("AB\nC\n\nD");
  });
});
