import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { assinadorDesatualizado, ENDERECO_DO_DOWNLOAD_DO_ASSINADOR, VERSAO_DO_ASSINADOR } from "./versaoDoAssinador";

describe("versão do Assinador do Connect (FUN-1353)", () => {
  it("é a mesma do Assinador.csproj", () => {
    const csproj = readFileSync(path.join(process.cwd(), "ferramentas/assinador/Assinador/Assinador.csproj"), "utf8");
    const versao = /<Version>([^<]+)<\/Version>/.exec(csproj)?.[1]?.trim();
    expect(versao).toBe(VERSAO_DO_ASSINADOR);
  });

  it("baixa pela rota do DP", () => {
    expect(ENDERECO_DO_DOWNLOAD_DO_ASSINADOR).toBe("/api/dp/assinador");
  });

  it("avisa o Assinador mais antigo que o do deploy", () => {
    expect(assinadorDesatualizado("0.3.0", "1.3.0")).toBe(true);
    expect(assinadorDesatualizado("1.2.9", "1.3.0")).toBe(true);
    expect(assinadorDesatualizado("1.3.0", "1.3.0")).toBe(false);
    expect(assinadorDesatualizado("1.10.0", "1.3.0")).toBe(false);
    expect(assinadorDesatualizado(null, "1.3.0")).toBe(true);
  });
});
