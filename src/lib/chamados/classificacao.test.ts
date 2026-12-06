import { beforeEach, describe, expect, it, vi } from "vitest";
const m = vi.hoisted(() => ({ gerar: vi.fn() }));
vi.mock("@/lib/ai", () => ({ gerarEstruturado: m.gerar }));
import { categoriasNaEntrada, classificar, PROMPT_CLASSIFICACAO, semANomeDaCategoria } from "./classificacao";
import { categoriaSchema, dadosSchema } from "./regras";
import { categoriasClassificaveis, caminhoDaCategoria, CATALOGO_DE_CHAMADOS, DICA_DO_QUE_E_NOVO, DICAS_DAS_CATEGORIAS, QUANDO_USAR } from "./catalogo";
const cat = (id: string, name: string, parentId: string | null = null, active = true) => ({ ...categoriaSchema.parse({ name, parentId, active }), id });
const cats = [cat("d", "Desenvolvimento"), cat("bug", "Bug | Correção", "d"), cat("i", "Infraestrutura"), cat("senha", "Acesso | Senhas", "i"), cat("s", "Suporte"), cat("treino", "Treinamento", "s"), cat("off", "Desativada", "s", false), cat("pending", "A classificar")];
const c = { tenantId: "t", userId: "u", ticketId: "chamado" }, dados = dadosSchema.parse({ title: "Esqueci minha senha", description: "Preciso recuperar a senha de acesso ao sistema.", categoryId: "pending", requesterSectorCode: "fiscal" });
beforeEach(() => { vi.clearAllMocks(); m.gerar.mockResolvedValue({ valor: { categoryId: "senha", reason: "Recuperação de senha" }, origem: "principal" }); });
describe("classificação automática", () => {
  it("usa apenas folhas ativas da lista e registra a chamada no chamado, como efeito do sistema", async () => {
    expect(categoriasClassificaveis(cats).map(c => c.id)).toEqual(["bug", "senha", "treino"]);
    expect(await classificar(c, dados, cats)).toMatchObject({ categoryId: "senha", origem: "principal", falha: null });
    const p = m.gerar.mock.calls[0][0]; expect(p.schema.properties.categoryId.anyOf[0].enum).toEqual(["bug", "senha", "treino"]);
    expect(JSON.parse(p.texto).categorias[1].caminho).toBe("Infraestrutura › Acesso | Senhas"); expect(p.store).toBe(false);
    expect(p.contexto).toEqual({ trigger: "SISTEMA", userId: "u", entityType: "HelpdeskTicket", entityId: "chamado" });
  });
  it("leva os exemplos do histórico com o caminho, só os de categoria que pode ser escolhida (melhoria-766)", async () => {
    await classificar(c, dados, cats, [{ pedido: "Recuperar a senha do e-mail", categoryId: "senha" }, { pedido: "Grupo", categoryId: "d" }, { pedido: "Desativada", categoryId: "off" }]);
    expect(JSON.parse(m.gerar.mock.calls[0][0].texto).exemplos).toEqual([{ pedido: "Recuperar a senha do e-mail", categoryId: "senha", caminho: "Infraestrutura › Acesso | Senhas" }]);
    await classificar(c, dados, cats);
    expect(JSON.parse(m.gerar.mock.calls[1][0].texto)).not.toHaveProperty("exemplos");
    expect(m.gerar.mock.calls[1][0].sistema).toContain("sistema contábil Domínio");
  });
  it("devolve o título sugerido e o exige no esquema estrito", async () => {
    m.gerar.mockResolvedValue({ valor: { categoryId: "senha", reason: "Senha", title: "Recuperar senha do sistema" }, origem: "principal" });
    expect((await classificar(c, dados, cats)).title).toBe("Recuperar senha do sistema");
    expect(m.gerar.mock.calls[0][0].schema.required).toContain("title");
  });
  it("devolve as tags sugeridas, limpas e sem repetição", async () => {
    m.gerar.mockResolvedValue({ valor: { categoryId: "senha", reason: "Senha", title: "Recuperar senha", tags: [" Senha ", "senha", "", "ERP", "a".repeat(61), "vpn", "e-mail", "acesso", "extra"] }, origem: "principal" });
    // "acesso" repete a categoria (Acesso | Senhas) e sai antes do corte em cinco (04/12/2026).
    expect((await classificar(c, dados, cats)).tags).toEqual(["senha", "erp", "vpn", "e-mail", "extra"]);
    expect(m.gerar.mock.calls[0][0].schema.required).toContain("tags");
    m.gerar.mockRejectedValue(new Error("fora")); expect((await classificar(c, dados, cats)).tags).toEqual([]);
  });
  it.each(["d", "off", "pending", "outro-escritorio"])("não aceita grupo, categoria inválida ou desativada, e conta como falha: %s", async categoryId => {
    m.gerar.mockResolvedValue({ valor: { categoryId, reason: "Teste" } });
    expect(await classificar(c, dados, cats)).toMatchObject({ categoryId: null, falha: "A IA devolveu uma categoria fora da lista." });
  });
  it("separa a falta de contexto da falha: a IA respondeu sem categoria", async () => {
    m.gerar.mockResolvedValue({ valor: { categoryId: null, reason: "Não dá para saber se é ajuste ou sistema novo.", title: "Conversor de planilhas", tags: ["planilhas"] } });
    expect(await classificar(c, dados, cats)).toEqual({ categoryId: null, reason: "Não dá para saber se é ajuste ou sistema novo.", title: "Conversor de planilhas", tags: ["planilhas"], origem: "principal", falha: null });
  });
  it("em falha do provedor, guarda o motivo para o log e nunca o põe na justificativa", async () => {
    m.gerar.mockRejectedValue(new Error("OpenAI indisponível (HTTP 429).")); const r = await classificar(c, dados, cats);
    expect(r).toMatchObject({ categoryId: null, reason: "", origem: null, falha: "OpenAI indisponível (HTTP 429)." });
    m.gerar.mockRejectedValue(new SyntaxError('Unexpected token "conteúdo do chamado"')); expect((await classificar(c, dados, cats)).falha).toBe("resposta da IA fora do formato JSON");
    m.gerar.mockResolvedValue({ valor: {} }); expect(await classificar(c, dados, cats)).toMatchObject({ categoryId: null, falha: "resposta da IA fora do esquema esperado" });
  });
  it("sem categorias ativas, falha sem chamar a IA", async () => {
    expect((await classificar(c, dados, [cat("pending", "A classificar")])).falha).toContain("Sem categorias");
    expect(m.gerar).not.toHaveBeenCalled();
  });
  it("mantém as 27 categorias (24 da referência e 3 do histórico do Hub) e os três grupos, com caminho legível", () => {
    expect(Object.keys(CATALOGO_DE_CHAMADOS)).toEqual(["Desenvolvimento", "Infraestrutura", "Suporte"]);
    expect(Object.values(CATALOGO_DE_CHAMADOS).flat()).toHaveLength(27);
    expect(CATALOGO_DE_CHAMADOS.Suporte).toEqual(expect.arrayContaining(["Sistema Domínio", "Acessórias | E-mails e Tarefas"]));
    expect(CATALOGO_DE_CHAMADOS.Infraestrutura).toContain("Certificado Digital | Assinadores");
    expect(caminhoDaCategoria(cats, "treino")).toBe("Suporte › Treinamento");
    expect(categoriasClassificaveis([cat("pai", "Pai", null, false), cat("filho", "Filho", "pai")])).toEqual([]);
  });
  it("separa função nova em sistema existente, robô novo e sistema novo (BUG-1013)", () => {
    // As três categorias citadas na dica existem no catálogo com esse nome exato.
    for (const nome of ["Nova Funcionalidade", "Nova Automação", "Nova Plataforma | Sistema Interno"]) {
      expect(CATALOGO_DE_CHAMADOS.Desenvolvimento).toContain(nome);
      expect(DICA_DO_QUE_E_NOVO).toContain(`"${nome}"`);
    }
    expect(DICA_DO_QUE_E_NOVO).toMatch(/sistema que já existe \(o Connect[^)]*\) vai em "Nova Funcionalidade"/);
    expect(DICA_DO_QUE_E_NOVO).toMatch(/robô, RPA ou script novo.*vai em "Nova Automação"/);
    expect(DICA_DO_QUE_E_NOVO).toMatch(/"Nova Plataforma \| Sistema Interno" é só um sistema novo, feito do zero/);
    expect(DICAS_DAS_CATEGORIAS).toContain(DICA_DO_QUE_E_NOVO);
    expect(PROMPT_CLASSIFICACAO).toContain(DICA_DO_QUE_E_NOVO);
    expect(PROMPT_CLASSIFICACAO).toContain("funções novas em sistemas existentes");
    // Os exemplos do histórico do Hub não passam por cima da dica.
    expect(PROMPT_CLASSIFICACAO).toContain("as dicas acima valem mais que os exemplos");
  });
  // 04/12/2026, bateria da Ceci: "automatizar" e "robô" no pedido puxavam para Nova Automação.
  it("decide pelo onde, não pela palavra: automatizar e robô dentro do Connect são Nova Funcionalidade", () => {
    expect(DICA_DO_QUE_E_NOVO).toContain("o que decide é ONDE a coisa acontece");
    expect(DICA_DO_QUE_E_NOVO).toMatch(/mesmo quando o pedido diz "automatizar", "automático", "sozinho" ou "robô"/);
    expect(DICA_DO_QUE_E_NOVO).not.toMatch(/Automação[^;]*mandar e-mail/);
    expect(PROMPT_CLASSIFICACAO).toContain("Decida pelo quando");
  });
  it("manda o quando de cada categoria do catálogo padrão, e nada para a que o escritório criou", async () => {
    for (const folha of Object.values(CATALOGO_DE_CHAMADOS).flat()) expect(QUANDO_USAR[folha], folha).toBeTruthy();
    expect(QUANDO_USAR["Nova Funcionalidade"]).toMatch(/DENTRO do Connect/);
    expect(QUANDO_USAR["Nova Automação"]).toMatch(/FORA dos nossos sistemas/);
    const proprias = [...cats, cat("minha", "Pedido do escritório", "s")];
    expect(categoriasNaEntrada(categoriasClassificaveis(proprias), proprias)).toEqual([
      { categoryId: "bug", caminho: "Desenvolvimento › Bug | Correção", quando: QUANDO_USAR["Bug | Correção"] },
      { categoryId: "senha", caminho: "Infraestrutura › Acesso | Senhas", quando: QUANDO_USAR["Acesso | Senhas"] },
      { categoryId: "treino", caminho: "Suporte › Treinamento", quando: QUANDO_USAR.Treinamento },
      { categoryId: "minha", caminho: "Suporte › Pedido do escritório" },
    ]);
    await classificar(c, dados, cats);
    expect(JSON.parse(m.gerar.mock.calls[0][0].texto).categorias[1].quando).toBe(QUANDO_USAR["Acesso | Senhas"]);
  });
  it("tira a tag que só repete a categoria escolhida", async () => {
    expect(semANomeDaCategoria(["acesso", "senhas", "acesso | senhas", "connect"], "Acesso | Senhas")).toEqual(["connect"]);
    // Sem olhar acento (05/12/2026).
    expect(semANomeDaCategoria(["relatorios", "faturamento"], "Relatórios")).toEqual(["faturamento"]);
    m.gerar.mockResolvedValue({ valor: { categoryId: "senha", reason: "Senha", title: "Recuperar a senha", tags: ["senhas", "connect"] } });
    expect((await classificar(c, dados, cats)).tags).toEqual(["connect"]);
  });
  // 05/12/2026, bateria da Ceci: com o quando, "automatizar no Connect" ainda saía Nova Automação.
  it("pede onde o pedido acontece antes da categoria; dito dentro do Connect, Nova Automação vira Nova Funcionalidade", async () => {
    const comNovas = [...cats, cat("auto", "Nova Automação", "d"), cat("func", "Nova Funcionalidade", "d")];
    m.gerar.mockResolvedValue({ valor: { onde: "dentro", categoryId: "auto", reason: "Automação no Connect", title: "Aviso de férias", tags: [] } });
    expect(await classificar(c, dados, comNovas)).toMatchObject({ categoryId: "func", falha: null });
    const p = m.gerar.mock.calls[0][0];
    // 05/12/2026, rodada 3: o motivo vem antes da categoria, e a pergunta sobre o que já existe é nao_e_novo.
    expect(Object.keys(p.schema.properties).slice(0, 3)).toEqual(["onde", "reason", "categoryId"]);
    expect(p.sistema).toContain("mesmo que cite o Connect ou o portal");
    expect(p.schema.required).toContain("onde");
    expect(p.sistema).toContain("Em onde, decida ANTES da categoria");
    m.gerar.mockResolvedValue({ valor: { onde: "fora", categoryId: "auto", reason: "Robô no site da prefeitura", title: "Robô", tags: [] } });
    expect((await classificar(c, dados, comNovas)).categoryId).toBe("auto");
    // Sem Nova Funcionalidade no escritório, fica o que a IA escolheu.
    m.gerar.mockResolvedValue({ valor: { onde: "dentro", categoryId: "auto", reason: "x", title: "x", tags: [] } });
    expect((await classificar(c, dados, [...cats, cat("auto", "Nova Automação", "d")])).categoryId).toBe("auto");
  });
});
