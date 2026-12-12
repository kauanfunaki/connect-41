import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContext } from "@/lib/auth/context";

// A chave de teste da cifra: só deste teste, sem valor real.
process.env.SECRETS_ENCRYPTION_KEY = "chave-de-teste-da-nota-sigilosa-0123456789abcdef";

const m = vi.hoisted(() => ({ findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn(), logAudit: vi.fn(), linha: null as Record<string, unknown> | null }));

vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({ driveFile: { findFirst: m.findFirst, findMany: m.findMany, update: m.update } }),
}));
vi.mock("@/lib/audit", () => ({ logAudit: m.logAudit }));

const { abrirNotaSigilosa, arquivosComNotaSigilosa, dadosDaNotaSigilosa, gravarNotaSigilosa } = await import("./notaSigilosaServidor");
const { decryptSecret } = await import("@/lib/crypto");

const ctx = (role: AuthContext["role"], sectors: string[]): AuthContext => ({
  userId: "u1",
  tenantId: "t1",
  homeTenantId: "t1",
  role,
  sectors,
  subscriptionReadOnly: false,
  canSelfRegularizeSubscription: false,
  activeSector: null,
});

const CONTROLADORIA = ctx("SECTOR_USER", ["controladoria"]);
const arquivo = { id: "arq1", name: "extrato.pdf" };
// Valor inventado, só para o teste.
const NOTA = "extrato senha k7q2z.pdf";

beforeEach(() => {
  m.findFirst.mockReset().mockImplementation(async () => m.linha);
  m.findMany.mockReset().mockResolvedValue([{ id: "arq1" }]);
  m.update.mockReset().mockResolvedValue({ id: "arq1" });
  m.logAudit.mockReset();
  m.linha = null;
});

describe("gravarNotaSigilosa", () => {
  it("grava cifrado, nunca o texto, e a Auditoria leva só o nome do arquivo", async () => {
    expect(await gravarNotaSigilosa(CONTROLADORIA, arquivo, `  ${NOTA}  `)).toEqual({ ok: true, apagada: false });
    const { data, select, where } = m.update.mock.calls[0][0];
    expect(where).toEqual({ id: "arq1", tenantId: "t1" });
    expect(select).toEqual({ id: true });
    expect(data.sigilosaCifrada).not.toContain("k7q2z");
    expect(decryptSecret(data.sigilosaCifrada)).toBe(NOTA);
    expect(data.sigilosaEm).toBeInstanceOf(Date);
    expect(m.logAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "drive.nota_sigilosa_gravada", entityId: "arq1", metadata: { nome: "extrato.pdf" } }));
    expect(JSON.stringify(m.logAudit.mock.calls)).not.toContain("k7q2z");
  });

  it("texto vazio apaga a nota", async () => {
    expect(await gravarNotaSigilosa(CONTROLADORIA, arquivo, "   ")).toEqual({ ok: true, apagada: true });
    expect(m.update.mock.calls[0][0].data).toEqual({ sigilosaCifrada: null, sigilosaEm: null });
    expect(m.logAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "drive.nota_sigilosa_apagada" }));
  });

  it("outros setores, o administrador fora da Controladoria e a Diretoria não gravam — nem chegam ao banco", async () => {
    for (const quem of [ctx("SECTOR_USER", ["fiscal"]), ctx("SECTOR_ADMIN", ["fiscal", "dp"]), ctx("ADMIN", []), ctx("READONLY", ["controladoria"])]) {
      const r = await gravarNotaSigilosa(quem, arquivo, NOTA);
      expect(r.ok).toBe(false);
    }
    expect(m.update).not.toHaveBeenCalled();
    expect(m.logAudit).not.toHaveBeenCalled();
  });

  it("recusa nota acima do teto", async () => {
    expect((await gravarNotaSigilosa(CONTROLADORIA, arquivo, "x".repeat(501))).ok).toBe(false);
    expect(m.update).not.toHaveBeenCalled();
  });
});

describe("abrirNotaSigilosa", () => {
  it("abre para a Controladoria e registra quem abriu, sem o conteúdo", async () => {
    const gravadaEm = new Date("2026-12-11T12:00:00Z");
    m.linha = { ...dadosDaNotaSigilosa(NOTA), sigilosaEm: gravadaEm };
    const r = await abrirNotaSigilosa(CONTROLADORIA, arquivo);
    expect(r).toEqual({ ok: true, nota: { texto: NOTA, gravadaEm: gravadaEm.toISOString() } });
    expect(m.findFirst.mock.calls[0][0]).toEqual({ where: { id: "arq1", tenantId: "t1" }, select: { sigilosaCifrada: true, sigilosaEm: true } });
    expect(m.logAudit).toHaveBeenCalledTimes(1);
    expect(m.logAudit).toHaveBeenCalledWith(expect.objectContaining({ userId: "u1", action: "drive.nota_sigilosa_aberta", entityType: "DriveFile", entityId: "arq1" }));
    expect(JSON.stringify(m.logAudit.mock.calls)).not.toContain("k7q2z");
  });

  it("sem nota, nada a abrir e nada na Auditoria", async () => {
    expect(await abrirNotaSigilosa(CONTROLADORIA, arquivo)).toEqual({ ok: true, nota: null });
    expect(m.logAudit).not.toHaveBeenCalled();
  });

  it("quem não é da Controladoria não abre (um ou dois setores, ou administrador) e o banco nem é lido", async () => {
    m.linha = dadosDaNotaSigilosa(NOTA);
    for (const quem of [ctx("SECTOR_USER", ["fiscal"]), ctx("SECTOR_USER", ["fiscal", "dp"]), ctx("SUPER_ADMIN", [])]) {
      expect((await abrirNotaSigilosa(quem, arquivo)).ok).toBe(false);
    }
    expect(m.findFirst).not.toHaveBeenCalled();
    expect(m.logAudit).not.toHaveBeenCalled();
  });

  it("nota que não abre com a chave: erro sem o valor no log", async () => {
    m.linha = { sigilosaCifrada: "k2:ffffffff:00:00:00", sigilosaEm: null };
    const erro = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await abrirNotaSigilosa(CONTROLADORIA, arquivo);
    expect(r.ok).toBe(false);
    expect(JSON.stringify(erro.mock.calls)).not.toContain("ffffffff:00");
    expect(m.logAudit).not.toHaveBeenCalled();
    erro.mockRestore();
  });
});

describe("arquivosComNotaSigilosa", () => {
  it("só para a Controladoria, e só o id", async () => {
    expect(await arquivosComNotaSigilosa(CONTROLADORIA, ["arq1", "arq2"])).toEqual(new Set(["arq1"]));
    expect(m.findMany.mock.calls[0][0].select).toEqual({ id: true });
    m.findMany.mockClear();
    expect(await arquivosComNotaSigilosa(ctx("ADMIN", ["fiscal"]), ["arq1"])).toEqual(new Set());
    expect(m.findMany).not.toHaveBeenCalled();
  });
});
