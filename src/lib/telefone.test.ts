import { describe, it, expect } from "vitest";
import { normalizePhoneBR } from "./telefone";

describe("normalizePhoneBR", () => {
  it("prefixa +55 em número de 11 dígitos (celular com DDD)", () => {
    expect(normalizePhoneBR("47999998888")).toBe("+5547999998888");
  });
  it("prefixa +55 em número de 10 dígitos (fixo com DDD)", () => {
    expect(normalizePhoneBR("4733334444")).toBe("+554733334444");
  });
  it("mantém número que já vem com DDI 55", () => {
    expect(normalizePhoneBR("5547999998888")).toBe("+5547999998888");
  });
  it("remove máscara antes de normalizar", () => {
    expect(normalizePhoneBR("(47) 99999-8888")).toBe("+5547999998888");
  });
  it("retorna null para número que não bate com nenhum formato BR conhecido", () => {
    expect(normalizePhoneBR("12345")).toBeNull();
    expect(normalizePhoneBR(null)).toBeNull();
  });
});
