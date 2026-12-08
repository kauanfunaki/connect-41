// Unificar os escritórios da 41 (Notion 07/12, ponto 18, MIG-1195): apagar um
// tenant com tudo o que é dele e renomear outro. Puro, sem banco — o script
// `scripts/tenants/unificar-41.ts` lê o banco e passa para cá; o passo a passo
// está em docs/TENANTS-UNIFICAR-41.md.
//
// ─── De onde vem a lista de tabelas ─────────────────────────────────────────
//
// O mesmo leitor do schema que a exclusão usa (src/lib/exclusao/lerEsquema.ts):
// toda tabela com a coluna `tenantId` é do tenant. As que não têm (as filhas,
// como os responsáveis de uma tarefa) entram pelo caminho das chaves até uma
// que tem. O script junta ainda as chaves estrangeiras do banco de verdade
// (information_schema), porque a produção tem drift que o schema não vê, e as
// tabelas do banco que o schema não conhece mas têm `tenantId`.
//
// ─── A ordem ────────────────────────────────────────────────────────────────
//
// Filha antes da mãe: a tabela que aponta para outra é apagada antes dela.
// Autorrelação opcional (tarefa → tarefa-mãe) é anulada antes de apagar. Um
// ciclo entre tabelas diferentes trava o plano (hoje não há nenhum).

import type { Esquema } from "@/lib/exclusao/lerEsquema";

/** A tabela do próprio tenant: apagada por último, à parte. */
export const TABELA_DO_TENANT = "tenants";

export type Tabela = {
  /** O nome no banco (`@@map`). */
  tabela: string;
  /** O model do schema; null na tabela que só existe no banco. */
  modelo: string | null;
  temTenant: boolean;
};

/** Uma chave estrangeira: `de.colunas` → `para.referencias`. */
export type Aresta = {
  de: string;
  colunas: string[];
  para: string;
  referencias: string[];
  opcional: boolean;
  origem: "esquema" | "banco";
};

export type Grafo = { tabelas: Map<string, Tabela>; arestas: Aresta[] };

/**
 * Colunas que guardam o id de um usuário sem chave estrangeira e que saem com
 * ele: as sessões (refresh) e os links de troca de senha, do usuário e do
 * portal. Sem isso ficariam como tabelas globais, com tokens de quem não
 * existe mais.
 */
export const CHAVES_SEM_FK: readonly Pick<Aresta, "de" | "colunas" | "para">[] = [
  { de: "refresh_tokens", colunas: ["userId"], para: "users" },
  { de: "password_reset_tokens", colunas: ["userId"], para: "users" },
  { de: "password_reset_tokens", colunas: ["userId"], para: "portal_users" },
];

export function grafoDoEsquema(e: Esquema): Grafo {
  const tabelas = new Map<string, Tabela>();
  const tabelaDe = new Map<string, string>();
  for (const m of e.modelos.values()) {
    tabelas.set(m.tabela, { tabela: m.tabela, modelo: m.nome, temTenant: m.escalares.has("tenantId") });
    tabelaDe.set(m.nome, m.tabela);
  }
  const arestas: Aresta[] = [];
  for (const r of e.relacoes) {
    const de = tabelaDe.get(r.modelo);
    const para = tabelaDe.get(r.alvo);
    if (!de || !para) continue;
    arestas.push({ de, colunas: r.fks, para, referencias: r.referencias ?? ["id"], opcional: r.opcional, origem: "esquema" });
  }
  for (const c of CHAVES_SEM_FK) {
    if (tabelas.has(c.de) && tabelas.has(c.para)) arestas.push({ ...c, referencias: ["id"], opcional: false, origem: "esquema" });
  }
  return { tabelas, arestas };
}

/** Uma linha de information_schema.KEY_COLUMN_USAGE (com a nulidade da coluna). */
export type ChaveDoBanco = { nome: string; tabela: string; coluna: string; alvo: string; colunaAlvo: string; nula: boolean; posicao: number };

export type Banco = {
  /** As tabelas do banco (BASE TABLE). */
  tabelas: string[];
  /** As tabelas do banco com a coluna `tenantId`. */
  comTenant: string[];
  chaves: ChaveDoBanco[];
  /** As colunas de cada tabela; a chave do schema com coluna que o banco não tem (migration pendente) sai do plano. */
  colunas?: ReadonlyMap<string, ReadonlySet<string>>;
};

/**
 * O grafo do schema ajustado ao banco: sai o que o banco não tem (migration
 * ainda não aplicada), entram as tabelas só do banco e as chaves do banco.
 */
export function juntarComOBanco(g: Grafo, banco: Banco): { grafo: Grafo; soNoEsquema: string[]; soNoBanco: string[]; chavesSemColuna: string[] } {
  const existe = new Set(banco.tabelas);
  const comTenant = new Set(banco.comTenant);
  const tabelas = new Map<string, Tabela>();
  const soNoEsquema: string[] = [];
  for (const t of g.tabelas.values()) {
    if (existe.has(t.tabela)) tabelas.set(t.tabela, { ...t, temTenant: comTenant.has(t.tabela) });
    else soNoEsquema.push(t.tabela);
  }
  const soNoBanco: string[] = [];
  for (const nome of banco.tabelas) {
    if (tabelas.has(nome)) continue;
    tabelas.set(nome, { tabela: nome, modelo: null, temTenant: comTenant.has(nome) });
    soNoBanco.push(nome);
  }

  const chave = (a: Pick<Aresta, "de" | "colunas">) => `${a.de}|${a.colunas.join(",")}`;
  const temColunas = (tabela: string, cols: string[]) => !banco.colunas || cols.every((c) => banco.colunas!.get(tabela)?.has(c));
  const chavesSemColuna: string[] = [];
  const arestas = g.arestas.filter((a) => {
    if (!tabelas.has(a.de) || !tabelas.has(a.para)) return false;
    if (temColunas(a.de, a.colunas) && temColunas(a.para, a.referencias)) return true;
    chavesSemColuna.push(`${a.de}.${a.colunas.join(",")} → ${a.para}`);
    return false;
  });
  const vistas = new Set(arestas.map(chave));
  const porNome = new Map<string, ChaveDoBanco[]>();
  for (const c of banco.chaves) porNome.set(`${c.tabela}|${c.nome}`, [...(porNome.get(`${c.tabela}|${c.nome}`) ?? []), c]);
  for (const linhas of porNome.values()) {
    const ord = [...linhas].sort((a, b) => a.posicao - b.posicao);
    const a: Aresta = {
      de: ord[0].tabela,
      colunas: ord.map((l) => l.coluna),
      para: ord[0].alvo,
      referencias: ord.map((l) => l.colunaAlvo),
      opcional: ord.every((l) => l.nula),
      origem: "banco",
    };
    if (!tabelas.has(a.de) || !tabelas.has(a.para) || vistas.has(chave(a))) continue;
    vistas.add(chave(a));
    arestas.push(a);
  }
  return { grafo: { tabelas, arestas }, soNoEsquema: soNoEsquema.sort(), soNoBanco: soNoBanco.sort(), chavesSemColuna: chavesSemColuna.sort() };
}

/** Um caminho de uma tabela sem `tenantId` até outra do escopo: `coluna IN (SELECT referencia FROM para WHERE …)`. */
export type Caminho = { coluna: string; para: string; referencia: string };

export type Filtro =
  /** `tenantId = ?`, ou ainda algum dos `tambem` (as ligações de fora que vão junto). */
  | { tipo: "tenant"; tambem: Caminho[] }
  /** Alguma das chaves aponta para uma linha que sai. */
  | { tipo: "via"; caminhos: Caminho[] };

export type Passo = { tabela: string; filtro: Filtro; /** Autorrelações opcionais, anuladas antes de apagar. */ anular: string[] };

export type Plano = {
  /** Na ordem de apagar: filha antes da mãe. A tabela `tenants` não entra. */
  passos: Passo[];
  /** Sem `tenantId` e sem caminho até o tenant: ficam (catálogos globais, `_prisma_migrations`). */
  globais: string[];
  /** O que impede executar: ciclo, autorrelação obrigatória. */
  problemas: string[];
};

/**
 * Ligações de outro tenant para o tenant apagado que vão junto, sem travar: o
 * acesso de um usuário apagado a outro escritório (`user_tenant_access`, que o
 * schema já apaga em cascata com o usuário).
 */
export const LIGACOES_QUE_VAO_JUNTO: readonly { tabela: string; coluna: string }[] = [{ tabela: "user_tenant_access", coluna: "userId" }];

const simples = (a: Aresta) => a.colunas.length === 1 && a.referencias.length === 1;

export function planoDaExclusao(g: Grafo): Plano {
  const problemas: string[] = [];
  // Nível 0: as tabelas com tenantId. Depois, as que apontam para um nível abaixo.
  const nivel = new Map<string, number>();
  for (const t of g.tabelas.values()) if (t.temTenant && t.tabela !== TABELA_DO_TENANT) nivel.set(t.tabela, 0);
  for (let n = 1, mudou = true; mudou; n++) {
    mudou = false;
    for (const t of g.tabelas.values()) {
      if (nivel.has(t.tabela) || t.tabela === TABELA_DO_TENANT) continue;
      if (g.arestas.some((a) => a.de === t.tabela && a.para !== t.tabela && simples(a) && (nivel.get(a.para) ?? n) < n)) {
        nivel.set(t.tabela, n);
        mudou = true;
      }
    }
  }

  const filtros = new Map<string, Filtro>();
  for (const [tabela, n] of nivel) {
    if (n === 0) {
      const tambem = LIGACOES_QUE_VAO_JUNTO.filter((l) => l.tabela === tabela).flatMap((l) =>
        g.arestas.filter((a) => a.de === tabela && simples(a) && a.colunas[0] === l.coluna && nivel.has(a.para)).map((a) => ({ coluna: a.colunas[0], para: a.para, referencia: a.referencias[0] })),
      );
      filtros.set(tabela, { tipo: "tenant", tambem });
      continue;
    }
    const caminhos = g.arestas
      .filter((a) => a.de === tabela && a.para !== tabela && simples(a) && (nivel.get(a.para) ?? Infinity) < n)
      .map((a) => ({ coluna: a.colunas[0], para: a.para, referencia: a.referencias[0] }));
    filtros.set(tabela, { tipo: "via", caminhos: semRepetir(caminhos) });
  }

  // Autorrelações: a opcional é anulada antes; a obrigatória trava.
  const anular = new Map<string, string[]>();
  for (const a of g.arestas) {
    if (a.de !== a.para || !filtros.has(a.de)) continue;
    if (!a.opcional || a.colunas.length !== 1) {
      // A chave composta com o tenantId (pai na mesma tabela): anula só a outra coluna.
      const outras = a.colunas.filter((c) => c !== "tenantId");
      if (a.opcional && outras.length === 1) anular.set(a.de, [...new Set([...(anular.get(a.de) ?? []), outras[0]])]);
      else problemas.push(`${a.de}.${a.colunas.join(",")}: autorrelação obrigatória`);
      continue;
    }
    anular.set(a.de, [...new Set([...(anular.get(a.de) ?? []), a.colunas[0]])]);
  }

  // Ordem: Kahn, com a filha (quem aponta) antes da mãe.
  const nos = [...filtros.keys()].sort();
  const entram = new Map(nos.map((t) => [t, 0]));
  const saidas = new Map<string, Set<string>>(nos.map((t) => [t, new Set<string>()]));
  for (const a of g.arestas) {
    if (a.de === a.para || !filtros.has(a.de) || !filtros.has(a.para)) continue;
    // A mãe (para) só sai depois da filha (de).
    if (saidas.get(a.de)!.has(a.para)) continue;
    saidas.get(a.de)!.add(a.para);
    entram.set(a.para, entram.get(a.para)! + 1);
  }
  const prontas = nos.filter((t) => entram.get(t) === 0);
  const ordem: string[] = [];
  while (prontas.length > 0) {
    prontas.sort();
    const t = prontas.shift()!;
    ordem.push(t);
    for (const mae of saidas.get(t)!) {
      entram.set(mae, entram.get(mae)! - 1);
      if (entram.get(mae) === 0) prontas.push(mae);
    }
  }
  const presas = nos.filter((t) => !ordem.includes(t));
  if (presas.length > 0) problemas.push(`ciclo de chaves entre: ${presas.join(", ")}`);

  const globais = [...g.tabelas.keys()].filter((t) => !filtros.has(t) && t !== TABELA_DO_TENANT).sort();
  return { passos: ordem.map((tabela) => ({ tabela, filtro: filtros.get(tabela)!, anular: anular.get(tabela) ?? [] })), globais, problemas };
}

function semRepetir(caminhos: Caminho[]): Caminho[] {
  const vistos = new Set<string>();
  return caminhos.filter((c) => {
    const k = `${c.coluna}|${c.para}|${c.referencia}`;
    if (vistos.has(k)) return false;
    vistos.add(k);
    return true;
  });
}

// ─── SQL ────────────────────────────────────────────────────────────────────

/** Nome entre crases, para o MySQL. */
export const q = (nome: string) => "`" + nome.replace(/`/g, "``") + "`";

/** SQL com os parâmetros: todo `?` é o id de um tenant. */
export type Sql = { sql: string; params: string[] };

/**
 * A condição "a linha é do tenant" para a tabela, com o apelido dado. As
 * subconsultas descem pelos níveis (sempre para uma tabela de nível menor), e
 * nunca voltam à própria tabela — o MySQL não deixa o DELETE ler a tabela que
 * apaga.
 */
export function condicaoDoTenant(tabela: string, plano: Plano, apelido: string, tenantId: string, contador = { n: 0 }): Sql {
  const passo = plano.passos.find((p) => p.tabela === tabela);
  if (!passo) throw new Error(`A tabela ${tabela} não está no plano.`);
  const caminhoSql = (c: Caminho): Sql => {
    const sub = `s${++contador.n}`;
    const dentro = condicaoDoTenant(c.para, plano, sub, tenantId, contador);
    return { sql: `${apelido}.${q(c.coluna)} IN (SELECT ${sub}.${q(c.referencia)} FROM ${q(c.para)} AS ${sub} WHERE ${dentro.sql})`, params: dentro.params };
  };
  if (passo.filtro.tipo === "tenant") {
    const partes: Sql[] = [{ sql: `${apelido}.${q("tenantId")} = ?`, params: [tenantId] }, ...passo.filtro.tambem.map(caminhoSql)];
    return juntar(partes, " OR ");
  }
  return juntar(passo.filtro.caminhos.map(caminhoSql), " OR ");
}

function juntar(partes: Sql[], sep: string): Sql {
  if (partes.length === 1) return partes[0];
  return { sql: `(${partes.map((p) => p.sql).join(sep)})`, params: partes.flatMap((p) => p.params) };
}

export function sqlDeContar(tabela: string, plano: Plano, tenantId: string): Sql {
  const c = condicaoDoTenant(tabela, plano, "t0", tenantId);
  return { sql: `SELECT COUNT(*) AS n FROM ${q(tabela)} AS t0 WHERE ${c.sql}`, params: c.params };
}

export function sqlDeApagar(tabela: string, plano: Plano, tenantId: string): Sql {
  const c = condicaoDoTenant(tabela, plano, "t0", tenantId);
  return { sql: `DELETE t0 FROM ${q(tabela)} AS t0 WHERE ${c.sql}`, params: c.params };
}

export function sqlDeAnular(tabela: string, coluna: string, plano: Plano, tenantId: string): Sql {
  const c = condicaoDoTenant(tabela, plano, "t0", tenantId);
  return { sql: `UPDATE ${q(tabela)} AS t0 SET t0.${q(coluna)} = NULL WHERE ${c.sql}`, params: c.params };
}

/**
 * O que aponta de fora para o que sai: linhas que ficam (de outro tenant, ou
 * de tabela global) com chave para uma linha do tenant apagado. Uma conta por
 * chave; com qualquer uma acima de zero, o script não executa — o banco
 * recusaria (RESTRICT) ou apagaria junto sem avisar (CASCADE).
 */
export function checagensDeFora(g: Grafo, plano: Plano, tenantId: string): { aresta: Aresta; sql: Sql }[] {
  const noPlano = new Set(plano.passos.map((p) => p.tabela));
  const saida: { aresta: Aresta; sql: Sql }[] = [];
  for (const a of g.arestas) {
    // Para o próprio tenant: só o `tenantId` de tabela do plano sai junto; outra coluna ou tabela global, não.
    if (a.para === TABELA_DO_TENANT && simples(a) && a.de !== TABELA_DO_TENANT && !(noPlano.has(a.de) && a.colunas[0] === "tenantId")) {
      saida.push({ aresta: a, sql: { sql: `SELECT COUNT(*) AS n FROM ${q(a.de)} AS t0 WHERE t0.${q(a.colunas[0])} = ?`, params: [tenantId] } });
      continue;
    }
    if (!noPlano.has(a.para) || a.de === TABELA_DO_TENANT || !simples(a)) continue;
    // Chave composta com o tenantId: aponta sempre para o mesmo tenant.
    if (a.colunas.includes("tenantId")) continue;
    if (LIGACOES_QUE_VAO_JUNTO.some((l) => l.tabela === a.de && l.coluna === a.colunas[0])) continue;
    const contador = { n: 0 };
    const alvo = condicaoDoTenant(a.para, plano, "a0", tenantId, contador);
    const aponta = `t0.${q(a.colunas[0])} IN (SELECT a0.${q(a.referencias[0])} FROM ${q(a.para)} AS a0 WHERE ${alvo.sql})`;
    if (noPlano.has(a.de)) {
      const fica = condicaoDoTenant(a.de, plano, "t0", tenantId, contador);
      saida.push({ aresta: a, sql: { sql: `SELECT COUNT(*) AS n FROM ${q(a.de)} AS t0 WHERE ${aponta} AND COALESCE(${fica.sql}, 0) = 0`, params: [...alvo.params, ...fica.params] } });
    } else {
      saida.push({ aresta: a, sql: { sql: `SELECT COUNT(*) AS n FROM ${q(a.de)} AS t0 WHERE ${aponta}`, params: alvo.params } });
    }
  }
  return saida;
}

/** Coluna que guarda o id sem chave estrangeira (o registro da exclusão), em tabela de outro tenant. */
export function checagemDeColunaSolta(tabelaDaColuna: string, coluna: string, tabelaDoCadastro: string, tenantId: string): Sql {
  return {
    sql: `SELECT COUNT(*) AS n FROM ${q(tabelaDaColuna)} AS t0 WHERE t0.${q("tenantId")} <> ? AND t0.${q(coluna)} IN (SELECT c.${q("id")} FROM ${q(tabelaDoCadastro)} AS c WHERE c.${q("tenantId")} = ?)`,
    params: [tenantId, tenantId],
  };
}

// ─── Argumentos e conferências ──────────────────────────────────────────────

export type Argumentos = {
  modo: "previa" | "executar";
  apagar: string;
  renomear: string;
  confirmoBackup: boolean;
  /** A pasta `storage` do app (padrão: ./storage). */
  storage: string | null;
};

export function lerArgumentos(argv: readonly string[]): Argumentos | { erro: string } {
  const valor = (flag: string) => {
    const i = argv.indexOf(flag);
    if (i < 0) return null;
    const v = argv[i + 1];
    return v && !v.startsWith("--") ? v : "";
  };
  const conhecidas = new Set(["--previa", "--executar", "--confirmo-backup", "--apagar", "--renomear", "--storage"]);
  const desconhecida = argv.find((a) => a.startsWith("--") && !conhecidas.has(a));
  if (desconhecida) return { erro: `Opção desconhecida: ${desconhecida}` };
  if (argv.includes("--previa") && argv.includes("--executar")) return { erro: "Escolha --previa ou --executar, não os dois." };
  const apagar = valor("--apagar");
  const renomear = valor("--renomear");
  if (!apagar) return { erro: "Informe o id do tenant a apagar: --apagar <id>." };
  if (!renomear) return { erro: "Informe o id do tenant a renomear: --renomear <id>." };
  if (apagar === renomear) return { erro: "O tenant a apagar e o a renomear são o mesmo." };
  const storage = valor("--storage");
  if (storage === "") return { erro: "Informe a pasta: --storage <pasta>." };
  const modo = argv.includes("--executar") ? "executar" : "previa";
  const confirmoBackup = argv.includes("--confirmo-backup");
  if (modo === "executar" && !confirmoBackup) return { erro: "--executar exige também --confirmo-backup (o backup do banco feito e conferido antes)." };
  return { modo, apagar, renomear, confirmoBackup, storage };
}

/** Sem acento, minúsculo, espaços simples: "41 Contábil" → "41 contabil". */
export const normalizarNome = (nome: string) =>
  nome.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

/** O nome que o tenant mantido passa a ter. */
export const NOME_NOVO = "41 Contábil";
/** Os nomes esperados hoje — a conferência antes de agir. */
export const NOME_DO_APAGADO = "41 Contábil";
export const NOME_DO_RENOMEADO = "41 Tech";

export type TenantLido = { id: string; name: string; slug: string; cnpj: string | null; active: boolean; logoUrl: string | null; plan: string };

/** Os ids batem com os nomes esperados? Uma frase por problema. */
export function conferirTenants(apagar: TenantLido | null, renomear: TenantLido | null): string[] {
  const erros: string[] = [];
  if (!apagar) erros.push("O tenant a apagar não existe.");
  else if (normalizarNome(apagar.name) !== normalizarNome(NOME_DO_APAGADO)) {
    erros.push(`O tenant a apagar se chama "${apagar.name}", não "${NOME_DO_APAGADO}". Confira o id.`);
  }
  if (!renomear) erros.push("O tenant a renomear não existe.");
  else if (normalizarNome(renomear.name) !== normalizarNome(NOME_DO_RENOMEADO)) {
    erros.push(`O tenant a renomear se chama "${renomear.name}", não "${NOME_DO_RENOMEADO}". Confira o id.`);
  }
  return erros;
}

/** O que a renomeação muda e o que não muda no tenant mantido. */
export function oQueMuda(t: TenantLido): { muda: string[]; naoMuda: string[] } {
  return {
    muda: [`Nome: "${t.name}" → "${NOME_NOVO}"`],
    naoMuda: [
      `Id (${t.id}): as linhas de todas as tabelas seguem com ele.`,
      `Slug "${t.slug}": é o endereço do portal de vagas (CARREIRAS_TENANT_SLUG, padrão 41tech) e a ligação com o Hub (HUB_CHAMADOS_ESCRITORIO); trocar quebra os links publicados. Se quiser trocar, é à parte, junto com as variáveis.`,
      `CNPJ (${t.cnpj ?? "vazio"}): muda em Administração › Escritório, se for o caso.`,
      `Logo, plano (${t.plan}) e situação (${t.active ? "ativo" : "inativo"}).`,
      "As empresas marcadas como do escritório (Company.isOfficeCompany) e os nomes delas.",
      "Usuários, senhas e acessos de quem já está no tenant mantido.",
    ],
  };
}

export type UsuarioLido = { id: string; name: string; email: string; role: string; active: boolean };

/**
 * Os usuários do tenant apagado separados pelo e-mail: os que também têm conta
 * no mantido (continuam entrando por ela) e os que só existem no apagado
 * (perdem o acesso ao Connect).
 */
export function usuariosDoApagado(doApagado: UsuarioLido[], emailsDoMantido: Iterable<string>): { soNoApagado: UsuarioLido[]; tambemNoMantido: UsuarioLido[] } {
  const mantidos = new Set([...emailsDoMantido].map((e) => e.trim().toLowerCase()));
  const soNoApagado: UsuarioLido[] = [];
  const tambemNoMantido: UsuarioLido[] = [];
  for (const u of doApagado) (mantidos.has(u.email.trim().toLowerCase()) ? tambemNoMantido : soNoApagado).push(u);
  return { soNoApagado, tambemNoMantido };
}

/** Tabela que guarda credencial ou integração, pelo nome: a prévia lista as que o tenant apagado usa. */
export const PARECE_INTEGRACAO = /token|credential|api_?key|oauth|webhook|integra|whatsapp|omie|google|github|microsoft|certific|secret|segredo|cofre|push_subscription|chatwoot/i;
