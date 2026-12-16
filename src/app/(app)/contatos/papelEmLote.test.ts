import { beforeEach, describe, expect, it, vi } from "vitest";

// "Recebe guias" em lote para quem é de várias empresas (16/12/2026, FUN-1388).
type Vinculo = { id: string; contactId: string; companyId: string; roles: string; contact: { id: string; name: string; email: string | null; active: boolean } };
let vinculos: Vinculo[];
const prisma = {
  contactCompany: {
    findMany: vi.fn(async ({ where }: { where: { contactId?: { in: string[] }; companyId?: string | { in: string[] } } }) =>
      vinculos.filter(
        (v) =>
          (!where.contactId || where.contactId.in.includes(v.contactId)) &&
          (where.companyId === undefined || (typeof where.companyId === "string" ? v.companyId === where.companyId : where.companyId.in.includes(v.companyId)))
      )
    ),
    update: vi.fn(async ({ where, data }: { where: { id: string }; data: { roles: string } }) => {
      vinculos.find((v) => v.id === where.id)!.roles = data.roles;
    }),
  },
  $transaction: vi.fn(async (l: Promise<unknown>[]) => Promise.all(l)),
};
vi.mock("@/lib/prisma", () => ({ getPrisma: () => prisma }));
vi.mock("@/lib/audit", () => ({ logAudit: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/context", async (original) => ({ ...(await original<object>()), getAuthContext: async () => ({ tenantId: "t1", userId: "u1", role: "ADMIN", subscriptionReadOnly: false }) }));
const { marcarPapelEmLote } = await import("./actions");

const contato = (id: string, email: string | null, active = true) => ({ id, name: id, email, active });
const papeis = () => Object.fromEntries(vinculos.filter((v) => v.contactId === "bpo").map((v) => [v.companyId, v.roles]));

beforeEach(() => {
  const bpo = contato("bpo", "exemplo@41bpo.com.br");
  vinculos = [
    { id: "1", contactId: "bpo", companyId: "com-cliente", roles: "", contact: bpo },
    { id: "2", contactId: "bpo", companyId: "sem-cliente", roles: "financeiro", contact: bpo },
    { id: "3", contactId: "bpo", companyId: "cliente-sem-email", roles: "", contact: bpo },
    { id: "4", contactId: "ana", companyId: "com-cliente", roles: "recebe_guias", contact: contato("ana", "ana@cliente.test") },
    { id: "5", contactId: "beto", companyId: "cliente-sem-email", roles: "recebe_guias", contact: contato("beto", null) },
  ];
});

describe("marcar “Recebe guias” em lote", () => {
  it("só onde falta: pula a empresa em que a guia já tem para quem ir", async () => {
    expect(await marcarPapelEmLote(["bpo"], "recebe_guias", true, null, true)).toEqual({ mudados: 1 });
    expect(papeis()).toEqual({ "com-cliente": "", "sem-cliente": "financeiro,recebe_guias", "cliente-sem-email": "recebe_guias" });
  });

  it("sem a caixa, vale em todas as empresas do contato", async () => {
    await marcarPapelEmLote(["bpo"], "recebe_guias", true, null);
    expect(Object.values(papeis()).every((r) => r.includes("recebe_guias"))).toBe(true);
  });

  it("com o filtro de empresa, só nela", async () => {
    await marcarPapelEmLote(["bpo"], "recebe_guias", true, "com-cliente");
    expect(papeis()).toEqual({ "com-cliente": "recebe_guias", "sem-cliente": "financeiro", "cliente-sem-email": "" });
  });
});
