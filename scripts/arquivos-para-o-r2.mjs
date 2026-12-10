#!/usr/bin/env node
// Leva os Arquivos que já estão em storage/drive para o bucket R2 (MIG-1120,
// passo A, 10/12/2026). Roteiro completo em docs/ARQUIVOS-NO-R2.md.
//
// No console do serviço do Connect no EasyPanel (o volume de storage/ só
// existe lá, e as variáveis já estão no container):
//
//   node scripts/arquivos-para-o-r2.mjs --previa
//   node scripts/arquivos-para-o-r2.mjs --aplicar [--limite=50] [--paralelo=4]
//
// --previa   só lê: conta o que já está no bucket, o que falta no disco e o
//            que vai subir, em arquivos e GB. Não precisa do bucket.
// --aplicar  sobe, lê de volta, confere o SHA-256 e só então troca o ponteiro
//            no banco. Não apaga o arquivo local. Pode ser interrompido e
//            rodado de novo: o que já foi é pulado.
// --limite=N só os N primeiros (para um ensaio).
//
// Usa DATABASE_URL (e DATABASE_SSL_CA, se houver), como a app, e as quatro
// ARQUIVOS_S3_*. Nunca imprime nome de arquivo, URL do banco nem chave: só
// contagens e, nos erros, o id da linha.

import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { configDoS3DosArquivos, criarClienteS3 } from "../src/lib/arquivos/s3.mjs";
import { aplicarMigracao, emGB, previaDaMigracao } from "../src/lib/arquivos/migrarParaOBucket.mjs";

const args = process.argv.slice(2);
const valor = (nome) => args.find((a) => a.startsWith(`${nome}=`))?.slice(nome.length + 1) ?? null;
const previa = args.includes("--previa");
const aplicar = args.includes("--aplicar");
const limite = valor("--limite") ? Number(valor("--limite")) : null;
const paralelo = valor("--paralelo") ? Number(valor("--paralelo")) : 4;
const raiz = path.resolve(valor("--raiz") ?? path.join(process.cwd(), "storage", "drive"));

function sair(msg) {
  console.error(`[arquivos-para-o-r2] ${msg}`);
  process.exit(2);
}

if (previa === aplicar) sair("Use --previa ou --aplicar (um dos dois).");
if (limite !== null && !(Number.isInteger(limite) && limite > 0)) sair("--limite precisa ser um número inteiro maior que zero.");
if (!(Number.isInteger(paralelo) && paralelo > 0)) sair("--paralelo precisa ser um número inteiro maior que zero.");

// ─── Banco ───────────────────────────────────────────────────────────────────
// A mesma leitura da DATABASE_URL de src/lib/banco/configDoBanco.ts (que é
// TypeScript e não roda aqui): opções da URL, e TLS com DATABASE_SSL_CA.

const NUMERICAS = new Set(["connectTimeout", "socketTimeout", "queryTimeout", "maxAllowedPacket"]);

function certificado(v) {
  const t = v?.trim();
  if (!t) return null;
  if (t.includes("-----BEGIN CERTIFICATE-----")) return t.replace(/\\n/g, "\n");
  const d = Buffer.from(t, "base64").toString("utf8");
  if (d.includes("-----BEGIN CERTIFICATE-----")) return d;
  sair("DATABASE_SSL_CA não é um certificado PEM (nem PEM em base64).");
}

function configDaConexao() {
  const bruta = process.env.DATABASE_URL;
  if (!bruta) sair("DATABASE_URL não definida.");
  let u;
  try {
    u = new URL(bruta);
  } catch {
    sair("DATABASE_URL não é uma URL válida (o valor não é mostrado).");
  }
  const opcoes = {};
  for (const [k, v] of u.searchParams) {
    if (k === "ssl" || k === "connectionLimit") continue;
    opcoes[k] = NUMERICAS.has(k) ? Number(v) : v === "true" ? true : v === "false" ? false : v;
  }
  const ca = certificado(process.env.DATABASE_SSL_CA);
  return {
    ...opcoes,
    host: u.hostname,
    port: u.port ? Number(u.port) : 3306,
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database: decodeURIComponent(u.pathname.replace(/^\//, "")),
    ...(ca ? { ssl: { ca, rejectUnauthorized: true, checkServerIdentity: () => undefined } } : {}),
  };
}

async function abrirBanco() {
  let mariadb;
  try {
    mariadb = (await import("mariadb")).default;
  } catch {
    sair("O pacote mariadb não foi encontrado (rode da pasta /app do container, ou da raiz do projeto).");
  }
  try {
    return await mariadb.createConnection(configDaConexao());
  } catch (err) {
    sair(`Não deu para conectar ao banco (${err?.code ?? "erro"}).`);
  }
}

// ─── Disco ───────────────────────────────────────────────────────────────────

function caminhoNoDisco(chave) {
  const alvo = path.resolve(raiz, chave);
  if (!alvo.startsWith(raiz + path.sep)) throw new Error("Caminho de arquivo inválido.");
  return alvo;
}

async function noDisco(chave) {
  try {
    const s = await stat(caminhoNoDisco(chave));
    return s.isFile() ? { tamanho: s.size } : null;
  } catch {
    return null;
  }
}

// ─── Execução ────────────────────────────────────────────────────────────────

const ids = (lista) => (lista.length > 20 ? `${lista.slice(0, 20).join(", ")} e mais ${lista.length - 20}` : lista.join(", "));

async function principal() {
  const s3 = configDoS3DosArquivos(process.env);
  if (aplicar && !s3) sair("Faltam variáveis ARQUIVOS_S3_* (ver docs/ARQUIVOS-NO-R2.md).");

  const banco = await abrirBanco();
  try {
    const linhas = await banco.query("SELECT id, storageKey, sizeBytes, mimeType FROM drive_files ORDER BY createdAt, id");
    const p = await previaDaMigracao(linhas, noDisco);
    const fila = limite ? p.aMigrar.slice(0, limite) : p.aMigrar;
    const bytesDaFila = fila.reduce((s, l) => s + l.tamanhoNoDisco, 0);

    console.log(`Arquivos no banco (lixeira inclusa): ${p.total}`);
    console.log(`  já no bucket:                     ${p.jaNoBucket}`);
    console.log(`  a subir:                          ${p.aMigrar.length} (${emGB(p.bytesAMigrar)})`);
    console.log(`  sem o arquivo no disco:           ${p.faltandoNoDisco.length}${p.faltandoNoDisco.length ? ` — ids: ${ids(p.faltandoNoDisco)}` : ""}`);
    console.log(`  ponteiro fora do formato:         ${p.foraDoFormato.length}${p.foraDoFormato.length ? ` — ids: ${ids(p.foraDoFormato)}` : ""}`);
    console.log(`Bucket configurado: ${s3 ? `sim (${s3.bucket})` : "não"}`);
    if (previa) {
      if (limite) console.log(`Com --limite=${limite}, subiriam ${fila.length} (${emGB(bytesDaFila)}).`);
      console.log("Prévia: nada foi gravado.");
      return 0;
    }

    console.log(`Subindo ${fila.length} arquivos (${emGB(bytesDaFila)}), ${paralelo} por vez…`);
    const passo = Math.max(1, Math.ceil(fila.length / 20));
    const r = await aplicarMigracao({
      aMigrar: fila,
      lerDoDisco: (chave) => readFile(caminhoNoDisco(chave)),
      bucket: criarClienteS3(s3),
      trocarPonteiro: async (id, de, para) => {
        const res = await banco.query("UPDATE drive_files SET storageKey = ? WHERE id = ? AND storageKey = ?", [para, id, de]);
        return Number(res.affectedRows) === 1;
      },
      paralelo,
      aoAndar: (feitos, total) => {
        if (feitos % passo === 0 || feitos === total) console.log(`  ${feitos}/${total}`);
      },
    });

    console.log(`Migrados e conferidos pelo SHA-256: ${r.migrados} (${emGB(r.bytes)})`);
    console.log(`Apagados do banco enquanto subiam:   ${r.mudaramNoMeio.length}`);
    console.log(`Com erro (ponteiro não trocado):     ${r.erros.length}`);
    for (const e of r.erros.slice(0, 50)) console.log(`  ${e.id}: ${e.motivo}`);
    if (r.erros.length > 50) console.log(`  … e mais ${r.erros.length - 50}`);
    console.log("Os arquivos locais ficaram no disco. Rodar de novo tenta só o que falta.");
    return r.erros.length > 0 ? 1 : 0;
  } finally {
    await banco.end();
  }
}

// exitCode, e não process.exit: sair à força com conexões ainda fechando
// derruba o Node no Windows (assert do libuv) e corta a saída no meio.
principal().then(
  (codigo) => {
    process.exitCode = codigo;
  },
  (err) => {
    console.error(`[arquivos-para-o-r2] ${err instanceof Error ? err.message : "erro"}`);
    process.exitCode = 1;
  }
);
