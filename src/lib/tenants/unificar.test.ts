import { readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { lerEsquema } from "@/lib/exclusao/lerEsquema";
import {
  FORMATO_DO_SLUG,
  NOME_NOVO,
  TABELA_DOS_SLUGS_ANTERIORES,
  TIPOS_DE_TEXTO,
  bloqueioDosSlugsAnteriores,
  checagemDeColunaSolta,
  checagensDeFora,
  conferirNovosDados,
  conferirTenants,
  dependenciasDoCnpj,
  dependenciasDoSlug,
  formatarCnpj,
  grafoDoEsquema,
  juntarComOBanco,
  lerArgumentos,
  linhasComOSlug,
  normalizarNome,
  oQueMuda,
  planoDaExclusao,
  sqlDeAnular,
  sqlDeApagar,
  sqlDeContar,
  sqlDeProcurarTexto,
  slugsAnterioresDaTroca,
  trechosDeLinkComOSlug,
  usuariosDoApagado,
  validarNovoCnpj,
  validarNovoSlug,
  type Pendencia,
  type TenantResumido,
  type Aresta,
  type Grafo,
  type Tabela,
  type TenantLido,
} from "./unificar";

// Os helpers do script scripts/tenants/unificar-41.ts (Notion 07/12, ponto 18,
// MIG-1195). Nada aqui toca em banco: o plano sai do schema e de grafos montados
// à mão, e o SQL é conferido como texto.

const ID = "tenant-a";
const conta = (sql: string) => (sql.match(/\?/g) ?? []).length;

/** CNPJs inventados (os 12 primeiros dígitos à toa, os 2 verificadores calculados): nada de número de verdade no repositório público. */
function cnpjDeTeste(doze: string): string {
  const dv = (base: string) => {
    const pesos = base.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const resto = [...base].reduce((s, d, i) => s + Number(d) * pesos[i], 0) % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  const treze = doze + dv(doze);
  return treze + dv(treze);
}
const CNPJ_A = cnpjDeTeste("123456780001");
const CNPJ_B = cnpjDeTeste("876543210001");
const CNPJ_C = cnpjDeTeste("102030400001");

function grafo(tabelas: [string, boolean][], arestas: Partial<Aresta>[]): Grafo {
  return {
    tabelas: new Map(tabelas.map(([tabela, temTenant]): [string, Tabela] => [tabela, { tabela, modelo: tabela, temTenant }])),
    arestas: arestas.map((a) => ({ de: "", colunas: [], para: "", referencias: ["id"], opcional: false, origem: "esquema", ...a }) as Aresta),
  };
}

describe("o plano no schema de verdade", () => {
  const esquema = lerEsquema(readFileSync(path.join(process.cwd(), "prisma", "schema.prisma"), "utf8"));
  const g = grafoDoEsquema(esquema);
  const plano = planoDaExclusao(g);
  const indice = new Map(plano.passos.map((p, i) => [p.tabela, i]));

  it("sem ciclo nem autorrelação obrigatória", () => {
    expect(plano.problemas).toEqual([]);
  });

  it("toda tabela com tenantId está no plano, e a dos tenants não", () => {
    const comTenant = [...g.tabelas.values()].filter((t) => t.temTenant).map((t) => t.tabela);
    expect(comTenant.filter((t) => !indice.has(t))).toEqual([]);
    expect(indice.has("tenants")).toBe(false);
  });

  it("a filha sai antes da mãe", () => {
    const fora = g.arestas.filter((a) => a.de !== a.para && indice.has(a.de) && indice.has(a.para) && indice.get(a.de)! > indice.get(a.para)!);
    expect(fora.map((a) => `${a.de} → ${a.para}`)).toEqual([]);
  });

  it("as filhas sem tenantId entram pelo caminho das chaves", () => {
    const etapas = plano.passos.find((p) => p.tabela === "pipeline_stages");
    expect(etapas?.filtro).toMatchObject({ tipo: "via", caminhos: [{ coluna: "pipelineId", para: "pipelines", referencia: "id" }] });
  });

  it("o que fica de fora não tem tenantId nem caminho até ele", () => {
    const noPlano = new Set(plano.passos.map((p) => p.tabela));
    for (const t of plano.globais) {
      expect(g.tabelas.get(t)?.temTenant).toBe(false);
      expect(g.arestas.some((a) => a.de === t && noPlano.has(a.para) && a.colunas.length === 1)).toBe(false);
    }
    expect(plano.globais).toContain("subscription_plans");
  });

  it("as sessões e os links de troca de senha saem com o usuário, mesmo sem chave estrangeira", () => {
    expect(plano.passos.find((p) => p.tabela === "refresh_tokens")?.filtro).toMatchObject({ tipo: "via", caminhos: [{ coluna: "userId", para: "users" }] });
    const links = plano.passos.find((p) => p.tabela === "password_reset_tokens")?.filtro;
    expect(links?.tipo === "via" && links.caminhos.map((c) => c.para).sort()).toEqual(["portal_users", "users"]);
  });

  it("o acesso de um usuário apagado a outro tenant sai junto, sem travar", () => {
    const acesso = plano.passos.find((p) => p.tabela === "user_tenant_access");
    expect(acesso?.filtro).toMatchObject({ tipo: "tenant", tambem: [{ coluna: "userId", para: "users" }] });
    expect(checagensDeFora(g, plano, ID).some((c) => c.aresta.de === "user_tenant_access" && c.aresta.colunas[0] === "userId")).toBe(false);
  });

  it("a autorrelação opcional é anulada antes", () => {
    expect(plano.passos.find((p) => p.tabela === "companies")?.anular).toEqual(["parentCompanyId"]);
  });
});

describe("planoDaExclusao em grafo pequeno", () => {
  it("dois níveis de filha sem tenantId, na ordem", () => {
    const g = grafo(
      [["pais", true], ["filhas", false], ["netas", false], ["catalogo", false]],
      [
        { de: "filhas", colunas: ["paiId"], para: "pais" },
        { de: "netas", colunas: ["filhaId"], para: "filhas" },
        { de: "pais", colunas: ["catalogoId"], para: "catalogo" },
      ],
    );
    const plano = planoDaExclusao(g);
    expect(plano.passos.map((p) => p.tabela)).toEqual(["netas", "filhas", "pais"]);
    expect(plano.globais).toEqual(["catalogo"]);
    const netas = sqlDeApagar("netas", plano, ID);
    expect(netas.sql).toBe(
      "DELETE t0 FROM `netas` AS t0 WHERE t0.`filhaId` IN (SELECT s1.`id` FROM `filhas` AS s1 WHERE s1.`paiId` IN (SELECT s2.`id` FROM `pais` AS s2 WHERE s2.`tenantId` = ?))",
    );
    expect(netas.params).toEqual([ID]);
  });

  it("autorrelação obrigatória e ciclo travam o plano", () => {
    const g = grafo(
      [["a", true], ["b", true], ["c", true]],
      [
        { de: "a", colunas: ["bId"], para: "b" },
        { de: "b", colunas: ["aId"], para: "a" },
        { de: "c", colunas: ["maeId"], para: "c" },
      ],
    );
    const { problemas } = planoDaExclusao(g);
    expect(problemas).toContain("c.maeId: autorrelação obrigatória");
    expect(problemas.some((p) => p.startsWith("ciclo de chaves entre: a, b"))).toBe(true);
  });

  it("autorrelação opcional vira o UPDATE de anular", () => {
    const g = grafo([["tarefas", true]], [{ de: "tarefas", colunas: ["maeId"], para: "tarefas", opcional: true }]);
    const plano = planoDaExclusao(g);
    expect(plano.passos[0].anular).toEqual(["maeId"]);
    expect(sqlDeAnular("tarefas", "maeId", plano, ID).sql).toBe("UPDATE `tarefas` AS t0 SET t0.`maeId` = NULL WHERE t0.`tenantId` = ?");
  });

  it("todo ? do SQL tem o seu parâmetro", () => {
    const g = grafo(
      [["pais", true], ["filhas", false], ["outra", true]],
      [
        { de: "filhas", colunas: ["paiId"], para: "pais" },
        { de: "filhas", colunas: ["outraId"], para: "outra" },
      ],
    );
    const plano = planoDaExclusao(g);
    for (const s of [sqlDeContar("filhas", plano, ID), sqlDeApagar("filhas", plano, ID)]) {
      expect(conta(s.sql)).toBe(s.params.length);
      expect(s.sql).toContain(" OR ");
    }
  });
});

describe("o que aponta de fora", () => {
  const g = grafo(
    [["tenants", false], ["users", true], ["notas", true], ["etapas", false], ["log_global", false]],
    [
      { de: "users", colunas: ["tenantId"], para: "tenants" },
      { de: "notas", colunas: ["tenantId"], para: "tenants" },
      { de: "notas", colunas: ["autorId"], para: "users", opcional: true },
      { de: "notas", colunas: ["tenantId", "usuarioId"], para: "users", referencias: ["tenantId", "id"] },
      { de: "etapas", colunas: ["notaId"], para: "notas" },
      { de: "log_global", colunas: ["userId"], para: "users" },
      { de: "log_global", colunas: ["tenantDonoId"], para: "tenants" },
    ],
  );
  const plano = planoDaExclusao(g);
  const checagens = checagensDeFora(g, plano, ID);
  const de = (tabela: string, coluna: string) => checagens.find((c) => c.aresta.de === tabela && c.aresta.colunas[0] === coluna);

  it("a linha de outro tenant com chave para o apagado", () => {
    const c = de("notas", "autorId")!;
    expect(c.sql.sql).toContain("COALESCE(t0.`tenantId` = ?, 0) = 0");
    expect(conta(c.sql.sql)).toBe(c.sql.params.length);
  });

  it("a tabela global com chave para o apagado ou para o próprio tenant", () => {
    expect(de("log_global", "userId")).toBeDefined();
    expect(de("log_global", "tenantDonoId")!.sql.sql).toBe("SELECT COUNT(*) AS n FROM `log_global` AS t0 WHERE t0.`tenantDonoId` = ?");
  });

  it("a chave composta com o tenantId e o tenantId das tabelas do plano não entram", () => {
    expect(checagens.some((c) => c.aresta.colunas.includes("tenantId"))).toBe(false);
  });

  it("a coluna solta de outro tenant", () => {
    const s = checagemDeColunaSolta("audit_logs", "userId", "users", ID);
    expect(s.params).toEqual([ID, ID]);
    expect(conta(s.sql)).toBe(2);
  });
});

describe("juntarComOBanco", () => {
  it("sai o que o banco não tem, entram a tabela e a chave só do banco", () => {
    const g = grafo([["pais", true], ["nova", true]], [{ de: "nova", colunas: ["paiId"], para: "pais" }]);
    const { grafo: junto, soNoEsquema, soNoBanco } = juntarComOBanco(g, {
      tabelas: ["pais", "antiga"],
      comTenant: ["pais", "antiga"],
      chaves: [
        { nome: "fk_a", tabela: "antiga", coluna: "tenantId", alvo: "pais", colunaAlvo: "tenantId", nula: false, posicao: 1 },
        { nome: "fk_a", tabela: "antiga", coluna: "paiId", alvo: "pais", colunaAlvo: "id", nula: false, posicao: 2 },
      ],
    });
    expect(soNoEsquema).toEqual(["nova"]);
    expect(soNoBanco).toEqual(["antiga"]);
    expect(junto.tabelas.get("antiga")).toMatchObject({ modelo: null, temTenant: true });
    expect(junto.arestas).toEqual([
      { de: "antiga", colunas: ["tenantId", "paiId"], para: "pais", referencias: ["tenantId", "id"], opcional: false, origem: "banco" },
    ]);
  });

  it("a chave do schema com coluna que o banco não tem sai (migration pendente)", () => {
    const g = grafo([["pais", true], ["filhas", true]], [{ de: "filhas", colunas: ["paiId"], para: "pais" }]);
    const r = juntarComOBanco(g, {
      tabelas: ["pais", "filhas"],
      comTenant: ["pais", "filhas"],
      chaves: [],
      colunas: new Map([["pais", new Set(["id", "tenantId"])], ["filhas", new Set(["id", "tenantId"])]]),
    });
    expect(r.grafo.arestas).toEqual([]);
    expect(r.chavesSemColuna).toEqual(["filhas.paiId → pais"]);
  });

  it("a chave que o schema já tem não se repete", () => {
    const g = grafo([["pais", true], ["filhas", true]], [{ de: "filhas", colunas: ["paiId"], para: "pais" }]);
    const { grafo: junto } = juntarComOBanco(g, {
      tabelas: ["pais", "filhas"],
      comTenant: ["pais", "filhas"],
      chaves: [{ nome: "filhas_paiId_fkey", tabela: "filhas", coluna: "paiId", alvo: "pais", colunaAlvo: "id", nula: false, posicao: 1 }],
    });
    expect(junto.arestas).toHaveLength(1);
    expect(junto.arestas[0].origem).toBe("esquema");
  });
});

describe("argumentos", () => {
  const NOVOS = ["--novo-slug", "escritorio-novo", "--novo-cnpj", CNPJ_A];

  it("prévia é o padrão; slug e CNPJ novos são opcionais nela", () => {
    expect(lerArgumentos(["--apagar", "a", "--renomear", "b"])).toEqual({
      modo: "previa", apagar: "a", renomear: "b", confirmoBackup: false, storage: null, novoSlug: null, novoCnpj: null, procurarNoBanco: false,
    });
    expect(lerArgumentos(["--apagar", "a", "--renomear", "b", "--novo-slug", "escritorio-novo"])).toMatchObject({ novoSlug: "escritorio-novo", novoCnpj: null });
  });

  it("executar exige o backup confirmado", () => {
    expect(lerArgumentos(["--executar", "--apagar", "a", "--renomear", "b", ...NOVOS])).toMatchObject({ erro: expect.stringContaining("--confirmo-backup") });
    expect(lerArgumentos(["--executar", "--confirmo-backup", "--apagar", "a", "--renomear", "b", ...NOVOS])).toMatchObject({ modo: "executar", confirmoBackup: true });
  });

  it("executar exige o slug e o CNPJ novos (19.18)", () => {
    const base = ["--executar", "--confirmo-backup", "--apagar", "a", "--renomear", "b"];
    expect(lerArgumentos(base)).toMatchObject({ erro: expect.stringContaining("--novo-slug") });
    expect(lerArgumentos([...base, "--novo-slug", "escritorio-novo"])).toMatchObject({ erro: expect.stringContaining("--novo-cnpj") });
    expect(lerArgumentos([...base, "--novo-cnpj", CNPJ_A])).toMatchObject({ erro: expect.stringContaining("--novo-slug") });
    expect(lerArgumentos([...base, ...NOVOS])).toMatchObject({ novoSlug: "escritorio-novo", novoCnpj: CNPJ_A });
  });

  it("o CNPJ com máscara vira só dígitos; slug e CNPJ fora do formato não passam", () => {
    expect(lerArgumentos(["--apagar", "a", "--renomear", "b", "--novo-cnpj", formatarCnpj(CNPJ_A)])).toMatchObject({ novoCnpj: CNPJ_A });
    expect(lerArgumentos(["--apagar", "a", "--renomear", "b", "--novo-slug", "Escritório"])).toMatchObject({ erro: expect.stringContaining("formato") });
    expect(lerArgumentos(["--apagar", "a", "--renomear", "b", "--novo-cnpj", CNPJ_A.slice(0, 13) + String((Number(CNPJ_A[13]) + 1) % 10)])).toMatchObject({
      erro: expect.stringContaining("verificador"),
    });
    expect(lerArgumentos(["--apagar", "a", "--renomear", "b", "--novo-slug"])).toMatchObject({ erro: expect.stringContaining("--novo-slug") });
  });

  it("a varredura do banco é só da prévia", () => {
    expect(lerArgumentos(["--apagar", "a", "--renomear", "b", "--procurar-no-banco"])).toMatchObject({ procurarNoBanco: true });
    expect(lerArgumentos(["--executar", "--confirmo-backup", "--apagar", "a", "--renomear", "b", ...NOVOS, "--procurar-no-banco"])).toMatchObject({
      erro: expect.stringContaining("prévia"),
    });
  });

  it("os dois ids, diferentes, e nada desconhecido", () => {
    expect(lerArgumentos(["--renomear", "b"])).toMatchObject({ erro: expect.stringContaining("--apagar") });
    expect(lerArgumentos(["--apagar", "--renomear", "b"])).toMatchObject({ erro: expect.stringContaining("--apagar") });
    expect(lerArgumentos(["--apagar", "a"])).toMatchObject({ erro: expect.stringContaining("--renomear") });
    expect(lerArgumentos(["--apagar", "a", "--renomear", "a"])).toMatchObject({ erro: expect.stringContaining("mesmo") });
    expect(lerArgumentos(["--apagar", "a", "--renomear", "b", "--nome", "x"])).toMatchObject({ erro: expect.stringContaining("--nome") });
    expect(lerArgumentos(["--previa", "--executar", "--apagar", "a", "--renomear", "b"])).toMatchObject({ erro: expect.any(String) });
  });
});

describe("conferência dos tenants", () => {
  const t = (name: string): TenantLido => ({ id: name, name, slug: "s", cnpj: null, active: true, logoUrl: null, plan: "starter" });

  it("o nome confere sem acento e sem diferença de caixa", () => {
    expect(normalizarNome("  41  Contábil ")).toBe("41 contabil");
    expect(conferirTenants(t("41 CONTABIL"), t("41 tech"))).toEqual([]);
  });

  it("id trocado ou inexistente não passa", () => {
    expect(conferirTenants(t("41 Tech"), t("41 Contábil"))).toHaveLength(2);
    expect(conferirTenants(null, t("41 Tech"))).toEqual(["O tenant a apagar não existe."]);
  });

  it("mudam o nome, o slug e o CNPJ (19.18); o id fica", () => {
    const r = oQueMuda({ ...t("41 Tech"), slug: "antigo", cnpj: CNPJ_B }, { slug: "escritorio-novo", cnpj: CNPJ_A });
    expect(r.muda).toEqual([
      `Nome: "41 Tech" → "${NOME_NOVO}"`,
      'Slug: "antigo" → "escritorio-novo" (ver "O que depende do slug")',
      `CNPJ: ${formatarCnpj(CNPJ_B)} → ${formatarCnpj(CNPJ_A)} (ver "O que depende do CNPJ")`,
    ]);
    expect(r.naoMuda.join(" ")).toContain("Id (41 Tech)");
    expect(r.naoMuda.join(" ")).not.toContain("Slug");
  });

  it("sem as opções, a prévia diz qual falta", () => {
    const r = oQueMuda({ ...t("41 Tech"), slug: "antigo" }, { slug: null, cnpj: null });
    expect(r.muda[1]).toContain("--novo-slug");
    expect(r.muda[2]).toContain("vazio → ? (informe --novo-cnpj");
  });

  it("usuários pelo e-mail: só no apagado × também no mantido", () => {
    const u = (email: string) => ({ id: email, name: email, email, role: "SECTOR_USER", active: true });
    const r = usuariosDoApagado([u("a@x.com"), u("B@x.com")], ["b@x.com "]);
    expect(r.soNoApagado.map((x) => x.email)).toEqual(["a@x.com"]);
    expect(r.tambemNoMantido.map((x) => x.email)).toEqual(["B@x.com"]);
  });
});

describe("slug e CNPJ novos (19.18)", () => {
  it("o slug no formato dos outros tenants", () => {
    for (const ok of ["escritorio", "escritorio-novo", "41-contabil", "a1b2"]) expect(validarNovoSlug(ok)).toEqual({ slug: ok });
    expect(validarNovoSlug("  escritorio  ")).toEqual({ slug: "escritorio" });
    for (const ruim of ["", "Escritorio", "escritório", "-escritorio", "escritorio-", "escri--torio", "escri torio", "escri_torio", "x".repeat(61)]) {
      expect(validarNovoSlug(ruim)).toMatchObject({ erro: expect.any(String) });
    }
    expect(FORMATO_DO_SLUG.test("x".repeat(60))).toBe(true);
  });

  it("o CNPJ com dígito verificador, só com dígitos", () => {
    expect(validarNovoCnpj(formatarCnpj(CNPJ_A))).toEqual({ cnpj: CNPJ_A });
    expect(validarNovoCnpj("11111111111111")).toMatchObject({ erro: expect.stringContaining("verificador") });
    expect(validarNovoCnpj("123")).toMatchObject({ erro: expect.stringContaining("14 dígitos") });
  });

  const tenants: TenantResumido[] = [
    { id: "fica", name: "Mantido", slug: "antigo", cnpj: formatarCnpj(CNPJ_B) },
    { id: "sai", name: "Apagado", slug: "escritorio-novo", cnpj: CNPJ_A },
    { id: "teste", name: "Teste", slug: "teste", cnpj: CNPJ_C },
  ];
  const ids = { apagar: "sai", renomear: "fica" };

  it("colidir com o tenant que sai só avisa: a troca vem depois de apagá-lo", () => {
    const r = conferirNovosDados({ slug: "escritorio-novo", cnpj: CNPJ_A }, ids, tenants);
    expect(r.erros).toEqual([]);
    expect(r.avisos).toHaveLength(2);
    expect(r.avisos.join(" ")).toContain("fica livre");
  });

  it("colidir com outro tenant trava, com ou sem máscara no banco", () => {
    const r = conferirNovosDados({ slug: "teste", cnpj: CNPJ_C }, ids, [...tenants.slice(0, 2), { ...tenants[2], cnpj: formatarCnpj(CNPJ_C) }]);
    expect(r.erros).toHaveLength(2);
    expect(r.erros.join(" ")).toContain('"Teste"');
  });

  it("o mesmo slug ou CNPJ do mantido não trava", () => {
    const r = conferirNovosDados({ slug: "antigo", cnpj: CNPJ_B }, ids, tenants);
    expect(r.erros).toEqual([]);
    expect(r.avisos.join(" ")).toContain("não muda");
  });
});

describe("o que depende do slug (19.18)", () => {
  const base = { antigo: "antigo", novo: "escritorio-novo", slugDoApagado: "sai", padraoDoCarreiras: "antigo", assuntosComLinkPublico: 0 };
  const achar = (ps: Pendencia[], onde: string) => ps.find((p) => p.onde.includes(onde))!;

  it("as variáveis com o slug antigo, ou sem valor e caindo no padrão antigo, precisam trocar", () => {
    const sem = dependenciasDoSlug({ ...base, env: {} });
    expect(achar(sem, "CARREIRAS_TENANT_SLUG").situacao).toContain("padrão do código");
    expect(achar(sem, "CARREIRAS_TENANT_SLUG").acao).toContain("CARREIRAS_TENANT_SLUG=escritorio-novo");
    expect(achar(sem, "PORTAL_ESCRITORIO_SLUG").acao).toContain("EasyPanel");
    const com = dependenciasDoSlug({ ...base, env: { CARREIRAS_TENANT_SLUG: "antigo", PORTAL_ESCRITORIO_SLUG: "Antigo" } });
    expect(achar(com, "CARREIRAS_TENANT_SLUG").acao).toContain("na mesma janela do deploy");
    expect(achar(com, "PORTAL_ESCRITORIO_SLUG").acao).toContain("PORTAL_ESCRITORIO_SLUG=escritorio-novo");
  });

  it("variável já com o novo não pede nada; com o do apagado ou outro, avisa", () => {
    const ps = dependenciasDoSlug({ ...base, env: { CARREIRAS_TENANT_SLUG: "escritorio-novo", PORTAL_ESCRITORIO_SLUG: "sai" } });
    expect(achar(ps, "CARREIRAS_TENANT_SLUG").acao).toBeNull();
    expect(achar(ps, "PORTAL_ESCRITORIO_SLUG").acao).toContain("tenant que sai");
    expect(achar(dependenciasDoSlug({ ...base, env: { PORTAL_ESCRITORIO_SLUG: "outro" } }), "PORTAL_ESCRITORIO_SLUG").acao).toContain('"outro"');
  });

  it("os links: portal de vagas e pedido público com o slug novo", () => {
    const ps = dependenciasDoSlug({ ...base, env: {}, assuntosComLinkPublico: 3 });
    expect(achar(ps, "Portal de vagas").acao).toContain("/carreiras/escritorio-novo");
    expect(achar(ps, "pedido").situacao).toContain("3 assunto(s)");
    expect(achar(ps, "pedido").acao).toContain("/pedido/escritorio-novo/");
    expect(achar(dependenciasDoSlug({ ...base, env: {} }), "pedido").acao).toBeNull();
    expect(achar(ps, "Subdomínios").acao).toBeNull();
  });

  it("os links antigos do portal e do pedido redirecionam para o novo (MIG-1195)", () => {
    const ps = dependenciasDoSlug({ ...base, env: {}, assuntosComLinkPublico: 3 });
    expect(achar(ps, "Portal de vagas").acao).toContain("redirecionam (308)");
    expect(achar(ps, "Portal de vagas").acao).not.toContain("deixam de abrir");
    expect(achar(ps, "pedido").acao).toContain("redirecionam (308)");
  });

  it("sem o slug novo, o texto diz que falta", () => {
    expect(achar(dependenciasDoSlug({ ...base, novo: null, env: {} }), "CARREIRAS").acao).toContain("<novo slug>");
  });
});

// O slug antigo guardado na troca (08/12/2026, MIG-1195, decisão 2.5 do Kauan).
describe("o slug anterior na troca", () => {
  it("guarda o antigo para o tenant e tira o novo da lista", () => {
    expect(slugsAnterioresDaTroca({ tenantId: ID, antigo: "escritorio-antigo", novo: "escritorio-novo" })).toEqual({
      guardar: { slug: "escritorio-antigo", tenantId: ID },
      liberar: "escritorio-novo",
    });
  });

  it("sem troca de slug, nada a guardar", () => {
    expect(slugsAnterioresDaTroca({ tenantId: ID, antigo: "mesmo", novo: "mesmo" }).guardar).toBeNull();
  });

  it("sem a tabela no banco, o --executar trava antes de apagar", () => {
    expect(bloqueioDosSlugsAnteriores([TABELA_DOS_SLUGS_ANTERIORES, "outra"])).toContain("migrate deploy");
    expect(bloqueioDosSlugsAnteriores(["outra"])).toBeNull();
  });

  it("a tabela é do tenant: sai com o apagado, pelo plano da exclusão", () => {
    const esquema = lerEsquema(readFileSync(path.join(process.cwd(), "prisma", "schema.prisma"), "utf8"));
    const plano = planoDaExclusao(grafoDoEsquema(esquema));
    expect(plano.passos.find((p) => p.tabela === TABELA_DOS_SLUGS_ANTERIORES)?.filtro).toMatchObject({ tipo: "tenant" });
  });
});

describe("o que depende do CNPJ (19.18)", () => {
  const base = {
    antigo: CNPJ_B, novo: CNPJ_A, novoEraDoApagado: false, quemRecebe: null, termo: null, certificados: [], empresasDoEscritorio: [], empresaComONovo: null, eventosEsocialProntos: 2,
  };
  const achar = (ps: Pendencia[], onde: string) => ps.find((p) => p.onde.includes(onde));

  it("o eSocial passa a transmitir pelo CNPJ novo", () => {
    const e = achar(dependenciasDoCnpj(base), "eSocial")!;
    expect(e.situacao).toContain("2 evento(s)");
    expect(e.acao).toContain(formatarCnpj(CNPJ_A));
  });

  it("quem recebe e o termo do Serpro não mudam sozinhos", () => {
    const ps = dependenciasDoCnpj({ ...base, quemRecebe: { nome: "Escritório", cnpj: CNPJ_B }, termo: { autor: CNPJ_B, contratante: CNPJ_C } });
    expect(achar(ps, "Quem recebe")!.acao).toContain("Não muda sozinho");
    expect(achar(ps, "Termo")!.acao).toContain("assinado de novo");
    const ja = dependenciasDoCnpj({ ...base, quemRecebe: { nome: "Escritório", cnpj: CNPJ_A }, termo: { autor: CNPJ_A, contratante: CNPJ_C } });
    expect(achar(ja, "Quem recebe")!.acao).toBeNull();
    expect(achar(ja, "Termo")!.acao).toBeNull();
    expect(achar(dependenciasDoCnpj(base), "Termo")).toBeUndefined();
  });

  it("o certificado e a empresa do escritório com o CNPJ novo", () => {
    const sem = dependenciasDoCnpj({ ...base, novoEraDoApagado: true });
    expect(achar(sem, "Certificado")!.acao).toContain("Importar o A1");
    expect(achar(sem, "Empresa do escritório")!.acao).toContain("Nenhuma empresa");
    expect(achar(sem, "Tenant que sai")!.acao).toContain("saem com ele");
    const com = dependenciasDoCnpj({
      ...base,
      certificados: [{ documento: CNPJ_A, titular: "Escritório", validoAte: "2027-05-01" }],
      empresaComONovo: { nome: "Escritório", doEscritorio: false },
    });
    expect(achar(com, "Certificado")!.situacao).toContain("até 2027-05-01");
    expect(achar(com, "Empresa do escritório")!.acao).toContain("não está marcada");
    expect(achar(com, "Tenant que sai")).toBeUndefined();
  });
});

describe("o slug antigo no código e no banco (19.18)", () => {
  it("só a palavra inteira: não pega pedaço de nome, e-mail nem domínio", () => {
    const texto = ['const SLUG = "antigo";', "dev-antigo", "devantigo/repo", "noreply@antigo.com.br", "site antigo.com", "`/carreiras/antigo/vaga`", "o tenant antigo."].join("\r\n");
    expect(linhasComOSlug(texto, "antigo")).toEqual([1, 6, 7]);
  });

  it("a varredura de texto conta pelos trechos de link, com teto de tempo", () => {
    const trechos = trechosDeLinkComOSlug("antigo");
    expect(trechos).toEqual(["/carreiras/antigo", "/og/antigo", "/pedido/antigo/"]);
    const s = sqlDeProcurarTexto("mensagens", ["corpo", "meta"], trechos, 5000);
    expect(s.sql).toContain("MAX_EXECUTION_TIME(5000)");
    expect(s.sql.match(/\?/g)).toHaveLength(6);
    expect(s.params[0]).toBe("%/carreiras/antigo%");
    expect(TIPOS_DE_TEXTO.has("longtext")).toBe(true);
  });
});
