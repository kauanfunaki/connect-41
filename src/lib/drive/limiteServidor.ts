// O limite por arquivo dos Arquivos (MIG-1120, passo D, 11/12/2026). Só no
// servidor: depende das variáveis de ambiente, que o build não recebe. A tela
// recebe o valor por prop (NEXT_PUBLIC_ não funciona por env neste projeto).

import { VARIAVEIS_DO_S3 } from "@/lib/arquivos/s3.mjs";
import { TAMANHO_MAXIMO_NO_BUCKET, TAMANHO_MAXIMO_NO_DISCO } from "./tipoDoArquivo";

/**
 * 100 MB quando os Arquivos gravam no bucket (as quatro ARQUIVOS_S3_*
 * definidas, a mesma condição de `configDoS3DosArquivos`); 10 MB no disco do
 * container. Lido a cada chamada, como o cliente do bucket: o teste troca o env.
 */
export function tamanhoMaximoNoDrive(env: Record<string, string | undefined> = process.env): number {
  const noBucket = VARIAVEIS_DO_S3.every((v) => Boolean(env[v]?.trim()));
  return noBucket ? TAMANHO_MAXIMO_NO_BUCKET : TAMANHO_MAXIMO_NO_DISCO;
}

/** A folga do envelope multipart sobre o arquivo, para conferir o Content-Length antes de ler o corpo. */
export const FOLGA_DO_ENVELOPE = 1024 * 1024;
