import { describe, expect, it } from "vitest";
import type { AuthContext } from "@/lib/auth/context";
import {
  diaValendoDaSessao, mesAnterior, mesDoInstante, mesFechado, mesesParaEscolher, mesPorExtensoLongo, nivelDaDificuldadeDoHub, nivelDoHub,
  ordemDoBanco, podeAdministrarAcademia, podeComecarValendo, podeExcluirDoBanco, podeFazerTeste, setorDoResultado, tentativaDeHoje,
} from "./regras";
import { resumoDoNivel } from "./saude";

// As regras da Academia sem banco (10/11/2026).

const ctx = (sobre: Partial<AuthContext> = {}): AuthContext => ({
  userId: "pessoa-1", tenantId: "esc-a", homeTenantId: "esc-a", role: "SECTOR_USER", sectors: ["fiscal"],
  subscriptionReadOnly: false, canSelfRegularizeSubscription: false, activeSector: null, ...sobre,
});

describe("nível do Hub", () => {
  it("dificuldade 1–2 fácil, 3 médio, 4–5 difícil", () => {
    expect([1, 2, 3, 4, 5].map(nivelDaDificuldadeDoHub)).toEqual(["facil", "facil", "medio", "dificil", "dificil"]);
  });
  it("o nível gravado em inglês", () => {
    expect(nivelDoHub("easy")).toBe("facil");
    expect(nivelDoHub(" Medium ")).toBe("medio");
    expect(nivelDoHub("hard")).toBe("dificil");
    expect(nivelDoHub("")).toBeNull();
    expect(nivelDoHub(null)).toBeNull();
  });
});

describe("a tentativa valendo do dia", () => {
  it("o dia é o de São Paulo: 23h30 do dia 10 em SP ainda é dia 10, mesmo já sendo 11 em UTC", () => {
    expect(diaValendoDaSessao(true, new Date("2026-11-11T02:30:00Z"))).toBe("2026-11-10");
    expect(diaValendoDaSessao(true, new Date("2026-11-11T03:30:00Z"))).toBe("2026-11-11");
  });
  it("treino livre não grava dia — não esbarra na chave única", () => {
    expect(diaValendoDaSessao(false, new Date("2026-11-10T12:00:00Z"))).toBeNull();
  });
  it("uma por nível: o nível já usado hoje trava, os outros não", () => {
    expect(podeComecarValendo(["facil"], "facil")).toBe(false);
    expect(podeComecarValendo(["facil"], "medio")).toBe(true);
    expect(podeComecarValendo([], "dificil")).toBe(true);
  });
  it("cancelar devolve a tentativa: só a enviada gasta, a não enviada é retomada (melhoria-886)", () => {
    expect(tentativaDeHoje(null)).toBe("nova");
    expect(tentativaDeHoje({ submittedAt: null })).toBe("retomar");
    expect(tentativaDeHoje({ submittedAt: new Date("2026-11-27T13:00:00Z") })).toBe("usada");
  });
});

describe("mês", () => {
  it("o mês é o de São Paulo", () => {
    expect(mesDoInstante(new Date("2026-12-01T02:00:00Z"))).toBe("2026-11");
    expect(mesDoInstante(new Date("2026-12-01T04:00:00Z"))).toBe("2026-12");
  });
  it("mês anterior vira o ano", () => {
    expect(mesAnterior("2026-01")).toBe("2025-12");
    expect(mesAnterior("2026-11")).toBe("2026-10");
  });
  it("mês fechado é o que acabou (para o certificado)", () => {
    const agora = new Date("2026-11-10T12:00:00Z");
    expect(mesFechado("2026-10", agora)).toBe(true);
    expect(mesFechado("2026-11", agora)).toBe(false);
  });
  it("seletor e nome por extenso", () => {
    expect(mesesParaEscolher("2026-02", 4)).toEqual(["2026-02", "2026-01", "2025-12", "2025-11"]);
    expect(mesPorExtensoLongo("2026-11")).toBe("novembro de 2026");
  });
});

describe("quem pode", () => {
  it("administra: Administrador, Super Admin e o gestor da Tech — não o gestor de outro setor", () => {
    expect(podeAdministrarAcademia(ctx({ role: "ADMIN" }))).toBe(true);
    expect(podeAdministrarAcademia(ctx({ role: "SUPER_ADMIN" }))).toBe(true);
    expect(podeAdministrarAcademia(ctx({ role: "SECTOR_ADMIN", sectors: ["tech"] }))).toBe(true);
    expect(podeAdministrarAcademia(ctx({ role: "SECTOR_ADMIN", sectors: ["fiscal"] }))).toBe(false);
    expect(podeAdministrarAcademia(ctx({ role: "SECTOR_USER", sectors: ["tech"] }))).toBe(false);
    expect(podeAdministrarAcademia(ctx({ role: "READONLY" }))).toBe(false);
  });
  it("faz teste: toda a equipe, menos o Somente leitura, o escritório em somente leitura e o visitante", () => {
    expect(podeFazerTeste(ctx())).toBe(true);
    expect(podeFazerTeste(ctx({ role: "READONLY" }))).toBe(false);
    expect(podeFazerTeste(ctx({ subscriptionReadOnly: true }))).toBe(false);
    expect(podeFazerTeste(ctx({ role: "SUPER_ADMIN", tenantId: "esc-b" }))).toBe(false);
  });
  it("o setor gravado com o resultado: o ativo, se a pessoa é dele; senão o primeiro", () => {
    expect(setorDoResultado(ctx({ sectors: ["fiscal", "bpo"], activeSector: "fiscal" }))).toBe("fiscal");
    expect(setorDoResultado(ctx({ sectors: ["fiscal", "bpo"], activeSector: "dp" }))).toBe("bpo");
    expect(setorDoResultado(ctx({ sectors: [] }))).toBeNull();
    // O setor de origem do admin ganha do ativo (Ajustes Gerais 6D); de outro papel, não vale.
    expect(setorDoResultado(ctx({ role: "SUPER_ADMIN", sectors: [], activeSector: "fiscal", originSector: "tech" }))).toBe("tech");
    expect(setorDoResultado(ctx({ role: "ADMIN", sectors: ["fiscal"], activeSector: "fiscal", originSector: "dp" }))).toBe("dp");
    expect(setorDoResultado(ctx({ role: "SECTOR_USER", sectors: ["fiscal"], activeSector: "fiscal", originSector: "dp" }))).toBe("fiscal");
  });
});

// A administração por nível e o Excluir (04/12/2026, Ajustes Gerais 2, MEL-1073).
describe("o banco da administração", () => {
  it("na ordem da dificuldade, as ativas primeiro e a mais nova no alto", () => {
    const item = (id: string, nivel: "facil" | "medio" | "dificil", ativo: boolean, criadoEm: string) => ({ id, nivel, ativo, criadoEm });
    const ordem = ordemDoBanco([
      item("d1", "dificil", true, "2026-12-01"),
      item("f-off", "facil", false, "2026-12-03"),
      item("m1", "medio", true, "2026-11-01"),
      item("f-velha", "facil", true, "2026-10-01"),
      item("f-nova", "facil", true, "2026-12-02"),
    ]).map((i) => i.id);
    expect(ordem).toEqual(["f-nova", "f-velha", "f-off", "m1", "d1"]);
  });

  it("só o Administrador e o Super Admin excluem; a coordenação desliga", () => {
    expect(podeExcluirDoBanco({ role: "ADMIN" })).toBe(true);
    expect(podeExcluirDoBanco({ role: "SUPER_ADMIN" })).toBe(true);
    expect(podeExcluirDoBanco({ role: "SECTOR_ADMIN" })).toBe(false);
    expect(podeExcluirDoBanco({ role: "SECTOR_USER" })).toBe(false);
    expect(podeExcluirDoBanco({ role: "READONLY" })).toBe(false);
  });

  it("o resumo do nível na linha do bloco", () => {
    const questao = { um: "questão", varios: "questões", feminino: true };
    expect(resumoDoNivel(26, 24, 20, questao)).toEqual({ texto: "24 ativas de 26", abaixo: false });
    expect(resumoDoNivel(14, 14, 20, questao)).toEqual({ texto: "14 ativas · faltam 6 para o mínimo de 20", abaixo: true });
    expect(resumoDoNivel(0, 0, 20, { um: "texto", varios: "textos", feminino: false })).toEqual({ texto: "Nenhum ainda", abaixo: true });
  });
});
