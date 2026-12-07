import type { PrismaMariaDb } from "@prisma/adapter-mariadb";

// O tipo é o do adaptador do Prisma, e não o do pacote "mariadb" da raiz: o
// adaptador traz a própria cópia do driver (3.5.4 contra 3.5.5 em 07/12/2026),
// e o PoolConfig de uma não é atribuível ao da outra.
type ConfigDoAdaptador = ConstructorParameters<typeof PrismaMariaDb>[0];

// Como a app abre o pool do MySQL: a DATABASE_URL como sempre, ou, com
// DATABASE_SSL_CA definida, a mesma conexão com TLS e o certificado do
// servidor conferido.
//
// Por quê: o banco fica em outra máquina e a app fala com ele pela internet
// (docs/BANCO-REDE.md). O MySQL 8+/9 já gera um certificado próprio ao
// iniciar, mas o driver mariadb só usa TLS com a opção `ssl`, e a URL não
// carrega o certificado — daí o objeto de configuração.
//
// O certificado gerado pelo MySQL não traz o nome do host (o CN é
// "MySQL_Server_..._Auto_Generated_Server_Certificate"), então a conferência
// de nome é desligada e a de cadeia fica: só um servidor com a chave daquele
// certificado completa o TLS. Sem DATABASE_SSL_CA, nada muda.

/** Opções da URL que o driver espera como número. */
const NUMERICAS = new Set([
  "connectionLimit", "acquireTimeout", "idleTimeout", "minimumIdle", "initializationTimeout",
  "leakDetectionTimeout", "connectTimeout", "socketTimeout", "queryTimeout", "prepareCacheLength",
  "minDelayValidation", "maxAllowedPacket",
]);

/** O certificado da variável: PEM (com quebras reais ou "\n") ou PEM em base64. Vazio = sem TLS. */
export function lerCertificado(valor: string | undefined): string | null {
  const v = valor?.trim();
  if (!v) return null;
  if (v.includes("-----BEGIN CERTIFICATE-----")) return v.replace(/\\n/g, "\n");
  const decodificado = Buffer.from(v, "base64").toString("utf8");
  if (decodificado.includes("-----BEGIN CERTIFICATE-----")) return decodificado;
  throw new Error("DATABASE_SSL_CA não é um certificado PEM (nem PEM em base64).");
}

export function configDoBanco(url: string, certificado?: string): ConfigDoAdaptador {
  const ca = lerCertificado(certificado);
  if (!ca) return url;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    // Nunca repetir a URL: o TypeError do Node guarda a entrada (com a senha) em `input`.
    throw new Error("DATABASE_URL não é uma URL válida (o valor não é mostrado).");
  }
  const opcoes: Record<string, unknown> = {};
  for (const [chave, valor] of u.searchParams) {
    opcoes[chave] = NUMERICAS.has(chave) ? Number(valor) : valor === "true" ? true : valor === "false" ? false : valor;
  }
  delete opcoes.ssl;
  return {
    ...opcoes,
    host: u.hostname,
    port: u.port ? Number(u.port) : 3306,
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database: decodeURIComponent(u.pathname.replace(/^\//, "")),
    ssl: { ca, rejectUnauthorized: true, checkServerIdentity: () => undefined },
  } as ConfigDoAdaptador;
}
