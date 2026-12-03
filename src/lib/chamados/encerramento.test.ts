import { describe, expect, it } from "vitest";
import { aberturaDaTriagem, aberturaParaGravar, cancelarSchema, categoriaEncerra, resolverSchema } from "./encerramento";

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
