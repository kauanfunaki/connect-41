import { describe, expect, it } from "vitest";
import { casosParecidos, categoriaDoConnect, palavrasDoTexto } from "./historico";

// O histórico de chamados do Hub como casos para a triagem (17/11/2026).

describe("casosParecidos (melhoria-766)", () => {
  const casos = [
    { titulo: "Atualizar Domínio do estagiário", resumo: "Atualização do sistema Domínio na máquina", tags: ["domínio", "atualização"], categoryId: "dominio" },
    { titulo: "Domínio travando ao gerar relatório", resumo: "O Domínio trava ao gerar demonstrativos", tags: ["domínio", "travamento"], categoryId: "dominio" },
    { titulo: "Incluir e-mail no Acessórias", resumo: "Incluir e-mail da empresa no Acessórias", tags: ["acessórias", "e-mail"], categoryId: "acessorias" },
    { titulo: "Impressora com erro", resumo: "A impressora não imprime", tags: ["impressora"], categoryId: "hardware" },
    { titulo: "Instalar assinador da Junta", resumo: "Instalar o assinador da Junta Comercial no PC", tags: ["assinador", "certificado"], categoryId: "certificado" },
  ];

  it("traz primeiro os casos com mais palavras em comum, sem acento e sem as palavras vazias", () => {
    const r = casosParecidos("Preciso que atualizem o Dominio da minha máquina", casos);
    expect(r[0]).toEqual({ pedido: "Atualização do sistema Domínio na máquina", categoryId: "dominio" });
    expect(r.map((e) => e.categoryId)).not.toContain("hardware");
  });

  it("sem palavra em comum, ou só com palavra vazia, nenhum exemplo", () => {
    expect(casosParecidos("Preciso de ajuda, por favor", casos)).toEqual([]);
    expect(casosParecidos("", casos)).toEqual([]);
    expect(casosParecidos("Domínio", [])).toEqual([]);
  });

  it("respeita o limite e usa o título quando não há resumo", () => {
    const muitos = Array.from({ length: 8 }, (_, i) => ({ titulo: `Acessórias: incluir e-mail ${i}`, resumo: null, tags: ["acessórias"], categoryId: "acessorias" }));
    const r = casosParecidos("incluir e-mail no acessórias", [...muitos, ...casos], 3);
    expect(r).toHaveLength(3);
    expect(r.every((e) => e.categoryId === "acessorias")).toBe(true);
  });

  it("as palavras que contam", () => {
    expect([...palavrasDoTexto("O Domínio NÃO abre, erro 404 no PC")]).toEqual(["dominio", "abre", "erro"]);
  });
});

describe("categoriaDoConnect", () => {
  const opcoes = [
    { id: "a", nome: "Sistema Travando | Erro", caminho: "Suporte › Sistema Travando | Erro" },
    { id: "b", nome: "Acesso | Senhas", caminho: "Infraestrutura › Acesso | Senhas" },
    { id: "c", nome: "Relatórios", caminho: "Suporte › Relatórios" },
    { id: "d", nome: "Relatórios", caminho: "Desenvolvimento › Relatórios" },
  ];
  it("casa pelo caminho, sem diferença de maiúscula e acento", () => {
    expect(categoriaDoConnect("SUPORTE › Sistema Travando | Erro", opcoes)).toBe("a");
    expect(categoriaDoConnect("INFRAESTRUTURA › ACESSO | SENHAS", opcoes)).toBe("b");
  });
  it("sem o caminho, vale a folha quando só uma tem o nome", () => {
    expect(categoriaDoConnect("TI › Acesso | Senhas", opcoes)).toBe("b");
    expect(categoriaDoConnect("Outro › Relatorios", opcoes)).toBeNull();
    expect(categoriaDoConnect("Feedback", opcoes)).toBeNull();
  });
});
