import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthContext } from "@/lib/auth/context";

// "Minha equipe hoje" e "Aniversários e ausências" com o atestado e a falta
// lançados em DP › Colaboradores › Atestados e faltas (08/12/2026, decisão do
// Kauan: "é feito dentro do DP"). O banco simulado devolve as linhas de
// `dp2_ausencias` como a consulta pede; o resto (férias, S-2230, escala) vazio.

const HOJE = "2026-12-08";
const dia = (s: string) => new Date(`${s}T00:00:00Z`);

const m = vi.hoisted(() => ({
  ausencias: [] as { personId: string; tipo: string; abonada: boolean; inicio: Date; fim: Date }[],
  whereDasAusencias: null as unknown,
}));

vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({
    user: {
      findMany: async () => [
        { id: "u-ana", name: "Ana" },
        { id: "u-bia", name: "Bia" },
        { id: "u-caio", name: "Caio" },
      ],
    },
    person: {
      findMany: async () => [
        { id: "p-ana", linkedUserId: "u-ana", birthDate: null },
        { id: "p-bia", linkedUserId: "u-bia", birthDate: null },
        { id: "p-caio", linkedUserId: "u-caio", birthDate: null },
      ],
    },
    dp2Ferias: { findMany: async () => [] },
    scheduleEntry: { findMany: async () => [] },
    dp2Ausencia: {
      findMany: async (args: { where: unknown }) => {
        m.whereDasAusencias = args.where;
        return m.ausencias;
      },
    },
  }),
}));
vi.mock("@/lib/dp/cicloServidor", () => ({ afastamentosDoDp: async () => [] }));
vi.mock("@/lib/gestao/itens", () => ({ itensDaGestao: async () => [] }));
vi.mock("@/lib/gestao/regras", () => ({ recorteDaGestao: () => "todos" }));
vi.mock("@/lib/meuDia", () => ({ matrizDoTime: () => ({ pessoas: [] }) }));
vi.mock("@/lib/modules", () => ({ setoresDoModulo: async () => null }));

const { CONSULTAS_DA_EQUIPE } = await import("./blocosDaEquipe");

const COORDENADORA = { userId: "u-eu", tenantId: "t1", role: "ADMIN", sectors: [], activeSector: null } as unknown as AuthContext;

beforeEach(() => {
  m.ausencias = [];
  m.whereDasAusencias = null;
});

describe("Minha equipe hoje com os lançamentos do DP", () => {
  it("mostra quem está de atestado hoje, com o último dia", async () => {
    m.ausencias = [{ personId: "p-ana", tipo: "ATESTADO", abonada: true, inicio: dia("2026-12-07"), fim: dia("2026-12-10") }];
    const { linhas } = await CONSULTAS_DA_EQUIPE["equipe-hoje"](COORDENADORA, HOJE);
    expect(linhas).toEqual([expect.objectContaining({ id: "u-ana", titulo: "Ana", detalhe: "De atestado até 10/12" })]);
  });

  it("a falta abonada de hoje aparece; a injustificada não", async () => {
    m.ausencias = [
      { personId: "p-bia", tipo: "FALTA", abonada: true, inicio: dia(HOJE), fim: dia(HOJE) },
      { personId: "p-caio", tipo: "FALTA", abonada: false, inicio: dia(HOJE), fim: dia(HOJE) },
    ];
    const { linhas } = await CONSULTAS_DA_EQUIPE["equipe-hoje"](COORDENADORA, HOJE);
    expect(linhas.map((l) => [l.titulo, l.detalhe])).toEqual([["Bia", "Falta abonada hoje"]]);
  });

  it("a consulta pede só o atestado e a falta abonada que tocam o dia", async () => {
    await CONSULTAS_DA_EQUIPE["equipe-hoje"](COORDENADORA, HOJE);
    expect(m.whereDasAusencias).toMatchObject({
      tenantId: "t1",
      OR: [{ tipo: "ATESTADO" }, { tipo: "FALTA", abonada: true }],
      inicio: { lte: dia(HOJE) },
      fim: { gte: dia(HOJE) },
    });
  });
});

describe("Aniversários e ausências com os lançamentos do DP", () => {
  it("o atestado aparece só como \"Ausência\", sem dizer que é de saúde", async () => {
    m.ausencias = [{ personId: "p-ana", tipo: "ATESTADO", abonada: true, inicio: dia("2026-12-09"), fim: dia("2026-12-09") }];
    const { linhas } = await CONSULTAS_DA_EQUIPE["aniversarios-ausencias"](COORDENADORA, HOJE);
    expect(linhas).toHaveLength(1);
    // O que se lê na linha (o id é interno).
    const visivel = { ...linhas[0], id: undefined };
    expect(JSON.stringify(visivel)).toContain("Ausência");
    expect(JSON.stringify(visivel)).not.toMatch(/atestado/i);
  });
});
