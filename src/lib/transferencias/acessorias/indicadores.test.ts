import { beforeEach, expect, it, vi } from "vitest";

// O histórico trazido do Acessórias não muda os indicadores da equipe (MIG-1440).
const handoffSector = { findMany: vi.fn(async (_: { where: { handoff?: { origin?: null } } }): Promise<unknown[]> => []) };
const vazio = { findMany: async () => [], groupBy: async () => [], findFirst: async () => null, findUnique: async () => null, count: async () => 0 };
vi.mock("@/lib/prisma", () => ({ getPrisma: () => new Proxy({}, { get: (_, k) => (k === "handoffSector" ? handoffSector : vazio) }) }));

import { contatosDoPeriodo } from "@/lib/controladoria/respostaServidor";
import { coletarItens } from "@/lib/gestao/itens";

beforeEach(() => void handoffSector.findMany.mockClear());

it.each([
  ["o tempo de resposta da Controladoria", () => contatosDoPeriodo("t", new Date("2026-01-01"), new Date("2027-01-01"))],
  ["a Gestão", () => coletarItens("t")],
])("%s só conta as transferências abertas no Connect", async (_, rodar) => {
  await rodar();
  expect(handoffSector.findMany).toHaveBeenCalledTimes(1);
  expect(handoffSector.findMany.mock.calls[0][0].where.handoff).toMatchObject({ origin: null });
});
