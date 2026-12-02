import { describe, expect, it, vi } from "vitest";

// O módulo lê o banco nas consultas; a função testada aqui é pura.
vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({}) }));
vi.mock("@/lib/modules", () => ({ setoresDoModulo: async () => null }));

const { linhasDaFolha } = await import("./blocosDoDp");

describe("linhasDaFolha (FUN-948, 2C-2)", () => {
  it("deixa a fechada de fora, põe a aberta antes da calculada e depois as não abertas", () => {
    const { total, linhas } = linhasDaFolha(
      [
        { id: "c1", companyId: "e1", situacao: "CALCULADA", empresa: "Alfa" },
        { id: "c2", companyId: "e2", situacao: "FECHADA", empresa: "Beta" },
        { id: "c3", companyId: "e3", situacao: "ABERTA", empresa: "Zeta" },
      ],
      [{ companyId: "e4", empresa: "Gama" }],
      "2026-12",
    );
    expect(total).toBe(3);
    expect(linhas.map((l) => l.titulo)).toEqual(["Zeta", "Alfa", "Gama"]);
    expect(linhas[0]).toMatchObject({ detalhe: "Aberta", selo: { texto: "A fechar", tom: "atencao" }, href: "/dp2/competencia/c3" });
    expect(linhas[1]).toMatchObject({ detalhe: "Calculada" });
    expect(linhas[2]).toMatchObject({
      id: "sem-folha-e4",
      detalhe: "Folha de 12/2026 ainda não aberta",
      selo: { texto: "Não aberta", tom: "neutro" },
      href: "/dp2/competencia?empresa=e4",
    });
  });

  it("ordena pelo nome da empresa dentro de cada grupo", () => {
    const { linhas } = linhasDaFolha(
      [
        { id: "c1", companyId: "e1", situacao: "ABERTA", empresa: "Ótica" },
        { id: "c2", companyId: "e2", situacao: "ABERTA", empresa: "Agro" },
      ],
      [
        { companyId: "e3", empresa: "Usina" },
        { companyId: "e4", empresa: "Ébano" },
      ],
      "2026-12",
    );
    expect(linhas.map((l) => l.titulo)).toEqual(["Agro", "Ótica", "Ébano", "Usina"]);
  });

  it("corta em POR_BLOCO_DE_ACAO linhas, mas o total conta todas", () => {
    const semFolha = Array.from({ length: 9 }, (_, i) => ({ companyId: `e${i}`, empresa: `Empresa ${i}` }));
    const { total, linhas } = linhasDaFolha([], semFolha, "2026-12");
    expect(total).toBe(9);
    expect(linhas).toHaveLength(6);
  });

  it("sem nada a fazer, devolve vazio", () => {
    expect(linhasDaFolha([{ id: "c1", companyId: "e1", situacao: "FECHADA", empresa: "Alfa" }], [], "2026-12")).toEqual({ total: 0, linhas: [] });
  });
});
