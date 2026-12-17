import { beforeEach, describe, expect, it, vi } from "vitest";

// BUG-1401: o candidato inativado não tinha como voltar por tela nenhuma.

const m = vi.hoisted(() => ({ updateMany: vi.fn(), pode: true }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("next/navigation", () => ({ redirect: () => {} }));
vi.mock("@/lib/auth/context", () => ({ getAuthContext: async () => ({ userId: "u1", tenantId: "t1" }) }));
vi.mock("@/lib/auth/modulo", () => ({ podeNoModulo: async () => m.pode }));
vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({ person: { updateMany: m.updateMany } }) }));

const { reativarCandidatosEmMassa } = await import("./actions");

beforeEach(() => {
  m.updateMany.mockReset();
  m.pode = true;
});

describe("reativar candidatos", () => {
  it("volta os escolhidos, só candidatos e só do escritório", async () => {
    await reativarCandidatosEmMassa(["a", "b"]);
    expect(m.updateMany).toHaveBeenCalledWith({ where: { id: { in: ["a", "b"] }, tenantId: "t1", type: "CANDIDATO" }, data: { active: true } });
  });

  it("sem permissão de gerir o Recrutamento, nada muda", async () => {
    m.pode = false;
    await reativarCandidatosEmMassa(["a"]);
    expect(m.updateMany).not.toHaveBeenCalled();
  });
});
