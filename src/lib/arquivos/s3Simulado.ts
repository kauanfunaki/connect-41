// Um S3 em memória para os testes (MIG-1120): responde ao fetch do cliente como
// o R2, conferindo a assinatura SigV4 e o hash do corpo em cada chamada. Só
// para teste — não é importado pela app.

import { autorizacaoSigV4, sha256Hex } from "./s3.mjs";

export type S3Simulado = {
  fetch: typeof fetch;
  objetos: Map<string, { bytes: Buffer; tipo: string }>;
  chamadas: { metodo: string; chave: string }[];
  /** A próxima chamada com este método responde com o status dado (uma vez). */
  falharUmaVez: (metodo: string, status: number) => void;
  /** Troca os bytes guardados depois do PUT (para provar que a migração confere o SHA-256). */
  corromperAoGravar: boolean;
};

export const CONFIG_DE_TESTE = {
  endpoint: "https://conta-teste.r2.cloudflarestorage.com",
  bucket: "connect41-arquivos",
  accessKeyId: "chave-de-teste",
  secretAccessKey: "segredo-de-teste",
  regiao: "auto",
} as const;

export function criarS3Simulado(config: typeof CONFIG_DE_TESTE = CONFIG_DE_TESTE): S3Simulado {
  const objetos = new Map<string, { bytes: Buffer; tipo: string }>();
  const chamadas: { metodo: string; chave: string }[] = [];
  const falhas = new Map<string, number>();
  const sim: S3Simulado = {
    objetos,
    chamadas,
    corromperAoGravar: false,
    falharUmaVez: (metodo, status) => void falhas.set(metodo, status),
    fetch: (async (entrada: string | URL | Request, init?: RequestInit) => {
      const url = new URL(String(entrada));
      const metodo = init?.method ?? "GET";
      const cabecalhos = Object.fromEntries(
        Object.entries((init?.headers ?? {}) as Record<string, string>).map(([k, v]) => [k.toLowerCase(), v])
      );
      const prefixo = `/${config.bucket}/`;
      if (url.origin !== config.endpoint || !url.pathname.startsWith(prefixo)) return new Response(null, { status: 400 });
      const chave = url.pathname.slice(prefixo.length).split("/").map(decodeURIComponent).join("/");
      chamadas.push({ metodo, chave });

      // A assinatura: recalculada com o segredo, sobre os mesmos cabeçalhos.
      const { authorization, ...assinados } = cabecalhos;
      const esperado = autorizacaoSigV4({
        metodo,
        host: url.host,
        caminho: url.pathname,
        cabecalhos: assinados,
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
        regiao: config.regiao,
      });
      if (authorization !== esperado) return erro(403, "SignatureDoesNotMatch");

      const falha = falhas.get(metodo);
      if (falha) {
        falhas.delete(metodo);
        return erro(falha, "InternalError");
      }

      if (metodo === "PUT") {
        const bytes = Buffer.from(init?.body as Uint8Array);
        if (sha256Hex(bytes) !== cabecalhos["x-amz-content-sha256"]) return erro(400, "XAmzContentSHA256Mismatch");
        const guardado = sim.corromperAoGravar ? Buffer.concat([bytes, Buffer.from("x")]) : bytes;
        objetos.set(chave, { bytes: guardado, tipo: cabecalhos["content-type"] ?? "" });
        return new Response(null, { status: 200 });
      }
      const obj = objetos.get(chave);
      // O Content-Length vai como o R2 manda: o download em fluxo repassa o tamanho.
      if (metodo === "GET") {
        return obj
          ? new Response(new Uint8Array(obj.bytes), { status: 200, headers: { "content-length": String(obj.bytes.length) } })
          : erro(404, "NoSuchKey");
      }
      if (metodo === "HEAD") {
        return obj ? new Response(null, { status: 200, headers: { "content-length": String(obj.bytes.length) } }) : new Response(null, { status: 404 });
      }
      if (metodo === "DELETE") {
        objetos.delete(chave);
        return new Response(null, { status: 204 });
      }
      return erro(405, "MethodNotAllowed");
    }) as typeof fetch,
  };
  return sim;
}

function erro(status: number, codigo: string): Response {
  return new Response(`<?xml version="1.0"?><Error><Code>${codigo}</Code><Key>nao-repetir</Key></Error>`, { status });
}
