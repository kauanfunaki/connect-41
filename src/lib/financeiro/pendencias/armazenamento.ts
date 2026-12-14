// Gravação e leitura dos anexos em disco — das pendências e da conversa livre
// com o cliente.
//
// Fora de `public/`, como os currículos e os documentos para cliente: o arquivo
// só sai pelas rotas autenticadas (a interna e a do portal), cada uma conferindo
// o próprio escopo antes de ler o disco.
//
// A pasta é parâmetro (`criarArmazenamento`) porque a conversa livre guarda em
// outro lugar, com as mesmas regras de entrada: as duas conferem o tipo pelos
// bytes, gravam com nome sorteado e nunca aceitam caminho de quem pediu. Uma
// segunda cópia deste arquivo é como uma das duas perde uma checagem.
//
// Onde os bytes ficam (10/12/2026, MIG-1120, docs/ARQUIVOS-NO-R2.md): no disco,
// sob `storage/<pasta>`, ou — só para as pastas de `PASTAS_NO_S3` e só com as
// quatro variáveis ARQUIVOS_S3_* definidas — no bucket R2 da Cloudflare, sob
// "<pasta>/<tenantId>/<uuid>.<ext>". Quem decide de onde ler é o próprio
// `fileUrl` gravado: com o prefixo "s3:" está no bucket; sem, no disco. Assim
// os dois convivem durante a migração (scripts/arquivos-para-o-r2.mjs), e tirar
// as variáveis volta as gravações novas para o disco sem perder a leitura do
// que já está no disco.

import { randomUUID } from "crypto";
import { mkdir, open, readFile, unlink, writeFile } from "fs/promises";
import path from "path";
import { configDoS3DosArquivos, criarClienteS3, type ClienteS3 } from "@/lib/arquivos/s3.mjs";
import { MAXIMO_DE_ANEXOS, validarAnexo } from "./anexo";

/** As pastas cujas gravações novas vão para o bucket quando ele está configurado. As outras seguem no disco. */
export const PASTAS_NO_S3: ReadonlySet<string> = new Set(["drive"]);

/** O `fileUrl` de um arquivo que está no bucket: "s3:<tenantId>/<uuid>.<ext>". */
export const PREFIXO_S3 = "s3:";

/** "<tenantId>/<uuid>.<ext>": o único formato que vai para o bucket ou sai dele. */
const CHAVE_DO_OBJETO = /^[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\.[A-Za-z0-9]+$/;

export function estaNoS3(fileUrl: string): boolean {
  return fileUrl.startsWith(PREFIXO_S3);
}

/** A chave do objeto no bucket para um `fileUrl` "s3:…" da pasta, ou erro se o valor não tiver o formato. */
export function chaveNoBucket(pasta: string, fileUrl: string): string {
  const chave = estaNoS3(fileUrl) ? fileUrl.slice(PREFIXO_S3.length) : fileUrl;
  if (!CHAVE_DO_OBJETO.test(chave)) throw new Error("Chave de arquivo inválida.");
  return `${pasta}/${chave}`;
}

let clienteEmCache: { assinatura: string; cliente: ClienteS3 } | null = null;

/**
 * O cliente do bucket, ou null quando falta variável. Lido a cada uso (e não
 * na carga do módulo): o build não recebe as variáveis, e o teste troca o env.
 */
function clienteDoBucket(): ClienteS3 | null {
  const config = configDoS3DosArquivos(process.env);
  if (!config) return null;
  const assinatura = [config.endpoint, config.bucket, config.accessKeyId, config.secretAccessKey].join("\n");
  if (clienteEmCache?.assinatura !== assinatura) clienteEmCache = { assinatura, cliente: criarClienteS3(config) };
  return clienteEmCache.cliente;
}

const SEM_BUCKET = "arquivo no bucket, mas faltam as variáveis ARQUIVOS_S3_* (docs/ARQUIVOS-NO-R2.md)";

export type AnexoGravado = { fileName: string; fileUrl: string; mimeType: string; sizeBytes: number };

/** Os arquivos de um campo múltiplo, sem as entradas vazias que o navegador manda quando nada foi escolhido. */
export function arquivosDoFormulario(formData: FormData, campo: string): File[] {
  return formData.getAll(campo).filter((v): v is File => v instanceof File && v.size > 0);
}

/**
 * O que se grava: o `File` do formulário, ou os bytes já lidos com o nome
 * (11/12/2026, MIG-1120 passo D). Com arquivo de até 100 MB nos Arquivos, quem
 * já tem os bytes (a pasta de rede confere o SHA-256 antes) não refaz um `File`
 * só para ele ser lido de novo: seriam mais duas cópias na memória.
 */
export type ArquivoParaGravar = File | { name: string; bytes: Uint8Array };

export type Armazenamento = {
  gravarAnexos: (
    tenantId: string,
    arquivos: ArquivoParaGravar[]
  ) => Promise<{ ok: true; anexos: AnexoGravado[] } | { ok: false; erro: string }>;
  apagarAnexosGravados: (anexos: AnexoGravado[]) => Promise<void>;
  /**
   * Apaga de vez (do disco ou do bucket), pelo `fileUrl` gravado. Best-effort: arquivo que já
   * não existe não é erro; qualquer outra falha vai para o log do servidor e
   * entra na conta devolvida (quantos ficaram no disco).
   */
  apagarArquivos: (fileUrls: string[]) => Promise<number>;
  /** Os bytes inteiros, para quem precisa deles (prévia, IA, anexo de e-mail). Para baixar, `abrirAnexo`. */
  lerAnexo: (fileUrl: string) => Promise<Buffer | null>;
  /**
   * O arquivo em fluxo, para o download (12/12/2026, MIG-1120): sai aos pedaços,
   * do disco ou do bucket, sem juntar o arquivo inteiro na memória. As mesmas
   * checagens do `lerAnexo`; o que não abre é `null` ("não encontrado"), com log.
   */
  abrirAnexo: (fileUrl: string) => Promise<AnexoAberto | null>;
};

/** Um arquivo aberto para leitura em fluxo. Quem não ler até o fim cancela o `stream`. */
export type AnexoAberto = {
  stream: ReadableStream<Uint8Array>;
  /** Em bytes, quando se sabe (o disco sempre sabe; o bucket manda no Content-Length). */
  tamanho: number | null;
};

/** O pedaço lido do disco de cada vez. */
export const PEDACO_DO_DISCO = 256 * 1024;

/**
 * O arquivo do disco como fluxo, lido um pedaço por vez e só quando quem
 * consome pede (`pull`). Feito à mão em vez do `Readable.toWeb`, que lê adiante
 * sem esperar quem consome; e o arquivo fecha no fim, no erro e no cancelamento.
 */
async function fluxoDoDisco(caminho: string): Promise<AnexoAberto> {
  const arquivo = await open(caminho, "r");
  let tamanho: number;
  try {
    const info = await arquivo.stat();
    if (!info.isFile()) throw Object.assign(new Error("Não é arquivo."), { code: "ENOENT" });
    tamanho = info.size;
  } catch (err) {
    await arquivo.close().catch(() => undefined);
    throw err;
  }
  let fechado = false;
  const fechar = async () => {
    if (fechado) return;
    fechado = true;
    await arquivo.close().catch(() => undefined);
  };
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const pedaco = new Uint8Array(PEDACO_DO_DISCO);
        const { bytesRead } = await arquivo.read(pedaco, 0, pedaco.length, null);
        if (bytesRead === 0) {
          await fechar();
          controller.close();
          return;
        }
        controller.enqueue(bytesRead === pedaco.length ? pedaco : pedaco.subarray(0, bytesRead));
      } catch (err) {
        await fechar();
        controller.error(err);
      }
    },
    async cancel() {
      await fechar();
    },
  });
  return { stream, tamanho };
}

/** Quem confere cada arquivo antes de gravar: tamanho, tipo pelos bytes e nome saneado. */
export type ValidadorDeArquivo = (
  nome: string,
  bytes: Uint8Array
) => { ok: true; nome: string; tipo: { mime: string; ext: string } } | { ok: false; erro: string };

export type OpcoesDoArmazenamento = {
  /** Padrão: `validarAnexo` (PDF, imagem e XML). O Drive passa o dele, com Word, Excel e texto. */
  validar?: ValidadorDeArquivo;
  /** Padrão: `MAXIMO_DE_ANEXOS`. */
  maximoPorEnvio?: number;
};

/** O armazenamento de uma pasta sob `storage/` (ou no bucket, ver `PASTAS_NO_S3`). */
export function criarArmazenamento(pasta: string, opcoes: OpcoesDoArmazenamento = {}): Armazenamento {
  const raiz = path.join(process.cwd(), "storage", pasta);
  const validar = opcoes.validar ?? validarAnexo;
  const maximo = opcoes.maximoPorEnvio ?? MAXIMO_DE_ANEXOS;
  const podeIrAoBucket = PASTAS_NO_S3.has(pasta);

  /**
   * Caminho em disco. `fileUrl` é sempre "<tenantId>/<uuid>.<ext>", gravado por
   * `gravarAnexos` e nunca vindo de quem pede; mesmo assim a checagem de prefixo
   * fica, para um valor adulterado no banco não virar leitura fora da pasta.
   */
  function caminhoDoAnexo(fileUrl: string): string {
    const alvo = path.resolve(raiz, fileUrl);
    if (!alvo.startsWith(path.resolve(raiz) + path.sep)) throw new Error("Caminho de anexo inválido.");
    return alvo;
  }

  /** Apaga um "s3:…" do bucket; sem as variáveis, é erro (o arquivo ficaria lá sem ninguém ver). */
  async function apagarUm(fileUrl: string): Promise<void> {
    const bucket = clienteDoBucket();
    if (!bucket) throw new Error(SEM_BUCKET);
    await bucket.apagar(chaveNoBucket(pasta, fileUrl));
  }

  async function apagarDoBucket(bucket: ClienteS3, fileUrls: string[]): Promise<void> {
    await Promise.all(fileUrls.map((u) => bucket.apagar(chaveNoBucket(pasta, u)).catch(() => undefined)));
  }

  return {
    /**
     * Confere **todos** os arquivos antes de gravar o primeiro: um lote com um
     * arquivo recusado não deixa os outros órfãos no disco.
     */
    async gravarAnexos(tenantId, arquivos) {
      if (arquivos.length > maximo) {
        return { ok: false, erro: maximo === 1 ? "Um arquivo por vez." : `No máximo ${maximo} anexos por mensagem.` };
      }

      const conferidos: { bytes: Uint8Array; nome: string; mime: string; ext: string }[] = [];
      for (const arquivo of arquivos) {
        const bytes = "arrayBuffer" in arquivo ? new Uint8Array(await arquivo.arrayBuffer()) : arquivo.bytes;
        const v = validar(arquivo.name, bytes);
        if (!v.ok) return { ok: false, erro: v.erro };
        conferidos.push({ bytes, nome: v.nome, mime: v.tipo.mime, ext: v.tipo.ext });
      }

      const bucket = podeIrAoBucket ? clienteDoBucket() : null;
      const anexos: AnexoGravado[] = [];
      if (bucket) {
        try {
          for (const c of conferidos) {
            const guardado = `${randomUUID()}.${c.ext}`;
            const fileUrl = `${PREFIXO_S3}${tenantId}/${guardado}`;
            await bucket.gravar(chaveNoBucket(pasta, fileUrl), c.bytes, c.mime);
            anexos.push({ fileName: c.nome, fileUrl, mimeType: c.mime, sizeBytes: c.bytes.length });
          }
        } catch (err) {
          // Um lote que falhou no meio não deixa os primeiros órfãos no bucket.
          await apagarDoBucket(bucket, anexos.map((a) => a.fileUrl));
          throw err;
        }
        return { ok: true, anexos };
      }

      const dir = path.join(raiz, tenantId);
      if (conferidos.length > 0) await mkdir(dir, { recursive: true });
      for (const c of conferidos) {
        const guardado = `${randomUUID()}.${c.ext}`;
        await writeFile(path.join(dir, guardado), c.bytes);
        anexos.push({ fileName: c.nome, fileUrl: `${tenantId}/${guardado}`, mimeType: c.mime, sizeBytes: c.bytes.length });
      }
      return { ok: true, anexos };
    },

    /** Desfaz a gravação quando a transação do banco não vingou. Best-effort. */
    async apagarAnexosGravados(anexos) {
      await Promise.all(
        anexos.map((a) => (estaNoS3(a.fileUrl) ? apagarUm(a.fileUrl) : unlink(caminhoDoAnexo(a.fileUrl))).catch(() => undefined))
      );
    },

    async apagarArquivos(fileUrls) {
      const falhas = await Promise.all(
        fileUrls.map(async (u): Promise<number> => {
          try {
            if (estaNoS3(u)) await apagarUm(u);
            else await unlink(caminhoDoAnexo(u));
            return 0;
          } catch (err) {
            if ((err as NodeJS.ErrnoException)?.code === "ENOENT") return 0;
            console.error(`[apagarArquivos] ${estaNoS3(u) ? "bucket" : "storage"}/${pasta}/${u}`, err);
            return 1;
          }
        })
      );
      return falhas.reduce((a, b) => a + b, 0);
    },

    async lerAnexo(fileUrl) {
      if (estaNoS3(fileUrl)) {
        const bucket = clienteDoBucket();
        if (!bucket) {
          console.error(`[lerAnexo] storage/${pasta}: ${SEM_BUCKET}`);
          return null;
        }
        try {
          return await bucket.ler(chaveNoBucket(pasta, fileUrl));
        } catch (err) {
          console.error(`[lerAnexo] bucket/${pasta}/${fileUrl}`, err);
          return null;
        }
      }
      try {
        return await readFile(caminhoDoAnexo(fileUrl));
      } catch {
        return null;
      }
    },

    async abrirAnexo(fileUrl) {
      if (estaNoS3(fileUrl)) {
        const bucket = clienteDoBucket();
        if (!bucket) {
          console.error(`[abrirAnexo] storage/${pasta}: ${SEM_BUCKET}`);
          return null;
        }
        try {
          const aberto = await bucket.abrir(chaveNoBucket(pasta, fileUrl));
          return aberto ? { stream: aberto.corpo, tamanho: aberto.tamanho } : null;
        } catch (err) {
          console.error(`[abrirAnexo] bucket/${pasta}/${fileUrl}`, err);
          return null;
        }
      }
      try {
        return await fluxoDoDisco(caminhoDoAnexo(fileUrl));
      } catch (err) {
        // Arquivo que sumiu do disco é o "não encontrado" de sempre; o resto
        // (caminho adulterado, permissão) vai para o log.
        if ((err as NodeJS.ErrnoException)?.code !== "ENOENT") console.error(`[abrirAnexo] storage/${pasta}/${fileUrl}`, err);
        return null;
      }
    },
  };
}

// As pendências — o primeiro dono desta pasta, e o nome que já está gravado em
// `ClientRequestAttachment.fileUrl`.
const daPendencia = criarArmazenamento("client-requests");

export const gravarAnexos = daPendencia.gravarAnexos;
export const apagarAnexosGravados = daPendencia.apagarAnexosGravados;
export const lerAnexo = daPendencia.lerAnexo;

/**
 * O `Content-Disposition` do arquivo com o nome dele (02/12/2026, BUG-986): o
 * `filename` em ASCII (acento vira a letra sem acento; aspas, barra e controle
 * saem) e o `filename*` com o nome inteiro em UTF-8. Só com o `filename*`, o
 * cliente que o ignora (gerenciador de download, navegador antigo, app que
 * abre o link por fora) salvava com o nome tirado do endereço — o id, sem
 * extensão — e escolhia a extensão por conta própria.
 */
export function disposicaoDoArquivo(nome: string, modo: "attachment" | "inline" = "attachment"): string {
  const ascii =
    nome
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^\x20-\x7e]/g, "_")
      .replace(/["\\/]/g, "_")
      .trim() || "arquivo";
  return `${modo}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nome)}`;
}

/** A resposta de download, igual em todas as rotas. Sempre anexo e sem sniffing: o tipo é o conferido na entrada. */
export function respostaDoAnexo(conteudo: Buffer, anexo: { fileName: string; mimeType: string }): Response {
  return new Response(new Uint8Array(conteudo), {
    headers: {
      "Content-Type": anexo.mimeType,
      "Content-Disposition": disposicaoDoArquivo(anexo.fileName),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=0, must-revalidate",
    },
  });
}
