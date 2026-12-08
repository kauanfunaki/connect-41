import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { apurarCompetencia } from "./apuracao";
import { cboDoCargo, lerCargoOuFuncao, lerCbo, lerCboDoCargo } from "./cargosEFuncoes";
import { pdfDosRecibosDeAdiantamento, textoDoRecibo } from "./reciboAdiantamento";
import { calcularExemplos } from "./formulas";
import { tabelasDaCompetencia } from "./tabelas";
import { descricaoDoDescanso, diasDoMes } from "./calendario";

// Parâmetros da folha na apuração, no motor, no calendário e nos documentos (funcionalidade-758).

describe("parâmetros da folha", () => {
  it("cargos e funções: CBO de 6 dígitos; sem CBO no contrato, vale o do cargo", () => {
    expect(lerCbo("4110-10")).toBe("411010");
    expect(lerCbo("4110")).toBeNull();
    expect(lerCargoOuFuncao({ nome: "Padeiro", cbo: "8483-05", descricao: "" })).toEqual({ ok: true, dados: { nome: "Padeiro", cbo: "848305", descricao: null } });
    expect(lerCargoOuFuncao({ nome: "Padeiro", cbo: "1", descricao: "" })).toMatchObject({ ok: false });
    expect([cboDoCargo("411010", "848305"), cboDoCargo(null, "848305"), cboDoCargo(null, null)]).toEqual(["411010", "848305", null]);
  });

  it("o CBO de um cargo já cadastrado pode ser apagado; preenchido, continua com 6 dígitos (bug-1074)", () => {
    expect(lerCboDoCargo("")).toEqual({ ok: true, cbo: null });
    expect(lerCboDoCargo("   ")).toEqual({ ok: true, cbo: null });
    expect(lerCboDoCargo("4110-10")).toEqual({ ok: true, cbo: "411010" });
    expect(lerCboDoCargo("41101")).toEqual({ ok: false, erro: "O CBO 2002 tem 6 dígitos (ex.: 4110-10)." });
    // O cargo novo continua exigindo o CBO.
    expect(lerCargoOuFuncao({ nome: "Padeiro", cbo: "", descricao: "" })).toMatchObject({ ok: false });
    // Sem CBO no cargo e no contrato, o contrato fica sem CBO herdado.
    const limpo = lerCboDoCargo("");
    expect(limpo.ok && cboDoCargo(null, limpo.cbo)).toBeNull();
  });

  it("a apuração da desonerada soma a CPRB sobre a receita bruta informada", () => {
    const calculos = [{ proventos: 3000, inss: 250, irrf: 0, encargos: { inssEmpresa: 300, rat: 60, terceiros: 174 }, itens: [] }];
    const a = apurarCompetencia({ calculos, informacoes: [{ tipo: "RECEITA_BRUTA", valor: 100000 }], pisSobreFolha: false, cprb: { aliquota: 4.5, ano: 2026 } });
    expect([a.receitaBruta, a.cprb, a.cprbAliquotaEfetiva]).toEqual([100000, 2700, 2.7]);
    expect(a.memoria.join(" ")).toMatch(/CPRB.*60% em 2026/);
    expect(apurarCompetencia({ calculos, informacoes: [{ tipo: "RECEITA_BRUTA", valor: 100000 }], pisSobreFolha: false }).cprb).toBe(0);
  });

  it("o motor arredonda o líquido e desconta o do mês anterior; a desonerada paga 10% de patronal em 2026", () => {
    const t = tabelasDaCompetencia("2026-11");
    if (!t.ok) throw new Error("faltam tabelas");
    const x = calcularExemplos("2026-11", t.tabelas);
    const arred = x.arredondado.itens.find((i) => i.papel === "ARREDONDAMENTO");
    const anterior = x.arredondado.itens.find((i) => i.papel === "ARREDONDAMENTO_ANTERIOR")!;
    expect(anterior.valor).toBe(3.5);
    expect(Math.round(x.arredondado.liquido * 100) % 1000).toBe(0);
    if (arred) expect([arred.incideInss, arred.incideFgts, arred.incideIrrf]).toEqual([false, false, false]);
    expect(x.encargosDesonerada.inssEmpresa).toBeCloseTo(x.clt.baseInss * 0.1, 2);
  });

  it("sábado como descanso sai dos dias úteis e entra no descanso", () => {
    const normal = diasDoMes(2027, 6);
    const sabado = diasDoMes(2027, 6, [], { sabadoDescanso: true });
    expect(sabado.diasUteis).toBe(normal.diasUteis - 4);
    expect(sabado.diasDeDescanso).toBe(normal.diasDeDescanso + 4);
    // A memória do DSR diz quais dias são de descanso.
    expect(descricaoDoDescanso()).toBe("domingos e feriados");
    expect(descricaoDoDescanso({ sabadoDescanso: true })).toBe("domingos, sábados e feriados");
    expect(descricaoDoDescanso({ sabadoDescanso: true, descansoDaJornada: [6, 1] })).toBe("domingos, segundas, sábados e feriados");
  });

  it("recibos do adiantamento: três por página, com o valor e a competência", async () => {
    const d = { empresa: "Panificadora", documentoDaEmpresa: null, competencia: "06/2027", dataDoPagamento: "15/06/2027" };
    expect(textoDoRecibo(d, { colaborador: "Joana", cpf: null, valor: 1200 })).toMatch(/R\$\s1\.200,00.*06\/2027.*15\/06\/2027/);
    const pdf = await pdfDosRecibosDeAdiantamento({ ...d, recibos: [1, 2, 3, 4].map((i) => ({ colaborador: `Pessoa ${i}`, cpf: null, valor: 100 * i })) });
    expect((await PDFDocument.load(pdf)).getPageCount()).toBe(2);
  });
});
