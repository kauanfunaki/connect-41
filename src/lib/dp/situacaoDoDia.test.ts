import { beforeEach, describe, expect, it, vi } from "vitest";
import { situacaoDoDia } from "./ciclo";

// "Em férias" e "Afastado" derivados do DP no dia (08/12/2026, BUG-1273): o
// DP único não grava `employmentStatus`; o resumo, a lista, o selo da ficha e
// a Ceci leem das férias gravadas (`Dp2Ferias`) e do S-2230.

const db = vi.hoisted(() => ({
  dp2Ferias: { findMany: vi.fn() },
  dp2EventoEsocial: { findMany: vi.fn() },
  person: { findMany: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({ getPrisma: () => db }));
vi.mock("@/lib/dp2/servidor", () => ({ avisosDasEmpresas: vi.fn() }));

const { situacoesNoDiaDoDp } = await import("./cicloServidor");

const dia = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const s2230 = (inicio: string, fim?: string) =>
  `<iniAfastamento><dtIniAfast>${inicio}</dtIniAfast><codMotAfast>01</codMotAfast></iniAfastamento>${fim ? `<fimAfastamento><dtTermAfast>${fim}</dtTermAfast></fimAfastamento>` : ""}`;
const pessoa = (id: string) => ({ id, number: 1, name: id, currentCompanyId: "c1", currentCompany: null });

beforeEach(() => {
  vi.clearAllMocks();
  db.dp2Ferias.findMany.mockResolvedValue([]);
  db.dp2EventoEsocial.findMany.mockResolvedValue([]);
  db.person.findMany.mockResolvedValue([]);
});

describe("situacaoDoDia: a regra", () => {
  it("admissão em andamento e desligado ficam como gravados", () => {
    expect(situacaoDoDia("DESLIGADO", "EM_FERIAS")).toBe("DESLIGADO");
    expect(situacaoDoDia("ADMISSAO_EM_ANDAMENTO", "AFASTADO")).toBe("ADMISSAO_EM_ANDAMENTO");
  });

  it("o resto é o que o DP diz no dia; o gravado à mão sem nada no DP vira ativo", () => {
    expect(situacaoDoDia("ATIVO", "EM_FERIAS")).toBe("EM_FERIAS");
    expect(situacaoDoDia("ATIVO", "AFASTADO")).toBe("AFASTADO");
    expect(situacaoDoDia("EM_FERIAS", null)).toBe("ATIVO");
    expect(situacaoDoDia("AFASTADO", undefined)).toBe("ATIVO");
    expect(situacaoDoDia("EM_FERIAS", "AFASTADO")).toBe("AFASTADO");
  });
});

describe("situacoesNoDiaDoDp", () => {
  it("de férias no gozo, afastado com o S-2230 aberto; o afastamento vence as férias", async () => {
    db.dp2Ferias.findMany.mockResolvedValue([
      { personId: "de-ferias", inicioGozo: dia("2026-12-01"), diasGozo: 20 },
      { personId: "voltou", inicioGozo: dia("2026-11-01"), diasGozo: 20 },
      { personId: "os-dois", inicioGozo: dia("2026-12-05"), diasGozo: 10 },
    ]);
    db.dp2EventoEsocial.findMany.mockResolvedValue([
      { id: "e1", personId: "afastado", xml: s2230("2026-11-20"), createdAt: dia("2026-11-20") },
      { id: "e2", personId: "encerrado", xml: s2230("2026-10-01", "2026-11-30"), createdAt: dia("2026-10-01") },
      { id: "e3", personId: "os-dois", xml: s2230("2026-12-07"), createdAt: dia("2026-12-07") },
    ]);
    db.person.findMany.mockResolvedValue(["afastado", "encerrado", "os-dois"].map(pessoa));
    const r = await situacoesNoDiaDoDp("t1", ["de-ferias", "voltou", "os-dois", "afastado", "encerrado", "nada"], "2026-12-08");
    expect(Object.fromEntries(r)).toEqual({ "de-ferias": "EM_FERIAS", afastado: "AFASTADO", "os-dois": "AFASTADO" });
    const where = db.dp2Ferias.findMany.mock.calls[0][0].where;
    expect(where).toMatchObject({ tenantId: "t1", inicioGozo: { gte: dia("2026-10-09"), lte: dia("2026-12-08") } });
  });

  it("sem pessoas, não lê o banco", async () => {
    expect((await situacoesNoDiaDoDp("t1", [], "2026-12-08")).size).toBe(0);
    expect(db.dp2Ferias.findMany).not.toHaveBeenCalled();
  });
});
