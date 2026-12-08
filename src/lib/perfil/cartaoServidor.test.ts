import { beforeEach, describe, expect, it, vi } from "vitest";

// O cartão de perfil no banco (08/12/2026, FUN-1193): o isolamento por
// escritório (o usuário do A não abre o cartão do B), a conta desativada (e o
// técnico "Integração", que nasce inativo), a ficha de outro escritório e o
// que a leitura pede da ficha. O banco é de mentira e respeita o `where`.

type Usuario = {
  id: string; tenantId: string; active: boolean; name: string; photoUrl: string | null; role: string; birthdayMonthDay: string | null;
  perfilMostraAniversario: boolean; perfilMostraDesde: boolean; perfilMostraCargo: boolean; perfilMostraPerguntas: boolean; perfilPerguntas: string | null;
  sectors: { sectorCode: string }[];
  linkedPerson: Record<string, unknown> | null;
};

const m = vi.hoisted(() => ({
  usuarios: [] as Usuario[],
  findFirst: vi.fn(),
  acontecimentos: vi.fn(),
  preferencia: vi.fn(),
  updateMany: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({
    user: { findFirst: m.findFirst, updateMany: m.updateMany },
    academiaPreferencia: { findUnique: m.preferencia },
    academiaAcontecimento: { findMany: m.acontecimentos },
  }),
}));
vi.mock("@/lib/sectors", () => ({
  getSectorMaps: async () => ({
    labels: { dp: "DP", fiscal: "Fiscal", velho: "Velho" },
    colors: { dp: "#111111", fiscal: "#222222", velho: "#333333" },
    options: [{ value: "dp" }, { value: "fiscal" }],
  }),
  sectorLabel: (l: Record<string, string>, c: string) => l[c] ?? c,
}));

import { gravarMinhasOpcoesDoPerfil, lerCartaoDePerfil } from "./cartaoServidor";
import { OPCOES_DESLIGADAS } from "./cartao";

const A = { tenantId: "escritorio-a", userId: "u-a1" };

function usuario(parte: Partial<Usuario>): Usuario {
  return {
    id: "u-a2", tenantId: "escritorio-a", active: true, name: "Bruno Lima", photoUrl: null, role: "SECTOR_USER", birthdayMonthDay: "05-20",
    perfilMostraAniversario: true, perfilMostraDesde: true, perfilMostraCargo: true, perfilMostraPerguntas: false, perfilPerguntas: null,
    sectors: [{ sectorCode: "fiscal" }, { sectorCode: "velho" }],
    linkedPerson: {
      tenantId: "escritorio-a", isInternal: true, birthDate: null, admissionDate: new Date("2020-08-03T00:00:00Z"), dismissalDate: null,
      employmentStatus: "ATIVO", cargo: { name: "Analista fiscal" },
    },
    ...parte,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  m.usuarios = [
    usuario({}),
    usuario({ id: "u-b1", tenantId: "escritorio-b", name: "Carla do B" }),
    usuario({ id: "u-a3", active: false, name: "Desativado" }),
    usuario({ id: "u-a4", linkedPerson: { ...usuario({}).linkedPerson, tenantId: "escritorio-b" } }),
  ];
  m.findFirst.mockImplementation(async ({ where }: { where: { id: string; tenantId: string; active?: boolean } }) =>
    m.usuarios.find((u) => u.id === where.id && u.tenantId === where.tenantId && (where.active === undefined || u.active === where.active)) ?? null,
  );
  m.preferencia.mockResolvedValue(null);
  m.acontecimentos.mockResolvedValue([{ codigo: "velocista", dia: "2026-11-20" }]);
});

describe("lerCartaoDePerfil", () => {
  it("colega do mesmo escritório: o cartão, com os setores ativos e o que ele ligou", async () => {
    const c = await lerCartaoDePerfil(A, "u-a2");
    expect(c).toMatchObject({ id: "u-a2", nome: "Bruno Lima", setores: [{ code: "fiscal", label: "Fiscal", color: "#222222" }], aniversario: "20 de maio", desde: "agosto de 2020", cargo: "Analista fiscal" });
    expect(c?.conquistas.map((x) => x.codigo)).toEqual(["velocista"]);
  });

  it("o usuário do escritório A não abre o cartão de quem é do B", async () => {
    expect(await lerCartaoDePerfil(A, "u-b1")).toBeNull();
    // A busca vai presa ao escritório de quem olha, e só a conta ativa.
    expect(m.findFirst.mock.calls[0][0].where).toEqual({ id: "u-b1", tenantId: "escritorio-a", active: true });
    expect(m.acontecimentos).not.toHaveBeenCalled();
  });

  it("conta desativada (e o técnico, que nasce inativo) não tem cartão", async () => {
    expect(await lerCartaoDePerfil(A, "u-a3")).toBeNull();
  });

  it("sem sessão ou sem id, nada", async () => {
    expect(await lerCartaoDePerfil({ tenantId: "", userId: "" }, "u-a2")).toBeNull();
    expect(await lerCartaoDePerfil(A, "")).toBeNull();
    expect(m.findFirst).not.toHaveBeenCalled();
  });

  it("a ficha ligada de outro escritório não vale: sem desde nem cargo", async () => {
    const c = await lerCartaoDePerfil(A, "u-a4");
    expect(c?.desde).toBeNull();
    expect(c?.cargo).toBeNull();
  });

  it("fora do ranking da Academia, sem conquistas", async () => {
    m.preferencia.mockResolvedValue({ aparecerNoRanking: false });
    expect((await lerCartaoDePerfil(A, "u-a2"))?.conquistas).toEqual([]);
  });

  it("da ficha, a leitura pede só datas e o nome do cargo — nada de salário, documento ou ausência", async () => {
    await lerCartaoDePerfil(A, "u-a2");
    const select = m.findFirst.mock.calls[0][0].select;
    expect(Object.keys(select.linkedPerson.select).sort()).toEqual(["admissionDate", "birthDate", "cargo", "dismissalDate", "employmentStatus", "isInternal", "tenantId"]);
    expect(select.linkedPerson.select.cargo).toEqual({ select: { name: true } });
    expect(select).not.toHaveProperty("email");
    expect(select).not.toHaveProperty("passwordHash");
    // As conquistas, só as gravadas da pessoa, no escritório de quem olha.
    expect(m.acontecimentos.mock.calls[0][0].where).toEqual({ tenantId: "escritorio-a", userId: "u-a2", tipo: "conquista" });
  });
});

describe("gravarMinhasOpcoesDoPerfil", () => {
  it("grava só na conta da sessão, no escritório dela", async () => {
    await gravarMinhasOpcoesDoPerfil(A, { ...OPCOES_DESLIGADAS, cargo: true });
    expect(m.updateMany).toHaveBeenCalledWith({
      where: { id: "u-a1", tenantId: "escritorio-a" },
      data: { perfilMostraAniversario: false, perfilMostraDesde: false, perfilMostraCargo: true, perfilMostraPerguntas: false, perfilPerguntas: null },
    });
  });
});
