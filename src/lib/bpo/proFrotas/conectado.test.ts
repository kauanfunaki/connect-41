import { describe, expect, it } from "vitest";
import { chavesCobradas, cnpjsSugeridos, janelaDasNotas, linhasDaEmpresa, resultadoSchema, validarNoConnect } from "./conectado";
import type { SheetLine, XmlNote } from "./tipos";

const EMPRESA = "11222333000181";
const POSTO = "44555666000172";
const ajustes = { companyCnpj: EMPRESA, periodEnd: "2026-09-15", maxDays: 60, tolerance: 1.01 };

const linha = (nota: string, valor: number, x: Partial<SheetLine> = {}): SheetLine => ({
  source: { file: "cobranca.xlsx", row: 2 },
  noteText: nota,
  series: "1",
  stationCnpj: POSTO,
  stationName: "Posto Alfa",
  companyCnpj: EMPRESA,
  companyName: "Transportadora Exemplo",
  fuelDate: "2026-09-10",
  amount: valor,
  postponed: false,
  ...x,
});
const nota = (numero: string, valor: number, x: Partial<XmlNote> = {}): XmlNote => ({
  key: `41260944555666000172550010${numero.padStart(18, "0")}`,
  number: numero,
  series: "1",
  type: 1,
  issueDate: "2026-09-12",
  issuerCnpj: POSTO,
  issuerName: "POSTO ALFA",
  recipientCnpj: EMPRESA,
  recipientName: "TRANSPORTADORA",
  amount: valor,
  fileName: "",
  items: [],
  cancelled: false,
  cancelledAt: null,
  ...x,
});

describe("Pro Frotas no Connect", () => {
  it("busca as notas do prazo antes do primeiro abastecimento até bem depois do período, sem passar de hoje", () => {
    const l = [linha("NFe1", 10), linha("NFe2", 10, { fuelDate: "2026-09-01" })];
    expect(janelaDasNotas(l, "2026-09-15", 60, "2027-12-17")).toEqual({ de: "2026-07-03", ate: "2027-03-14" });
    expect(janelaDasNotas(l, "2026-09-15", 60, "2026-09-20").ate).toBe("2026-09-20");
  });

  it("marca o CNPJ da empresa na planilha ou, sem ele, o que mais aparece", () => {
    const outra = linha("NFe1", 10, { companyCnpj: "99888777000166" });
    expect(cnpjsSugeridos([outra, outra, linha("NFe2", 10)], EMPRESA)).toEqual([EMPRESA]);
    expect(cnpjsSugeridos([outra], EMPRESA)).toEqual(["99888777000166"]);
    expect(linhasDaEmpresa([outra, linha("NFe2", 10)], ["99888777000166"], EMPRESA).map((l) => l.companyCnpj)).toEqual([EMPRESA, "outra"]);
  });

  it("a nota já cobrada não volta como pendente, e a cobrada de novo é apontada sem mudar de situação", () => {
    const [a, b, c, d] = [nota("1", 100), nota("2", 200), nota("3", 300), nota("4", 400, { issueDate: "2026-09-20" })];
    const r = validarNoConnect([linha("NFe1", 100)], [a, b, c, d], ajustes, [], { [a.key]: "2026-08-31", [b.key]: "2026-08-31" });
    expect(r.notes[0]).toMatchObject({ category: "identical", note: "Já cobrada na validação até 31/08/2026" });
    expect(r.cobradasDeNovo).toBe(1);
    expect(r.pending.map((x) => x.number)).toEqual(["3"]);
    expect(r.depoisDoPeriodo).toBe(1);
  });

  it("guarda as chaves casadas, menos a cancelada, e o resultado passa pelo esquema", () => {
    const r = validarNoConnect([linha("NFe1", 100), linha("NFe2", 200), linha("NFe9", 5)], [nota("1", 100), nota("2", 200, { cancelled: true, cancelledAt: "2026-09-13" })], ajustes, [], {});
    expect(chavesCobradas(r)).toEqual([nota("1", 100).key]);
    expect(resultadoSchema.safeParse(JSON.parse(JSON.stringify(r))).success).toBe(true);
  });
});
