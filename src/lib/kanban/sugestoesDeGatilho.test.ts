import { describe, expect, it } from "vitest";
import { chaveDoNome, nomeSemAParteQueMuda, sugestoesDeGatilho, type TarefaAberta } from "./sugestoesDeGatilho";

const HOJE = "2026-12-06";

function mensal(titulo: (mes: string) => string, dias: number[], responsavelId: string | null = "u1"): TarefaAberta[] {
  // Dezembro, novembro, outubro… para trás, um mês por dia da lista.
  return dias.map((dia, i) => {
    const d = new Date(Date.UTC(2026, 11 - i, dia));
    const mes = String(d.getUTCMonth() + 1).padStart(2, "0");
    return { titulo: titulo(mes), abertaEm: `${d.getUTCFullYear()}-${mes}-${String(dia).padStart(2, "0")}`, responsavelId };
  });
}

describe("nomeSemAParteQueMuda", () => {
  it("corta a empresa, o mês e a data", () => {
    expect(nomeSemAParteQueMuda("Conciliação bancária — Empresa Exemplo (novembro)")).toBe("Conciliação bancária");
    expect(nomeSemAParteQueMuda("Conciliação bancária 11/2026")).toBe("Conciliação bancária");
    expect(nomeSemAParteQueMuda("Folha de dezembro")).toBe("Folha");
    expect(chaveDoNome("Conciliação Bancária")).toBe("conciliacao bancaria");
  });
});

describe("sugestoesDeGatilho", () => {
  it("todo mês num dia parecido vira 'Todo dia N'", () => {
    // Dezembro ainda não chegou no dia 9: de julho a novembro.
    const tarefas = ["2026-11-09", "2026-10-08", "2026-09-10", "2026-08-11", "2026-07-09"].map((abertaEm) => ({
      titulo: `Conciliação bancária — ${abertaEm.slice(5, 7)}/2026`,
      abertaEm,
      responsavelId: "u1",
    }));
    const r = sugestoesDeGatilho(tarefas, HOJE);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ nome: "Conciliação bancária", titulo: "Conciliação bancária — {mês}", responsavelId: "u1" });
    expect(r[0].regra).toEqual({ frequencia: "MENSAL", regra: "DIA_DO_MES", dia: 9, ajuste: "ADIA" });
    expect(r[0].porque).toContain("entre os dias 8 e 11");
  });

  it("dias espalhados demais não viram sugestão", () => {
    expect(sugestoesDeGatilho(mensal((m) => `Conferir notas ${m}`, [2, 20, 5, 28, 12]), HOJE)).toEqual([]);
  });

  it("poucos meses não viram sugestão", () => {
    expect(sugestoesDeGatilho(mensal(() => "Fechar o caixa", [10, 10, 10]), HOJE)).toEqual([]);
  });

  it("toda semana no mesmo dia vira 'Toda segunda'", () => {
    // As segundas de 12/10 a 30/11.
    const segundas = ["2026-10-12", "2026-10-19", "2026-10-26", "2026-11-02", "2026-11-09", "2026-11-16", "2026-11-23", "2026-11-30"];
    const r = sugestoesDeGatilho(segundas.map((abertaEm) => ({ titulo: "Conferir extratos", abertaEm, responsavelId: "u2" })), HOJE);
    expect(r).toHaveLength(1);
    expect(r[0].regra).toEqual({ frequencia: "SEMANAL", diaDaSemana: 0, ajuste: "ADIA" });
    expect(r[0].titulo).toBe("Conferir extratos — {data}");
    expect(r[0].porque).toContain("na segunda");
  });

  it("o que já tem gatilho por data não volta", () => {
    const tarefas = mensal(() => "Fechar o caixa", [10, 10, 10, 10, 10].map((d) => d));
    expect(sugestoesDeGatilho(tarefas, "2026-12-11")).toHaveLength(1);
    expect(sugestoesDeGatilho(tarefas, "2026-12-11", new Set(["fechar o caixa"]))).toEqual([]);
  });
});
