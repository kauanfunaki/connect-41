import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";

// As rotas do serviço de backup com o banco simulado (09/12/2026, FUN-1296):
// a chave errada, o relatório inválido e grande demais, o relatório repetido,
// o aviso no sino e a busca de pedidos.

const m = vi.hoisted(() => ({
  db: {
    backupChaveDoServico: { findUnique: vi.fn(), updateMany: vi.fn() },
    backupRodada: { create: vi.fn() },
    backupCopia: { deleteMany: vi.fn(), createMany: vi.fn() },
    backupPedido: { updateMany: vi.fn(), findFirst: vi.fn() },
    user: { findMany: vi.fn() },
    $transaction: vi.fn(),
  },
  logAudit: vi.fn(),
  notifyUser: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({ getPrisma: () => m.db }));
vi.mock("@/lib/audit", () => ({ logAudit: m.logAudit }));
vi.mock("@/lib/notifications", () => ({ notifyUser: m.notifyUser }));

const { POST: relatorio } = await import("@/app/api/plataforma/backup/relatorio/route");
const { POST: pedidos } = await import("@/app/api/plataforma/backup/pedidos/route");

// Montada na hora: chave literal em teste barra o PR no GitGuardian.
const senha = `bkp_${"cd".repeat(32)}`;
const hash = createHash("sha256").update(senha).digest("hex");
const ID_DO_PEDIDO = "0b6f3c1e-8d2a-4c6b-9f1e-2a3b4c5d6e7f";

function chamar(rota: typeof relatorio, corpo: unknown, chave = senha) {
  return rota(
    new Request("http://localhost/api/plataforma/backup/relatorio", {
      method: "POST",
      headers: { authorization: `Bearer ${chave}`, "content-type": "application/json" },
      body: typeof corpo === "string" ? corpo : JSON.stringify(corpo),
    }),
  );
}

const RELATORIO = {
  versao: 1,
  tipo: "backup",
  rodada: "20261209T061502Z",
  inicio: 1765260902,
  fim: 1765261562,
  ok: true,
  snapshots: [{ id: "a".repeat(64), short_id: "aaaaaaaa", time: "2026-12-09T03:15:02-03:00", tags: ["mysql", "rodada:20261209T061502Z"] }],
  estatisticas: { total_size: 4_000_000_000 },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  m.db.backupChaveDoServico.findUnique.mockImplementation(async ({ where }: { where: { tokenHash: string } }) =>
    where.tokenHash === hash ? { id: "servico", tenantDaAuditoria: "t-41" } : null,
  );
  m.db.backupChaveDoServico.updateMany.mockResolvedValue({ count: 1 });
  m.db.backupRodada.create.mockResolvedValue({ id: "rodada-1" });
  m.db.$transaction.mockResolvedValue([]);
  m.db.backupPedido.updateMany.mockResolvedValue({ count: 1 });
  m.db.backupPedido.findFirst.mockResolvedValue(null);
  m.db.user.findMany.mockResolvedValue([
    { id: "u1", tenantId: "t-41" },
    { id: "u2", tenantId: "t-outro" },
  ]);
  m.notifyUser.mockResolvedValue(undefined);
});

describe("relatório: a chave", () => {
  it("chave errada: 401, nada gravado", async () => {
    const r = await chamar(relatorio, RELATORIO, `bkp_${"ef".repeat(32)}`);
    expect(r.status).toBe(401);
    expect(m.db.backupRodada.create).not.toHaveBeenCalled();
  });

  it("sem a forma da chave (outro prefixo, maiúscula): 401 sem ir ao banco", async () => {
    for (const chave of [`ops_${"cd".repeat(32)}`, senha.toUpperCase(), ""]) {
      expect((await chamar(relatorio, RELATORIO, chave)).status).toBe(401);
    }
    expect(m.db.backupChaveDoServico.findUnique).not.toHaveBeenCalled();
  });

  it("a chave certa anota o contato do serviço", async () => {
    expect((await chamar(relatorio, RELATORIO)).status).toBe(200);
    expect(m.db.backupChaveDoServico.updateMany).toHaveBeenCalledWith({ where: { id: "servico", tokenHash: hash }, data: { ultimoContatoEm: expect.any(Date) } });
  });
});

describe("relatório: o corpo", () => {
  it("JSON quebrado: 400", async () => {
    const r = await chamar(relatorio, "{ isto não");
    expect(r.status).toBe(400);
    expect(await r.json()).toMatchObject({ error: "Relatório não é JSON." });
  });

  it("forma errada: 400, com o campo, sem gravar", async () => {
    const r = await chamar(relatorio, { ...RELATORIO, tipo: "restaurar" });
    expect(r.status).toBe(400);
    expect((await r.json()).error).toContain("tipo");
    expect(m.db.backupRodada.create).not.toHaveBeenCalled();
  });

  it("acima de 512 KiB: 413", async () => {
    const r = await chamar(relatorio, { ...RELATORIO, motivo: "x".repeat(600 * 1024) });
    expect(r.status).toBe(413);
    expect(m.db.backupRodada.create).not.toHaveBeenCalled();
  });

  it("vazio: 400", async () => {
    expect((await chamar(relatorio, "")).status).toBe(400);
  });
});

describe("relatório: o que grava", () => {
  it("a rodada, as cópias e a Auditoria em nome do serviço; sem sino quando deu certo", async () => {
    const r = await chamar(relatorio, RELATORIO);
    expect(await r.json()).toEqual({ ok: true, repetido: false });
    expect(m.db.backupRodada.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ tipo: "backup", rodada: "20261209T061502Z", ok: true, tamanhoNoDestino: BigInt(4_000_000_000) }) }),
    );
    expect(m.db.backupCopia.deleteMany).toHaveBeenCalledWith({ where: { id: { notIn: ["a".repeat(64)] } } });
    expect(m.db.backupCopia.createMany).toHaveBeenCalledWith(expect.objectContaining({ skipDuplicates: true }));
    expect(m.logAudit).toHaveBeenCalledWith(expect.objectContaining({ tenantId: "t-41", rotina: "servicoDeBackup", action: "backup.relatorio_recebido", entityId: "rodada-1" }));
    expect(m.notifyUser).not.toHaveBeenCalled();
  });

  it("a cópia do bucket dos Arquivos vai nos detalhes da rodada; sem o campo (serviço antigo), os detalhes ficam sem ela", async () => {
    const arquivos = { ok: true, arquivos: 12_345, bytes: 3_400_000_000, apagadosHoje: 4, bucket: "connect41-arquivos-copia" };
    expect((await chamar(relatorio, { ...RELATORIO, arquivos })).status).toBe(200);
    const gravado = m.db.backupRodada.create.mock.calls[0]![0] as { data: { detalhes: Record<string, unknown> } };
    expect(gravado.data.detalhes.arquivos).toEqual(arquivos);

    m.db.backupRodada.create.mockClear();
    expect((await chamar(relatorio, RELATORIO)).status).toBe(200);
    const antigo = m.db.backupRodada.create.mock.calls[0]![0] as { data: { detalhes: Record<string, unknown> } };
    expect("arquivos" in antigo.data.detalhes).toBe(false);
  });

  it("relatório repetido (a mesma rodada): responde certo e não grava de novo", async () => {
    m.db.backupRodada.create.mockRejectedValue(Object.assign(new Error("dup"), { code: "P2002" }));
    const r = await chamar(relatorio, RELATORIO);
    expect(await r.json()).toEqual({ ok: true, repetido: true });
    expect(m.db.backupCopia.deleteMany).not.toHaveBeenCalled();
    expect(m.logAudit).not.toHaveBeenCalled();
  });

  it("a falha avisa no sino cada Super Admin, no escritório dele, e fecha o pedido como falhou", async () => {
    const r = await chamar(relatorio, { ...RELATORIO, ok: false, motivo: "não conectou no MySQL", snapshots: null, pedido: ID_DO_PEDIDO });
    expect(r.status).toBe(200);
    expect(m.db.user.findMany).toHaveBeenCalledWith({ where: { role: "SUPER_ADMIN", active: true, technical: false }, select: { id: true, tenantId: true } });
    expect(m.notifyUser).toHaveBeenCalledTimes(2);
    expect(m.notifyUser).toHaveBeenCalledWith("u2", expect.objectContaining({ tenantId: "t-outro", type: "BACKUP_FALHOU", message: expect.stringContaining("não conectou no MySQL") }));
    expect(m.db.backupPedido.updateMany).toHaveBeenCalledWith({
      where: { id: ID_DO_PEDIDO, situacao: { in: ["PENDENTE", "EM_ANDAMENTO"] } },
      data: expect.objectContaining({ situacao: "FALHOU", chaveAberta: null, rodadaId: "rodada-1" }),
    });
    // Sem a lista de cópias, as cópias ficam como estão.
    expect(m.db.backupCopia.deleteMany).not.toHaveBeenCalled();
  });
});

describe("a busca de pedidos", () => {
  function pedir(chave = senha) {
    return pedidos(new Request("http://localhost/api/plataforma/backup/pedidos", { method: "POST", headers: { authorization: `Bearer ${chave}` } }));
  }

  it("chave errada: 401", async () => {
    expect((await pedir(`bkp_${"00".repeat(32)}`)).status).toBe(401);
    expect(m.db.backupPedido.findFirst).not.toHaveBeenCalled();
  });

  it("sem pedido na fila: pedido nulo", async () => {
    expect(await (await pedir()).json()).toEqual({ pedido: null });
    expect(m.logAudit).not.toHaveBeenCalled();
  });

  it("entrega o mais antigo, marca em andamento e grava na Auditoria; o que ficou em andamento vira sem resposta", async () => {
    m.db.backupPedido.findFirst.mockResolvedValue({ id: ID_DO_PEDIDO, tipo: "teste" });
    expect(await (await pedir()).json()).toEqual({ pedido: { id: ID_DO_PEDIDO, tipo: "teste" } });
    expect(m.db.backupPedido.updateMany).toHaveBeenNthCalledWith(1, { where: { situacao: "EM_ANDAMENTO" }, data: expect.objectContaining({ situacao: "PERDIDO", chaveAberta: null }) });
    expect(m.db.backupPedido.findFirst).toHaveBeenCalledWith({ where: { situacao: "PENDENTE" }, orderBy: { pedidoEm: "asc" }, select: { id: true, tipo: true } });
    expect(m.db.backupPedido.updateMany).toHaveBeenNthCalledWith(2, { where: { id: ID_DO_PEDIDO, situacao: "PENDENTE" }, data: { situacao: "EM_ANDAMENTO", pegoEm: expect.any(Date) } });
    expect(m.logAudit).toHaveBeenCalledWith(expect.objectContaining({ action: "backup.pedido_entregue", rotina: "servicoDeBackup", entityId: ID_DO_PEDIDO }));
  });

  it("outro pedido pegou primeiro (corrida): pedido nulo", async () => {
    m.db.backupPedido.findFirst.mockResolvedValue({ id: ID_DO_PEDIDO, tipo: "backup" });
    m.db.backupPedido.updateMany.mockResolvedValueOnce({ count: 0 }).mockResolvedValueOnce({ count: 0 });
    expect(await (await pedir()).json()).toEqual({ pedido: null });
  });

  it("migration não aplicada: 503 com a frase", async () => {
    m.db.backupChaveDoServico.findUnique.mockRejectedValue(Object.assign(new Error("no table"), { code: "P2021" }));
    const r = await pedir();
    expect(r.status).toBe(503);
    expect((await r.json()).error).toContain("migration");
  });
});
