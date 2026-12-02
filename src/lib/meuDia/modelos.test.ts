import { describe, expect, it } from "vitest";
import { TASK_WIDGETS, type TaskWidgetKey } from "@/lib/taskWidgets";
import { aplicarModelo, MODELOS_DO_MEU_DIA, modeloEmUso, modelosDisponiveis } from "./modelos";

// Os modelos por função do Meu dia (02/12/2026, FUN-948 — os do ponto C).

const TODAS = TASK_WIDGETS.map((w) => w.key);
const SEM_BPO = TODAS.filter((k) => !k.startsWith("bpo-"));
/** Os blocos de quem é só do Fiscal: os de todo setor e os do Fiscal. */
const SO_FISCAL = TASK_WIDGETS.filter((w) => !w.setores || w.setores.includes("fiscal")).map((w) => w.key);
const modelo = (chave: string) => MODELOS_DO_MEU_DIA.find((m) => m.chave === chave)!;

describe("modelos do Meu dia", () => {
  it("todo modelo só usa blocos do catálogo (nenhuma origem das listas)", () => {
    for (const m of MODELOS_DO_MEU_DIA) {
      for (const k of m.blocos) expect(TASK_WIDGETS.find((w) => w.key === k)?.grupo).toBe("bloco");
    }
  });

  it("o alvo vê só os modelos dos setores que ele alcança", () => {
    const doFiscal = modelosDisponiveis(SO_FISCAL).map((m) => m.setor);
    expect(new Set(doFiscal)).toEqual(new Set(["fiscal"]));
    // Os setores do 2C-2 têm modelos próprios (02/12/2026).
    expect(new Set(modelosDisponiveis(TODAS).map((m) => m.setor))).toEqual(new Set(["bpo", "fiscal", "dp", "dp2", "contabil", "societario", "recrutamento"]));
    expect(modelosDisponiveis(["agora", "andamento", "fila"])).toEqual([]);
  });

  it("aplicar liga os blocos do modelo, desliga os outros blocos e não mexe nas origens", () => {
    const atuais: TaskWidgetKey[] = ["cards-kanban", "agora", "andamento", "fila", "reunioes", "prazos-semana"];
    const r = aplicarModelo(atuais, modelo("fiscal-apuracao"), { disponiveis: SEM_BPO, fixos: [] });
    expect(r).toEqual(["cards-kanban", "agora", "fiscal-obrigacoes", "fiscal-guias", "andamento"]);
  });

  it("aplicar respeita os fixos e o que o alvo não alcança", () => {
    const r = aplicarModelo([], modelo("fiscal-apuracao"), { disponiveis: SEM_BPO.filter((k) => k !== "fiscal-guias"), fixos: ["prazos-semana"] });
    expect(r).toContain("prazos-semana");
    expect(r).not.toContain("fiscal-guias");
  });

  it("o seletor mostra o modelo em uso só quando os blocos batem; senão, personalizado", () => {
    const limites = { disponiveis: SEM_BPO, fixos: [] };
    const modelos = modelosDisponiveis(SEM_BPO);
    const aplicado = aplicarModelo(["processos"], modelo("fiscal-coordenacao"), limites);
    expect(modeloEmUso(aplicado, modelos, limites)).toBe("fiscal-coordenacao");
    expect(modeloEmUso([...aplicado, "fila"], modelos, limites)).toBeNull();
  });
});
