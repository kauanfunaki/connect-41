import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UserRole } from "@/generated/prisma/enums";

// As ações da tela de backup (09/12/2026, FUN-1296): só o Super Admin, um
// pedido aberto por tipo, o backup manual lido de novo no servidor, o passo à
// mão e a chave do serviço — cada uma na Auditoria.

const m = vi.hoisted(() => ({
  db: {
    user: { findUnique: vi.fn() },
    backupPedido: { create: vi.fn(), updateMany: vi.fn(), findUnique: vi.fn() },
    backupManual: { create: vi.fn() },
    backupPassoFeito: { create: vi.fn() },
    backupChaveDoServico: { findUnique: vi.fn(), create: vi.fn(), updateMany: vi.fn() },
  },
  ctx: { tenantId: "t-visitado", homeTenantId: "t-41", userId: "kauan", role: "SUPER_ADMIN" as UserRole },
  logAudit: vi.fn(),
  revalidatePath: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({ getPrisma: () => m.db }));
vi.mock("@/lib/auth/context", () => ({ getAuthContext: async () => m.ctx }));
vi.mock("@/lib/audit", () => ({ logAudit: m.logAudit }));
vi.mock("next/cache", () => ({ revalidatePath: m.revalidatePath }));

const acoes = await import("./actions");

const unico = () => Object.assign(new Error("dup"), { code: "P2002" });
const SHA = "a04e77c2".repeat(8);
const JSON_DO_SCRIPT = JSON.stringify({ arquivo: "connect41_2026-12-09_0852.sql.gz", sha256: SHA, tamanho_bytes: 1000, feito_em: "2026-12-09T08:52:10", resultado: "BACKUP OK" });

beforeEach(() => {
  vi.clearAllMocks();
  m.ctx = { tenantId: "t-visitado", homeTenantId: "t-41", userId: "kauan", role: "SUPER_ADMIN" };
  m.db.user.findUnique.mockResolvedValue({ name: "Kauan" });
  m.db.backupPedido.create.mockResolvedValue({ id: "p1" });
  m.db.backupPedido.updateMany.mockResolvedValue({ count: 1 });
  m.db.backupManual.create.mockResolvedValue({ id: "m1" });
  m.db.backupPassoFeito.create.mockResolvedValue({ id: "f1" });
  m.db.backupChaveDoServico.findUnique.mockResolvedValue(null);
  m.db.backupChaveDoServico.create.mockResolvedValue({});
  m.db.backupChaveDoServico.updateMany.mockResolvedValue({ count: 1 });
});

describe("só o Super Admin", () => {
  it.each(["ADMIN", "SECTOR_ADMIN", "SECTOR_USER", "READONLY"] as UserRole[])("%s: toda ação recusa e nada grava", async (role) => {
    m.ctx.role = role;
    const recusa = { ok: false, erro: "Só o Super Admin mexe no backup." };
    expect(await acoes.pedirAoServicoDeBackup("backup", "")).toEqual(recusa);
    expect(await acoes.cancelarPedidoDeBackup("0b6f3c1e-8d2a-4c6b-9f1e-2a3b4c5d6e7f")).toEqual(recusa);
    expect(await acoes.registrarBackupManual(JSON_DO_SCRIPT, "Drive da empresa", null)).toEqual(recusa);
    expect(await acoes.marcarPassoDoBackupFeito("snapshot_vps")).toEqual(recusa);
    expect(await acoes.gerarChaveDoServicoDeBackup(0)).toEqual(recusa);
    expect(await acoes.revogarChaveDoServicoDeBackup(1)).toEqual(recusa);
    for (const tabela of Object.values(m.db)) for (const fn of Object.values(tabela)) expect(fn).not.toHaveBeenCalled();
    expect(m.logAudit).not.toHaveBeenCalled();
  });
});

describe("pedidos ao serviço", () => {
  it("grava o pedido aberto e audita no escritório de origem", async () => {
    expect(await acoes.pedirAoServicoDeBackup("teste", "  antes do migrate deploy  ")).toEqual({ ok: true });
    expect(m.db.backupPedido.create).toHaveBeenCalledWith({
      data: { tipo: "teste", situacao: "PENDENTE", chaveAberta: "teste", motivo: "antes do migrate deploy", pedidoPorId: "kauan", pedidoPorNome: "Kauan" },
      select: { id: true },
    });
    expect(m.logAudit).toHaveBeenCalledWith(expect.objectContaining({ tenantId: "t-41", action: "backup.pedido_criado", entityId: "p1" }));
  });

  it("dois pedidos iguais abertos: o segundo é recusado pelo índice único", async () => {
    m.db.backupPedido.create.mockRejectedValue(unico());
    expect(await acoes.pedirAoServicoDeBackup("backup", "")).toEqual({ ok: false, erro: "Já há uma cópia pedida esperando o serviço." });
    expect(m.logAudit).not.toHaveBeenCalled();
  });

  it("tipo desconhecido não grava", async () => {
    expect(await acoes.pedirAoServicoDeBackup("restaurar", "")).toEqual({ ok: false, erro: "Pedido desconhecido." });
    expect(m.db.backupPedido.create).not.toHaveBeenCalled();
  });

  it("cancelar: só o que o serviço ainda não pegou", async () => {
    const id = "0b6f3c1e-8d2a-4c6b-9f1e-2a3b4c5d6e7f";
    m.db.backupPedido.findUnique.mockResolvedValue({ situacao: "EM_ANDAMENTO", tipo: "backup" });
    m.db.backupPedido.updateMany.mockResolvedValue({ count: 0 });
    expect(await acoes.cancelarPedidoDeBackup(id)).toEqual({ ok: false, erro: "O serviço já pegou este pedido: não dá mais para cancelar." });
    m.db.backupPedido.updateMany.mockResolvedValue({ count: 1 });
    expect(await acoes.cancelarPedidoDeBackup(id)).toEqual({ ok: true });
    expect(m.logAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "backup.pedido_cancelado", entityId: id }));
  });
});

describe("backup manual", () => {
  it("grava só os metadados lidos de novo no servidor", async () => {
    expect(await acoes.registrarBackupManual(JSON_DO_SCRIPT, " Drive da empresa, pasta de backups ", null)).toEqual({ ok: true });
    expect(m.db.backupManual.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ arquivo: "connect41_2026-12-09_0852.sql.gz", sha256: SHA, tamanho: BigInt(1000), resultado: "ok", ondeGuardou: "Drive da empresa, pasta de backups", registradoPorId: "kauan" }),
      select: { id: true },
    });
    expect(m.logAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "backup.manual_registrado", metadata: expect.objectContaining({ arquivo: "connect41_2026-12-09_0852.sql.gz" }) }));
  });

  it(".json sem resultado (de antes): pede a escolha, e só uma das três", async () => {
    const antigo = JSON.stringify({ arquivo: "a.sql.gz", sha256: SHA, feito_em: "2026-12-05T22:31:00" });
    expect((await acoes.registrarBackupManual(antigo, "Notebook", null)).ok).toBe(false);
    expect((await acoes.registrarBackupManual(antigo, "Notebook", "incompleto")).ok).toBe(false);
    expect(await acoes.registrarBackupManual(antigo, "Notebook", "sem_restauracao")).toEqual({ ok: true });
    expect(m.db.backupManual.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ resultado: "sem_restauracao" }) }));
  });

  it("sem onde guardou, .json inválido ou o mesmo arquivo duas vezes: recusa", async () => {
    expect((await acoes.registrarBackupManual(JSON_DO_SCRIPT, "  ", null)).ok).toBe(false);
    expect((await acoes.registrarBackupManual("{}", "Drive", null)).ok).toBe(false);
    m.db.backupManual.create.mockRejectedValue(unico());
    expect(await acoes.registrarBackupManual(JSON_DO_SCRIPT, "Drive", null)).toEqual({ ok: false, erro: "Este backup já está registrado (o mesmo SHA-256)." });
  });
});

describe("passos à mão", () => {
  it("marca o passo conhecido e recusa o inventado", async () => {
    expect(await acoes.marcarPassoDoBackupFeito("teste_dia_ruim")).toEqual({ ok: true });
    expect(m.db.backupPassoFeito.create).toHaveBeenCalledWith({ data: { passo: "teste_dia_ruim", feitoPorId: "kauan", feitoPorNome: "Kauan" }, select: { id: true } });
    expect(m.logAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "backup.passo_feito" }));
    expect(await acoes.marcarPassoDoBackupFeito("apagar_tudo")).toEqual({ ok: false, erro: "Passo desconhecido." });
  });
});

describe("a chave do serviço", () => {
  it("a primeira chave: volta uma vez, só o resumo é gravado, a Auditoria leva a pista", async () => {
    const r = await acoes.gerarChaveDoServicoDeBackup(0);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.chave.startsWith("bkp_")).toBe(true);
    const gravado = m.db.backupChaveDoServico.create.mock.calls[0]![0].data;
    expect(gravado.tokenHash).toHaveLength(64);
    expect(gravado.tokenHash).not.toBe(r.chave);
    expect(JSON.stringify(gravado)).not.toContain(r.chave);
    expect(gravado.tenantDaAuditoria).toBe("t-41");
    const auditado = m.logAudit.mock.calls[0]![0];
    expect(auditado.action).toBe("backup.chave_criada");
    expect(JSON.stringify(auditado)).not.toContain(r.chave);
  });

  it("trocar com a versão velha (outra aba): recusa", async () => {
    m.db.backupChaveDoServico.findUnique.mockResolvedValue({ version: 3 });
    m.db.backupChaveDoServico.updateMany.mockResolvedValue({ count: 0 });
    expect(await acoes.gerarChaveDoServicoDeBackup(2)).toEqual({ ok: false, erro: "A chave mudou em outra aba. Atualize a tela." });
    m.db.backupChaveDoServico.updateMany.mockResolvedValue({ count: 1 });
    expect((await acoes.gerarChaveDoServicoDeBackup(3)).ok).toBe(true);
    expect(m.logAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "backup.chave_trocada" }));
  });

  it("revogar apaga o resumo", async () => {
    expect(await acoes.revogarChaveDoServicoDeBackup(2)).toEqual({ ok: true });
    expect(m.db.backupChaveDoServico.updateMany).toHaveBeenCalledWith({
      where: { id: "servico", version: 2, tokenHash: { not: null } },
      data: expect.objectContaining({ tokenHash: null, pista: null }),
    });
    expect(m.logAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "backup.chave_revogada" }));
  });
});
