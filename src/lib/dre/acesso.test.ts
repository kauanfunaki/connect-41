import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UserRole } from "@/generated/prisma/enums";

// Quem abre, quem grava e quem exporta a DRE de caixa (02/12/2026, FUN-962): a
// Diretoria abre e exporta, e não grava.

const estado = vi.hoisted(() => ({ ligado: true, setores: null as string[] | null }));
vi.mock("@/lib/modules", () => ({
  setoresDoModulo: async () => estado.setores,
  isModuleEnabled: async () => estado.ligado,
}));

import { podeAbrirADre, podeAgirNaDre, podeExportarADre, podeTrocarOModeloDoDre } from "./acesso";

const quem = (role: UserRole, sectors: string[] = [], subscriptionReadOnly = false) => ({ tenantId: "t1", role, sectors, subscriptionReadOnly });

beforeEach(() => {
  estado.ligado = true;
  estado.setores = null; // sem setor configurado, vale o BPO
});

describe("acesso à DRE", () => {
  it("a Diretoria abre e exporta, e não grava nem troca o modelo", async () => {
    const diretoria = quem("READONLY");
    expect(await podeAbrirADre(diretoria)).toBe(true);
    expect(await podeExportarADre(diretoria)).toBe(true);
    expect(await podeAgirNaDre(diretoria)).toBe(false);
    expect(await podeTrocarOModeloDoDre(diretoria)).toBe(false);
  });

  it("quem é do setor abre, grava e exporta; de outro setor, nada", async () => {
    expect(await podeAbrirADre(quem("SECTOR_USER", ["bpo"]))).toBe(true);
    expect(await podeAgirNaDre(quem("SECTOR_USER", ["bpo"]))).toBe(true);
    expect(await podeExportarADre(quem("SECTOR_USER", ["bpo"]))).toBe(true);
    expect(await podeAbrirADre(quem("SECTOR_USER", ["dp"]))).toBe(false);
    expect(await podeExportarADre(quem("SECTOR_USER", ["dp"]))).toBe(false);
  });

  it("a assinatura em somente leitura abre e exporta, e não grava", async () => {
    const travada = quem("SECTOR_USER", ["bpo"], true);
    expect(await podeAbrirADre(travada)).toBe(true);
    expect(await podeExportarADre(travada)).toBe(true);
    expect(await podeAgirNaDre(travada)).toBe(false);
  });

  it("o setor é o que opera o módulo, e o módulo desligado fecha para todos", async () => {
    estado.setores = ["financeiro"];
    expect(await podeAbrirADre(quem("SECTOR_USER", ["bpo"]))).toBe(false);
    expect(await podeAgirNaDre(quem("SECTOR_USER", ["financeiro"]))).toBe(true);
    estado.ligado = false;
    expect(await podeAbrirADre(quem("READONLY"))).toBe(false);
    expect(await podeExportarADre(quem("ADMIN"))).toBe(false);
  });
});
