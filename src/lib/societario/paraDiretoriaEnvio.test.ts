import { beforeEach, describe, expect, it, vi } from "vitest";

// O envio do resumo "Para a diretoria" (02/12/2026, funcionalidade-989).
const prisma = {
  tenantSocietarioConfig: { findUnique: vi.fn() },
  user: { findMany: vi.fn() },
  alertDispatch: { findFirst: vi.fn(), create: vi.fn(), deleteMany: vi.fn() },
  avisoParaDiretoria: { findMany: vi.fn(), updateMany: vi.fn() },
  activity: { findMany: vi.fn() },
  pipelineItem: { findMany: vi.fn() },
  process: { findMany: vi.fn() },
};
vi.mock("@/lib/prisma", () => ({ getPrisma: () => prisma }));
const email = vi.hoisted(() => ({ sendResumoDaDiretoriaEmail: vi.fn() }));
vi.mock("@/lib/email/sendMail", () => email);

const { enviarResumoDaDiretoria } = await import("./paraDiretoriaServidor");

// Quarta, 02/12/2026: 17h30 e 16h30 em Brasília.
const FIM_DA_TARDE = new Date("2026-12-02T20:30:00Z");
const TARDE = new Date("2026-12-02T19:30:00Z");
const SABADO = new Date("2026-12-05T20:30:00Z");
const hoje = new Date("2026-12-02T00:00:00Z");

beforeEach(() => {
  vi.clearAllMocks();
  prisma.tenantSocietarioConfig.findUnique.mockResolvedValue({ diretoriaIds: ["u-socio", "u-socia"] });
  // diretoriaDoResumo (com nome) e depois os e-mails.
  prisma.user.findMany.mockImplementation(({ select }: { select: Record<string, boolean> }) =>
    Promise.resolve(select.email ? [{ id: "u-socio", email: "socio@exemplo.test" }, { id: "u-socia", email: "socia@exemplo.test" }] : [{ id: "u-socio", name: "Sócio" }, { id: "u-socia", name: "Sócia" }]),
  );
  prisma.alertDispatch.findFirst.mockResolvedValue(null);
  prisma.alertDispatch.create.mockResolvedValue({});
  prisma.avisoParaDiretoria.findMany.mockResolvedValue([{ id: "av1", activityId: "c1", pipelineItemId: "p1", processId: null, resumidoEm: null }]);
  prisma.activity.findMany.mockResolvedValue([{ id: "c1", content: "A Junta pediu exigência; o prazo muda.", createdAt: new Date("2026-12-02T15:00:00Z"), user: { name: "Ana" } }]);
  prisma.pipelineItem.findMany.mockResolvedValue([{ id: "p1", number: 7, title: "Constituição", pipelineId: "q1" }]);
  prisma.process.findMany.mockResolvedValue([]);
  email.sendResumoDaDiretoriaEmail.mockResolvedValue({ enviados: 1, falhas: 0, semSmtp: false });
});

describe("resumo para a diretoria por e-mail", () => {
  it("em dia útil, a partir das 17h, manda um e-mail a cada sócio e marca os comentários", async () => {
    expect(await enviarResumoDaDiretoria("t1", hoje, FIM_DA_TARDE)).toBe(1);
    expect(prisma.alertDispatch.create).toHaveBeenCalledWith({ data: { tenantId: "t1", alertKey: "DIRETORIA_RESUMO:DIA:2026-12-02", sentOn: hoje } });
    const envio = email.sendResumoDaDiretoriaEmail.mock.calls[0][0];
    expect(email.sendResumoDaDiretoriaEmail.mock.calls.map((c) => c[0].para)).toEqual([["socio@exemplo.test"], ["socia@exemplo.test"]]);
    expect(envio.assunto).toContain("02/12/2026");
    expect(envio.corpoHtml).toContain("A Junta pediu exigência");
    // Só fica resumido quando a última pessoa recebeu.
    expect(prisma.avisoParaDiretoria.updateMany.mock.calls.map((c) => c[0])).toEqual([
      { where: { tenantId: "t1", id: "av1" }, data: { resumidoPara: ["u-socio"] } },
      { where: { tenantId: "t1", id: "av1" }, data: { resumidoPara: ["u-socio", "u-socia"], resumidoEm: FIM_DA_TARDE } },
    ]);
  });

  it("cada pessoa recebe só o que é para ela (MEL-1370)", async () => {
    prisma.avisoParaDiretoria.findMany.mockResolvedValue([{ id: "av1", activityId: "c1", pipelineItemId: "p1", processId: null, resumidoEm: null, destinatarios: ["u-socia"], resumidoPara: null }]);
    expect(await enviarResumoDaDiretoria("t1", hoje, FIM_DA_TARDE)).toBe(1);
    expect(email.sendResumoDaDiretoriaEmail.mock.calls.map((c) => c[0].para)).toEqual([["socia@exemplo.test"]]);
    expect(prisma.avisoParaDiretoria.updateMany).toHaveBeenCalledWith({ where: { tenantId: "t1", id: "av1" }, data: { resumidoPara: ["u-socia"], resumidoEm: FIM_DA_TARDE } });
  });

  it("o e-mail de uma falhou: só o dela fica para depois, e a outra não recebe de novo", async () => {
    email.sendResumoDaDiretoriaEmail.mockResolvedValueOnce({ enviados: 1, falhas: 0, semSmtp: false }).mockResolvedValueOnce({ enviados: 0, falhas: 1, semSmtp: false });
    expect(await enviarResumoDaDiretoria("t1", hoje, FIM_DA_TARDE)).toBe(1);
    expect(prisma.avisoParaDiretoria.updateMany.mock.calls.map((c) => c[0].data)).toEqual([{ resumidoPara: ["u-socio"] }]);
    expect(prisma.alertDispatch.deleteMany).not.toHaveBeenCalled();

    // O dia seguinte: o aviso volta com quem já recebeu gravado.
    vi.clearAllMocks();
    email.sendResumoDaDiretoriaEmail.mockResolvedValue({ enviados: 1, falhas: 0, semSmtp: false });
    prisma.avisoParaDiretoria.findMany.mockResolvedValue([{ id: "av1", activityId: "c1", pipelineItemId: "p1", processId: null, resumidoEm: null, destinatarios: null, resumidoPara: ["u-socio"] }]);
    expect(await enviarResumoDaDiretoria("t1", new Date("2026-12-03T00:00:00Z"), new Date("2026-12-03T20:30:00Z"))).toBe(1);
    expect(email.sendResumoDaDiretoriaEmail.mock.calls.map((c) => c[0].para)).toEqual([["socia@exemplo.test"]]);
    expect(prisma.avisoParaDiretoria.updateMany.mock.calls[0][0].data).toMatchObject({ resumidoPara: ["u-socio", "u-socia"] });
    expect(prisma.avisoParaDiretoria.updateMany.mock.calls[0][0].data.resumidoEm).toBeInstanceOf(Date);
  });

  it("antes das 17h e no fim de semana não manda nada", async () => {
    expect(await enviarResumoDaDiretoria("t1", hoje, TARDE)).toBe(0);
    expect(await enviarResumoDaDiretoria("t1", hoje, SABADO)).toBe(0);
    expect(prisma.alertDispatch.create).not.toHaveBeenCalled();
    expect(email.sendResumoDaDiretoriaEmail).not.toHaveBeenCalled();
  });

  it("sem ninguém em Quem recebe, não manda", async () => {
    prisma.tenantSocietarioConfig.findUnique.mockResolvedValue({ diretoriaIds: [] });
    expect(await enviarResumoDaDiretoria("t1", hoje, FIM_DA_TARDE)).toBe(0);
    expect(email.sendResumoDaDiretoriaEmail).not.toHaveBeenCalled();
  });

  it("um resumo por dia: com a trava do dia, a passada seguinte não manda de novo", async () => {
    prisma.alertDispatch.findFirst.mockResolvedValue({ id: "trava" });
    expect(await enviarResumoDaDiretoria("t1", hoje, FIM_DA_TARDE)).toBe(0);
    expect(email.sendResumoDaDiretoriaEmail).not.toHaveBeenCalled();
  });

  it("dia sem comentário marcado não manda nada", async () => {
    prisma.avisoParaDiretoria.findMany.mockResolvedValue([]);
    expect(await enviarResumoDaDiretoria("t1", hoje, FIM_DA_TARDE)).toBe(0);
    expect(email.sendResumoDaDiretoriaEmail).not.toHaveBeenCalled();
  });

  it("sem SMTP ou com o envio falhando, solta a trava e não marca nada", async () => {
    email.sendResumoDaDiretoriaEmail.mockResolvedValue({ enviados: 0, falhas: 2, semSmtp: true });
    expect(await enviarResumoDaDiretoria("t1", hoje, FIM_DA_TARDE)).toBe(0);
    expect(prisma.alertDispatch.deleteMany).toHaveBeenCalledWith({ where: { tenantId: "t1", alertKey: "DIRETORIA_RESUMO:DIA:2026-12-02" } });
    expect(prisma.avisoParaDiretoria.updateMany).not.toHaveBeenCalled();
  });
});
