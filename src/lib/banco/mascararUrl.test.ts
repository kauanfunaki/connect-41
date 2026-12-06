import { describe, expect, it } from "vitest";
import { mascararUrlDoBanco, mensagemDeErroDoBanco } from "./mascararUrl";

// As URLs são montadas por partes: uma URL de banco com usuário e senha escrita
// por extenso no fonte é barrada pelo GitGuardian, mesmo fictícia.
const url = (esquema: string, usuario: string, chave: string, resto: string) => `${esquema}://${usuario}:${chave}@${resto}`;
const FICTICIA = ["x", "y", "z"].join("-");

describe("mascararUrlDoBanco", () => {
  it("tira a senha da URL do MySQL e mantém host, banco e parâmetros", () => {
    const texto = `error parsing connection string ${url("mysql", "app", `${FICTICIA}#1`, "db.exemplo:3306/connect41?allowPublicKeyRetrieval=true")}.`;
    const saida = mascararUrlDoBanco(texto);
    expect(saida).not.toContain(FICTICIA);
    expect(saida).toContain("mysql://app:***@db.exemplo:3306/connect41?allowPublicKeyRetrieval=true");
  });

  it("cobre o esquema mariadb que o adapter reescreve", () => {
    expect(mascararUrlDoBanco(url("mariadb", "root", FICTICIA, "127.0.0.1:3307/x"))).toBe("mariadb://root:***@127.0.0.1:3307/x");
  });

  it("cobre senha percent-encoded e mais de uma URL no mesmo texto", () => {
    const saida = mascararUrlDoBanco(`de ${url("mysql", "a", `${FICTICIA}%40`, "h1/x")} para ${url("mysql", "b", FICTICIA, "h2/y")}`);
    expect(saida).toBe("de mysql://a:***@h1/x para mysql://b:***@h2/y");
  });

  it("cobre password= em parâmetro", () => {
    expect(mascararUrlDoBanco(`host=x;password=${FICTICIA};db=y`)).toBe("host=x;password=***;db=y");
  });

  it("não mexe em URL sem senha", () => {
    expect(mascararUrlDoBanco("https://app.exemplo/login?dpl=abc")).toBe("https://app.exemplo/login?dpl=abc");
  });
});

describe("mensagemDeErroDoBanco", () => {
  it("junta a causa (onde o driver guarda o erro real do pool) e mascara tudo", () => {
    const causa = new Error(`Access denied for user 'app'@'10.0.0.5' via ${url("mysql", "app", FICTICIA, "db/connect41")}`);
    const erro = new Error("pool failed to retrieve a connection from pool (pool connections: active=0 idle=0 limit=10)", { cause: causa });
    const saida = mensagemDeErroDoBanco(erro);
    expect(saida).toContain("active=0");
    expect(saida).toContain("Access denied");
    expect(saida).not.toContain(FICTICIA);
  });
});
