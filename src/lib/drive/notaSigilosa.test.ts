import { describe, expect, it } from "vitest";
import type { AuthContext } from "@/lib/auth/context";
import { lerNotaSigilosa, podeEditarNotaSigilosa, podeVerNotaSigilosa, separarSenhaDoNome, TAMANHO_MAXIMO_DA_NOTA } from "./notaSigilosa";

// Nomes inventados: nenhum é de cliente, e os valores são de mentira.

const ctx = (role: AuthContext["role"], sectors: string[], extra: Partial<AuthContext> = {}): AuthContext => ({
  userId: "u",
  tenantId: "t",
  homeTenantId: "t",
  role,
  sectors,
  subscriptionReadOnly: false,
  canSelfRegularizeSubscription: false,
  activeSector: null,
  ...extra,
});

describe("quem vê e quem edita a nota sigilosa", () => {
  it("a Controladoria vê e edita", () => {
    expect(podeVerNotaSigilosa(ctx("SECTOR_USER", ["controladoria"]))).toBe(true);
    expect(podeEditarNotaSigilosa(ctx("SECTOR_USER", ["controladoria"]))).toBe(true);
    // Com dois setores, um deles a Controladoria.
    expect(podeEditarNotaSigilosa(ctx("SECTOR_ADMIN", ["fiscal", "controladoria"]))).toBe(true);
  });

  it("quem tem um ou dois setores sem a Controladoria não vê nem edita", () => {
    for (const setores of [["fiscal"], ["fiscal", "dp"]]) {
      expect(podeVerNotaSigilosa(ctx("SECTOR_USER", setores))).toBe(false);
      expect(podeEditarNotaSigilosa(ctx("SECTOR_ADMIN", setores))).toBe(false);
    }
  });

  it("administrador, super admin e Diretoria fora da Controladoria não veem (a régua de 'vê tudo' não vale aqui)", () => {
    for (const role of ["ADMIN", "SUPER_ADMIN", "READONLY"] as const) {
      expect(podeVerNotaSigilosa(ctx(role, []))).toBe(false);
      expect(podeEditarNotaSigilosa(ctx(role, ["fiscal"]))).toBe(false);
    }
  });

  it("administrador que é da Controladoria vê e edita", () => {
    expect(podeEditarNotaSigilosa(ctx("ADMIN", ["controladoria"]))).toBe(true);
  });

  it("a Diretoria da Controladoria vê, mas não edita; assinatura em somente leitura também não edita", () => {
    expect(podeVerNotaSigilosa(ctx("READONLY", ["controladoria"]))).toBe(true);
    expect(podeEditarNotaSigilosa(ctx("READONLY", ["controladoria"]))).toBe(false);
    expect(podeEditarNotaSigilosa(ctx("SECTOR_USER", ["controladoria"], { subscriptionReadOnly: true }))).toBe(false);
  });
});

describe("lerNotaSigilosa", () => {
  it("vazio apaga; tira os espaços das pontas; recusa acima do teto", () => {
    expect(lerNotaSigilosa("  ")).toEqual({ ok: true, texto: null });
    expect(lerNotaSigilosa(null)).toEqual({ ok: true, texto: null });
    expect(lerNotaSigilosa("  abc  ")).toEqual({ ok: true, texto: "abc" });
    expect(lerNotaSigilosa("x".repeat(TAMANHO_MAXIMO_DA_NOTA)).ok).toBe(true);
    expect(lerNotaSigilosa("x".repeat(TAMANHO_MAXIMO_DA_NOTA + 1)).ok).toBe(false);
  });
});

describe("separarSenhaDoNome", () => {
  const casos: [string, string][] = [
    ["extrato senha 0000.pdf", "extrato.pdf"],
    ["Extrato SENHA 0000.PDF", "Extrato.PDF"],
    ["extrato senha: ab12.pdf", "extrato.pdf"],
    ["extrato senha:ab12.pdf", "extrato.pdf"],
    ["extrato senha=ab12.pdf", "extrato.pdf"],
    ["extrato sen. 9999.pdf", "extrato.pdf"],
    ["extrato sen.9999.pdf", "extrato.pdf"],
    ["boleto pwd xy9.pdf", "boleto.pdf"],
    ["boleto pass 4321.zip", "boleto.zip"],
    ["extrato_senha_0000_marco.pdf", "extrato_marco.pdf"],
    ["extrato-senha-0000-marco.pdf", "extrato-marco.pdf"],
    ["extrato - senha 0000 - marco.pdf", "extrato - marco.pdf"],
    ["extrato (senha 0000).pdf", "extrato.pdf"],
    ["extrato [pwd: 0000] marco.xlsx", "extrato marco.xlsx"],
    ["extrato senha 0000 marco 2026.pdf", "extrato marco 2026.pdf"],
    ["senha 0000.pdf", "arquivo.pdf"],
    ["extrato senha 0000", "extrato"],
  ];
  it.each(casos)("%s → %s", (original, limpo) => {
    expect(separarSenhaDoNome(original)).toEqual({ nomeLimpo: limpo, temSenha: true });
  });

  it("o nome limpo não guarda o valor", () => {
    const { nomeLimpo } = separarSenhaDoNome("extrato senha k7q2z.pdf");
    expect(nomeLimpo).not.toMatch(/k7q2z/);
  });

  const semSenha = [
    "passaporte 0000.pdf",
    "senhas do banco.pdf",
    "contrato social.pdf",
    "senha.pdf",
    "relatorio compass 2026.pdf",
    "sensor 12.pdf",
  ];
  it.each(semSenha)("%s fica como está", (nome) => {
    expect(separarSenhaDoNome(nome)).toEqual({ nomeLimpo: nome, temSenha: false });
  });
});
