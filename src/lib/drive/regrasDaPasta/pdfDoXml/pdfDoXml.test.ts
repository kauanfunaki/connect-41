import { describe, expect, it } from "vitest";
import { pedacosDoPdf } from "../leitura";
import { lerDanfe } from "../nfe";
import { linhasComoPyMuPdf } from "../textoNaOrdem";
import { barrasDoCode128C } from "./code128";
import { pdfDoXml } from ".";
import { MASCARAS, gerarQrCode, multiplicar } from "./qrcode";

// O DANFE e o DACTE a partir de XMLs inventados (o repositório é público). O
// desenho é conferido lendo o PDF de volta: o DANFE que o Connect faz tem de ser
// lido pelo mesmo leitor dos DANFEs que chegam.

const CNPJ_A = "11222333000181";
const CNPJ_B = "12345678000195";

/** Chave de acesso com o dígito verificador calculado. */
function chave(modelo: "55" | "57", numero: number): string {
  const base = `412611${CNPJ_A}${modelo}001${String(numero).padStart(9, "0")}112345678`;
  let soma = 0;
  for (let i = 42, peso = 2; i >= 0; i--, peso = peso === 9 ? 2 : peso + 1) soma += Number(base[i]) * peso;
  const dv = 11 - (soma % 11);
  return base + (dv >= 10 ? 0 : dv);
}

const END = "<xLgr>Rua Exemplo</xLgr><nro>10</nro><xBairro>Centro</xBairro><xMun>Pinhais</xMun><UF>PR</UF><CEP>83320000</CEP><fone>4133334444</fone>";

function nfe(m: { itens?: number; protocolo?: string; ambiente?: string; complemento?: string } = {}): string {
  const c = chave("55", 1234);
  const itens = Array.from(
    { length: m.itens ?? 2 },
    (_, i) => `<det nItem="${i + 1}"><prod><cProd>COD${i + 1}</cProd><xProd>Produto de exemplo número ${i + 1} com uma descrição comprida o bastante para quebrar em duas linhas na coluna</xProd><NCM>96100000</NCM><CFOP>5102</CFOP><uCom>UN</uCom><qCom>1.0000</qCom><vUnCom>10.5000000000</vUnCom><vProd>10.50</vProd></prod><imposto><ICMS><ICMS00><orig>0</orig><CST>00</CST><vBC>10.50</vBC><pICMS>19.5000</pICMS><vICMS>2.05</vICMS></ICMS00></ICMS></imposto></det>`
  ).join("");
  const protocolo = m.protocolo ?? `<protNFe><infProt><chNFe>${c}</chNFe><dhRecbto>2026-11-05T10:00:00-03:00</dhRecbto><nProt>141260000000001</nProt><cStat>100</cStat></infProt></protNFe>`;
  return `<?xml version="1.0"?><nfeProc xmlns="http://www.portalfiscal.inf.br/nfe"><NFe><infNFe Id="NFe${c}">
    <ide><natOp>Venda</natOp><mod>55</mod><serie>1</serie><nNF>1234</nNF><dhEmi>2026-11-05T23:30:00-03:00</dhEmi><tpNF>1</tpNF><tpAmb>${m.ambiente ?? "1"}</tpAmb></ide>
    <emit><CNPJ>${CNPJ_A}</CNPJ><xNome>Emitente Exemplo “Comércio” Ltda</xNome><enderEmit>${END}</enderEmit><IE>123</IE></emit>
    <dest><CNPJ>${CNPJ_B}</CNPJ><xNome>Cliente Exemplo SA</xNome><enderDest>${END}</enderDest></dest>${itens}
    <total><ICMSTot><vBC>21.00</vBC><vICMS>4.10</vICMS><vProd>21.00</vProd><vNF>1234.56</vNF></ICMSTot></total>
    <transp><modFrete>9</modFrete></transp><cobr><dup><nDup>001</nDup><dVenc>2026-12-05</dVenc><vDup>1234.56</vDup></dup></cobr>
    <infAdic><infCpl>${m.complemento ?? "Pedido 77"}</infCpl></infAdic></infNFe></NFe>${protocolo}</nfeProc>`;
}

function cte(qr = "https://exemplo.gov.br/qr?chCTe=1&amp;tpAmb=1"): string {
  const c = chave("57", 99);
  return `<cteProc xmlns="http://www.portalfiscal.inf.br/cte"><CTe><infCte Id="CTe${c}">
    <ide><CFOP>6353</CFOP><natOp>Transporte</natOp><mod>57</mod><serie>1</serie><nCT>99</nCT><dhEmi>2026-11-05T08:00:00-03:00</dhEmi><tpAmb>1</tpAmb><tpCTe>0</tpCTe><modal>01</modal><tpServ>0</tpServ><xMunIni>Pinhais</xMunIni><UFIni>PR</UFIni><xMunFim>Santos</xMunFim><UFFim>SP</UFFim><toma3><toma>3</toma></toma3></ide>
    <compl><xObs>Entregar pela manhã</xObs></compl>
    <emit><CNPJ>${CNPJ_A}</CNPJ><IE>1</IE><xNome>Transportes Exemplo Ltda</xNome><enderEmit>${END}</enderEmit></emit>
    <rem><CNPJ>${CNPJ_A}</CNPJ><xNome>Remetente Exemplo</xNome><enderReme>${END}</enderReme></rem>
    <dest><CNPJ>${CNPJ_B}</CNPJ><xNome>Destinatário Exemplo</xNome><enderDest>${END}</enderDest></dest>
    <vPrest><vTPrest>221.19</vTPrest><vRec>221.19</vRec><Comp><xNome>PEDAGIO</xNome><vComp>13.11</vComp></Comp></vPrest>
    <imp><ICMS><ICMS00><CST>00</CST><vBC>221.19</vBC><pICMS>12.00</pICMS><vICMS>26.54</vICMS></ICMS00></ICMS></imp>
    <infCTeNorm><infCarga><vCarga>3016.92</vCarga><proPred>FITA</proPred><infQ><cUnid>01</cUnid><tpMed>PESO REAL</tpMed><qCarga>209.8000</qCarga></infQ></infCarga><infDoc>${Array.from({ length: 90 }, () => `<infNFe><chave>${chave("55", 7)}</chave></infNFe>`).join("")}</infDoc><infModal><rodo><RNTRC>12345678</RNTRC></rodo></infModal></infCTeNorm>
  </infCte><infCTeSupl><qrCodCTe>${qr}</qrCodCTe></infCTeSupl></CTe><protCTe><infProt><chCTe>${c}</chCTe><nProt>1</nProt><cStat>100</cStat></infProt></protCTe></cteProc>`;
}

async function desenhar(xml: string) {
  const r = pdfDoXml(xml);
  if (!r.ok) throw new Error(r.motivo);
  const paginas = await pedacosDoPdf(await r.desenhar());
  return { r, paginas, texto: paginas.flatMap(linhasComoPyMuPdf).join("\n") };
}

describe("DANFE", () => {
  it("o leitor de DANFE do Connect lê o que foi desenhado", async () => {
    const { r, paginas, texto } = await desenhar(nfe());
    expect(r).toMatchObject({ documento: "DANFE", numero: "1234" });
    expect(paginas).toHaveLength(1);
    expect(lerDanfe(paginas[0])).toMatchObject({ chave: chave("55", 1234), numero: "1234", emitente: { documento: CNPJ_A }, destinatario: { nome: "Cliente Exemplo SA", documento: CNPJ_B }, valor: "1.234,56", cancelada: false });
    for (const t of ["COD2", "141260000000001 - 05/11/2026 10:00:00", "Pedido 77", "Folha 1/1", "05/12/2026", "19,5"]) expect(texto, t).toContain(t);
    // A data é a da nota, no fuso dela: 23h30 não vira o dia seguinte.
    expect(texto).not.toContain("06/11/2026");
    expect(texto).not.toContain("SEM VALOR FISCAL");
  });

  it("muitos produtos e complemento longo: outras folhas, com tudo e na ordem", async () => {
    const { paginas, texto } = await desenhar(nfe({ itens: 120, complemento: Array.from({ length: 200 }, (_, i) => `observação${i}`).join(" ") }));
    expect(paginas.length).toBeGreaterThan(2);
    expect([...texto.matchAll(/^COD(\d+)$/gm)].map((m) => Number(m[1]))).toEqual(Array.from({ length: 120 }, (_, i) => i + 1));
    expect(texto).toContain(`Folha ${paginas.length}/${paginas.length}`);
    expect(texto).toContain("observação199");
    // Nada fora da folha.
    for (const p of paginas.flat().filter((x) => x.str.trim())) expect(p.x >= 0 && p.x + p.width <= 596 && p.y >= 0 && p.y <= 842, p.str).toBe(true);
  });

  it("homologação ou sem protocolo: SEM VALOR FISCAL", async () => {
    expect((await desenhar(nfe({ ambiente: "2" }))).texto).toContain("SEM VALOR FISCAL");
    expect((await desenhar(nfe({ protocolo: "" }))).texto).toContain("SEM VALOR FISCAL");
  });

  it("recusa, com motivo, o que não é para imprimir", () => {
    const motivo = (xml: string) => {
      const r = pdfDoXml(xml);
      return r.ok ? null : r.motivo;
    };
    const protocolo = (c: string, situacao: string) => `<protNFe><infProt><chNFe>${c}</chNFe><cStat>${situacao}</cStat></infProt></protNFe>`;
    expect(motivo(nfe({ protocolo: protocolo(chave("55", 9), "100") }))).toContain("a chave não bate");
    expect(motivo(nfe({ protocolo: protocolo(chave("55", 1234), "110") }))).toContain("110");
    expect(motivo(nfe().replace("<mod>55</mod>", "<mod>65</mod>"))).toContain("outro modelo");
    expect(motivo("<procEventoNFe/>")).toContain("Evento");
    expect(motivo("isto não é xml")).toContain("corrompido");
  });
});

describe("DACTE", () => {
  it("as partes, quem paga, os valores e todos os documentos da carga", async () => {
    const { r, paginas, texto } = await desenhar(cte());
    expect(r).toMatchObject({ documento: "DACTE", numero: "99" });
    for (const t of ["DACTE", "Remetente Exemplo", "Destinatário Exemplo", "PEDAGIO", "221,19", "RNTRC", "12345678", "Entregar pela manhã", "209,80 KG", "Rodoviário"]) expect(texto, t).toContain(t);
    expect(texto.match(/NF-e {1,2}4126/g)).toHaveLength(90);
    expect(texto).toContain(`1/${paginas.length}`);
  });
});

describe("código de barras", () => {
  it("cada símbolo tem 11 módulos, e o código da chave tem o tamanho do padrão", () => {
    const barras = barrasDoCode128C(chave("55", 1));
    // Começo, 22 pares, conferência (11 módulos cada) e fim (13).
    expect(barras.reduce((s, b) => s + b, 0)).toBe(24 * 11 + 13);
    expect(barras.slice(0, 6)).toEqual([2, 1, 1, 2, 3, 2]);
    expect(() => barrasDoCode128C("123")).toThrow();
  });

  it("a conferência: 105 + 12·1 + 34·2 + 56·3 = 353, resto 44 por 103", () => {
    expect(barrasDoCode128C("123456").join("")).toBe(["211232", "112232", "131123", "331121", "132131", "2331112"].join(""));
  });
});

// ─── QR Code ─────────────────────────────────────────────────────────────────

/** Lê o QR de volta: formato, máscara, zigue-zague, correção e o texto. É o caminho do leitor, e não o do codificador. */
function lerQr(qr: ReturnType<typeof gerarQrCode>, blocos: number, daCorrecao: number): string {
  const { grade, reservado } = qr;
  const lado = grade.length;
  let formato = 0;
  const pos: [number, number][] = [[8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8], [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]];
  pos.forEach(([x, y], i) => (formato |= Number(grade[y][x]) << i));
  formato ^= 0x5412;
  expect(formato >> 13).toBe(0);
  const mascara = (formato >> 10) & 7;
  const bits: number[] = [];
  let sobe = true;
  for (let d = lado - 1; d > 0; d -= 2) {
    if (d === 6) d--;
    for (let i = 0; i < lado; i++) {
      const y = sobe ? lado - 1 - i : i;
      for (const x of [d, d - 1]) if (!reservado[y][x]) bits.push(Number(grade[y][x] !== MASCARAS[mascara](x, y)));
    }
    sobe = !sobe;
  }
  const bytes = Array.from({ length: Math.floor(bits.length / 8) }, (_, i) => parseInt(bits.slice(i * 8, i * 8 + 8).join(""), 2));
  const curto = Math.floor(bytes.length / blocos);
  const longos = bytes.length % blocos;
  const dados: number[][] = Array.from({ length: blocos }, () => []);
  let k = 0;
  for (let i = 0; i < curto - daCorrecao + (longos ? 1 : 0); i++) for (let b = 0; b < blocos; b++) if (i < curto - daCorrecao || b >= blocos - longos) dados[b].push(bytes[k++]);
  const cheios = dados.map((d) => [...d]);
  for (let i = 0; i < daCorrecao; i++) for (let b = 0; b < blocos; b++) cheios[b].push(bytes[k++]);
  // As síndromes são zero quando a correção está certa.
  for (const bloco of cheios) {
    for (let i = 0, raiz = 1; i < daCorrecao; i++, raiz = multiplicar(raiz, 2)) expect(bloco.reduce((s, b) => multiplicar(s, raiz) ^ b, 0)).toBe(0);
  }
  const corrido = dados.flat().map((b) => b.toString(2).padStart(8, "0")).join("");
  expect(corrido.slice(0, 4)).toBe("0100");
  const n = qr.versao < 10 ? 8 : 16;
  const tamanho = parseInt(corrido.slice(4, 4 + n), 2);
  return new TextDecoder().decode(Uint8Array.from({ length: tamanho }, (_, i) => parseInt(corrido.slice(4 + n + i * 8, 12 + n + i * 8), 2)));
}

describe("QR Code", () => {
  it("o que o leitor lê é o que foi escrito, da versão pequena à do endereço do CT-e", () => {
    for (const [texto, versao, blocos, correcao] of [
      ["ola", 1, 1, 10],
      ["x".repeat(60), 4, 2, 18],
      [`https://dfe-portal.svrs.rs.gov.br/cte/qrCode?chCTe=${chave("57", 99)}&tpAmb=1`, 6, 4, 16],
      ["z".repeat(115), 7, 4, 18],
      ["y".repeat(200), 10, 5, 26],
    ] as const) {
      const qr = gerarQrCode(texto);
      expect(qr.versao).toBe(versao);
      expect(qr.grade).toHaveLength(versao * 4 + 17);
      expect(lerQr(qr, blocos, correcao)).toBe(texto);
    }
  });
});
