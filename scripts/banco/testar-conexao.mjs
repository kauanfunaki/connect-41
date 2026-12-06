// Testa a conexão com o banco do Connect e diz o motivo real quando falha.
//
// Para quê: quando a app cai com "pool timeout ... active=0 idle=0 limit=10",
// o Prisma mostra só o timeout do pool; o erro de verdade (senha errada, chave
// RSA do caching_sha2_password, host recusado, TLS) fica na causa, que se perde.
// Este script abre UMA conexão direta, com o mesmo driver e os mesmos
// parâmetros da app, e imprime o erro do MySQL — sempre sem a senha.
//
// Uso (só leitura; não grava nada):
//   node --env-file=.env scripts/banco/testar-conexao.mjs
//
// Também mostra o que vale conferir na varredura do banco: versão, usuário,
// TLS da sessão, privilégios da conta e uso de conexões.

import mariadb from "mariadb";

const mascarar = (texto) =>
  String(texto)
    .replace(/([a-z][a-z0-9+.-]*:\/\/)([^:@/\s]*):([^@\s]*)@/gi, "$1$2:***@")
    .replace(/\b(password|senha|pwd)=([^&\s;'"]+)/gi, "$1=***");

const bruta = process.env.DATABASE_URL;
if (!bruta) {
  console.error("DATABASE_URL não definida. Rode com: node --env-file=.env scripts/banco/testar-conexao.mjs");
  process.exit(1);
}

let url;
try {
  url = new URL(bruta);
} catch {
  // Nunca repetir a URL aqui: é exatamente o erro que vazou a senha em 28/09.
  console.error("DATABASE_URL não é uma URL válida (senha com caractere especial precisa de percent-encoding: @ → %40, # → %23, / → %2F).");
  process.exit(1);
}
if (url.protocol === "mysql:") url.protocol = "mariadb:";
// O padrão do driver é 1 s, curto para quem testa de fora (no Docker Desktop do
// Windows, só o aperto de mão passa disso). Só vale para este teste.
if (!url.searchParams.has("connectTimeout")) url.searchParams.set("connectTimeout", "10000");

console.log(`alvo: ${url.hostname}:${url.port || 3306}${url.pathname}  parâmetros: ${[...url.searchParams.keys()].join(", ") || "(nenhum)"}`);
if (!url.searchParams.has("allowPublicKeyRetrieval") && !url.searchParams.has("ssl")) {
  console.warn("aviso: sem allowPublicKeyRetrieval nem ssl — no MySQL 8+/9 a primeira conexão depois de trocar a senha ou reiniciar o banco falha (active=0).");
}

let conn;
try {
  conn = await mariadb.createConnection(url.toString());
  const linha = async (sql) => (await conn.query(sql))[0];
  const versao = await linha("SELECT VERSION() AS v, CURRENT_USER() AS u, @@max_connections AS maxc, @@wait_timeout AS wt");
  const ssl = await linha("SHOW SESSION STATUS LIKE 'Ssl_cipher'");
  const conectados = await linha("SHOW GLOBAL STATUS LIKE 'Threads_connected'");
  const pico = await linha("SHOW GLOBAL STATUS LIKE 'Max_used_connections'");
  console.log(`ok: MySQL ${versao.v}, conta ${versao.u}`);
  console.log(`TLS na sessão: ${ssl?.Value ? `sim (${ssl.Value})` : "NÃO — a conexão trafega sem criptografia"}`);
  console.log(`conexões: ${conectados?.Value} abertas agora, pico ${pico?.Value}, limite max_connections ${versao.maxc}; wait_timeout ${versao.wt}s`);
  const grants = await conn.query("SHOW GRANTS FOR CURRENT_USER()");
  console.log("privilégios da conta:");
  for (const g of grants) console.log(`  ${mascarar(Object.values(g)[0])}`);
} catch (erro) {
  const partes = [];
  for (let e = erro, i = 0; e && i < 3; e = e.cause, i++) {
    partes.push(`${e.code ?? ""}${e.errno ? ` (errno ${e.errno})` : ""}: ${e.sqlMessage ?? e.message}`);
  }
  console.error(`falhou: ${mascarar(partes.join(" ← "))}`);
  const errno = erro?.errno;
  if (errno === 1045) console.error("dica: usuário ou senha errados (ou a conta não aceita conexão deste host).");
  if (/RSA public key|public key retrieval/i.test(String(erro?.message))) console.error("dica: falta ?allowPublicKeyRetrieval=true (ou ?ssl=true) na DATABASE_URL.");
  if (erro?.code === "ER_CONNECTION_TIMEOUT" || erro?.code === "ECONNREFUSED") console.error("dica: host/porta inacessíveis daqui (firewall, porta não publicada ou banco parado).");
  process.exitCode = 1;
} finally {
  await conn?.end().catch(() => {});
}
