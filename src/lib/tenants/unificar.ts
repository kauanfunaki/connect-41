// Unificar os escritórios da 41 (Notion 07/12, ponto 18, MIG-1195): apagar um
// tenant com tudo o que é dele e renomear outro. Puro, sem banco — o script
// `scripts/tenants/unificar-41.ts` lê o banco e passa para cá; o passo a passo
// está em docs/TENANTS-UNIFICAR-41.md.
//
// Ponto 19.18 (escolha do Kauan, 07/12): o tenant que fica troca também o slug
// e o CNPJ, que entram por opção (`--novo-slug`, `--novo-cnpj`) e nunca ficam
// no código (o repositório é público). A prévia lista o que depende de cada um
// (`dependenciasDoSlug`, `dependenciasDoCnpj`).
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
import { isValidCNPJ } from "@/lib/validation/common";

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

/** SQL com os parâmetros: todo `?` tem o seu (o id de um tenant; na varredura de texto, o trecho procurado). */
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
  /** O slug que o tenant mantido passa a ter (19.18). Obrigatório no --executar. */
  novoSlug: string | null;
  /** O CNPJ que o tenant mantido passa a ter, só dígitos (19.18). Obrigatório no --executar. */
  novoCnpj: string | null;
  /** Varre as colunas de texto do banco atrás de links com o slug antigo (lento; só na prévia). */
  procurarNoBanco: boolean;
};

export function lerArgumentos(argv: readonly string[]): Argumentos | { erro: string } {
  const valor = (flag: string) => {
    const i = argv.indexOf(flag);
    if (i < 0) return null;
    const v = argv[i + 1];
    return v && !v.startsWith("--") ? v : "";
  };
  const conhecidas = new Set([
    "--previa", "--executar", "--confirmo-backup", "--apagar", "--renomear", "--storage", "--novo-slug", "--novo-cnpj", "--procurar-no-banco",
  ]);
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

  const slugPedido = valor("--novo-slug");
  const cnpjPedido = valor("--novo-cnpj");
  if (slugPedido === "") return { erro: "Informe o slug: --novo-slug <slug>." };
  if (cnpjPedido === "") return { erro: "Informe o CNPJ: --novo-cnpj <cnpj>." };
  if (modo === "executar" && (slugPedido === null || cnpjPedido === null)) {
    return { erro: "--executar exige --novo-slug <slug> e --novo-cnpj <cnpj>: o tenant que fica troca nome, slug e CNPJ juntos." };
  }
  let novoSlug: string | null = null;
  if (slugPedido !== null) {
    const s = validarNovoSlug(slugPedido);
    if ("erro" in s) return s;
    novoSlug = s.slug;
  }
  let novoCnpj: string | null = null;
  if (cnpjPedido !== null) {
    const c = validarNovoCnpj(cnpjPedido);
    if ("erro" in c) return c;
    novoCnpj = c.cnpj;
  }
  const procurarNoBanco = argv.includes("--procurar-no-banco");
  if (procurarNoBanco && modo === "executar") return { erro: "--procurar-no-banco é só da prévia (é lento e não muda nada)." };
  return { modo, apagar, renomear, confirmoBackup, storage, novoSlug, novoCnpj, procurarNoBanco };
}

/**
 * O formato do slug dos tenants: o que `slugify` (admin/workspaces) gera —
 * minúsculas e dígitos, grupos separados por um hífen, sem hífen na ponta, até
 * 60 caracteres (a coluna). Cabe também no formato que o 41 Carreiras aceita
 * em CARREIRAS_TENANT_SLUG (`[a-z0-9-]{1,60}`).
 */
export const FORMATO_DO_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const TAMANHO_DO_SLUG = 60;

export function validarNovoSlug(bruto: string): { slug: string } | { erro: string } {
  const slug = bruto.trim();
  if (slug.length > TAMANHO_DO_SLUG) return { erro: `O slug tem ${slug.length} caracteres; o máximo é ${TAMANHO_DO_SLUG}.` };
  if (!FORMATO_DO_SLUG.test(slug)) {
    return { erro: `Slug "${slug}" fora do formato: só minúsculas sem acento e dígitos, separados por um hífen, sem hífen nas pontas (como os outros tenants).` };
  }
  return { slug };
}

/** O CNPJ só com dígitos, com o dígito verificador conferido. Guardado sem máscara, como o resto do Connect. */
export function validarNovoCnpj(bruto: string): { cnpj: string } | { erro: string } {
  const cnpj = bruto.replace(/\D/g, "");
  if (cnpj.length !== 14) return { erro: `CNPJ "${bruto}" precisa de 14 dígitos (tem ${cnpj.length}).` };
  if (!isValidCNPJ(cnpj)) return { erro: `CNPJ "${bruto}" com dígito verificador errado.` };
  return { cnpj };
}

const digitos = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "");

/** Um tenant como a conferência dos dados novos lê. */
export type TenantResumido = { id: string; name: string; slug: string; cnpj: string | null };

/**
 * O slug e o CNPJ novos batem com outro tenant? Colidir com o tenant que sai
 * não trava: a troca é feita depois de apagá-lo (o caso esperado — o tenant
 * que sai é o "41 Contábil", que hoje tem os dados que o mantido vai usar).
 * Colidir com qualquer outro trava.
 */
export function conferirNovosDados(
  novo: { slug: string | null; cnpj: string | null },
  ids: { apagar: string; renomear: string },
  tenants: readonly TenantResumido[],
): { erros: string[]; avisos: string[] } {
  const erros: string[] = [];
  const avisos: string[] = [];
  const mantido = tenants.find((t) => t.id === ids.renomear);
  if (novo.slug !== null) {
    const com = tenants.filter((t) => t.slug.toLowerCase() === novo.slug && t.id !== ids.renomear);
    for (const t of com) {
      if (t.id === ids.apagar) avisos.push(`O slug "${novo.slug}" é hoje o do tenant que sai ("${t.name}"): fica livre quando ele for apagado, e a troca vem depois.`);
      else erros.push(`O slug "${novo.slug}" já é do tenant "${t.name}" (${t.id}). Escolha outro.`);
    }
    if (mantido && mantido.slug === novo.slug) avisos.push(`O slug já é "${novo.slug}": não muda.`);
  }
  if (novo.cnpj !== null) {
    const com = tenants.filter((t) => digitos(t.cnpj) === novo.cnpj && t.id !== ids.renomear);
    for (const t of com) {
      if (t.id === ids.apagar) avisos.push(`O CNPJ ${formatarCnpj(novo.cnpj)} é hoje o do tenant que sai ("${t.name}"): fica livre quando ele for apagado, e a troca vem depois.`);
      else erros.push(`O CNPJ ${formatarCnpj(novo.cnpj)} já é do tenant "${t.name}" (${t.id}). Confira.`);
    }
    if (mantido && digitos(mantido.cnpj) === novo.cnpj) avisos.push(`O CNPJ já é ${formatarCnpj(novo.cnpj)}: não muda (passa a ser gravado só com dígitos).`);
  }
  return { erros, avisos };
}

/** "00.000.000/0000-00"; outro tamanho volta como veio. */
export function formatarCnpj(v: string | null | undefined): string {
  const d = digitos(v);
  return d.length === 14 ? `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}` : (v ?? "");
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

/**
 * O que muda e o que não muda no tenant mantido (19.18: nome, slug e CNPJ
 * mudam juntos). Sem o slug ou o CNPJ novos (prévia sem as opções), a linha
 * diz qual opção falta.
 */
export function oQueMuda(t: TenantLido, novo: { slug: string | null; cnpj: string | null }): { muda: string[]; naoMuda: string[] } {
  return {
    muda: [
      `Nome: "${t.name}" → "${NOME_NOVO}"`,
      novo.slug ? `Slug: "${t.slug}" → "${novo.slug}" (ver "O que depende do slug")` : `Slug: "${t.slug}" → ? (informe --novo-slug <slug>)`,
      novo.cnpj
        ? `CNPJ: ${t.cnpj ? formatarCnpj(t.cnpj) : "vazio"} → ${formatarCnpj(novo.cnpj)} (ver "O que depende do CNPJ")`
        : `CNPJ: ${t.cnpj ? formatarCnpj(t.cnpj) : "vazio"} → ? (informe --novo-cnpj <cnpj>)`,
    ],
    naoMuda: [
      `Id (${t.id}): as linhas de todas as tabelas seguem com ele.`,
      `Logo, plano (${t.plan}) e situação (${t.active ? "ativo" : "inativo"}).`,
      "As empresas marcadas como do escritório (Company.isOfficeCompany), os nomes e os CNPJs delas.",
      "Usuários, senhas e acessos de quem já está no tenant mantido.",
    ],
  };
}

// ─── O que depende do slug e do CNPJ (19.18) ────────────────────────────────

/** Uma coisa a conferir: onde, como está e o que fazer (null: nada a fazer). */
export type Pendencia = { onde: string; situacao: string; acao: string | null };

type Ambiente = Record<string, string | undefined>;

/**
 * O que a troca do slug grava em `tenant_slugs_anteriores` (08/12/2026,
 * MIG-1195, decisão 2.5 do Kauan), na mesma transação da troca: o slug antigo
 * passa a levar ao tenant (os links `/carreiras/<antigo>/…` e
 * `/pedido/<antigo>/…` redirecionam para o novo), e o novo sai da lista, se
 * estava lá — agora ele é o de um tenant, e o de agora sempre vale.
 * Sem troca (o mesmo slug), nada a guardar.
 */
export function slugsAnterioresDaTroca(c: { tenantId: string; antigo: string; novo: string }): {
  guardar: { slug: string; tenantId: string } | null;
  liberar: string;
} {
  const antigo = c.antigo.trim();
  const novo = c.novo.trim();
  return { guardar: antigo && antigo !== novo ? { slug: antigo, tenantId: c.tenantId } : null, liberar: novo };
}

/** A tabela dos slugs anteriores, da migration 20261208030000. */
export const TABELA_DOS_SLUGS_ANTERIORES = "tenant_slugs_anteriores";

/**
 * Sem a tabela no banco, a troca do slug falharia depois de o tenant ter sido
 * apagado (a gravação do slug antigo vai na transação da troca): trava o
 * `--executar` antes de apagar qualquer coisa.
 */
export function bloqueioDosSlugsAnteriores(tabelasSoNoEsquema: readonly string[]): string | null {
  return tabelasSoNoEsquema.includes(TABELA_DOS_SLUGS_ANTERIORES)
    ? `Falta a tabela ${TABELA_DOS_SLUGS_ANTERIORES} no banco (migration 20261208030000_atendimento_por_canal_e_slugs_anteriores): rode o \`npx prisma migrate deploy\` antes. Sem ela, os links com o slug antigo não redirecionam.`
    : null;
}

/**
 * O que depende do slug do tenant e precisa mudar junto. O slug não fica em
 * nenhuma outra coluna do banco (só em `tenants.slug`); depende dele:
 *   - CARREIRAS_TENANT_SLUG, o escritório do 41 Carreiras — sem a variável, o
 *     código cai no padrão `SLUG_PADRAO_DA_41`;
 *   - PORTAL_ESCRITORIO_SLUG, quem recebe a ficha "Quero ser cliente", e o
 *     fluxo do n8n que manda os avisos da Junta: os dois acham o escritório
 *     também pelo slug antigo (`escritorioPeloSlug`);
 *   - o portal de vagas no endereço do Connect (`/carreiras/<slug>`) e o
 *     cookie da conta do candidato nesse caminho — o link antigo redireciona
 *     (308) para o novo desde 08/12/2026 (MIG-1195, `slugsAnterioresDaTroca`);
 *   - o link público de pedido do portal do cliente (`/pedido/<slug>/<assunto>`),
 *     que também redireciona;
 *   - o link de vaga que o assistente do WhatsApp manda (sai do banco: já muda).
 * Não dependem: os subdomínios (são de setor, não do escritório) e o endereço
 * próprio do 41 Carreiras (CARREIRAS_HOSTS), cujos caminhos não levam o slug.
 */
export function dependenciasDoSlug(c: {
  antigo: string;
  novo: string | null;
  /** O slug do tenant que sai — o novo pode ser ele. */
  slugDoApagado: string;
  env: Ambiente;
  /** O padrão do código para CARREIRAS_TENANT_SLUG (`SLUG_PADRAO_DA_41`). */
  padraoDoCarreiras: string;
  /** Assuntos do portal do cliente com o link público ligado, no tenant mantido. */
  assuntosComLinkPublico: number;
}): Pendencia[] {
  const novo = c.novo ?? "<novo slug>";
  const saida: Pendencia[] = [];
  const variavel = (nome: string, valor: string | undefined, padrao: string | null, paraQue: string) => {
    const definido = valor?.trim().toLowerCase() || "";
    const efetivo = definido || padrao || "";
    const comoEsta = definido ? `${nome}=${definido} neste terminal` : padrao ? `${nome} não definida neste terminal: vale o padrão do código, "${padrao}"` : `${nome} vazia neste terminal`;
    let acao: string | null;
    if (!efetivo) acao = `Confira no EasyPanel: se estiver definida com "${c.antigo}", troque para "${novo}" na janela do deploy (${paraQue}).`;
    else if (efetivo === c.antigo) acao = `Definir ${nome}=${novo} no EasyPanel, na mesma janela do deploy (${paraQue}).`;
    else if (c.novo && efetivo === c.novo) acao = null;
    else if (efetivo === c.slugDoApagado) acao = `Aponta para o slug do tenant que sai; trocar para "${novo}" no EasyPanel (${paraQue}).`;
    else acao = `Aponta para outro escritório ("${efetivo}"): confira se é isso mesmo.`;
    saida.push({ onde: `Variável ${nome}`, situacao: comoEsta, acao });
  };
  variavel("CARREIRAS_TENANT_SLUG", c.env.CARREIRAS_TENANT_SLUG, c.padraoDoCarreiras, "sem ela, o 41 Carreiras mostra \"não encontrada\"");
  // Com o slug antigo, as duas continuam funcionando (`escritorioPeloSlug`, 17/12/2026): trocar é para não depender disso.
  variavel("PORTAL_ESCRITORIO_SLUG", c.env.PORTAL_ESCRITORIO_SLUG, null, "quem recebe a ficha \"Quero ser cliente\" do login do portal; com o slug antigo ainda acha o escritório");
  saida.push({
    onde: "Fluxo do n8n dos avisos da Junta",
    situacao: `Chama /api/cron/societario-avisos-email?tenant=${c.antigo}`,
    acao: `Trocar o endereço no n8n para ?tenant=${novo}. Com o antigo, os avisos continuam entrando.`,
  });
  saida.push({
    onde: "Portal de vagas no endereço do Connect",
    situacao: `/carreiras/${c.antigo} e /carreiras/${c.antigo}/<vaga>`,
    acao: `Passa a ser /carreiras/${novo}. Os links já divulgados com o slug antigo redirecionam (308) para o novo, com o resto do caminho e a query (o script guarda o slug antigo em tenant_slugs_anteriores); o candidato que entrou pela conta nesse caminho entra de novo (o cookie é do caminho). No endereço próprio do 41 Carreiras (CARREIRAS_HOSTS) o caminho não leva o slug: nada muda lá.`,
  });
  saida.push({
    onde: "Link público de pedido (portal do cliente)",
    situacao: `/pedido/${c.antigo}/<assunto> — ${c.assuntosComLinkPublico} assunto(s) ativo(s) com o link ligado`,
    acao:
      c.assuntosComLinkPublico > 0
        ? `Passa a ser /pedido/${novo}/<assunto>. Os links já mandados redirecionam (308) para o novo; para os próximos, use os novos (Configurações › Portal do cliente › Assuntos).`
        : null,
  });
  saida.push({
    onde: "Link de vaga do assistente do WhatsApp",
    situacao: "Montado com o slug do banco a cada mensagem",
    acao: "Muda sozinho; as mensagens já enviadas levam o link antigo.",
  });
  saida.push({ onde: "Subdomínios", situacao: "São de setor (bpo., dp.…), não do escritório", acao: null });
  saida.push({
    onde: "Banco",
    situacao: "Nenhuma coluna guarda o slug do tenant fora de tenants.slug",
    acao: "Links gravados em texto (mensagens, instruções de agente, descrições) só aparecem com --procurar-no-banco.",
  });
  return saida;
}

/**
 * O que depende do CNPJ do tenant. No código, o `tenants.cnpj` é:
 *   - o transmissor do lote do eSocial do DP 2 (`ideTransmissor`, o escritório
 *     como procurador; src/app/api/dp2/esocial/lote);
 *   - a sugestão de "quem recebe" as autorizações de acesso (Serpro / Integra
 *     Contador), que é gravado à parte (`access_authorization_grantees`) e
 *     NÃO muda sozinho;
 *   - o que a Administração › Escritório e a lista de workspaces mostram.
 * Fora do banco: as procurações dos clientes na Receita (e-CAC, eSocial) são
 * dadas ao CNPJ do escritório, e o certificado A1 que assina é de um CNPJ.
 */
export function dependenciasDoCnpj(c: {
  antigo: string | null;
  novo: string | null;
  /** O tenant que sai tem o CNPJ novo? Então o que estiver no nome dele sai junto. */
  novoEraDoApagado: boolean;
  quemRecebe: { nome: string; cnpj: string } | null;
  termo: { autor: string; contratante: string } | null;
  /** Certificados do cofre do tenant mantido (DigitalCertificate). */
  certificados: readonly { documento: string; titular: string; validoAte: string }[];
  /** Empresas do tenant mantido marcadas como do escritório. */
  empresasDoEscritorio: readonly { nome: string; cnpj: string | null }[];
  /** Empresa do tenant mantido com o CNPJ novo, se houver. */
  empresaComONovo: { nome: string; doEscritorio: boolean } | null;
  eventosEsocialProntos: number;
}): Pendencia[] {
  const novo = c.novo;
  const novoTxt = novo ? formatarCnpj(novo) : "<novo CNPJ>";
  const saida: Pendencia[] = [];

  saida.push({
    onde: "eSocial do DP (lote)",
    situacao: `O transmissor do lote é o CNPJ do tenant (hoje ${c.antigo ? formatarCnpj(c.antigo) : "vazio: vai o da própria empresa"}); ${c.eventosEsocialProntos} evento(s) pronto(s) para lote`,
    acao: `Passa a ser ${novoTxt}: as procurações eSocial dos clientes e o certificado que assina o lote precisam ser desse CNPJ.`,
  });

  if (!c.quemRecebe) {
    saida.push({ onde: "Autorizações de acesso › Quem recebe (Serpro)", situacao: "Não definido", acao: `A sugestão do formulário passa a ser ${novoTxt}; defina quando for ligar o Serpro.` });
  } else {
    const igual = novo !== null && digitos(c.quemRecebe.cnpj) === novo;
    saida.push({
      onde: "Autorizações de acesso › Quem recebe (Serpro)",
      situacao: `${c.quemRecebe.nome} — ${formatarCnpj(c.quemRecebe.cnpj)}`,
      acao: igual ? null : `Não muda sozinho. Se quem recebe as procurações passa a ser ${novoTxt}, troque em Autorizações de acesso (as procurações dos clientes na Receita precisam estar nesse CNPJ).`,
    });
  }
  if (c.termo) {
    const igual = novo !== null && digitos(c.termo.autor) === novo;
    saida.push({
      onde: "Termo de autorização do Serpro",
      situacao: `Assinado por ${formatarCnpj(c.termo.autor)} para o contratante ${formatarCnpj(c.termo.contratante)}`,
      acao: igual ? null : `Trocando quem recebe para ${novoTxt}, o termo precisa ser gerado e assinado de novo por esse CNPJ (o Serpro recusa termo de outro autor).`,
    });
  }

  const doNovo = novo ? c.certificados.filter((x) => digitos(x.documento) === novo) : [];
  const doAntigo = c.antigo ? c.certificados.filter((x) => digitos(x.documento) === digitos(c.antigo)) : [];
  saida.push({
    onde: "Certificado digital do escritório (cofre)",
    situacao: [
      doNovo.length ? `do novo: ${doNovo.map((x) => `${x.titular} até ${x.validoAte}`).join("; ")}` : `nenhum certificado de ${novoTxt}`,
      doAntigo.length ? `do antigo: ${doAntigo.map((x) => `${x.titular} até ${x.validoAte}`).join("; ")}` : null,
    ].filter(Boolean).join(" · "),
    acao: doNovo.length
      ? "Na integração do Serpro (Administração › Integrações), confira se o A1 enviado é o do CNPJ certo — ele fica cifrado e o script não lê."
      : `Importar o A1 de ${novoTxt} no cofre e na integração do Serpro, se o escritório passa a transmitir por ele.${c.novoEraDoApagado ? " O que estava no tenant que sai é apagado com ele." : ""}`,
  });

  saida.push({
    onde: "Empresa do escritório (isOfficeCompany)",
    situacao: c.empresasDoEscritorio.length ? c.empresasDoEscritorio.map((e) => `${e.nome} (${e.cnpj ? formatarCnpj(e.cnpj) : "sem CNPJ"})`).join("; ") : "Nenhuma marcada",
    acao: !novo
      ? null
      : c.empresaComONovo
        ? c.empresaComONovo.doEscritorio ? null : `"${c.empresaComONovo.nome}" tem o CNPJ novo e não está marcada como do escritório: marque, se for o caso.`
        : `Nenhuma empresa do tenant mantido tem ${novoTxt}: cadastrar e marcar como do escritório, se a equipe dela deve aparecer no DP/RH.`,
  });

  if (c.novoEraDoApagado) {
    saida.push({
      onde: "Tenant que sai",
      situacao: `Tem hoje o CNPJ ${novoTxt}`,
      acao: "Integrações, certificados, autorizações e procurações cadastrados no Connect em nome dele saem com ele: refazer no tenant mantido o que for preciso (a prévia lista as integrações dele acima).",
    });
  }
  return saida;
}

/**
 * As linhas de um texto que citam o slug como palavra inteira: não pega
 * pedaço de outro nome ("dev<slug>"), e-mail ("@<slug>") nem domínio
 * ("<slug>.com.br"). Para a prévia listar o slug antigo no código.
 */
export function linhasComOSlug(texto: string, slug: string): number[] {
  const escapado = slug.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(?<![A-Za-z0-9@.-])${escapado}(?![A-Za-z0-9-]|\\.[A-Za-z])`);
  const linhas: number[] = [];
  texto.split(/\r?\n/).forEach((l, i) => {
    if (re.test(l)) linhas.push(i + 1);
  });
  return linhas;
}

/** Os trechos de link que guardam o slug: o portal de vagas, a imagem de compartilhamento e o pedido público. */
export const trechosDeLinkComOSlug = (slug: string) => [`/carreiras/${slug}`, `/og/${slug}`, `/pedido/${slug}/`];

/** Tipos de coluna de texto que a varredura lê. */
export const TIPOS_DE_TEXTO = new Set(["char", "varchar", "tinytext", "text", "mediumtext", "longtext", "json"]);

/**
 * A contagem de linhas de uma tabela com algum trecho em alguma coluna de
 * texto. O teto de tempo (MySQL) evita prender o banco numa tabela grande:
 * estourado, a prévia avisa e segue.
 */
export function sqlDeProcurarTexto(tabela: string, colunas: readonly string[], trechos: readonly string[], tetoMs = 60_000): Sql {
  const partes: string[] = [];
  const params: string[] = [];
  for (const c of colunas) {
    for (const t of trechos) {
      partes.push(`CAST(t0.${q(c)} AS CHAR) LIKE ?`);
      params.push(`%${t.replace(/[\\%_]/g, (m) => `\\${m}`)}%`);
    }
  }
  return { sql: `SELECT /*+ MAX_EXECUTION_TIME(${Math.floor(tetoMs)}) */ COUNT(*) AS n FROM ${q(tabela)} AS t0 WHERE ${partes.join(" OR ")}`, params };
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
