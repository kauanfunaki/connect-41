import { beforeEach, describe, expect, it, vi } from "vitest";

// O "Compartilhar" com setores (16/12/2026, MEL-1394): o que a ação grava, e
// quem ela recusa. A régua pura está em src/lib/drive/regras.test.ts.

type Pasta = { id: string; name: string; parentId: null; companyId: string | null; setores: string[]; systemKey: string | null; sharedWithPortal: boolean; deletedAt: null };

const m = vi.hoisted(() => ({
  ctx: { tenantId: "t", userId: "u", role: "ADMIN", sectors: [] as string[], subscriptionReadOnly: false },
  pasta: null as unknown,
  gravarSetoresDaPasta: vi.fn(),
  update: vi.fn(),
  logAudit: vi.fn(),
  avisar: vi.fn(),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/prisma", () => {
  const tx = { driveFolder: { update: m.update } };
  return { getPrisma: () => ({ ...tx, $transaction: (f: (t: unknown) => unknown) => f(tx) }) };
});
vi.mock("@/lib/auth/context", async () => ({ ...(await import("@/lib/auth/papeis")), getAuthContext: async () => m.ctx }));
vi.mock("@/lib/modules", () => ({ isModuleEnabled: async () => true }));
vi.mock("@/lib/audit", () => ({ logAudit: m.logAudit }));
vi.mock("@/lib/sectors", () => ({ getActiveSectors: async () => ["fiscal", "contabil", "dp"].map((code) => ({ code, label: code })) }));
vi.mock("@/lib/drive/avisos", () => ({ avisarClienteDaPasta: m.avisar }));
vi.mock("@/lib/drive/servidor", () => ({
  pastaParaAEquipe: async () => ({ pasta: m.pasta, caminho: [m.pasta], mapa: new Map() }),
  gravarSetoresDaPasta: m.gravarSetoresDaPasta,
  empresaDoDrive: async () => ({ id: "emp", nome: "Empresa Teste" }),
}));

const { compartilharPasta } = await import("./actions");

const pasta = (extra: Partial<Pasta> = {}): Pasta => ({ id: "p", name: "Pasta", parentId: null, companyId: "emp", setores: [], systemKey: null, sharedWithPortal: false, deletedAt: null, ...extra });
const acoes = () => m.logAudit.mock.calls.map((c) => c[0].action);

beforeEach(() => {
  vi.clearAllMocks();
  m.ctx = { tenantId: "t", userId: "u", role: "SECTOR_USER", sectors: ["fiscal"], subscriptionReadOnly: false };
  m.pasta = pasta();
  m.avisar.mockResolvedValue({ avisados: 1, problema: null });
});

describe("compartilharPasta", () => {
  it("compartilha com outro setor e deixa o portal como está", async () => {
    expect(await compartilharPasta("p", { noPortal: false, avisar: false, setores: ["fiscal", "contabil"] })).toMatchObject({ ok: true });
    expect(m.gravarSetoresDaPasta).toHaveBeenCalledWith(expect.anything(), "t", "p", ["fiscal", "contabil"]);
    expect(m.update).not.toHaveBeenCalled();
    expect(acoes()).toEqual(["drive.folder_sector"]);
  });

  it("setores e portal juntos: grava e registra os dois", async () => {
    expect(await compartilharPasta("p", { noPortal: true, avisar: true, setores: ["fiscal"] })).toMatchObject({ ok: true, aviso: "Cliente avisado." });
    expect(m.update).toHaveBeenCalledWith({ where: { id: "p" }, data: { sharedWithPortal: true } });
    expect(acoes()).toEqual(["drive.folder_sector", "drive.folder_share", "drive.folder_notify"]);
  });

  it("recusa antes de gravar qualquer coisa: setor errado não põe a pasta no portal", async () => {
    for (const setores of [["contabil"], ["fiscal", "nao-existe"]]) {
      expect(await compartilharPasta("p", { noPortal: true, avisar: true, setores })).toHaveProperty("error");
    }
    expect(m.gravarSetoresDaPasta).not.toHaveBeenCalled();
    expect(m.update).not.toHaveBeenCalled();
    expect(m.avisar).not.toHaveBeenCalled();
  });

  it("pasta do modelo: só o administrador troca os setores; o portal, quem mexe nela", async () => {
    m.pasta = pasta({ systemKey: "modelo:1" });
    expect(await compartilharPasta("p", { noPortal: false, avisar: false, setores: ["fiscal"] })).toEqual({ error: "Só o administrador muda os setores de uma pasta do modelo." });
    expect(await compartilharPasta("p", { noPortal: true, avisar: false })).toMatchObject({ ok: true });
    expect(m.gravarSetoresDaPasta).not.toHaveBeenCalled();
    m.ctx = { ...m.ctx, role: "ADMIN", sectors: [] };
    expect(await compartilharPasta("p", { noPortal: false, avisar: false, setores: ["dp", "contabil"] })).toMatchObject({ ok: true });
    expect(m.gravarSetoresDaPasta).toHaveBeenCalledTimes(1);
  });

  it("pasta do escritório: aceita setores e nunca vai ao portal", async () => {
    m.pasta = pasta({ companyId: null });
    expect(await compartilharPasta("p", { noPortal: true, avisar: false, setores: ["fiscal"] })).toHaveProperty("error");
    expect(await compartilharPasta("p", { noPortal: false, avisar: true, setores: ["fiscal", "dp"] })).toMatchObject({ ok: true });
    expect(m.gravarSetoresDaPasta).toHaveBeenCalledTimes(1);
    expect(m.avisar).not.toHaveBeenCalled();
  });

  it("a mesma lista, em outra ordem, não grava nem registra", async () => {
    m.pasta = pasta({ setores: ["fiscal", "dp"] });
    expect(await compartilharPasta("p", { noPortal: false, avisar: false, setores: ["dp", "fiscal"] })).toMatchObject({ ok: true });
    expect(m.gravarSetoresDaPasta).not.toHaveBeenCalled();
    expect(m.logAudit).not.toHaveBeenCalled();
  });
});
