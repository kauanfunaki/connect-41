import { describe, expect, it } from "vitest";
import { montarRelatorio, type Resultado } from "./bateriaDaTriagem";
import { CATALOGO_DE_CHAMADOS } from "./catalogo";
import { CASOS_DA_TRIAGEM } from "../../../scripts/bateria-triagem/casos";

// A bateria da triagem (02/12/2026, TES-982).
describe("bateria da triagem", () => {
  it("cada categoria do catálogo padrão tem pelo menos cinco casos, todos diferentes", () => {
    const folhas = Object.values(CATALOGO_DE_CHAMADOS).flat() as string[];
    expect(Object.keys(CASOS_DA_TRIAGEM).sort()).toEqual([...folhas].sort());
    for (const [nome, casos] of Object.entries(CASOS_DA_TRIAGEM)) {
      expect(casos.length, nome).toBeGreaterThanOrEqual(5);
      expect(new Set(casos).size, nome).toBe(casos.length);
    }
  });

  it("o relatório traz a taxa por categoria e os erros com a descrição usada", () => {
    const cats = [
      { id: "g", name: "Suporte", parentId: null },
      { id: "d", name: "Sistema Domínio", parentId: "g" },
      { id: "e", name: "Sistemas Externos", parentId: "g" },
    ];
    const resultados: Resultado[] = [
      { esperada: "Sistema Domínio", descricao: "O Domínio travou.", obtida: "Suporte › Sistema Domínio", motivo: "", falha: null },
      { esperada: "Sistema Domínio", descricao: "Erro no SPED do Domínio.", obtida: "Suporte › Sistemas Externos", motivo: "Parece site externo.", falha: null },
      { esperada: "Sistemas Externos", descricao: "e-Social fora do ar.", obtida: null, motivo: "", falha: "sem chave" },
    ];
    const r = montarRelatorio(resultados, cats, ["Treinamento"]);
    expect(r).toContain("Casos: **3**; acertos: **1** (33%)");
    expect(r).toContain("falhas da IA: 1");
    expect(r).toContain("| Suporte › Sistema Domínio | 2 | 1 | 50% | Suporte › Sistemas Externos |");
    expect(r).toContain("| Suporte › Sistemas Externos | 1 | 0 | 0% | falha |");
    expect(r).toContain("  - Descrição: Erro no SPED do Domínio.");
    expect(r).toContain("  - Motivo da IA: Parece site externo.");
    expect(r).toContain("**IA:** falha (sem chave)");
    expect(r).toContain("(puladas): Treinamento.");
  });
});
