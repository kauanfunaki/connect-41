import { describe, expect, it } from "vitest";
import { BYTES_POR_LEITURA, foraDoAcervo, separarParaOAcervo, TETO_DO_XML_NO_ACERVO, XMLS_POR_LEITURA } from "./envioUnico";

const MB = 1024 * 1024;
const arq = (name: string, size = 10_000) => ({ name, size });

describe("o envio único: o que entra no acervo do Connect (MEL-1132, decisão 3 A)", () => {
  it("só XML de até 5 MB entra no acervo; o resto vai só ao motor, com o porquê", () => {
    const r = separarParaOAcervo([arq("a.xml"), arq("B.XML"), arq("nota.pdf"), arq("lote.zip"), arq("grande.xml", TETO_DO_XML_NO_ACERVO + 1)]);
    expect(r.leituras.map((l) => l.map((a) => a.name))).toEqual([["a.xml", "B.XML"]]);
    expect(r.naoXml.map((a) => a.name)).toEqual(["nota.pdf", "lote.zip"]);
    expect(r.grandes.map((a) => a.name)).toEqual(["grande.xml"]);
    expect(foraDoAcervo(r)).toBe("Foram só ao motor: 2 arquivo(s) que não são XML (PDF, imagem, CSV ou ZIP) e 1 XML acima de 5 MB. O acervo do Connect lê XML de até 5 MB.");
  });

  it("divide em leituras de até 50 XML e até 8 MB", () => {
    const muitos = Array.from({ length: XMLS_POR_LEITURA + 3 }, (_, i) => arq(`${i}.xml`));
    expect(separarParaOAcervo(muitos).leituras.map((l) => l.length)).toEqual([XMLS_POR_LEITURA, 3]);
    const pesados = [arq("1.xml", 4 * MB), arq("2.xml", 4 * MB), arq("3.xml", 4 * MB)];
    const leituras = separarParaOAcervo(pesados).leituras;
    expect(leituras.map((l) => l.length)).toEqual([2, 1]);
    for (const l of leituras) expect(l.reduce((s, a) => s + a.size, 0)).toBeLessThanOrEqual(BYTES_POR_LEITURA);
  });

  it("sem nada fora do acervo, sem frase; sem XML, sem leitura", () => {
    expect(foraDoAcervo(separarParaOAcervo([arq("a.xml")]))).toBeNull();
    expect(separarParaOAcervo([arq("a.pdf")]).leituras).toEqual([]);
  });
});
