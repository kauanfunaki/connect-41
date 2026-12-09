import { describe, expect, test, vi } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { medir, planilhaImpressa } from "./triagem";
import { recusaDeAdaptadorVazio } from "./leitura";

vi.mock("server-only", () => ({}));
const { abrirPdf, lerExtratoPdf } = await import("./pdf");

// Os casos de `tests/unit/test_triagem_pdf.py` do Contábil Core (`1f8ca9f`, 08/12/2026). PDFs
// montados pelo pdf-lib; nenhum dado real.
async function pdf(paginas: string[][]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const fonte = await doc.embedFont(StandardFonts.Helvetica);
  for (const linhas of paginas) {
    const p = doc.addPage([595, 842]);
    linhas.forEach((t, i) => p.drawText(t, { x: 40, y: 842 - (60 + i * 14), size: 8, font: fonte }));
  }
  return doc.save();
}

/** Como o Excel imprime: datas e históricos numa página, valores soltos na outra. */
function planilha(): string[][] {
  const datas = ["data lançamento ag./origem"];
  const valores = ["valor (R$) saldo (R$)"];
  for (let d = 2; d < 32; d++) {
    const dd = String(d).padStart(2, "0");
    datas.push(`${dd}/01/2025 PAGAMENTO FICTICIO ${d} 91${dd}`);
    valores.push(`-${d * 37},${dd}`);
  }
  return [datas, valores];
}

describe("triagem do PDF", () => {
  test("planilha impressa é reconhecida pela forma do texto", () => {
    const [datas, valores] = planilha();
    expect(planilhaImpressa(medir([...datas, ...valores]))).toBe(true);
  });

  test("extrato normal e histórico quebrado em duas linhas não parecem planilha impressa", () => {
    const normal = Array.from({ length: 39 }, (_, i) => `${String(i + 1).padStart(2, "0")}/01/2025 PIX ENVIADO FICTICIO ${i + 1} -${i + 1},50`);
    expect(planilhaImpressa(medir(normal))).toBe(false);
    const quebrado = Array.from({ length: 29 }, (_, i) => {
      const d = i + 1;
      return [`${String(d).padStart(2, "0")}/01/2025 PAGAMENTO FORNECEDOR`, `FICTICIO LTDA ${d} -1.${String(d).padStart(3, "0")},00`];
    }).flat();
    expect(planilhaImpressa(medir(quebrado))).toBe(false);
  });

  test("a importação recusa a planilha impressa com a frase própria, e não com a genérica", async () => {
    const aberto = await abrirPdf(await pdf(planilha()));
    expect(() => lerExtratoPdf(aberto, "ITAU")).toThrow(/planilha impressa/);
  });

  test("extrato de outro banco na conta errada diz qual banco ele parece ser", async () => {
    expect(recusaDeAdaptadorVazio("itau", false, "bradesco")).toMatch(/parece ser do BRADESCO.*conta escolhida é do ITAU/);
    expect(recusaDeAdaptadorVazio("itau", false, null)).toMatch(/Confira se o extrato é desta conta/);
    const aberto = await abrirPdf(await pdf([["Extrato de conta fictício", "Data Lançamento Dcto. Crédito Débito Saldo"]]));
    expect(() => lerExtratoPdf(aberto, "ITAU")).toThrow(/parece ser do BRADESCO/);
  });
});
