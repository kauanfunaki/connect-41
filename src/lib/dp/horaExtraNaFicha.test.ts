import { beforeEach, describe, expect, it, vi } from "vitest";
import { recusaDaTrocaNaFicha, situacoesDaFicha, textoDaFolhaFechada, trocaTiraDaFolha } from "./horasExtras";

// A hora extra pela ficha da pessoa (08/12/2026, BUG-1273): "Enviado para
// folha" não se escolhe à mão; sair da folha tira o lançamento junto, e só com
// a competência não fechada; "Remover" não deixa lançamento órfão.

const db = vi.hoisted(() => ({
  overtimeEntry: { findFirst: vi.fn(), update: vi.fn((x: unknown) => ({ update: x })), delete: vi.fn((x: unknown) => ({ delete: x })) },
  dp2Evento: { findMany: vi.fn(), deleteMany: vi.fn((x: unknown) => ({ deleteMany: x })) },
  dp2Competencia: { update: vi.fn((x: unknown) => ({ competencia: x })) },
  person: { findFirst: vi.fn(async () => ({ id: "p1" })) },
  $transaction: vi.fn(async (ops: unknown[]) => ops),
}));
const lancar = vi.hoisted(() => vi.fn(async () => ({ lancada: true, competenciaId: "c-dez" })));

vi.mock("@/lib/prisma", () => ({ getPrisma: () => db }));
vi.mock("@/lib/dp2/servidor", () => ({ garantirRubricas: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/auth/context", () => ({ getAuthContext: vi.fn(async () => ({ userId: "u1", tenantId: "t1", role: "ADMIN", sectors: [] })), podeExcluir: () => true }));
vi.mock("@/lib/auth/modulo", () => ({ podeNoModulo: vi.fn(async () => true) }));
vi.mock("@/lib/auth/scope", () => ({ scopedPersonWhere: vi.fn(async () => ({ tenantId: "t1" })) }));
// Quem entra só pelo "Também em…" não mexe na folha (BUG-1273, item 15).
const folha = vi.hoisted(() => ({ recusa: null as string | null }));
vi.mock("@/lib/dp2/acoesComuns", () => ({ recusaDaFolha: vi.fn(async () => folha.recusa) }));
vi.mock("@/lib/dp/horasExtrasServidor", async (original) => ({ ...(await original<typeof import("./horasExtrasServidor")>()), lancarHoraExtraNaFolha: lancar }));

const { tirarHoraExtraDaFolha } = await import("./horasExtrasServidor");
const { atualizarHoraExtra, excluirHoraExtra } = await import("@/app/(app)/pessoas/[id]/horas-extras/actions");

const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const comStatus = (status: string) => {
  const f = new FormData();
  f.set("status", status);
  return f;
};
const evento = (id: string, situacao: string, mes = 12) => ({ id, competenciaId: `c-${mes}`, competencia: { situacao, ano: 2026, mes } });

beforeEach(() => {
  vi.clearAllMocks();
  folha.recusa = null;
  db.overtimeEntry.findFirst.mockResolvedValue({ id: "he1", status: "ENVIADO_FOLHA", date: dia("2026-12-03") });
  db.dp2Evento.findMany.mockResolvedValue([evento("ev1", "CALCULADA")]);
});

describe("a situação escolhida à mão na ficha: a regra", () => {
  it("o seletor nunca oferece \"Enviado para folha\" para escolher; só mostra a atual", () => {
    expect(situacoesDaFicha("PENDENTE_APROVACAO")).not.toContain("ENVIADO_FOLHA");
    expect(situacoesDaFicha("APROVADO")).not.toContain("ENVIADO_FOLHA");
    expect(situacoesDaFicha("ENVIADO_FOLHA")).toEqual(["ENVIADO_FOLHA", "LANCADO", "PENDENTE_APROVACAO", "REPROVADO"]);
  });

  it("recusa \"Enviado para folha\" à mão e \"Aprovado\" de quem já está na folha", () => {
    expect(recusaDaTrocaNaFicha("APROVADO", "ENVIADO_FOLHA")).toMatch(/não se escolhe/);
    expect(recusaDaTrocaNaFicha("PENDENTE_APROVACAO", "ENVIADO_FOLHA")).toMatch(/não se escolhe/);
    expect(recusaDaTrocaNaFicha("ENVIADO_FOLHA", "APROVADO")).toMatch(/já está na folha/);
    expect(recusaDaTrocaNaFicha("ENVIADO_FOLHA", "ENVIADO_FOLHA")).toBeNull();
    expect(recusaDaTrocaNaFicha("ENVIADO_FOLHA", "REPROVADO")).toBeNull();
    expect(recusaDaTrocaNaFicha("PENDENTE_APROVACAO", "APROVADO")).toBeNull();
  });

  it("sair de enviado ou aprovado para fora da folha tira o lançamento", () => {
    expect(trocaTiraDaFolha("ENVIADO_FOLHA", "REPROVADO")).toBe(true);
    expect(trocaTiraDaFolha("ENVIADO_FOLHA", "LANCADO")).toBe(true);
    expect(trocaTiraDaFolha("APROVADO", "REPROVADO")).toBe(true);
    expect(trocaTiraDaFolha("PENDENTE_APROVACAO", "REPROVADO")).toBe(false);
    expect(trocaTiraDaFolha("PENDENTE_APROVACAO", "APROVADO")).toBe(false);
    expect(trocaTiraDaFolha("ENVIADO_FOLHA", "ENVIADO_FOLHA")).toBe(false);
  });

  it("o texto da competência fechada", () => {
    expect(textoDaFolhaFechada("trocar", 2026, 11)).toMatch(/folha de 11\/2026, que está fechada: reabra a competência/);
    expect(textoDaFolhaFechada("remover", 2026, 11)).toMatch(/para remover/);
  });
});

describe("tirarHoraExtraDaFolha", () => {
  it("apaga os lançamentos, devolve a calculada a aberta e grava a situação na mesma transação", async () => {
    expect(await tirarHoraExtraDaFolha("t1", "he1", { situacao: "REPROVADO" })).toEqual({ ok: true, tirados: 1 });
    expect(db.dp2Evento.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { tenantId: "t1", origem: "HORA_EXTRA", origemId: "he1" } }));
    expect(db.dp2Evento.deleteMany).toHaveBeenCalledWith({ where: { tenantId: "t1", id: { in: ["ev1"] } } });
    expect(db.dp2Competencia.update).toHaveBeenCalledWith({ where: { id: "c-12" }, data: { situacao: "ABERTA" } });
    expect(db.overtimeEntry.update).toHaveBeenCalledWith({ where: { id: "he1" }, data: { status: "REPROVADO" } });
    expect(db.$transaction).toHaveBeenCalledTimes(1);
  });

  it("com um lançamento em competência fechada, não mexe em nada", async () => {
    db.dp2Evento.findMany.mockResolvedValue([evento("ev1", "ABERTA"), evento("ev2", "FECHADA", 11)]);
    expect(await tirarHoraExtraDaFolha("t1", "he1", "excluir")).toEqual({ ok: false, fechada: { ano: 2026, mes: 11 } });
    expect(db.$transaction).not.toHaveBeenCalled();
    expect(db.overtimeEntry.delete).not.toHaveBeenCalled();
  });

  it("excluir sem lançamento apaga só a hora extra", async () => {
    db.dp2Evento.findMany.mockResolvedValue([]);
    expect(await tirarHoraExtraDaFolha("t1", "he1", "excluir")).toEqual({ ok: true, tirados: 0 });
    expect(db.dp2Evento.deleteMany).not.toHaveBeenCalled();
    expect(db.overtimeEntry.delete).toHaveBeenCalledWith({ where: { id: "he1" } });
  });
});

describe("as ações da ficha", () => {
  it("\"Enviado para folha\" escolhido à mão é recusado, sem gravar", async () => {
    db.overtimeEntry.findFirst.mockResolvedValue({ id: "he1", status: "APROVADO", date: dia("2026-12-03") });
    expect(await atualizarHoraExtra("p1", "he1", null, comStatus("ENVIADO_FOLHA"))).toEqual({ error: expect.stringMatching(/não se escolhe/) });
    expect(db.overtimeEntry.update).not.toHaveBeenCalled();
  });

  it("reprovar a hora extra enviada tira o lançamento da competência aberta", async () => {
    expect(await atualizarHoraExtra("p1", "he1", null, comStatus("REPROVADO"))).toBeNull();
    expect(db.dp2Evento.deleteMany).toHaveBeenCalled();
    expect(db.overtimeEntry.update).toHaveBeenCalledWith({ where: { id: "he1" }, data: { status: "REPROVADO" } });
  });

  it("reprovar a enviada com a competência fechada: recusa e a hora extra fica enviada", async () => {
    db.dp2Evento.findMany.mockResolvedValue([evento("ev1", "FECHADA", 11)]);
    expect(await atualizarHoraExtra("p1", "he1", null, comStatus("REPROVADO"))).toEqual({ error: expect.stringMatching(/11\/2026, que está fechada/) });
    expect(db.overtimeEntry.update).not.toHaveBeenCalled();
    expect(db.dp2Evento.deleteMany).not.toHaveBeenCalled();
  });

  it("só pelo \"Também em…\": atualizar e remover recusam com o texto da folha, sem gravar (BUG-1273)", async () => {
    folha.recusa = "é do setor dono desta tela";
    expect(await atualizarHoraExtra("p1", "he1", null, comStatus("REPROVADO"))).toEqual({ error: "é do setor dono desta tela" });
    expect(await excluirHoraExtra("p1", "he1")).toEqual({ error: "é do setor dono desta tela" });
    expect(db.overtimeEntry.update).not.toHaveBeenCalled();
    expect(db.dp2Evento.deleteMany).not.toHaveBeenCalled();
  });

  it("aprovar continua lançando na folha", async () => {
    db.overtimeEntry.findFirst.mockResolvedValue({ id: "he1", status: "PENDENTE_APROVACAO", date: dia("2026-12-03") });
    expect(await atualizarHoraExtra("p1", "he1", null, comStatus("APROVADO"))).toBeNull();
    expect(db.overtimeEntry.update).toHaveBeenCalledWith({ where: { id: "he1" }, data: { status: "APROVADO" } });
    expect(lancar).toHaveBeenCalledWith("t1", "he1", "u1");
  });

  it("remover leva o lançamento junto; com a competência fechada, recusa", async () => {
    expect(await excluirHoraExtra("p1", "he1")).toBeNull();
    expect(db.dp2Evento.deleteMany).toHaveBeenCalled();
    expect(db.overtimeEntry.delete).toHaveBeenCalledWith({ where: { id: "he1" } });

    vi.clearAllMocks();
    db.overtimeEntry.findFirst.mockResolvedValue({ id: "he1", status: "ENVIADO_FOLHA", date: dia("2026-12-03") });
    db.dp2Evento.findMany.mockResolvedValue([evento("ev1", "FECHADA")]);
    expect(await excluirHoraExtra("p1", "he1")).toEqual({ error: expect.stringMatching(/para remover/) });
    expect(db.overtimeEntry.delete).not.toHaveBeenCalled();
  });
});
