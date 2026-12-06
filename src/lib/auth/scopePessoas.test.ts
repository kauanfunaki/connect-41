import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ notFound: vi.fn() }));
vi.mock("@/lib/modules", () => ({ isModuleEnabled: vi.fn(), setorDoModulo: vi.fn(), setoresDoModulo: vi.fn() }));

import { isModuleEnabled, setoresDoModulo } from "@/lib/modules";
import { scopedPersonWhere } from "./scope";
import { MODULO_DA_EQUIPE, ondeAsPessoasVisiveis } from "@/lib/pessoas/equipe";
import type { AuthContext } from "./context";

// Quem vê a equipe do escritório (06/12/2026, MEL-1141): o teste usa perfis de
// um e dois setores, não só o administrador — a conta de teste do Kauan é
// administradora e via tudo, o que escondia o vazamento de "Pessoas".

function ctx(parcial: Partial<AuthContext>): AuthContext {
  return {
    userId: "u",
    tenantId: "t",
    homeTenantId: "t",
    role: "SECTOR_USER",
    sectors: [],
    subscriptionReadOnly: false,
    canSelfRegularizeSubscription: false,
    activeSector: null,
    ...parcial,
  } as AuthContext;
}

const SO_CLIENTES = { tenantId: "t", isInternal: false };
const TUDO = { tenantId: "t" };

describe("scopedPersonWhere: a equipe interna só para quem alcança os Colaboradores", () => {
  beforeEach(() => {
    vi.mocked(setoresDoModulo).mockImplementation(async (_t, modulo) => (modulo === MODULO_DA_EQUIPE ? ["recrutamento"] : null));
    vi.mocked(isModuleEnabled).mockResolvedValue(true);
  });

  it("usuário de um setor que não é o dos Colaboradores não vê a equipe", async () => {
    expect(await scopedPersonWhere(ctx({ sectors: ["fiscal"] }))).toEqual(SO_CLIENTES);
  });

  it("coordenador de dois setores, nenhum deles o dos Colaboradores, também não", async () => {
    expect(await scopedPersonWhere(ctx({ role: "SECTOR_ADMIN", sectors: ["fiscal", "contabil"] }))).toEqual(SO_CLIENTES);
  });

  it("quem é do setor dono vê, mesmo com outro setor ativo", async () => {
    expect(await scopedPersonWhere(ctx({ sectors: ["fiscal", "recrutamento"], activeSector: "fiscal" }))).toEqual(TUDO);
  });

  it("setor ligado pelo \"Também em…\" vê", async () => {
    vi.mocked(setoresDoModulo).mockResolvedValue(["recrutamento", "dp"]);
    expect(await scopedPersonWhere(ctx({ sectors: ["dp"] }))).toEqual(TUDO);
  });

  it("administrador e Diretoria veem", async () => {
    expect(await scopedPersonWhere(ctx({ role: "ADMIN" }))).toEqual(TUDO);
    expect(await scopedPersonWhere(ctx({ role: "READONLY" }))).toEqual(TUDO);
  });

  it("módulo desligado: o setor dono deixa de ver; o administrador continua", async () => {
    vi.mocked(isModuleEnabled).mockResolvedValue(false);
    expect(await scopedPersonWhere(ctx({ sectors: ["recrutamento"] }))).toEqual(SO_CLIENTES);
    expect(await scopedPersonWhere(ctx({ role: "ADMIN" }))).toEqual(TUDO);
  });
});

describe("ondeAsPessoasVisiveis", () => {
  it("é o recorte, sem banco", () => {
    expect(ondeAsPessoasVisiveis("t", true)).toEqual(TUDO);
    expect(ondeAsPessoasVisiveis("t", false)).toEqual(SO_CLIENTES);
  });
});
