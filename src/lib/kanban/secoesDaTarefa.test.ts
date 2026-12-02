import { describe, expect, it } from "vitest";
import { TAREFAS_LEMBRADAS, abertaAoAbrir, gravarSecao, lerSecao, type Armazenamento } from "./secoesDaTarefa";

function memoria(): Armazenamento & { dados: Map<string, string> } {
  const dados = new Map<string, string>();
  return {
    dados,
    getItem: (k) => dados.get(k) ?? null,
    setItem: (k, v) => void dados.set(k, v),
    removeItem: (k) => void dados.delete(k),
  };
}

describe("seções do detalhe da tarefa", () => {
  it("sem lembrança: com conteúdo abre aberta, vazia abre fechada (decisão do Kauan, 02/12/2026)", () => {
    expect(abertaAoAbrir(true, null)).toBe(true);
    expect(abertaAoAbrir(false, null)).toBe(false);
  });

  it("a lembrança vence o conteúdo, nos dois sentidos", () => {
    expect(abertaAoAbrir(true, "0")).toBe(false);
    expect(abertaAoAbrir(false, "1")).toBe(true);
  });

  it("lembra por tarefa: recolher numa não recolhe na outra", () => {
    const m = memoria();
    gravarSecao(m, "a", "checklist", false);
    expect(lerSecao(m, "a", "checklist")).toBe("0");
    expect(lerSecao(m, "b", "checklist")).toBeNull();
    gravarSecao(m, "a", "checklist", true);
    expect(lerSecao(m, "a", "checklist")).toBe("1");
  });

  it("guarda só as tarefas mais recentes e apaga as seções das que saem", () => {
    const m = memoria();
    gravarSecao(m, "primeira", "anexos", false);
    for (let i = 0; i < TAREFAS_LEMBRADAS; i++) gravarSecao(m, `t${i}`, "campos", true);
    expect(lerSecao(m, "primeira", "anexos")).toBeNull();
    expect(lerSecao(m, `t${TAREFAS_LEMBRADAS - 1}`, "campos")).toBe("1");
    expect([...m.dados.keys()].filter((k) => k.startsWith("connect:tarefa:secao:"))).toHaveLength(TAREFAS_LEMBRADAS);
  });

  it("sem armazenamento ou com valor estranho, ninguém quebra", () => {
    expect(lerSecao(null, "a", "campos")).toBeNull();
    gravarSecao(null, "a", "campos", true);
    const m = memoria();
    m.setItem("connect:tarefa:secao:a:campos", "talvez");
    m.setItem("connect:tarefa:secoes:ordem", "{quebrado");
    expect(lerSecao(m, "a", "campos")).toBeNull();
    gravarSecao(m, "a", "campos", false);
    expect(lerSecao(m, "a", "campos")).toBe("0");
  });
});
