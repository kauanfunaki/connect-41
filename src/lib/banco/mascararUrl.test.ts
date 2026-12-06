import { describe, expect, it } from "vitest";
import { mascararUrlDoBanco, mensagemDeErroDoBanco } from "./mascararUrl";

describe("mascararUrlDoBanco", () => {
  it("tira a senha da URL do MySQL e mantém host, banco e parâmetros", () => {
    const texto = "error parsing connection string mysql://app:S3gr#do@db.exemplo:3306/connect41?allowPublicKeyRetrieval=true.";
    const saida = mascararUrlDoBanco(texto);
    expect(saida).not.toContain("S3gr#do");
    expect(saida).toContain("mysql://app:***@db.exemplo:3306/connect41?allowPublicKeyRetrieval=true");
  });

  it("cobre o esquema mariadb que o adapter reescreve", () => {
    expect(mascararUrlDoBanco("mariadb://root:abc@127.0.0.1:3307/x")).toBe("mariadb://root:***@127.0.0.1:3307/x");
  });

  it("cobre senha percent-encoded e mais de uma URL no mesmo texto", () => {
    const saida = mascararUrlDoBanco("de mysql://a:p%40ss@h1/x para mysql://b:outra@h2/y");
    expect(saida).toBe("de mysql://a:***@h1/x para mysql://b:***@h2/y");
  });

  it("cobre password= em parâmetro", () => {
    expect(mascararUrlDoBanco("host=x;password=segredo;db=y")).toBe("host=x;password=***;db=y");
  });

  it("não mexe em URL sem senha", () => {
    expect(mascararUrlDoBanco("https://app.exemplo/login?dpl=abc")).toBe("https://app.exemplo/login?dpl=abc");
  });
});

describe("mensagemDeErroDoBanco", () => {
  it("junta a causa (onde o driver guarda o erro real do pool) e mascara tudo", () => {
    const causa = new Error("Access denied for user 'app'@'10.0.0.5' via mysql://app:xyz@db/connect41");
    const erro = new Error("pool failed to retrieve a connection from pool (pool connections: active=0 idle=0 limit=10)", { cause: causa });
    const saida = mensagemDeErroDoBanco(erro);
    expect(saida).toContain("active=0");
    expect(saida).toContain("Access denied");
    expect(saida).not.toContain("xyz");
  });
});
