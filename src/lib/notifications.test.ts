import { beforeEach, describe, expect, it, vi } from "vitest";

// Teste de regressão da Fase 0 (subworkspaces por setor).
//
// Com o subworkspace, a pessoa passa a operar dentro de UM setor por vez
// (`ctx.activeSector`), e a listagem de quase tudo no app é recortada por ele.
// Notificação é a exceção que precisa continuar de fora desse recorte: quem é
// dos setores Fiscal e Contábil, operando no Fiscal, tem que continuar sabendo
// que chegou transferência no Contábil — senão a demanda fica parada sem que
// ninguém veja.
//
// O defeito seria silencioso: nada quebra, nada dá erro, a notificação existe
// no banco e simplesmente não aparece. Por isso a regra está travada aqui em
// vez de depender de alguém lembrar dela ao mexer na consulta.

const findMany = vi.fn();
const createMany = vi.fn();
const create = vi.fn();
const notificationFindMany = vi.fn();
const ocultos = vi.fn();
const sendWebPushToUser = vi.fn();
// O destinatário do escritório (BUG-1103): por padrão, toda pessoa pedida é da casa.
const userFindFirst = vi.fn(async ({ where }: { where: { id: string } }) => ({ id: where.id }));
const acessoConcedido = vi.fn(async () => null as { userId: string } | null);

vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({
    user: { findMany, findFirst: userFindFirst },
    userTenantAccess: { findUnique: acessoConcedido },
    notification: { create, createMany, findMany: notificationFindMany },
    notificationHiddenType: { findMany: ocultos },
  }),
}));

vi.mock("@/lib/webPush", () => ({ sendWebPushToUser }));

const { notifySector, notifyUser, mensagemQueCabe, LIMITE_DA_MENSAGEM } = await import("./notifications");

describe("notifySector — quem recebe", () => {
  beforeEach(() => {
    findMany.mockReset().mockResolvedValue([{ id: "u-1" }, { id: "u-2" }]);
    createMany.mockReset().mockResolvedValue({ count: 2 });
    ocultos.mockReset().mockResolvedValue([]);
    sendWebPushToUser.mockReset();
  });

  it("seleciona por setor DA PESSOA, nunca pelo setor ativo da sessão", async () => {
    await notifySector("contabil", {
      tenantId: "t-1",
      type: "handoff.created",
      message: "Nova transferência para o Contábil",
    });

    const where = findMany.mock.calls[0][0].where;
    expect(where.sectors).toEqual({ some: { sectorCode: "contabil" } });

    // A armadilha: recortar por sessão aqui deixaria de notificar justamente
    // quem está trabalhando em outro subworkspace no momento — que é a pessoa
    // que mais precisa saber.
    const serializado = JSON.stringify(where);
    expect(serializado).not.toContain("activeSector");
  });

  it("notifica todo mundo do setor, não só quem está com ele aberto", async () => {
    await notifySector("fiscal", { tenantId: "t-1", type: "x", message: "m" });

    expect(createMany).toHaveBeenCalledTimes(1);
    const linhas = createMany.mock.calls[0][0].data;
    expect(linhas.map((l: { userId: string }) => l.userId)).toEqual(["u-1", "u-2"]);
  });

  it("só usuário ativo do tenant recebe", async () => {
    await notifySector("fiscal", { tenantId: "t-1", type: "x", message: "m" });

    const where = findMany.mock.calls[0][0].where;
    expect(where.tenantId).toBe("t-1");
    expect(where.active).toBe(true);
  });

  it("setor sem ninguém não grava nada", async () => {
    findMany.mockResolvedValue([]);
    await notifySector("corretora", { tenantId: "t-1", type: "x", message: "m" });

    expect(createMany).not.toHaveBeenCalled();
  });

  // Segunda leva (05/10/2026): autor e tipo oculto.
  it("grava quem causou, e quem ocultou o tipo recebe a notificação mas não o push", async () => {
    ocultos.mockResolvedValue([{ userId: "u-2" }]);
    await notifySector("fiscal", { tenantId: "t-1", type: "HANDOFF_RECEIVED", message: "m", actorUserId: "u-9" });

    const linhas = createMany.mock.calls[0][0].data;
    expect(linhas.map((l: { userId: string; actorUserId: string }) => [l.userId, l.actorUserId])).toEqual([["u-1", "u-9"], ["u-2", "u-9"]]);
    expect(ocultos.mock.calls[0][0].where).toEqual({ tenantId: "t-1", type: "HANDOFF_RECEIVED", userId: { in: ["u-1", "u-2"] } });
    expect(sendWebPushToUser.mock.calls.map((c) => c[1])).toEqual(["u-1"]);
  });

  it("falha ao ler as preferências não segura o push", async () => {
    ocultos.mockRejectedValue(new Error("sem tabela"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    await notifySector("fiscal", { tenantId: "t-1", type: "x", message: "m" });

    expect(sendWebPushToUser).toHaveBeenCalledTimes(2);
  });
});

describe("notifyUser — autor e preferências", () => {
  beforeEach(() => {
    create.mockReset().mockResolvedValue({});
    ocultos.mockReset().mockResolvedValue([]);
    sendWebPushToUser.mockReset();
  });

  it("sem autor grava nulo — alerta automático fica com o ícone", async () => {
    await notifyUser("u-1", { tenantId: "t-1", type: "EXAM_DUE", message: "m" });
    expect(create.mock.calls[0][0].data.actorUserId).toBeNull();
    expect(sendWebPushToUser).toHaveBeenCalledTimes(1);
  });

  it("tipo oculto: grava, mas não manda push", async () => {
    ocultos.mockResolvedValue([{ userId: "u-1" }]);
    await notifyUser("u-1", { tenantId: "t-1", type: "COMMENT", message: "m", actorUserId: "u-2" });
    expect(create.mock.calls[0][0].data).toMatchObject({ userId: "u-1", type: "COMMENT", actorUserId: "u-2" });
    expect(sendWebPushToUser).not.toHaveBeenCalled();
  });
});

// A coluna `message` é VarChar(255) e havia quem mandasse 480 (08/10/2026).
describe("mensagem que cabe na coluna", () => {
  it("mensagem curta fica como veio, sem espaço nas pontas", () => {
    expect(mensagemQueCabe("  Prazo vence hoje  ")).toBe("Prazo vence hoje");
  });

  it("mensagem longa é cortada em 255 com reticências", () => {
    const longa = "Processo parado há 12 dias: ".concat("x".repeat(470));
    const cortada = mensagemQueCabe(longa);
    expect(cortada.length).toBe(LIMITE_DA_MENSAGEM);
    expect(cortada.endsWith("…")).toBe(true);
  });

  it("notifyUser grava cortado e manda o texto inteiro no push", async () => {
    create.mockReset().mockResolvedValue({});
    ocultos.mockReset().mockResolvedValue([]);
    sendWebPushToUser.mockReset();
    const longa = "a".repeat(480);
    await notifyUser("u-1", { tenantId: "t-1", type: "GESTAO_PARADO", message: longa });
    expect(create.mock.calls[0][0].data.message.length).toBe(LIMITE_DA_MENSAGEM);
    expect(sendWebPushToUser.mock.calls[0][2].body).toBe(longa);
  });
});

// BUG-1103 (05/12/2026): o aviso só vai para quem é do escritório da notificação.
describe("notifyUser — destinatário de outro escritório", () => {
  beforeEach(() => {
    create.mockReset().mockResolvedValue({});
    ocultos.mockReset().mockResolvedValue([]);
    sendWebPushToUser.mockReset();
    userFindFirst.mockClear();
    acessoConcedido.mockReset().mockResolvedValue(null);
  });

  it("procura a pessoa no escritório da notificação", async () => {
    await notifyUser("u-1", { tenantId: "t-1", type: "x", message: "m" });
    expect(userFindFirst.mock.calls[0][0].where).toEqual({ id: "u-1", tenantId: "t-1" });
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("pessoa de outro escritório: não grava nem manda push", async () => {
    userFindFirst.mockResolvedValueOnce(null as never);
    await notifyUser("u-de-outro", { tenantId: "t-1", type: "x", message: "m" });
    expect(create).not.toHaveBeenCalled();
    expect(sendWebPushToUser).not.toHaveBeenCalled();
  });

  it("quem visita com acesso concedido (super admin) recebe", async () => {
    userFindFirst.mockResolvedValueOnce(null as never);
    acessoConcedido.mockResolvedValueOnce({ userId: "u-visita" });
    await notifyUser("u-visita", { tenantId: "t-1", type: "x", message: "m" });
    expect(create).toHaveBeenCalledTimes(1);
    expect(sendWebPushToUser).toHaveBeenCalledTimes(1);
  });
});
