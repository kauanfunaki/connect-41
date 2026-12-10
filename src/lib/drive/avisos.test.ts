import { beforeEach, describe, expect, it, vi } from "vitest";

// O aviso de arquivo enviado pelo cliente vai para todos os responsáveis dos
// setores contratados e o da empresa (09/12/2026, MEL-1283, escolha 1.2).

const db = vi.hoisted(() => ({
  company: { findFirst: vi.fn() },
  companyServiceResponsible: { findMany: vi.fn() },
}));
const avisos = vi.hoisted(() => ({ notifyUser: vi.fn(), notifySector: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ getPrisma: () => db }));
vi.mock("@/lib/notifications", () => avisos);
vi.mock("@/lib/modules", () => ({ setorDoModulo: vi.fn(async () => "contabil") }));
vi.mock("@/lib/financeiro/pendencias/avisos", () => ({ usuariosDoPortalDaEmpresa: vi.fn() }));
vi.mock("@/lib/email/sendMail", () => ({ sendArquivosCompartilhadosEmail: vi.fn() }));
vi.mock("@/lib/portal/avisos", () => ({ avisarClientePorPush: vi.fn() }));

const { avisarEquipeDoEnvio } = await import("./avisos");

beforeEach(() => {
  vi.clearAllMocks();
  db.company.findFirst.mockResolvedValue({ name: "Padaria Exemplo", displayName: null, responsibleUserId: "u9" });
});

const ENVIO = { tenantId: "t1", companyId: "c1", quantidade: 2, quem: "Cliente" };

describe("avisarEquipeDoEnvio", () => {
  it("avisa cada responsável de cada setor e o responsável da empresa, uma vez cada", async () => {
    db.companyServiceResponsible.findMany.mockResolvedValue([
      { userId: "u1", service: { companyId: "c1", sectorCode: "fiscal" } },
      { userId: "u2", service: { companyId: "c1", sectorCode: "fiscal" } },
      { userId: "u1", service: { companyId: "c1", sectorCode: "contabil" } },
    ]);
    await avisarEquipeDoEnvio(ENVIO);
    const quem = avisos.notifyUser.mock.calls.map((c) => c[0]).sort();
    expect(quem).toEqual(["u1", "u2", "u9"]);
    expect(avisos.notifySector).not.toHaveBeenCalled();
  });

  it("sem ninguém, avisa o setor que opera os Arquivos", async () => {
    db.company.findFirst.mockResolvedValue({ name: "Padaria Exemplo", displayName: null, responsibleUserId: null });
    db.companyServiceResponsible.findMany.mockResolvedValue([]);
    await avisarEquipeDoEnvio(ENVIO);
    expect(avisos.notifyUser).not.toHaveBeenCalled();
    expect(avisos.notifySector).toHaveBeenCalledWith("contabil", expect.objectContaining({ type: "ARQUIVO_DO_CLIENTE" }));
  });
});
