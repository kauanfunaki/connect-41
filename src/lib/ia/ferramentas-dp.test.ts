import { describe, it, expect } from "vitest";
import { exigirModuloDoDp, podeVerSensivel, recorteDeColaborador, FERRAMENTAS_DE_DP, MODULOS_DO_DP } from "./ferramentas-dp";

const ctx = (escopo: Record<string, string>) => ({ tenantId: "t1", userId: "u", escopo });

describe("ferramentas da IA do DP", () => {
  it("cada tela tem a sua porta", () => {
    expect(() => exigirModuloDoDp(ctx({ modulos: "dp2_colaboradores" }), "dp2_colaboradores")).not.toThrow();
    expect(() => exigirModuloDoDp(ctx({ modulos: "dp2_colaboradores" }), "dp2_esocial")).toThrow("/dp2/esocial");
    expect(() => exigirModuloDoDp(ctx({}), "dp2_colaboradores")).toThrow();
  });

  it("as portas são as telas do DP único (o antigo DP 2), não as do DP atual (MIG-1173, etapa 2)", () => {
    expect(Object.keys(MODULOS_DO_DP)).toEqual(["dp2_colaboradores", "dp2_ferias", "dp2_rescisoes", "dp2_esocial", "dp_horas_extras"]);
    expect(Object.values(MODULOS_DO_DP)).not.toContain("/admissoes");
    expect(Object.values(MODULOS_DO_DP)).not.toContain("/afastamentos");
  });

  it("campo sensível só com o grupo liberado por quem abriu o chat", () => {
    expect(podeVerSensivel(ctx({ sensiveis: "SALARIO" }), "SALARIO")).toBe(true);
    expect(podeVerSensivel(ctx({ sensiveis: "SALARIO" }), "DADOS_MEDICOS")).toBe(false);
    expect(podeVerSensivel(ctx({}), "SALARIO")).toBe(false);
  });

  it("colaborador é sempre do tenant e do tipo colaborador", () => {
    expect(recorteDeColaborador(ctx({}), null)).toEqual({ tenantId: "t1", type: "COLABORADOR" });
    expect(recorteDeColaborador(ctx({}), "e1")).toEqual({ tenantId: "t1", type: "COLABORADOR", currentCompanyId: "e1" });
  });

  it("nenhuma ferramenta aceita tenantId, e todas são só leitura", () => {
    for (const reg of Object.values(FERRAMENTAS_DE_DP)) {
      const props = (reg.def.parametros as { properties?: Record<string, unknown> }).properties ?? {};
      expect(Object.keys(props)).not.toContain("tenantId");
      expect(reg.def.natureza).toBe("leitura");
    }
  });
});
