// Cliente S3 mínimo para o R2 da Cloudflare (MIG-1120, passo A, 10/12/2026).
//
// Gravar, ler, conferir e apagar um objeto, com a assinatura AWS SigV4 feita
// aqui, sem o SDK da AWS: são quatro chamadas, e o SDK traria dezenas de
// pacotes à imagem. É JavaScript puro (com os tipos em JSDoc) porque dois
// lugares usam o mesmo código:
// - a app, pela camada de armazenamento (src/lib/financeiro/pendencias/armazenamento.ts);
// - o script de migração (scripts/arquivos-para-o-r2.mjs), que roda com `node`
//   dentro do container, onde não há tsx.
//
// Nunca mostra a chave secreta: os erros levam o método, o status e o código
// do S3, sem cabeçalho nem URL assinada.
//
// `abrir` (12/12/2026, MIG-1120): o GET com o corpo em fluxo, para o download
// sair aos pedaços em vez de juntar até 100 MB na memória. Sem `Range` de
// propósito (ver docs/ARQUIVOS-NO-R2.md, "Download em fluxo").

import { createHash, createHmac } from "node:crypto";

/**
 * @typedef {object} ConfigDoS3
 * @property {string} endpoint  Ex.: https://<account-id>.r2.cloudflarestorage.com (sem o bucket).
 * @property {string} bucket
 * @property {string} accessKeyId
 * @property {string} secretAccessKey
 * @property {string} regiao    "auto" no R2.
 */

/**
 * @typedef {object} ClienteS3
 * @property {(chave: string, bytes: Uint8Array, tipo?: string) => Promise<string>} gravar  Devolve o SHA-256 (hex) do que foi enviado.
 * @property {(chave: string) => Promise<Buffer | null>} ler  null quando o objeto não existe.
 * @property {(chave: string) => Promise<ObjetoAberto | null>} abrir  O corpo em fluxo, sem juntar na memória; null quando o objeto não existe.
 * @property {(chave: string) => Promise<{ tamanho: number } | null>} conferir  HEAD: null quando o objeto não existe.
 * @property {(chave: string) => Promise<void>} apagar  Objeto que já não existe não é erro.
 */

/**
 * @typedef {object} ObjetoAberto
 * @property {ReadableStream<Uint8Array>} corpo  Lido aos pedaços, no ritmo de quem consome. Quem não for ler até o fim cancela (`corpo.cancel()`).
 * @property {number | null} tamanho  O Content-Length que o bucket mandou, ou null se não veio.
 */

/** As quatro variáveis do bucket dos Arquivos. Sem prefixo NEXT_PUBLIC_: só o servidor lê, e em tempo de execução. */
export const VARIAVEIS_DO_S3 = Object.freeze([
  "ARQUIVOS_S3_ENDPOINT",
  "ARQUIVOS_S3_BUCKET",
  "ARQUIVOS_S3_ACCESS_KEY_ID",
  "ARQUIVOS_S3_SECRET_ACCESS_KEY",
]);

/**
 * A configuração do bucket dos Arquivos, ou null quando falta qualquer uma das
 * quatro variáveis — aí os Arquivos seguem no disco, como antes.
 * Endpoint que não é URL https (http só para localhost, em teste) é erro: um
 * valor errado não pode virar gravação em outro lugar.
 *
 * @param {Record<string, string | undefined>} [env]
 * @returns {ConfigDoS3 | null}
 */
export function configDoS3DosArquivos(env = process.env) {
  const [endpoint, bucket, accessKeyId, secretAccessKey] = VARIAVEIS_DO_S3.map((v) => env[v]?.trim() ?? "");
  if (!endpoint || !bucket || !accessKeyId || !secretAccessKey) return null;
  let url;
  try {
    url = new URL(endpoint);
  } catch {
    throw new Error("ARQUIVOS_S3_ENDPOINT não é uma URL válida.");
  }
  const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !(local && url.protocol === "http:")) {
    throw new Error("ARQUIVOS_S3_ENDPOINT precisa ser https://.");
  }
  if (url.pathname !== "/" && url.pathname !== "") {
    throw new Error("ARQUIVOS_S3_ENDPOINT vai sem o bucket nem caminho (o bucket é ARQUIVOS_S3_BUCKET).");
  }
  if (!/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket)) throw new Error("ARQUIVOS_S3_BUCKET não é um nome de bucket válido.");
  return { endpoint: url.origin, bucket, accessKeyId, secretAccessKey, regiao: "auto" };
}

/** @param {string | Uint8Array} dados */
export function sha256Hex(dados) {
  return createHash("sha256").update(dados).digest("hex");
}

/** @param {string | Buffer} chave @param {string} texto */
function hmac(chave, texto) {
  return createHmac("sha256", chave).update(texto, "utf8").digest();
}

/** RFC 3986, como o S3 espera: além do encodeURIComponent, ! ' ( ) * também viram %XX. */
function codificar(parte) {
  return encodeURIComponent(parte).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

/** O caminho do objeto no estilo de caminho (path-style), cada pedaço codificado e a barra mantida. */
export function caminhoDoObjeto(bucket, chave) {
  return `/${codificar(bucket)}/${chave.split("/").map(codificar).join("/")}`;
}

/** "20130524T000000Z" */
function dataAmz(data) {
  return data.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

/**
 * O cabeçalho Authorization da SigV4 para uma requisição sem query string.
 * Assina o host e todos os cabeçalhos passados (em minúsculas).
 *
 * @param {object} p
 * @param {string} p.metodo
 * @param {string} p.host
 * @param {string} p.caminho  Já codificado (caminhoDoObjeto).
 * @param {Record<string, string>} p.cabecalhos  Precisa ter x-amz-date e x-amz-content-sha256.
 * @param {string} p.accessKeyId
 * @param {string} p.secretAccessKey
 * @param {string} p.regiao
 * @param {string} [p.servico]
 */
export function autorizacaoSigV4(p) {
  const servico = p.servico ?? "s3";
  const amzDate = p.cabecalhos["x-amz-date"];
  const hashDoCorpo = p.cabecalhos["x-amz-content-sha256"];
  if (!amzDate || !hashDoCorpo) throw new Error("x-amz-date e x-amz-content-sha256 são obrigatórios.");
  const dia = amzDate.slice(0, 8);

  /** @type {Record<string, string>} */
  const todos = { host: p.host };
  for (const [k, v] of Object.entries(p.cabecalhos)) todos[k.toLowerCase()] = String(v).trim().replace(/\s+/g, " ");
  const nomes = Object.keys(todos).sort();
  const canonicos = nomes.map((n) => `${n}:${todos[n]}\n`).join("");
  const assinados = nomes.join(";");

  const requisicao = [p.metodo, p.caminho, "", canonicos, assinados, hashDoCorpo].join("\n");
  const escopo = `${dia}/${p.regiao}/${servico}/aws4_request`;
  const paraAssinar = ["AWS4-HMAC-SHA256", amzDate, escopo, sha256Hex(requisicao)].join("\n");

  const kData = hmac(`AWS4${p.secretAccessKey}`, dia);
  const kRegiao = hmac(kData, p.regiao);
  const kServico = hmac(kRegiao, servico);
  const kAssinatura = hmac(kServico, "aws4_request");
  const assinatura = createHmac("sha256", kAssinatura).update(paraAssinar, "utf8").digest("hex");

  return `AWS4-HMAC-SHA256 Credential=${p.accessKeyId}/${escopo}, SignedHeaders=${assinados}, Signature=${assinatura}`;
}

/** O <Code> do XML de erro do S3, sem o resto (que pode repetir a chave do objeto). */
async function codigoDoErro(res) {
  try {
    const texto = await res.text();
    return /<Code>([^<]{1,80})<\/Code>/.exec(texto)?.[1] ?? "";
  } catch {
    return "";
  }
}

/**
 * @param {ConfigDoS3} config
 * @param {{ fetch?: typeof fetch, agora?: () => Date, tempoLimiteMs?: number }} [opcoes]
 * @returns {ClienteS3}
 */
export function criarClienteS3(config, opcoes = {}) {
  // Resolvido a cada chamada: o teste troca o fetch global depois de criar o cliente.
  const buscar = opcoes.fetch ?? ((url, init) => globalThis.fetch(url, init));
  const agora = opcoes.agora ?? (() => new Date());
  const tempoLimiteMs = opcoes.tempoLimiteMs ?? 120_000;
  const host = new URL(config.endpoint).host;

  /**
   * @param {"GET" | "PUT" | "HEAD" | "DELETE"} metodo
   * @param {string} chave
   * @param {{ corpo?: Uint8Array, tipo?: string, hash?: string, sinal?: AbortSignal }} [extra]
   */
  async function enviar(metodo, chave, extra = {}) {
    if (!chave || chave.startsWith("/") || chave.split("/").some((p) => p === "" || p === "." || p === "..")) {
      throw new Error("Chave de objeto inválida.");
    }
    const caminho = caminhoDoObjeto(config.bucket, chave);
    /** @type {Record<string, string>} */
    const cabecalhos = {
      "x-amz-content-sha256": extra.hash ?? sha256Hex(""),
      "x-amz-date": dataAmz(agora()),
    };
    if (extra.tipo) cabecalhos["content-type"] = extra.tipo;
    const authorization = autorizacaoSigV4({
      metodo,
      host,
      caminho,
      cabecalhos,
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
      regiao: config.regiao,
    });
    return buscar(`${config.endpoint}${caminho}`, {
      method: metodo,
      headers: { ...cabecalhos, authorization },
      body: extra.corpo,
      signal: extra.sinal ?? AbortSignal.timeout(tempoLimiteMs),
    });
  }

  async function falha(metodo, res) {
    const codigo = await codigoDoErro(res);
    return new Error(`S3 ${metodo} respondeu ${res.status}${codigo ? ` (${codigo})` : ""}.`);
  }

  return {
    async gravar(chave, bytes, tipo) {
      // O hash do corpo vai assinado: o S3 recusa (XAmzContentSHA256Mismatch)
      // se o que chegou não for o que saiu daqui.
      const hash = sha256Hex(bytes);
      const res = await enviar("PUT", chave, { corpo: bytes, tipo: tipo || "application/octet-stream", hash });
      if (!res.ok) throw await falha("PUT", res);
      await res.arrayBuffer().catch(() => undefined);
      return hash;
    },

    async ler(chave) {
      const res = await enviar("GET", chave);
      if (res.status === 404) {
        await res.arrayBuffer().catch(() => undefined);
        return null;
      }
      if (!res.ok) throw await falha("GET", res);
      return Buffer.from(await res.arrayBuffer());
    },

    async abrir(chave) {
      // O tempo-limite vale só até a resposta chegar. Depois, o corpo vai no
      // ritmo de quem baixa: um download de 100 MB numa conexão lenta passa
      // dos dois minutos, e o AbortSignal.timeout cortaria no meio.
      const controle = new AbortController();
      const relogio = setTimeout(() => controle.abort(new Error(`S3 GET sem resposta em ${tempoLimiteMs} ms.`)), tempoLimiteMs);
      let res;
      try {
        res = await enviar("GET", chave, { sinal: controle.signal });
      } finally {
        clearTimeout(relogio);
      }
      if (res.status === 404) {
        await res.arrayBuffer().catch(() => undefined);
        return null;
      }
      if (!res.ok) throw await falha("GET", res);
      if (!res.body) throw new Error("S3 GET respondeu sem corpo.");
      const informado = res.headers.get("content-length");
      const tamanho = informado !== null && /^\d+$/.test(informado) ? Number(informado) : null;
      return { corpo: res.body, tamanho };
    },

    async conferir(chave) {
      const res = await enviar("HEAD", chave);
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`S3 HEAD respondeu ${res.status}.`);
      return { tamanho: Number(res.headers.get("content-length") ?? 0) };
    },

    async apagar(chave) {
      const res = await enviar("DELETE", chave);
      if (res.ok || res.status === 404) {
        await res.arrayBuffer().catch(() => undefined);
        return;
      }
      throw await falha("DELETE", res);
    },
  };
}
