import { describe, expect, it } from "vitest";
import { contagemDasAbas, momentoDoAcesso } from "./acessos";
import type { TipoDeEvento } from "./tiposDeEvento";

describe("a contagem das abas", () => {
  it("Acessos e Exclusões pelo tipo; a Atividade é tudo menos acesso, com as exclusões e a IA", () => {
    const porTipo = new Map<TipoDeEvento, number>([
      ["acesso", 73],
      ["cadastros", 1000],
      ["exclusoes", 14],
      ["ia", 197],
    ]);
    expect(contagemDasAbas(porTipo)).toEqual({ atividade: 1211, acessos: 73, exclusoes: 14 });
  });

  it("sem nada, tudo zero", () => {
    expect(contagemDasAbas(new Map())).toEqual({ atividade: 0, acessos: 0, exclusoes: 0 });
  });
});

describe("a coluna Acesso da aba Acessos", () => {
  it("entrou e saiu, no Connect e no portal", () => {
    expect(momentoDoAcesso("auth.login", true)).toBe("entrou");
    expect(momentoDoAcesso("auth.portal.login", null)).toBe("entrou");
    expect(momentoDoAcesso("auth.logout", null)).toBe("saiu");
    expect(momentoDoAcesso("auth.portal.logout", true)).toBe("saiu");
  });

  it("a tentativa recusada e o bloqueio são 'Recusada'", () => {
    expect(momentoDoAcesso("auth.login_falhou", false)).toBe("recusada");
    expect(momentoDoAcesso("auth.login_bloqueado", false)).toBe("recusada");
    expect(momentoDoAcesso("auth.portal.login_falhou", false)).toBe("recusada");
    expect(momentoDoAcesso("auth.login", false)).toBe("recusada");
  });

  it("o resto dos eventos de acesso fica com a frase, a não ser que tenha dado errado", () => {
    expect(momentoDoAcesso("auth.senha_pedida", true)).toBeNull();
    expect(momentoDoAcesso("auth.escritorio.troca", null)).toBeNull();
    expect(momentoDoAcesso("auth.senha_redefinida", false)).toBe("recusada");
    expect(momentoDoAcesso("empresa.update", false)).toBeNull();
  });
});
