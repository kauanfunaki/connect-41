import { describe, expect, it } from "vitest";
import { comOsSetoresQueIncorporam, ehSetorIncorporado, incorporadosPor, setorQueVale } from "./setorIncorporado";

// O DP 2 incorporado pelo DP (07/12/2026, MIG-1173, etapa 1 do DP único).

describe("setorIncorporado", () => {
  it("quem é do DP 2 é também do DP; o DP 2 continua na lista", () => {
    expect(comOsSetoresQueIncorporam(["dp2"])).toEqual(["dp2", "dp"]);
    expect(comOsSetoresQueIncorporam(["bpo", "dp2"])).toEqual(["bpo", "dp2", "dp"]);
  });

  it("nunca o contrário, e sem repetir", () => {
    expect(comOsSetoresQueIncorporam(["dp"])).toEqual(["dp"]);
    expect(comOsSetoresQueIncorporam(["dp", "dp2"])).toEqual(["dp", "dp2"]);
    expect(comOsSetoresQueIncorporam(["bpo", "bpo"])).toEqual(["bpo"]);
    expect(comOsSetoresQueIncorporam([])).toEqual([]);
  });

  it("o código aposentado vale como o que o incorporou", () => {
    expect(setorQueVale("dp2")).toBe("dp");
    expect(setorQueVale("dp")).toBe("dp");
    expect(setorQueVale("fiscal")).toBe("fiscal");
    expect(ehSetorIncorporado("dp2")).toBe(true);
    expect(ehSetorIncorporado("dp")).toBe(false);
  });

  it("chave do protótipo não é setor aposentado", () => {
    expect(ehSetorIncorporado("constructor")).toBe(false);
    expect(setorQueVale("constructor")).toBe("constructor");
    expect(comOsSetoresQueIncorporam(["toString"])).toEqual(["toString"]);
  });

  it("o DP incorporou o DP 2", () => {
    expect(incorporadosPor("dp")).toEqual(["dp2"]);
    expect(incorporadosPor("bpo")).toEqual([]);
  });
});
