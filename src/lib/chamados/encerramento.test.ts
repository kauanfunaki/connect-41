import { describe, expect, it } from "vitest";
import { aberturaDaTriagem, aberturaParaGravar, camposCorrigidos, cancelarSchema, categoriaEncerra, operaNoConcluido, reaberturaSchema, resolverSchema, textoDaReabertura } from "./encerramento";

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

describe("resolver e cancelar o chamado", () => {
  it("resolver pede a solução e a categoria", () => {
    expect(resolverSchema.safeParse({ solucao: "ok", categoryId: "c1" }).success).toBe(false);
    expect(resolverSchema.safeParse({ solucao: "Reinstalei o certificado do Domínio.", categoryId: "" }).success).toBe(false);
    const r = resolverSchema.safeParse({ solucao: "  Reinstalei o certificado do Domínio.  ", categoryId: "c1" });
    expect(r.success && r.data).toEqual({ solucao: "Reinstalei o certificado do Domínio.", categoryId: "c1" });
  });

  it("cancelar pede o motivo", () => {
    expect(cancelarSchema.safeParse({ motivo: "x" }).success).toBe(false);
    expect(cancelarSchema.safeParse({ motivo: "Aberto em duplicidade" }).success).toBe(true);
  });

  it("“A classificar” não encerra", () => {
    expect(categoriaEncerra("A classificar")).toBe(false);
    expect(categoriaEncerra(null)).toBe(false);
    expect(categoriaEncerra("Acesso ao Domínio")).toBe(true);
  });

  it("a categoria de abertura: a gravada vence; sem ela, a atual, se não for “A classificar”", () => {
    expect(aberturaParaGravar("c0", { id: "c1", nome: "Rede" })).toBe("c0");
    expect(aberturaParaGravar(null, { id: "c1", nome: "Rede" })).toBe("c1");
    expect(aberturaParaGravar(null, { id: "c9", nome: "A classificar" })).toBeNull();
  });

  it("a triagem grava a abertura só uma vez, e nunca “A classificar”", () => {
    expect(aberturaDaTriagem(null, { id: "c1", nome: "Rede" })).toBe("c1");
    expect(aberturaDaTriagem("c0", { id: "c1", nome: "Rede" })).toBe("c0");
    expect(aberturaDaTriagem(null, { id: "c9", nome: "A classificar" })).toBeNull();
  });
});
