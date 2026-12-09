import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Telas escondidas de quem não testa (09/12/2026, FUN-1169): a tela em Bloqueio
// sai do menu de quem não passa pela manutenção; a tela nova nasce só na Tech
// até alguém ligá-la a outro setor. Os perfis são os do teste combinado no
// plano: um setor, dois setores, coordenador, Tech, administrador de fora da
// Tech, Diretoria e Super Admin.

const m = vi.hoisted(() => ({ setores: ["tech"] as string[] | null, ligado: true }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));
vi.mock("@/lib/modules", () => ({
  isModuleEnabled: async () => m.ligado,
  setoresDoModulo: async () => m.setores,
  setorDoModulo: async () => m.setores?.[0] ?? null,
}));

import { MODULE_CATALOG, MODULOS_DO_MENU_GERAL, MODULOS_FORA_DO_MENU, type ModuleDef } from "@/lib/module-catalog";
import { telasDoMenuDoSetor } from "@/lib/telasDoMenuDoSetor";
import { passaPelaManutencao } from "@/lib/manutencao/regras";
import { podeNoModulo } from "@/lib/auth/modulo";
import type { AuthContext } from "@/lib/auth/context";
import { abreTelaNova, aindaSoNaTech, semTelasEscondidas, telasEscondidasDaPessoa } from "./telasEscondidas";

type Perfil = { role: AuthContext["role"]; sectors: string[] };

const UM_SETOR: Perfil = { role: "SECTOR_USER", sectors: ["fiscal"] };
const DOIS_SETORES: Perfil = { role: "SECTOR_USER", sectors: ["fiscal", "contabil"] };
const COORDENADOR: Perfil = { role: "SECTOR_ADMIN", sectors: ["fiscal"] };
const TECH: Perfil = { role: "SECTOR_USER", sectors: ["tech"] };
const ADMIN_DA_TECH: Perfil = { role: "ADMIN", sectors: ["tech", "fiscal"] };
const ADMIN_DE_FORA: Perfil = { role: "ADMIN", sectors: ["fiscal"] };
const DIRETORIA: Perfil = { role: "READONLY", sectors: [] };
const SUPER_ADMIN: Perfil = { role: "SUPER_ADMIN", sectors: [] };

const NAO_TESTAM = { UM_SETOR, DOIS_SETORES, COORDENADOR, ADMIN_DE_FORA, DIRETORIA };
const TESTAM = { TECH, ADMIN_DA_TECH, SUPER_ADMIN };

/** Uma tela nova de mentira, para o fiscal: o catálogo de hoje não tem nenhuma. */
const TELA_NOVA: ModuleDef = {
  code: "zz_tela_nova_do_teste",
  label: "Tela nova",
  sectorCode: "tech",
  setorDeDestino: "fiscal",
  description: "Só para o teste",
  defaultEnabled: true,
  icon: "Star",
  group: "Operação",
};

beforeAll(() => {
  MODULE_CATALOG.push(TELA_NOVA);
});
afterAll(() => {
  MODULE_CATALOG.splice(MODULE_CATALOG.indexOf(TELA_NOVA), 1);
});

const agora = new Date("2026-12-09T12:00:00Z");
type Manutencao = { moduleCode: string; modo: "bloqueio" | "teste"; previsao: Date | null };
const BLOQUEIO: Manutencao = { moduleCode: "fiscal_documentos", modo: "bloqueio", previsao: null };

/** Os estados de duas telas do Fiscal e da tela nova, com os setores dela neste escritório. */
function estados(setoresDaTelaNova: string[]) {
  return [
    { code: "fiscal_documentos", label: "Documentos fiscais", enabled: true, sectorCodes: ["fiscal"] },
    { code: "fiscal_obrigacoes", label: "Obrigações", enabled: true, sectorCodes: ["fiscal"] },
    { code: TELA_NOVA.code, label: TELA_NOVA.label, enabled: true, sectorCodes: setoresDaTelaNova },
  ];
}

/** O menu do setor que a pessoa vê, pela regra do layout. */
function menu(quem: Perfil, setor: string, setoresDaTelaNova: string[], manutencoes: Manutencao[] = [BLOQUEIO]) {
  const lista = estados(setoresDaTelaNova);
  const escondidas = telasEscondidasDaPessoa({ quem, estados: lista, manutencoes, agora });
  const opcoes = { chamadosNoSetor: false, solicitacoesLigadas: false, semMenu: MODULOS_FORA_DO_MENU };
  return semTelasEscondidas(telasDoMenuDoSetor(lista, setor, opcoes), escondidas).map((t) => t.code);
}

describe("tela em Bloqueio no menu", () => {
  it.each(Object.entries(NAO_TESTAM))("some do menu de quem não testa: %s", (_, quem) => {
    expect(menu(quem, "fiscal", ["tech"])).not.toContain("fiscal_documentos");
    expect(menu(quem, "fiscal", ["tech"])).toContain("fiscal_obrigacoes");
  });

  it.each(Object.entries(TESTAM))("continua no menu de quem testa, com a chave inglesa: %s", (_, quem) => {
    expect(menu(quem, "fiscal", ["tech"])).toContain("fiscal_documentos");
  });

  it("a tela em teste não some: abre para todos, com a faixa", () => {
    const emTeste = [{ ...BLOQUEIO, modo: "teste" as const, previsao: new Date("2026-12-20T02:59:00Z") }];
    expect(menu(UM_SETOR, "fiscal", ["tech"], emTeste)).toContain("fiscal_documentos");
  });

  it("o bloqueio vale até alguém liberar, mesmo com a previsão passada", () => {
    const atrasada = [{ ...BLOQUEIO, previsao: new Date("2026-12-01T12:00:00Z") }];
    expect(menu(UM_SETOR, "fiscal", ["tech"], atrasada)).not.toContain("fiscal_documentos");
  });

  it("liberada (sem manutenção), volta para todos", () => {
    expect(menu(UM_SETOR, "fiscal", ["tech"], [])).toContain("fiscal_documentos");
  });
});

describe("quem passa pela manutenção (FUN-1169)", () => {
  it.each(Object.entries(TESTAM))("passa: %s", (_, quem) => {
    expect(passaPelaManutencao(quem)).toBe(true);
  });
  it.each(Object.entries(NAO_TESTAM))("não passa: %s", (_, quem) => {
    expect(passaPelaManutencao(quem)).toBe(false);
  });
});

describe("tela nova nasce só na Tech", () => {
  it("está só na Tech enquanto ninguém a liga a outro setor", () => {
    expect(aindaSoNaTech(TELA_NOVA.code, ["tech"])).toBe(true);
    expect(aindaSoNaTech(TELA_NOVA.code, ["tech", "fiscal"])).toBe(false);
    expect(aindaSoNaTech(TELA_NOVA.code, ["fiscal"])).toBe(false);
    // Tela que já existe e mora na Tech não é tela nova.
    expect(aindaSoNaTech("tech_controle_interno", ["tech"])).toBe(false);
  });

  it("aparece só no menu da Tech", () => {
    expect(menu(TECH, "tech", ["tech"])).toContain(TELA_NOVA.code);
    for (const quem of [UM_SETOR, ADMIN_DE_FORA, ADMIN_DA_TECH, SUPER_ADMIN]) {
      expect(menu(quem, "fiscal", ["tech"])).not.toContain(TELA_NOVA.code);
    }
  });

  it.each(Object.entries(NAO_TESTAM))("some da busca e das fixadas de quem não testa, inclusive de quem enxerga todos os setores: %s", (_, quem) => {
    const escondidas = telasEscondidasDaPessoa({ quem, estados: estados(["tech"]), manutencoes: [], agora });
    expect(escondidas.has(TELA_NOVA.code)).toBe(true);
    expect(abreTelaNova(quem, TELA_NOVA.code, ["tech"])).toBe(false);
  });

  it.each(Object.entries(TESTAM))("quem testa vê e abre: %s", (_, quem) => {
    expect(telasEscondidasDaPessoa({ quem, estados: estados(["tech"]), manutencoes: [], agora }).size).toBe(0);
    expect(abreTelaNova(quem, TELA_NOVA.code, ["tech"])).toBe(true);
  });

  it("ligada ao Fiscal pelo “Compartilhar”, aparece no menu do Fiscal e para todos", () => {
    expect(menu(UM_SETOR, "fiscal", ["tech", "fiscal"])).toContain(TELA_NOVA.code);
    expect(menu(TECH, "tech", ["tech", "fiscal"])).toContain(TELA_NOVA.code);
    for (const quem of Object.values(NAO_TESTAM)) expect(abreTelaNova(quem, TELA_NOVA.code, ["tech", "fiscal"])).toBe(true);
  });

  it("movida para o Fiscal pelo “Mover para…”, sai da Tech e aparece no Fiscal", () => {
    expect(menu(UM_SETOR, "fiscal", ["fiscal"])).toContain(TELA_NOVA.code);
    expect(menu(TECH, "tech", ["fiscal"])).not.toContain(TELA_NOVA.code);
  });
});

describe("a porta da tela nova (podeNoModulo)", () => {
  const ctx = (p: Perfil) => ({ userId: "u", tenantId: "t", homeTenantId: "t", subscriptionReadOnly: false, canSelfRegularizeSubscription: false, activeSector: null, ...p }) as AuthContext;

  beforeEach(() => {
    m.setores = ["tech"];
    m.ligado = true;
  });

  it("só na Tech: o administrador e a Diretoria de fora da Tech não entram; a Tech e o Super Admin, sim", async () => {
    expect(await podeNoModulo(ctx(ADMIN_DE_FORA), TELA_NOVA.code, "ver")).toBe(false);
    expect(await podeNoModulo(ctx(DIRETORIA), TELA_NOVA.code, "ver")).toBe(false);
    expect(await podeNoModulo(ctx(UM_SETOR), TELA_NOVA.code, "ver")).toBe(false);
    expect(await podeNoModulo(ctx(TECH), TELA_NOVA.code, "agir")).toBe(true);
    expect(await podeNoModulo(ctx(SUPER_ADMIN), TELA_NOVA.code, "gerir")).toBe(true);
  });

  it("liberada no Fiscal, abre como qualquer tela do Fiscal", async () => {
    m.setores = ["tech", "fiscal"];
    expect(await podeNoModulo(ctx(UM_SETOR), TELA_NOVA.code, "ver")).toBe(true);
    expect(await podeNoModulo(ctx(ADMIN_DE_FORA), TELA_NOVA.code, "gerir")).toBe(true);
    expect(await podeNoModulo(ctx(DOIS_SETORES), TELA_NOVA.code, "ver")).toBe(true);
  });

  it("tela que já existe segue a regra de sempre: o administrador entra em qualquer setor", async () => {
    m.setores = ["tech"];
    expect(await podeNoModulo(ctx(ADMIN_DE_FORA), "tech_controle_interno", "ver")).toBe(true);
  });
});

describe("o que já existe não muda", () => {
  it("nenhuma tela do catálogo de hoje fica escondida sem manutenção, para nenhum perfil", () => {
    const hoje = MODULE_CATALOG.filter((d) => d !== TELA_NOVA).map((d) => ({ code: d.code, sectorCodes: [d.sectorCode] }));
    for (const quem of [...Object.values(NAO_TESTAM), ...Object.values(TESTAM)]) {
      expect(telasEscondidasDaPessoa({ quem, estados: hoje, manutencoes: [], agora }).size).toBe(0);
    }
  });

  it("tela nova do catálogo nasce na Tech, vai para outro setor e pode mudar de dono", () => {
    for (const def of MODULE_CATALOG.filter((d) => d.setorDeDestino)) {
      expect(def.sectorCode, def.code).toBe("tech");
      expect(def.setorDeDestino, def.code).not.toBe("tech");
      // Tela fixa não muda de dono nem se compartilha: não teria como ser liberada.
      expect(def.fixedSector, def.code).toBeFalsy();
      // As telas do Geral são de todos: não têm setor de destino.
      expect(MODULOS_DO_MENU_GERAL.has(def.code), def.code).toBe(false);
    }
  });
});
