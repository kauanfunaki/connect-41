import { readFileSync } from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { lerEsquema } from "@/lib/exclusao/lerEsquema";
import {
  NOME_NOVO,
  checagemDeColunaSolta,
  checagensDeFora,
  conferirTenants,
  grafoDoEsquema,
  juntarComOBanco,
  lerArgumentos,
  normalizarNome,
  oQueMuda,
  planoDaExclusao,
  sqlDeAnular,
  sqlDeApagar,
  sqlDeContar,
  usuariosDoApagado,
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
  it("prévia é o padrão", () => {
    expect(lerArgumentos(["--apagar", "a", "--renomear", "b"])).toEqual({ modo: "previa", apagar: "a", renomear: "b", confirmoBackup: false, storage: null });
  });

  it("executar exige o backup confirmado", () => {
    expect(lerArgumentos(["--executar", "--apagar", "a", "--renomear", "b"])).toMatchObject({ erro: expect.stringContaining("--confirmo-backup") });
    expect(lerArgumentos(["--executar", "--confirmo-backup", "--apagar", "a", "--renomear", "b"])).toMatchObject({ modo: "executar", confirmoBackup: true });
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

  it("muda só o nome; slug e CNPJ ficam", () => {
    const r = oQueMuda({ ...t("41 Tech"), slug: "41tech", cnpj: "00000000000000" });
    expect(r.muda).toEqual([`Nome: "41 Tech" → "${NOME_NOVO}"`]);
    expect(r.naoMuda.join(" ")).toContain('Slug "41tech"');
    expect(r.naoMuda.join(" ")).toContain("CNPJ (00000000000000)");
  });

  it("usuários pelo e-mail: só no apagado × também no mantido", () => {
    const u = (email: string) => ({ id: email, name: email, email, role: "SECTOR_USER", active: true });
    const r = usuariosDoApagado([u("a@x.com"), u("B@x.com")], ["b@x.com "]);
    expect(r.soNoApagado.map((x) => x.email)).toEqual(["a@x.com"]);
    expect(r.tambemNoMantido.map((x) => x.email)).toEqual(["B@x.com"]);
  });
});
