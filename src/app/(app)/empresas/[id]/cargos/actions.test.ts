import { beforeEach, describe, expect, it, vi } from "vitest";

// BUG-1363: a faixa salarial do cargo só é gravada por quem tem a permissão de
// ver salário. Sem ela, os campos ficam fora do update — não viram nulo.
const estado = vi.hoisted(() => ({ podeSalario: false, gravado: null as Record<string, unknown> | null }));

vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/context", () => ({
  getAuthContext: async () => ({ tenantId: "t1", userId: "u1", role: "GESTOR" }),
  canWrite: () => true,
  podeExcluir: () => false,
}));
vi.mock("@/lib/auth/scope", () => ({ scopedCompanyWhere: async () => ({ tenantId: "t1" }) }));
vi.mock("@/lib/auth/sensitiveFields", () => ({ canViewSensitiveField: async () => estado.podeSalario }));
vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({
    company: { findFirst: async () => ({ id: "c1" }) },
    cargo: {
      findFirst: async () => ({ id: "cargo1" }),
      create: async ({ data }: { data: Record<string, unknown> }) => void (estado.gravado = data),
      update: async ({ data }: { data: Record<string, unknown> }) => void (estado.gravado = data),
    },
  }),
}));

import { atualizarCargo, criarCargo } from "./actions";

const FAIXA = ["salaryRangeMin", "salaryRangeMid", "salaryRangeMax"];

function formulario(): FormData {
  const f = new FormData();
  f.set("id", "cargo1");
  f.set("companyId", "c1");
  f.set("name", "Analista");
  f.set("description", "Nova descrição");
  for (const campo of FAIXA) f.set(campo, "1000");
  return f;
}

beforeEach(() => {
  estado.podeSalario = false;
  estado.gravado = null;
});

describe.each([
  ["criarCargo", criarCargo],
  ["atualizarCargo", atualizarCargo],
])("%s e a permissão de ver salário", (_nome, acao) => {
  it("sem a permissão, grava o cargo e deixa a faixa de fora", async () => {
    expect((await acao(null, formulario()))?.error).toBeUndefined();
    expect(estado.gravado).toMatchObject({ name: "Analista", description: "Nova descrição" });
    for (const campo of FAIXA) expect(estado.gravado).not.toHaveProperty(campo);
  });

  it("com a permissão, grava a faixa", async () => {
    estado.podeSalario = true;
    await acao(null, formulario());
    expect(estado.gravado).toMatchObject({ salaryRangeMin: "1000", salaryRangeMid: "1000", salaryRangeMax: "1000" });
  });
});
