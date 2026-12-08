import { describe, expect, it } from "vitest";
import { opcoesDasEmpresas, resumoDasObservacoes } from "./ContatoForm";
import { alternarEscolha } from "@/components/shared/EscolhaMultipla";

// Notion 07/12/2026, ponto 7. Dados de exemplo, sem empresa de verdade.
describe("empresas no campo do contato", () => {
  it("a filial vem recuada embaixo da matriz, com o documento", () => {
    const opcoes = opcoesDasEmpresas([
      { id: "f1", nome: "Exemplo", documento: "00.000.000/0002-00", matrizId: "m1" },
      { id: "a", nome: "Alfa", documento: null },
      { id: "m1", nome: "Exemplo", documento: "00.000.000/0001-00" },
      { id: "f2", nome: "Órfã", documento: null, matrizId: "fora-da-lista" },
    ]);
    expect(opcoes.map((o) => [o.value, o.recuo, o.descricao ?? null])).toEqual([
      ["a", false, null],
      ["m1", false, "00.000.000/0001-00"],
      ["f1", true, "Filial · 00.000.000/0002-00"],
      ["f2", false, null],
    ]);
  });

  it("o resumo das observações fechadas", () => {
    expect(resumoDasObservacoes("  ")).toBe("Nenhuma");
    expect(resumoDasObservacoes("Liga\n depois das 14h")).toBe("Liga depois das 14h");
    expect(resumoDasObservacoes("x".repeat(60))).toBe(`${"x".repeat(40)}…`);
  });
});

describe("escolha múltipla", () => {
  const opcoes = [
    { value: "a", label: "A" },
    { value: "b", label: "B" },
    { value: "c", label: "C" },
  ];
  it("liga e desliga na ordem das opções", () => {
    expect(alternarEscolha(["c"], opcoes, "a")).toEqual(["a", "c"]);
    expect(alternarEscolha(["a", "c"], opcoes, "a")).toEqual(["c"]);
  });
});
