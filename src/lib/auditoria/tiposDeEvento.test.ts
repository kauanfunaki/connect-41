import { describe, expect, it } from "vitest";
import { codigosDoTipoDeEvento, ehTipoDeEvento, tipoDoEvento } from "./tiposDeEvento";

describe("tipo de evento da Auditoria em formato de log", () => {
  it("entrada, saída e senha são Acesso; o acesso a escritório é Permissões", () => {
    expect(tipoDoEvento("auth.login")).toBe("acesso");
    expect(tipoDoEvento("auth.portal.login_falhou")).toBe("acesso");
    expect(tipoDoEvento("auth.escritorio.troca")).toBe("acesso");
    expect(tipoDoEvento("auth.escritorio.acesso_concedido")).toBe("permissoes");
    expect(tipoDoEvento("auth.escritorio.criado")).toBe("permissoes");
  });

  it("download é Arquivos antes de ser da área; exportação é Exportações", () => {
    expect(tipoDoEvento("folha.download.holerites")).toBe("arquivos");
    expect(tipoDoEvento("dre.exportacao.planilha_bpo")).toBe("exportacoes");
    expect(tipoDoEvento("contabil.core.exportacao.gerada")).toBe("exportacoes");
    expect(tipoDoEvento("financeiro.dominio.exported")).toBe("exportacoes");
    expect(tipoDoEvento("auditoria.exportacao.log")).toBe("exportacoes");
  });

  it("papel, setor, acesso ao portal e token são Permissões", () => {
    expect(tipoDoEvento("user.update")).toBe("permissoes");
    expect(tipoDoEvento("user.password_set")).toBe("permissoes");
    expect(tipoDoEvento("sector.update")).toBe("permissoes");
    expect(tipoDoEvento("portal.user.created")).toBe("permissoes");
    expect(tipoDoEvento("token_pessoal.create")).toBe("permissoes");
  });

  it("a exclusão de cadastro é Exclusões, mesmo de usuário", () => {
    expect(tipoDoEvento("company.delete")).toBe("exclusoes");
    expect(tipoDoEvento("user.delete")).toBe("exclusoes");
  });

  it("IA, configurações e o resto, Cadastros", () => {
    expect(tipoDoEvento("tenant.ai.update")).toBe("ia");
    expect(tipoDoEvento("ia.chat.encaminhada")).toBe("ia");
    expect(tipoDoEvento("tenant.smtp.update")).toBe("configuracoes");
    expect(tipoDoEvento("user.self_update")).toBe("configuracoes");
    expect(tipoDoEvento("financeiro.entry.reversed")).toBe("cadastros");
  });

  it("o filtro no banco pega só os códigos do tipo", () => {
    expect(codigosDoTipoDeEvento(["auth.login", "company.delete", "folha.download.rpa"], "arquivos")).toEqual(["folha.download.rpa"]);
  });

  it("só os tipos conhecidos valem na URL", () => {
    expect(ehTipoDeEvento("acesso")).toBe(true);
    expect(ehTipoDeEvento("criou")).toBe(false);
    expect(ehTipoDeEvento(null)).toBe(false);
  });
});
