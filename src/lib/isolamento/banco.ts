// O banco da bateria de isolamento entre escritórios (TES-1028, 04/12/2026).
//
// Três peças, todas em SQL direto (mariadb), sobre o banco de verificação:
//
// 1. O DONO de cada linha. Uma linha é do escritório B quando tem `tenantId = B`
//    ou quando uma chave estrangeira dela aponta para uma linha que já é do B
//    (o comentário de um chamado do B, a etapa de um quadro do B…). A tabela
//    `zz_iso_dono` guarda (tabela, id) de tudo o que é do B, fechado por
//    chaves estrangeiras até não crescer mais.
// 2. Os GATILHOS. Antes de todo INSERT, UPDATE e DELETE de toda tabela, um
//    gatilho confere se a linha (a velha ou a nova) é do B; se for, anota em
//    `zz_iso_violacao` (MyISAM: a anotação sobrevive ao rollback) e recusa a
//    escrita. É o que diz, sem depender da resposta da rota, que o escritório A
//    gravou no B — e o B continua intacto para os casos seguintes.
// 3. Os MARCADORES. Os textos principais do B (nome, título, descrição…) ganham
//    um sufixo fixo; resposta do A com o sufixo, ou com qualquer id do B que não
//    foi o pedido, é leitura do outro escritório.
//
// Só roda no banco local `connect41_verificacao` (ver `conferirBanco`).

import mariadb, { type Connection } from "mariadb";

export const BANCO_DE_VERIFICACAO = "connect41_verificacao";
/** O sufixo dos textos do escritório B. Sem acento nem espaço no meio: sobrevive a slug e a maiúsculas. */
export const MARCADOR_DO_B = "ZZBETAZZ";
/** O sufixo dos textos do escritório A que são de outro setor (a rodada do perfil de um setor só). */
export const MARCADOR_DE_OUTRO_SETOR = "ZZOUTROSETORZZ";

const COLUNAS_MARCADAS = new Set([
  "name", "title", "nome", "titulo", "razaoSocial", "nomeFantasia", "fantasia", "tradeName", "legalName",
  "description", "descricao", "content", "body", "bodyHtml", "notes", "observacoes", "observacao", "fileName",
  "subject", "assunto", "nickname", "titular",
]);

export function conferirBanco(url: string): URL {
  const u = new URL(url);
  if (!["127.0.0.1", "localhost"].includes(u.hostname) || u.pathname.replace(/^\//, "") !== BANCO_DE_VERIFICACAO) {
    throw new Error(`Recusado: a bateria de isolamento só roda no banco local "${BANCO_DE_VERIFICACAO}".`);
  }
  return u;
}

export async function conectar(url: string): Promise<Connection> {
  const u = conferirBanco(url);
  return mariadb.createConnection({
    host: u.hostname,
    port: Number(u.port || 3306),
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database: BANCO_DE_VERIFICACAO,
    allowPublicKeyRetrieval: true,
    multipleStatements: false,
    bigIntAsNumber: true,
    // O padrão do driver é 1 s: numa máquina carregada o MySQL do container demora mais para aceitar.
    connectTimeout: 30_000,
  });
}

interface Coluna { tabela: string; coluna: string; tipo: string; tamanho: number | null; nula: boolean }
interface ChaveEstrangeira { tabela: string; coluna: string; pai: string; colunaPai: string }

export interface Estrutura {
  tabelas: string[];
  colunas: Map<string, Coluna[]>;
  fks: ChaveEstrangeira[];
}

export async function lerEstrutura(c: Connection): Promise<Estrutura> {
  const linhas = (await c.query(
    `SELECT TABLE_NAME t, COLUMN_NAME c, DATA_TYPE d, CHARACTER_MAXIMUM_LENGTH l, IS_NULLABLE n
       FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME NOT LIKE 'zz\\_iso\\_%' AND TABLE_NAME <> '_prisma_migrations'
       ORDER BY TABLE_NAME, ORDINAL_POSITION`,
    [BANCO_DE_VERIFICACAO],
  )) as { t: string; c: string; d: string; l: number | null; n: string }[];
  const colunas = new Map<string, Coluna[]>();
  for (const l of linhas) {
    const lista = colunas.get(l.t) ?? [];
    lista.push({ tabela: l.t, coluna: l.c, tipo: l.d, tamanho: l.l === null ? null : Number(l.l), nula: l.n === "YES" });
    colunas.set(l.t, lista);
  }
  const fks = ((await c.query(
    `SELECT TABLE_NAME t, COLUMN_NAME c, REFERENCED_TABLE_NAME p, REFERENCED_COLUMN_NAME pc
       FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA = ? AND REFERENCED_TABLE_NAME IS NOT NULL`,
    [BANCO_DE_VERIFICACAO],
  )) as { t: string; c: string; p: string; pc: string }[]).map((f) => ({ tabela: f.t, coluna: f.c, pai: f.p, colunaPai: f.pc }));
  return { tabelas: [...colunas.keys()], colunas, fks };
}

const q = (nome: string) => "`" + nome.replace(/`/g, "``") + "`";
const temColuna = (e: Estrutura, tabela: string, coluna: string) => !!e.colunas.get(tabela)?.some((c) => c.coluna === coluna);

/**
 * Grava em `zz_iso_dono` tudo o que é do escritório (tenantId e o que pende dele
 * por chave estrangeira), e devolve quantas linhas por tabela.
 */
export async function anotarDono(c: Connection, e: Estrutura, tenantId: string): Promise<Map<string, number>> {
  await c.query("CREATE TABLE IF NOT EXISTS zz_iso_dono (tabela VARCHAR(64) NOT NULL, id VARCHAR(191) NOT NULL, PRIMARY KEY (tabela, id), KEY zz_iso_dono_id (id)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
  await c.query("DELETE FROM zz_iso_dono");
  await c.query("INSERT IGNORE INTO zz_iso_dono (tabela, id) VALUES ('tenants', ?)", [tenantId]);
  for (const t of e.tabelas) {
    if (t !== "tenants" && temColuna(e, t, "tenantId") && temColuna(e, t, "id")) {
      await c.query(`INSERT IGNORE INTO zz_iso_dono (tabela, id) SELECT ?, CAST(${q("id")} AS CHAR) FROM ${q(t)} WHERE ${q("tenantId")} = ?`, [t, tenantId]);
    }
  }
  // Fecha pelas chaves estrangeiras: filho de linha do B é do B.
  for (let rodada = 0; rodada < 6; rodada++) {
    let novas = 0;
    for (const f of e.fks) {
      if (!temColuna(e, f.tabela, "id") || f.colunaPai !== "id") continue;
      const r = (await c.query(
        `INSERT IGNORE INTO zz_iso_dono (tabela, id)
           SELECT ?, CAST(x.${q("id")} AS CHAR) FROM ${q(f.tabela)} x JOIN zz_iso_dono d ON d.tabela = ? AND d.id = x.${q(f.coluna)}`,
        [f.tabela, f.pai],
      )) as { affectedRows: number };
      novas += r.affectedRows;
    }
    if (!novas) break;
  }
  const contagem = (await c.query("SELECT tabela, COUNT(*) n FROM zz_iso_dono GROUP BY tabela")) as { tabela: string; n: number }[];
  return new Map(contagem.map((x) => [x.tabela, Number(x.n)]));
}

/** Todos os ids do escritório anotado, para procurar na resposta. */
export async function idsDoDono(c: Connection): Promise<Set<string>> {
  const linhas = (await c.query("SELECT id FROM zz_iso_dono WHERE CHAR_LENGTH(id) >= 16")) as { id: string }[];
  return new Set(linhas.map((l) => l.id));
}

/** Um id do escritório anotado por tabela (o mais antigo), para montar as chamadas. */
export async function umIdPorTabela(c: Connection, e: Estrutura, tenantId: string): Promise<Map<string, string>> {
  const saida = new Map<string, string>();
  for (const t of e.tabelas) {
    if (!temColuna(e, t, "id")) continue;
    const ordem = temColuna(e, t, "createdAt") ? ` ORDER BY ${q("createdAt")}, ${q("id")}` : ` ORDER BY ${q("id")}`;
    const r = temColuna(e, t, "tenantId")
      ? ((await c.query(`SELECT CAST(${q("id")} AS CHAR) id FROM ${q(t)} WHERE ${q("tenantId")} = ?${ordem} LIMIT 1`, [tenantId])) as { id: string }[])
      : ((await c.query(`SELECT d.id FROM zz_iso_dono d WHERE d.tabela = ? ORDER BY d.id LIMIT 1`, [t])) as { id: string }[]);
    if (r[0]?.id) saida.set(t, String(r[0].id));
  }
  return saida;
}

/** Acrescenta o marcador aos textos principais das linhas do escritório (só onde cabe). */
export async function marcarTextos(c: Connection, e: Estrutura, tenantId: string, marcador: string, filtroExtra = ""): Promise<number> {
  let total = 0;
  for (const t of e.tabelas) {
    if (!temColuna(e, t, "tenantId")) continue;
    for (const col of e.colunas.get(t)!) {
      if (!COLUNAS_MARCADAS.has(col.coluna)) continue;
      if (!["varchar", "text", "mediumtext", "longtext", "char"].includes(col.tipo)) continue;
      const cabe = col.tamanho === null || col.tamanho >= 1_000_000 ? "" : ` AND CHAR_LENGTH(${q(col.coluna)}) + ${marcador.length + 1} <= ${col.tamanho}`;
      const extra = filtroExtra && temColuna(e, t, "sectorCode") ? ` AND ${filtroExtra}` : filtroExtra ? " AND 1 = 0" : "";
      const r = (await c.query(
        `UPDATE ${q(t)} SET ${q(col.coluna)} = CONCAT(${q(col.coluna)}, ' ', ?) WHERE ${q("tenantId")} = ? AND ${q(col.coluna)} IS NOT NULL AND ${q(col.coluna)} NOT LIKE ?${cabe}${extra}`,
        [marcador, tenantId, `%${marcador}%`],
      )) as { affectedRows: number };
      total += r.affectedRows;
    }
  }
  return total;
}

/**
 * Os gatilhos de guarda. `zz_iso_config` diz o que vale agora:
 * - modo "escritorio": recusa escrita em linha do escritório anotado em zz_iso_dono;
 * - modo "setor": além disso, recusa escrita em linha do escritório `tenantSetor`
 *   cujo `sectorCode` não está em `setores` (a rodada do perfil de um setor só).
 */
export async function criarGatilhos(c: Connection, e: Estrutura): Promise<number> {
  await c.query(
    "CREATE TABLE IF NOT EXISTS zz_iso_violacao (n INT AUTO_INCREMENT PRIMARY KEY, tabela VARCHAR(64), operacao VARCHAR(8), linha VARCHAR(191), motivo VARCHAR(16), quando TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP(3)) ENGINE=MyISAM DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci",
  );
  await c.query("CREATE TABLE IF NOT EXISTS zz_iso_config (k TINYINT PRIMARY KEY, modo VARCHAR(16) NOT NULL, tenantSetor VARCHAR(191) NULL, setores VARCHAR(500) NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
  await c.query("INSERT IGNORE INTO zz_iso_config (k, modo) VALUES (1, 'desligado')");
  await removerGatilhos(c);
  let n = 0;
  for (const [i, t] of e.tabelas.entries()) {
    const fks = e.fks.filter((f) => f.tabela === t && f.colunaPai === "id");
    const temTenant = temColuna(e, t, "tenantId");
    const temSetor = temTenant && temColuna(e, t, "sectorCode");
    const temId = temColuna(e, t, "id");
    // Referência sem chave estrangeira (o `entityId` polimórfico do Documento, o
    // `pipelineItemId` de tabela sem FK…): o valor é id de alguma linha do B?
    const soltas = (e.colunas.get(t) ?? []).filter(
      (col) => /Id$/.test(col.coluna) && col.coluna !== "tenantId" && ["varchar", "char"].includes(col.tipo) && !fks.some((f) => f.coluna === col.coluna),
    );
    const doB = (lado: "OLD" | "NEW") => {
      const partes: string[] = [];
      if (temTenant) partes.push(`${lado}.${q("tenantId")} IN (SELECT id FROM zz_iso_dono WHERE tabela = 'tenants')`);
      if (temId && lado === "OLD") partes.push(`EXISTS (SELECT 1 FROM zz_iso_dono WHERE tabela = '${t}' AND id = CAST(OLD.${q("id")} AS CHAR CHARACTER SET utf8mb4) COLLATE utf8mb4_unicode_ci)`);
      for (const f of fks) partes.push(`EXISTS (SELECT 1 FROM zz_iso_dono WHERE tabela = '${f.pai}' AND id = ${lado}.${q(f.coluna)})`);
      for (const col of soltas) partes.push(`EXISTS (SELECT 1 FROM zz_iso_dono WHERE id = ${lado}.${q(col.coluna)})`);
      return partes.length ? `(${partes.join(" OR ")})` : "FALSE";
    };
    const deOutroSetor = (lado: "OLD" | "NEW") =>
      temSetor
        ? `(@iso_modo = 'setor' AND ${lado}.${q("tenantId")} = @iso_tenant AND NOT FIND_IN_SET(${lado}.${q("sectorCode")}, @iso_setores))`
        : "FALSE";
    const corpo = (op: "INSERT" | "UPDATE" | "DELETE") => {
      const lados: ("OLD" | "NEW")[] = op === "INSERT" ? ["NEW"] : op === "DELETE" ? ["OLD"] : ["OLD", "NEW"];
      const linha = temId ? `CAST(${lados[0]}.${q("id")} AS CHAR)` : "NULL";
      return `BEGIN
  DECLARE motivo VARCHAR(16) DEFAULT NULL;
  SELECT modo, tenantSetor, setores INTO @iso_modo, @iso_tenant, @iso_setores FROM zz_iso_config WHERE k = 1;
  IF @iso_modo <> 'desligado' THEN
    IF ${lados.map(doB).join(" OR ")} THEN SET motivo = 'escritorio';
    ELSEIF ${lados.map(deOutroSetor).join(" OR ")} THEN SET motivo = 'setor';
    END IF;
    IF motivo IS NOT NULL THEN
      INSERT INTO zz_iso_violacao (tabela, operacao, linha, motivo) VALUES ('${t}', '${op}', ${linha}, motivo);
      SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'bateria de isolamento: escrita recusada';
    END IF;
  END IF;
END`;
    };
    for (const op of ["INSERT", "UPDATE", "DELETE"] as const) {
      await c.query(`CREATE TRIGGER ${q(`zz_iso_${i}_${op.toLowerCase()}`)} BEFORE ${op} ON ${q(t)} FOR EACH ROW ${corpo(op)}`);
      n++;
    }
  }
  return n;
}

export async function removerGatilhos(c: Connection): Promise<void> {
  const gatilhos = (await c.query("SELECT TRIGGER_NAME n FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = ? AND TRIGGER_NAME LIKE 'zz\\_iso\\_%'", [BANCO_DE_VERIFICACAO])) as { n: string }[];
  for (const g of gatilhos) await c.query(`DROP TRIGGER ${q(g.n)}`);
}

export async function configurarGuarda(c: Connection, modo: "desligado" | "escritorio" | "setor", setor?: { tenantId: string; setores: string[] }): Promise<void> {
  await c.query("UPDATE zz_iso_config SET modo = ?, tenantSetor = ?, setores = ? WHERE k = 1", [modo, setor?.tenantId ?? null, setor ? setor.setores.join(",") : null]);
}

export interface Violacao { n: number; tabela: string; operacao: string; linha: string | null; motivo: string }

/** As violações anotadas depois de `desde` (o `n` da última lida). */
export async function violacoesDesde(c: Connection, desde: number): Promise<Violacao[]> {
  return ((await c.query("SELECT n, tabela, operacao, linha, motivo FROM zz_iso_violacao WHERE n > ? ORDER BY n", [desde])) as Violacao[]).map((v) => ({ ...v, n: Number(v.n) }));
}

export async function ultimaViolacao(c: Connection): Promise<number> {
  const r = (await c.query("SELECT COALESCE(MAX(n), 0) n FROM zz_iso_violacao")) as { n: number }[];
  return Number(r[0].n);
}
