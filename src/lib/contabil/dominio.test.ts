import { describe, expect, it } from "vitest";
import { chaveDoRelatorio, compararComADominio, contaFecha, lerRelatorioDeEntradas, lerSpedDaDominio, mesConferivel, centavosDaCelula, type DocumentoDaDominio } from "./dominio";
import type { Entrada } from "./lancamentos";

// Dados fictícios: CNPJs e chaves inventados.
const CNPJ = "11222333000181";
const CHAVE_NFE = "35261111222333000181550010000012341000012345";
const CHAVE_CTE = "35261144555666000172570010000004411000044110";

const sped = (linhas: string[]) => lerSpedDaDominio(linhas);
const ZERO_ICMS = `|0000|019|0|01112026|30112026|EMPRESA EXEMPLO|${CNPJ}||SP|123|3550308|||A|1|`;

describe("SPED da Domínio", () => {
  it("lê as entradas de NF-e e de CT-e tomado, com o fornecedor do 0150 e o primeiro CFOP", () => {
    const r = sped([
      ZERO_ICMS,
      "|0150|F1|FORNECEDOR UM LTDA|1058|99888777000166||||",
      `|C100|0|1|F1|55|00|1|1234|${CHAVE_NFE}|03112026|03112026|1240,00|`,
      "|C190|000|1102|18,00|1240,00|",
      "|C190|000|1556|18,00|0,00|",
      "|C100|1|0|C9|55|00|1|9999|35261111222333000181550010000099991000099999|05112026|05112026|500,00|",
      `|D100|0|1|F1|57|00|1||441|${CHAVE_CTE}|14112026|14112026|0||2880,00|`,
      "|D190|000|1353|12,00|2880,00|",
      "|D100|1|0|C9|57|00|1||442|35261144555666000172570010000004421000044120|15112026|15112026|0|||100,00|",
    ]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.cnpj).toBe(CNPJ);
    expect(r.competencias).toEqual(["2026-11"]);
    expect(r.documentos).toEqual([
      { chave: CHAVE_NFE, numero: "1234", serie: "1", centavos: 124000, competencia: "2026-11", fornecedor: "FORNECEDOR UM LTDA", cfop: "1102", data: "2026-11-03" },
      { chave: CHAVE_CTE, numero: "441", serie: "1", centavos: 288000, competencia: "2026-11", fornecedor: "FORNECEDOR UM LTDA", cfop: "1353", data: "2026-11-14" },
    ]);
  });

  it("aceita o BOM e o fim de linha do Windows", () => {
    const r = sped(["\uFEFF" + ZERO_ICMS + "\r", `|C100|0|1|F1|55|00|1|1234|${CHAVE_NFE}|03112026|03112026|1240,00|\r`]);
    expect(r.ok && r.documentos[0].centavos).toBe(124000);
  });

  it("recusa o EFD Contribuições e o arquivo sem 0000", () => {
    const contrib = sped([`|0000|006|0|||01112026|30112026|EMPRESA|${CNPJ}|SP|`]);
    expect(contrib.ok).toBe(false);
    expect(!contrib.ok && contrib.erro).toMatch(/Contribuições/);
    expect(sped([`|C100|0|1|F1|55|00|1|1234|${CHAVE_NFE}|03112026|03112026|1240,00|`]).ok).toBe(false);
    expect(sped([]).ok).toBe(false);
  });
});

describe("relatório de entradas da Domínio", () => {
  const cabecalho = ["Data", "", "Nota", "Série", "", "CFOP", "Fornecedor", "", "Valor Contábil"];
  it("acha o CNPJ e as colunas pelo rótulo, com colunas vazias no meio", () => {
    const r = lerRelatorioDeEntradas([
      ["ACOMPANHAMENTO DE ENTRADAS"],
      ["CNPJ:", "", "11.222.333/0001-81"],
      cabecalho,
      ["03/11/2026", "", "1234", "1", "", "1102", "FORNECEDOR UM", "", "1.240,00"],
      ["2026-10-28", "", "77.0", "", "", "1556.0", "FORNECEDOR DOIS", "", "35.5"],
      ["Total", "", "", "", "", "", "", "", "1.275,50"],
    ]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.cnpj).toBe(CNPJ);
    expect(r.competencias).toEqual(["2026-10", "2026-11"]);
    expect(r.documentos.map((d) => [d.numero, d.serie, d.centavos, d.cfop, d.competencia])).toEqual([["1234", "1", 124000, "1102", "2026-11"], ["77", "", 3550, "1556", "2026-10"]]);
  });

  it("recusa sem o CNPJ ou sem o cabeçalho", () => {
    expect(lerRelatorioDeEntradas([cabecalho, ["03/11/2026", "", "1", "1", "", "1102", "X", "", "10,00"]]).ok).toBe(false);
    expect(lerRelatorioDeEntradas([["CNPJ: 11.222.333/0001-81"], ["Data", "Nota"]]).ok).toBe(false);
  });

  it("lê o valor nos formatos brasileiro e do Excel", () => {
    expect(centavosDaCelula("1.234,56")).toBe(123456);
    expect(centavosDaCelula("1234.56")).toBe(123456);
    expect(centavosDaCelula("R$ 10,5")).toBe(1050);
    expect(centavosDaCelula("")).toBeNull();
  });
});

const entrada = (chave: string, numero: string, serie: string, centavos: number): Entrada => ({ chave, tipo: "NF-e", cnpj: "99888777000166", nome: "F", numero, serie, data: "2026-11-03", centavos, cfops: ["1102"], cancelada: false });
const dela = (o: Partial<DocumentoDaDominio>): DocumentoDaDominio => ({ chave: "", numero: "1", serie: "1", centavos: 100, competencia: "2026-11", fornecedor: "", cfop: "", data: "", ...o });

describe("comparação com a Domínio", () => {
  it("casa pela chave do SPED, depois por número, série e valor no relatório", () => {
    const nossas = [entrada("A", "1", "1", 100), entrada("B", "002", "001", 250), entrada("C", "3", "1", 300)];
    const r = compararComADominio(nossas, [dela({ chave: "A" }), dela({ chave: "Z", numero: "9" })], [dela({ numero: "2", serie: "1", centavos: 250 }), dela({ numero: "3", serie: "1", centavos: 301 })]);
    expect(r.origem).toEqual({ A: "sped", B: "relatorio" });
    expect(r.soDominio.map((d) => d.chave)).toEqual(["Z"]);
  });

  it("uma linha do relatório casa uma nota só", () => {
    const nossas = [entrada("A", "5", "1", 100), entrada("B", "5", "1", 100)];
    expect(Object.keys(compararComADominio(nossas, [], [dela({ numero: "5", centavos: 100 })]).origem)).toEqual(["A"]);
  });

  it("série vazia é a zero, e zero à esquerda não conta", () => {
    expect(chaveDoRelatorio("000123", "", 10)).toBe(chaveDoRelatorio("123", "0", 10));
  });
});

describe("o mês conferível e a conta que fecha", () => {
  it("sem rede contra a duplicidade, o mês não é conferível", () => {
    expect(mesConferivel({ incluirOQueADominioTem: false, temSpedDoMes: false, temRelatorio: false })).toBe(false);
    expect(mesConferivel({ incluirOQueADominioTem: false, temSpedDoMes: true, temRelatorio: false })).toBe(true);
    expect(mesConferivel({ incluirOQueADominioTem: false, temSpedDoMes: false, temRelatorio: true })).toBe(true);
    expect(mesConferivel({ incluirOQueADominioTem: true, temSpedDoMes: false, temRelatorio: false })).toBe(true);
  });

  it("a conta fecha tirando o que a Domínio tem, ou com ele dentro quando tudo sobe", () => {
    const base = { entradas: 10, naDominioPeloSped: 3, naDominioPeloRelatorio: 1, vaoSubir: 4, naoVaoSubir: 1, fornecedoresSemDePara: 1, fora: 1, incluirOQueADominioTem: false };
    expect(contaFecha(base)).toBe(true);
    expect(contaFecha({ ...base, vaoSubir: 3 })).toBe(false);
    expect(contaFecha({ ...base, incluirOQueADominioTem: true, vaoSubir: 8 })).toBe(true);
  });
});
