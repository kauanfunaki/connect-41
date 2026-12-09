import { describe, expect, test, vi } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { texto, type Dec } from "../../motor/decimal";
import { escolher, porSigla } from ".";
import { btg } from "./btg";

vi.mock("server-only", () => ({}));
const { abrirPdf, lerExtratoPdf } = await import("../pdf");

// Os casos de `tests/unit/test_extrato_btg.py` do Contábil Core (`e6e6a43`, 27/11/2026), com o PDF
// montado pelo pdf-lib no lugar do PyMuPDF. Nomes, valores e documentos fictícios.
const [X_DATA, X_DESCRICAO, X_VALOR, X_SALDO] = [20, 100, 330, 440];
const CABECALHO: [number, string][] = [
  [X_DATA, "Data lançamento"],
  [X_DESCRICAO, "Descrição do lançamento"],
  [X_VALOR, "Entradas / Saídas (R$)"],
  [X_SALDO, "Saldo (R$)"],
];

type Pagina = { celulas: [number, number, string][] };

function escrever(p: Pagina, y: number, celulas: [number, string][]) {
  for (const [x, t] of celulas) if (t) p.celulas.push([x, y, t]);
}

/** Uma célula da tabela; `acima`/`abaixo` são as partes da descrição longa em volta da linha da data. */
function linha(p: Pagina, y: number, data: string, descricao: string, valor = "", saldo = "", acima = "", abaixo = "") {
  if (acima) escrever(p, y - 9, [[X_DESCRICAO, acima]]);
  escrever(p, y, [[X_DATA, data], [X_DESCRICAO, descricao], [X_VALOR, valor], [X_SALDO, saldo]]);
  if (abaixo) escrever(p, y + 9, [[X_DESCRICAO, abaixo]]);
}

function rodape(p: Pagina) {
  escrever(p, 760, [[X_DATA, "Fale com nossa central de atendimento"]]);
  escrever(p, 772, [[X_DATA, "Ligue para: 3003-0000 ou 0800-000-0000 1,00 2,00"]]);
}

/**
 * Do mais recente para o mais antigo, como o banco emite. Em ordem cronológica: abertura 0; +100
 * (30/08) → 100; -50 → 50; +100 → 150; -500 → -350; +500 → 150.
 */
async function extratoPdf(valorResgate = "-500,00"): Promise<Uint8Array> {
  const p1: Pagina = { celulas: [] };
  escrever(p1, 60, [[X_DATA, "Conta corrente - PJ"]]);
  escrever(p1, 90, [[X_DATA, "Total de entradas"], [X_SALDO, "R$ 700,00"]]);
  escrever(p1, 102, [[X_DATA, "Total de saídas"], [X_SALDO, "R$ 550,00"]]);
  escrever(p1, 130, CABECALHO);
  linha(p1, 150, "31/08/2026", "Saldo de fechamento", "", "150,00");
  linha(p1, 170, "31/08/2026", "Crédito na Conta Corrente", "500,00", "150,00");
  linha(p1, 190, "31/08/2026", "Resgate Conta Remunerada", valorResgate, "-350,00");
  linha(p1, 220, "31/08/2026", "CNPJ 00.000.000/0001-91 | Mensagem -", "100,00", "150,00", "Pix recebido de EMPRESA FICTICIA LTDA", "abc123def456");
  rodape(p1);

  const p2: Pagina = { celulas: [] };
  escrever(p2, 40, CABECALHO);
  linha(p2, 60, "31/08/2026", "Pix enviado para Fornecedor Exemplo", "-50,00", "50,00");
  linha(p2, 90, "30/08/2026", "", "100,00", "100,00", "TED recebida de CLIENTE TESTE", "Banco 000 | CNPJ 11.111.111/0001-11");
  linha(p2, 120, "01/08/2026", "Saldo de abertura", "", "-");
  rodape(p2);

  const doc = await PDFDocument.create();
  const fonte = await doc.embedFont(StandardFonts.Helvetica);
  for (const p of [p1, p2]) {
    const pagina = doc.addPage([595, 842]);
    // O PyMuPDF mede y do topo; o PDF, da base.
    for (const [x, y, t] of p.celulas) pagina.drawText(t, { x, y: 842 - y, size: 7, font: fonte });
  }
  return doc.save();
}

const t = (d: Dec | null) => (d === null ? null : texto(d));

describe("extrato do BTG em PDF", () => {
  test("é lido do mais antigo para o mais recente, com o saldo de cada lançamento", async () => {
    const { transacoes, leitor } = lerExtratoPdf(await abrirPdf(await extratoPdf()), "BTG");
    expect(leitor).toBe("btg");
    expect(transacoes.map((x) => [texto(x.valor), t(x.saldoApos)])).toEqual([
      ["100.00", "100.00"],
      ["-50.00", "50.00"],
      ["100.00", "150.00"],
      ["-500.00", "-350.00"],
      ["500.00", "150.00"],
    ]);
    expect(transacoes.map((x) => x.ordem)).toEqual([0, 1, 2, 3, 4]);
  });

  test("a descrição longa é montada em volta da linha da data, sem vazar para a vizinha", async () => {
    const historicos = lerExtratoPdf(await abrirPdf(await extratoPdf()), "BTG").transacoes.map((x) => x.historico);
    expect(historicos[0]).toBe("TED recebida de CLIENTE TESTE Banco 000 | CNPJ 11.111.111/0001-11");
    expect(historicos[2]).toBe("Pix recebido de EMPRESA FICTICIA LTDA CNPJ 00.000.000/0001-91 | Mensagem - abc123def456");
    expect(historicos[1]).toBe("Pix enviado para Fornecedor Exemplo");
  });

  test("o layout é reconhecido sem a sigla cadastrada", async () => {
    expect(escolher(null, ["Data lançamento Descrição do lançamento Entradas / Saídas (R$) Saldo (R$)"])).toBe(btg);
    expect(lerExtratoPdf(await abrirPdf(await extratoPdf()), null).transacoes).toHaveLength(5);
  });

  test.each(["BTG", "BTG PACTUAL", "208"])("a sigla %s escolhe o leitor", (sigla) => {
    expect(porSigla(sigla)).toBe(btg);
  });

  test("valor errado continua recusado pela cadeia de saldos", async () => {
    const pdf = await abrirPdf(await extratoPdf("-400,00"));
    expect(() => lerExtratoPdf(pdf, "BTG")).toThrow(/caminha/);
  });
});
