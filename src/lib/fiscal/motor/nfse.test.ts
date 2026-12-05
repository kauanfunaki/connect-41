import { describe, expect, it } from "vitest";
import { abaDaNfse, buscaDasNotas, faixaDaNfse, linhasPorCompetencia, periodoDasRetencoes, retencoesPorCompetencia, sentidoDaNota, type NotaParaRetencao } from "./nfse";
import type { ResumoNfseItem } from "@/lib/sped/telasDoMotor";

// A tela NFS-e do Fiscal (04/12/2026, MIG-1056 fase 3). Dados de exemplo.
const RAIZ = "11222333";
const NOSSO = `${RAIZ}000181`;
const item = (over: Partial<ResumoNfseItem>): ResumoNfseItem => ({ competencia: "2026-11", sentido: "entrada", quantidade: 10, valor: "100.00", sem_xml: 0, prestadores: 3, canceladas: null, ...over });

describe("sentido e abas", () => {
  it("prestador da raiz é saída; tomador da raiz é entrada; nenhum é indefinido", () => {
    expect(sentidoDaNota(RAIZ, NOSSO, "99888777000100")).toBe("saida");
    expect(sentidoDaNota(RAIZ, "99888777000100", NOSSO)).toBe("entrada");
    expect(sentidoDaNota(RAIZ, NOSSO, `${RAIZ}000262`)).toBe("saida");
    expect(sentidoDaNota(RAIZ, "99888777000100", null)).toBe("indefinido");
  });
  it("aba desconhecida abre Por competência", () => {
    expect(abaDaNfse("notas")).toBe("notas");
    expect(abaDaNfse("xpto")).toBe("competencias");
    expect(abaDaNfse(undefined)).toBe("competencias");
  });
});

describe("faixa e Por competência (motor)", () => {
  it("usa os totais do motor e só conta canceladas quando o motor as manda", () => {
    const sem = faixaDaNfse({ itens: [item({})], totais: { quantidade: 40, sem_xml: 3, competencias: 2 }, quarentena_por_triar: null });
    expect(sem).toEqual({ catalogadas: 40, competencias: 2, semXml: 3, canceladas: null });
    const com = faixaDaNfse({ itens: [item({ canceladas: 2 }), item({ competencia: "2026-10", canceladas: 1 })], totais: null, quarentena_por_triar: null });
    expect(com).toEqual({ catalogadas: 20, competencias: 2, semXml: 0, canceladas: 3 });
  });
  it("uma linha por competência, da mais recente, com entrada, saída, indefinidas e sem XML", () => {
    const linhas = linhasPorCompetencia([
      item({ competencia: "2026-10", quantidade: 5, valor: "50.10", sem_xml: 1 }),
      item({ sentido: "saida", quantidade: 2, valor: "1000.00" }),
      item({ quantidade: 8, valor: "80.55", sem_xml: 2 }),
      item({ sentido: "", quantidade: 1, valor: "9.00" }),
    ]);
    expect(linhas.map((l) => l.competencia)).toEqual(["2026-11", "2026-10"]);
    expect(linhas[0]).toEqual({ competencia: "2026-11", entrada: { notas: 8, centavos: 8055 }, saida: { notas: 2, centavos: 100000 }, indefinidas: 1, semXml: 2 });
    expect(linhas[1].saida).toEqual({ notas: 0, centavos: 0 });
  });
  it("valor não levantado continua sem valor, nunca zero", () => {
    expect(linhasPorCompetencia([item({ valor: null })])[0].entrada.centavos).toBeNull();
  });
});

describe("Retenções (acervo)", () => {
  const nota = (over: Partial<NotaParaRetencao>): NotaParaRetencao => ({ competencia: "2026-11", prestador: "99888777000100", tomador: NOSSO, retencoes: null, origem: "UPLOAD", cancelada: false, ...over });
  it("soma CSRF (PIS, COFINS e CSLL), IRRF, INSS e ISS por competência e sentido; cancelada fica de fora", () => {
    const [l] = retencoesPorCompetencia(RAIZ, [
      nota({ retencoes: { PIS: "6.50", COFINS: "30.00", CSLL: "10.00", IRRF: "15.00" } }),
      nota({ retencoes: { ISS: "20.00", INSS: "110.00" } }),
      nota({}),
      nota({ cancelada: true, retencoes: { IRRF: "99.00" } }),
    ]);
    expect(l).toMatchObject({ competencia: "2026-11", sentido: "entrada", notas: 3, comRetencao: 2, naoLidas: 0, canceladas: 1, csrf: 4650, irrf: 1500, inss: 11000, iss: 2000, total: 19150 });
  });
  it("a nota do índice do SPED, sem o XML, é retenção não lida — não zero; o guardado ilegível também", () => {
    const [l] = retencoesPorCompetencia(RAIZ, [nota({ origem: "SPED" }), nota({ retencoes: { XPTO: "1.00" } }), nota({ retencoes: { IRRF: "1.00" } })]);
    expect(l).toMatchObject({ notas: 3, naoLidas: 2, comRetencao: 1, total: 100 });
  });
  it("ordena da competência mais recente, entrada antes de saída", () => {
    const linhas = retencoesPorCompetencia(RAIZ, [nota({ competencia: "2026-10" }), nota({ prestador: NOSSO, tomador: "99888777000100" }), nota({})]);
    expect(linhas.map((l) => [l.competencia, l.sentido])).toEqual([["2026-11", "entrada"], ["2026-11", "saida"], ["2026-10", "entrada"]]);
  });
  it("período: de janeiro até a competência; no máximo doze meses; início depois do fim é recusado", () => {
    expect(periodoDasRetencoes(undefined, undefined, "2026-11")).toEqual({ de: "2026-01", ate: "2026-11", erro: null });
    expect(periodoDasRetencoes("2025-12", "2026-11", "2026-11").erro).toBeNull();
    expect(periodoDasRetencoes("2025-11", "2026-11", "2026-11").erro).toMatch(/12 meses/);
    expect(periodoDasRetencoes("2026-12", "2026-11", "2026-11").erro).toMatch(/depois/);
    expect(periodoDasRetencoes("lixo", "2026-13", "2026-05")).toEqual({ de: "2026-01", ate: "2026-05", erro: null });
  });
  it("a busca das Notas: CNPJ vai ao prestador ou tomador; o resto, ao número e aos nomes", () => {
    expect(buscaDasNotas("11.222.333/0001-81")).toEqual({ cnpj: "11222333000181" });
    expect(buscaDasNotas("412")).toEqual({ texto: "412" });
    expect(buscaDasNotas("Serviços Alfa")).toEqual({ texto: "Serviços Alfa" });
    expect(buscaDasNotas("  ")).toBeNull();
  });
});
