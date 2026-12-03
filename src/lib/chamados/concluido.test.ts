import { describe, expect, it } from "vitest";
import { camposCorrigidos, operaNoConcluido, reaberturaSchema, textoDaReabertura } from "./concluido";

describe("o chamado concluído (MEL-1007, FUN-1008)", () => {
  it("a equipe corrige os dados e os responsáveis e reabre; o resto continua travado", () => {
    for (const op of ["dados", "responsaveis", "assumir", "reabrir"]) expect(operaNoConcluido(op), op).toBe(true);
    for (const op of ["status", "resolver", "cancelar", "prazo", "fila", "participantes", "prioridade", "checklist", "teste_pedir"]) expect(operaNoConcluido(op), op).toBe(false);
  });
  it("a correção lista o que mudou, e o texto do encerramento conforme a situação", () => {
    const antes = { title: "Impressora", description: "Não imprime.", categoryId: "c1", requestData: { local: "2º andar" }, tags: ["rede"], closingNote: "Troquei o toner." };
    expect(camposCorrigidos(antes, { ...antes }, false)).toEqual([]);
    expect(camposCorrigidos(antes, { ...antes, title: "Impressora do fiscal", categoryId: "c2", closingNote: "Troquei o cabo." }, false)).toEqual(["título", "categoria", "solução"]);
    expect(camposCorrigidos(antes, { ...antes, requestData: { local: "3º andar" }, tags: [] }, true)).toEqual(["campos da categoria", "tags"]);
    expect(camposCorrigidos(antes, { ...antes, closingNote: "Duplicado." }, true)).toEqual(["motivo do cancelamento"]);
    // Campo vazio não conta como mudança.
    expect(camposCorrigidos(antes, { ...antes, requestData: { local: "2º andar", sala: "" } }, false)).toEqual([]);
  });
  it("reabrir pede o motivo da lista; “Outro” pede o texto", () => {
    expect(reaberturaSchema.safeParse({}).success).toBe(false);
    expect(reaberturaSchema.safeParse({ motivo: "inventado" }).success).toBe(false);
    expect(reaberturaSchema.safeParse({ motivo: "outro", texto: "ok" }).success).toBe(false);
    const lista = reaberturaSchema.parse({ motivo: "nao_resolveu" });
    expect(textoDaReabertura(lista)).toBe("A solução não resolveu");
    const outro = reaberturaSchema.parse({ motivo: "outro", texto: "  O cliente mandou outro arquivo.  " });
    expect(textoDaReabertura(outro)).toBe("O cliente mandou outro arquivo.");
  });
});
