import { describe, expect, it } from "vitest";
import { decidirAssinatura } from "./donoDaAssinatura";

// BUG-1102 (05/12/2026): quem só sabe o endpoint não leva a assinatura de push
// de outra conta; o mesmo navegador (mesma chave `auth`) que troca de conta leva.

const CHAVE_DO_NAVEGADOR = "chave-de-teste-do-navegador";
const OUTRA_CHAVE = "chave-de-teste-de-outro-lugar";

describe("decidirAssinatura", () => {
  it("endpoint novo: cria", () => {
    expect(decidirAssinatura(null, { dono: "t1:u1", auth: CHAVE_DO_NAVEGADOR })).toBe("criar");
  });

  it("a mesma conta refaz a assinatura: atualiza, mesmo com chave nova", () => {
    expect(decidirAssinatura({ dono: "t1:u1", auth: CHAVE_DO_NAVEGADOR }, { dono: "t1:u1", auth: OUTRA_CHAVE })).toBe("atualizar");
  });

  it("o mesmo navegador troca de conta (mesma chave): a conta nova leva", () => {
    expect(decidirAssinatura({ dono: "t1:u1", auth: CHAVE_DO_NAVEGADOR }, { dono: "t2:u9", auth: CHAVE_DO_NAVEGADOR })).toBe("atualizar");
  });

  it("outra conta, de qualquer escritório, só com o endpoint: recusa", () => {
    expect(decidirAssinatura({ dono: "t1:u1", auth: CHAVE_DO_NAVEGADOR }, { dono: "t2:u9", auth: OUTRA_CHAVE })).toBe("recusar");
    expect(decidirAssinatura({ dono: "t1:u1", auth: CHAVE_DO_NAVEGADOR }, { dono: "t1:u2", auth: "" })).toBe("recusar");
  });
});
