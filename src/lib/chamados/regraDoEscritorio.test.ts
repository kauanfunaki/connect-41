import { describe, expect, it } from "vitest";
import type { AuthContext } from "@/lib/auth/context";
import { abrePelaRegra, coordenaOSetor, lerRegra, pedeAprovacaoDoEscritorio, REGRA_PADRAO, type RegraDoEscritorio } from "./regraDoEscritorio";
import { podeAbrir, podeVer, veOsDoSetor, type ConfigDeAcesso } from "./acesso";

// A regra do escritório para os chamados (04/12/2026, Ajustes Gerais 2, ponto
// 13, alternativa A, FUN-1071): quem abre, a aprovação da coordenação e quem vê.

const funcionario = { role: "SECTOR_USER" as const, sectors: ["fiscal"] };
const coordenacao = { role: "SECTOR_ADMIN" as const, sectors: ["fiscal"] };
const admin = { role: "ADMIN" as const, sectors: [] };

describe("a regra gravada", () => {
  it("sem linha, ou com valor desconhecido, vale o de sempre", () => {
    expect(lerRegra(null)).toEqual(REGRA_PADRAO);
    expect(lerRegra({ quemAbre: "QUALQUER", quemVe: null })).toEqual(REGRA_PADRAO);
    expect(lerRegra({ quemAbre: "COM_APROVACAO", quemVe: "SETOR" })).toEqual({ quemAbre: "COM_APROVACAO", quemVe: "SETOR" });
  });
});

describe("quem abre", () => {
  it("todos, por padrão", () => {
    expect(abrePelaRegra(REGRA_PADRAO, funcionario, false)).toBe(true);
  });
  it("só a coordenação: o funcionário não abre; a coordenação, o administrador e quem atende abrem", () => {
    const regra: RegraDoEscritorio = { quemAbre: "COORDENACAO", quemVe: "QUEM_ABRIU" };
    expect(abrePelaRegra(regra, funcionario, false)).toBe(false);
    expect(abrePelaRegra(regra, coordenacao, false)).toBe(true);
    expect(abrePelaRegra(regra, admin, false)).toBe(true);
    expect(abrePelaRegra(regra, funcionario, true)).toBe(true);
  });
});

describe("a aprovação da coordenação", () => {
  const regra: RegraDoEscritorio = { quemAbre: "COM_APROVACAO", quemVe: "QUEM_ABRIU" };
  it("o chamado do funcionário espera a coordenação do setor de onde sai", () => {
    expect(pedeAprovacaoDoEscritorio(regra, funcionario, "fiscal")).toBe(true);
  });
  it("o coordenador que abre pelo próprio setor e o administrador não passam por ela", () => {
    expect(pedeAprovacaoDoEscritorio(regra, coordenacao, "fiscal")).toBe(false);
    expect(pedeAprovacaoDoEscritorio(regra, admin, "fiscal")).toBe(false);
    expect(coordenaOSetor(coordenacao, "dp")).toBe(false);
  });
  it("sem a regra, ninguém espera", () => {
    expect(pedeAprovacaoDoEscritorio(REGRA_PADRAO, funcionario, "fiscal")).toBe(false);
  });
});

describe("no acesso dos chamados", () => {
  const ctx = (p: Partial<AuthContext>) => ({ userId: "u1", tenantId: "t1", role: "SECTOR_USER", sectors: ["fiscal"], subscriptionReadOnly: false, ...p }) as AuthContext;
  const config = (regra?: RegraDoEscritorio): ConfigDeAcesso => ({ enabled: true, sectorCode: "tech", sectorCodes: ["tech"], regra });
  const chamado = { tenantId: "t1", createdById: "outra", requesterSectorCode: "fiscal", handlingSectorCode: "tech", participants: [], approverIds: [] };

  it("com \"Só a coordenação\", o funcionário não abre; a equipe que atende abre", () => {
    const so = config({ quemAbre: "COORDENACAO", quemVe: "QUEM_ABRIU" });
    expect(podeAbrir(ctx({}), so)).toBe(false);
    expect(podeAbrir(ctx({ role: "SECTOR_ADMIN" }), so)).toBe(true);
    expect(podeAbrir(ctx({ sectors: ["tech"] }), so)).toBe(true);
    expect(podeAbrir(ctx({}), config())).toBe(true);
  });

  it("com \"Todo o setor\", quem é do setor vê os chamados que o setor abriu", () => {
    expect(podeVer(ctx({}), config(), chamado)).toBe(false);
    expect(podeVer(ctx({}), config({ quemAbre: "TODOS", quemVe: "SETOR" }), chamado)).toBe(true);
    expect(podeVer(ctx({ sectors: ["dp"] }), config({ quemAbre: "TODOS", quemVe: "SETOR" }), chamado)).toBe(false);
    expect(veOsDoSetor({ role: "SECTOR_ADMIN" }, config())).toBe(true);
  });
});
