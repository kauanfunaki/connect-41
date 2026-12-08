import { describe, expect, it } from "vitest";
import { PADRAO_DO_EMAIL, PADRAO_DO_TELEFONE, emailValido, mascararTelefone, telefoneGravado, telefoneValido } from "./contato";

// Notion 07/12/2026, ponto 7: telefone e e-mail do contato conferidos.
describe("telefone do contato", () => {
  it("mascara enquanto digita, do DDD ao traço", () => {
    expect(mascararTelefone("")).toBe("");
    expect(mascararTelefone("4")).toBe("(4");
    expect(mascararTelefone("41")).toBe("(41");
    expect(mascararTelefone("419")).toBe("(41) 9");
    expect(mascararTelefone("413333")).toBe("(41) 3333");
    expect(mascararTelefone("4133331")).toBe("(41) 3333-1");
    expect(mascararTelefone("4133332222")).toBe("(41) 3333-2222");
    expect(mascararTelefone("41999998888")).toBe("(41) 99999-8888");
  });

  it("tira letra e o que passa de 11 dígitos", () => {
    expect(mascararTelefone("abc41x9999 98888 77")).toBe("(41) 99999-8888");
  });

  it("Backspace no fim tira dígito, não fica preso no traço", () => {
    expect(mascararTelefone("(41) 3333-")).toBe("(41) 3333");
    expect(mascararTelefone("(41) ")).toBe("(41");
  });

  it("vale com 10 ou 11 dígitos e sem letra", () => {
    expect(telefoneValido("(41) 3333-2222")).toBe(true);
    expect(telefoneValido("41 99999 8888")).toBe(true);
    expect(telefoneValido("3333-2222")).toBe(false);
    expect(telefoneValido("(41) 9999-888x")).toBe(false);
    expect(telefoneValido("telefone")).toBe(false);
  });

  it("grava com a máscara", () => {
    expect(telefoneGravado("41999998888")).toBe("(41) 99999-8888");
    expect(telefoneGravado("123")).toBeNull();
  });

  it("o pattern do campo aceita o texto mascarado", () => {
    const re = new RegExp(`^(?:${PADRAO_DO_TELEFONE})$`);
    expect(re.test("(41) 3333-2222")).toBe(true);
    expect(re.test("(41) 99999-8888")).toBe(true);
    expect(re.test("(41) 9999")).toBe(false);
  });
});

describe("e-mail do contato", () => {
  it("pede @ e ponto no domínio, sem espaço", () => {
    expect(emailValido("contato@exemplo.test")).toBe(true);
    expect(emailValido("nome.sobrenome@empresa.com.br")).toBe(true);
    expect(emailValido("sem-arroba")).toBe(false);
    expect(emailValido("contato@exemplo")).toBe(false);
    expect(emailValido("com espaco@exemplo.test")).toBe(false);
    expect(emailValido("contato@exemplo.t")).toBe(false);
  });

  it("o pattern do campo é a mesma regra", () => {
    const re = new RegExp(`^(?:${PADRAO_DO_EMAIL})$`, "v");
    for (const e of ["contato@exemplo.test", "nome.sobrenome@empresa.com.br", "sem-arroba", "contato@exemplo", "contato@exemplo.t"]) {
      expect(re.test(e)).toBe(emailValido(e));
    }
  });
});
