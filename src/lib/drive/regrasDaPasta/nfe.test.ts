import { describe, expect, it } from "vitest";
import { chaveDeAcessoValida } from "@/lib/fiscal/xml";
import { chaveDoDanfe, destinatarioDoDanfe, ehNotaRecebida, lerDanfe, lerNfeDoXml, nomeSemDocumento, partesDaChaveDaNfe, textoDoXml, valorDoDanfe } from "./nfe";
import type { PedacoDoPdf } from "./nfse";

// Um DANFE sintético. Nomes, documentos e valores são inventados — o
// repositório é público.

/** Fecha a chave com o dígito que o leitor aceita. */
function chave(semDigito: string): string {
  for (let d = 0; d <= 9; d++) if (chaveDeAcessoValida(semDigito + d)) return semDigito + d;
  throw new Error("chave sem 43 dígitos");
}
const EMITENTE = "11222333000181";
const CHAVE = chave(`4126${"12"}${EMITENTE}55001${"000001234"}112345678`);
const OUTRA = chave(`4126${"11"}${EMITENTE}55001${"000009999"}112345678`);
const blocos = (c: string) => c.match(/.{4}/g)!.join(" ");

function linha(y: number, ...pedacos: [string, number][]): PedacoDoPdf[] {
  return pedacos.map(([str, x]) => ({ str, x, y, width: str.length * 4, fontSize: 8 }));
}

function danfe(m: { chave?: string; destinatario?: [string, number][]; cancelada?: boolean } = {}): PedacoDoPdf[] {
  return [
    ...linha(800, ["EMPRESA EMITENTE EXEMPLO", 20], ["DANFE", 250]),
    ...linha(790, ["Rua Um, Nº 100 - CEP 80000-000", 20], ["CHAVE DE ACESSO", 320]),
    ...linha(780, ["Fone 41 3333-3333", 20], [m.chave ?? blocos(CHAVE), 320]),
    ...linha(770, ["Nº 000.001.234", 250]),
    ...linha(740, ["DESTINATÁRIO / REMETENTE", 20]),
    ...linha(730, ["NOME / RAZÃO SOCIAL", 20], ["CNPJ / CPF", 300], ["DATA DA EMISSÃO", 450]),
    ...linha(720, ...(m.destinatario ?? ([["CLIENTE EXEMPLO LTDA.", 20], ["44.555.666/0001-01", 300], ["08/12/2026", 450]] as [string, number][]))),
    ...linha(680, ["VALOR DO FRETE", 20], ["VALOR DO IPI", 200], ["VALOR TOTAL DA NOTA", 450]),
    ...linha(670, ["0,00", 20], ["10,00", 200], ["12.275,50", 450]),
    ...linha(600, ["DADOS ADICIONAIS", 20]),
    ...linha(590, [`Ref. NF-e ${blocos(OUTRA)}`, 20]),
    ...(m.cancelada ? [{ str: "CANCELADA", x: 100, y: 500, width: 300, fontSize: 60 }] : []),
  ];
}

describe("lerDanfe", () => {
  it("lê a chave, o número, o emitente, o destinatário e o valor, sem colar CNPJ nem data no nome", () => {
    expect(lerDanfe(danfe())).toEqual({
      chave: CHAVE,
      numero: "1234",
      emitente: { nome: null, documento: EMITENTE },
      destinatario: { nome: "CLIENTE EXEMPLO LTDA.", documento: "44555666000101" },
      valor: "12.275,50",
      cancelada: false,
    });
  });

  it("a marca d'água diz que foi cancelada", () => {
    expect(lerDanfe(danfe({ cancelada: true })).cancelada).toBe(true);
  });

  it("sem a chave da nota, não usa o “Nº” do endereço nem a chave da nota referenciada", () => {
    expect(lerDanfe(danfe({ chave: "ilegível" }))).toMatchObject({ chave: null, numero: null, emitente: { documento: null } });
  });

  it("destinatário pessoa física: o CPF também fica fora do nome", () => {
    const pf = lerDanfe(danfe({ destinatario: [["FULANO DE TAL", 20], ["111.444.777-35", 300], ["08/12/2026", 450]] }));
    expect(pf.destinatario).toEqual({ nome: "FULANO DE TAL", documento: "11144477735" });
  });

  it("linha sem nome não vira nome", () => {
    expect(destinatarioDoDanfe("NOME / RAZÃO SOCIAL CNPJ / CPF\n44.555.666/0001-01 08/12/2026").nome).toBeNull();
    expect(destinatarioDoDanfe("outro documento")).toEqual({ nome: null, documento: null });
  });
});

describe("as partes da leitura", () => {
  it("a chave junta com outro número na linha, colada ou em blocos", () => {
    expect(chaveDoDanfe(`3333-3333 ${blocos(CHAVE)}`)).toBe(CHAVE);
    expect(chaveDoDanfe(CHAVE)).toBe(CHAVE);
    expect(chaveDoDanfe(blocos(CHAVE).replace(/.$/, (d) => String((Number(d) + 1) % 10)))).toBeNull();
  });

  it("o produtor rural pessoa física: o CPF vem na chave, nas séries 920 a 969", () => {
    const rural = chave(`412612000${"11144477735"}55920${"000000042"}112345678`);
    expect(partesDaChaveDaNfe(rural)).toEqual({ numero: "42", emitente: "11144477735" });
  });

  it("o nome do MEI sai sem o documento", () => {
    expect(nomeSemDocumento("FULANO DE TAL 11144477735")).toBe("FULANO DE TAL");
    expect(nomeSemDocumento("11.222.333 FULANO DE TAL")).toBe("FULANO DE TAL");
    expect(nomeSemDocumento("POSTO 24 HORAS")).toBe("POSTO 24 HORAS");
    expect(nomeSemDocumento("11144477735")).toBeNull();
  });

  it("sem o total, não chuta outro valor", () => {
    expect(valorDoDanfe("VALOR DO FRETE\n10,00")).toBeNull();
  });
});

describe("lerNfeDoXml", () => {
  const xml = (m: { chave?: string; dest?: string } = {}) =>
    `<?xml version="1.0"?><nfeProc><NFe><infNFe Id="NFe${m.chave ?? CHAVE}"><ide><nNF>1234</nNF><serie>1</serie><dhEmi>2026-12-08T10:00:00-03:00</dhEmi></ide>
    <emit><CNPJ>${EMITENTE}</CNPJ><xNome>EMPRESA EMITENTE EXEMPLO</xNome></emit><dest><CPF>11144477735</CPF><xNome>${m.dest ?? "FULANO DE TAL 11144477735"}</xNome></dest>
    <total><ICMSTot><vNF>12275.50</vNF></ICMSTot></total></infNFe></NFe></nfeProc>`;

  it("traz os mesmos campos do DANFE", () => {
    expect(lerNfeDoXml(xml())).toEqual({
      ok: true,
      nota: {
        chave: CHAVE,
        numero: "1234",
        emitente: { nome: "EMPRESA EMITENTE EXEMPLO", documento: EMITENTE },
        destinatario: { nome: "FULANO DE TAL", documento: "11144477735" },
        valor: "12.275,50",
        cancelada: false,
      },
    });
  });

  it("recusa o evento, o XML quebrado e a chave inválida, com a frase da tela", () => {
    expect(lerNfeDoXml("<procEventoNFe><evento/></procEventoNFe>")).toMatchObject({ ok: false, motivo: expect.stringContaining("não é de uma NF-e") });
    expect(lerNfeDoXml("")).toMatchObject({ ok: false, motivo: expect.stringContaining("Não deu para ler") });
    expect(lerNfeDoXml(xml({ chave: "1".repeat(44) }))).toMatchObject({ ok: false, motivo: expect.stringContaining("chave de acesso inválida") });
  });

  it("o XML antigo em Windows-1252 não perde o acento", () => {
    expect(textoDoXml(new Uint8Array([0x41, 0xc7, 0xc3, 0x4f]))).toBe("AÇÃO");
    expect(textoDoXml(new TextEncoder().encode("AÇÃO"))).toBe("AÇÃO");
  });
});

describe("ehNotaRecebida", () => {
  const nota = (emitente: string, destinatario: string) => ({ emitente: { nome: null, documento: emitente }, destinatario: { nome: null, documento: destinatario } });
  it("a empresa da pasta é a destinatária, e não a emitente", () => {
    expect(ehNotaRecebida(nota("44555666000101", EMITENTE), EMITENTE)).toBe(true);
    expect(ehNotaRecebida(nota(EMITENTE, "44555666000101"), EMITENTE)).toBe(false);
    // Transferência entre a matriz e a filial é nota de saída.
    expect(ehNotaRecebida(nota(EMITENTE, "11222333000262"), EMITENTE)).toBe(false);
    expect(ehNotaRecebida(nota("44555666000101", EMITENTE), null)).toBe(false);
  });
});
