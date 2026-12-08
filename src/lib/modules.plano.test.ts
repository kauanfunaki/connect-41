import { describe, expect, it, vi } from "vitest";

// O plano é o teto dos módulos, menos a leitura pela API (07/12/2026, FUN-1161,
// decisão C do FUN-1151): ela vem em todo plano, e a escrita só no que a lista.

const m = vi.hoisted(() => ({ linhas: [] as { moduleCode: string; enabled: boolean; sectorCode: string | null }[], plano: null as string[] | null }));
vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({
    tenantModule: { findMany: async () => m.linhas },
    subscription: { findUnique: async () => (m.plano ? { plan: { allowedModuleCodes: m.plano } } : null) },
    tenantModuleSector: { findMany: async () => [] },
  }),
}));

import { getSectorsWithEnabledModules, getTenantModuleStates } from "./modules";

const ligado = async (tenant: string, code: string) => (await getTenantModuleStates(tenant)).find((s) => s.code === code)?.enabled;

describe("plano e módulos da API", () => {
  it("o plano que lista os módulos não tira a leitura da API, e não dá a escrita", async () => {
    m.plano = ["helpdesk"];
    m.linhas = [{ moduleCode: "api_escrita", enabled: true, sectorCode: null }];
    expect(await ligado("esc-plano", "api_leitura")).toBe(true);
    expect(await ligado("esc-plano", "api_escrita")).toBe(false);
    expect(await ligado("esc-plano", "arquivos")).toBe(false);
  });

  it("o escritório ainda desliga a leitura em Setores e módulos", async () => {
    m.plano = null;
    m.linhas = [{ moduleCode: "api_leitura", enabled: false, sectorCode: null }];
    expect(await ligado("esc-desligou", "api_leitura")).toBe(false);
  });

  it("a API ligada sozinha não põe o Tech na troca de setor", async () => {
    m.plano = ["api_leitura"];
    m.linhas = [];
    expect((await getSectorsWithEnabledModules("esc-so-api")).has("tech")).toBe(false);
  });
});
