// A migração do que já está em storage/drive para o bucket (MIG-1120, passo A).
//
// Só a lógica, com o banco, o disco e o bucket recebidos de fora: quem liga
// tudo é scripts/arquivos-para-o-r2.mjs (roteiro em docs/ARQUIVOS-NO-R2.md), e
// os testes usam o S3 simulado. JavaScript puro pelo mesmo motivo de ./s3.mjs:
// o script roda com `node` dentro do container.
//
// Por arquivo, nesta ordem:
//   1. lê do disco e calcula o SHA-256;
//   2. grava no bucket (o hash vai assinado: o S3 recusa corpo diferente);
//   3. lê de volta do bucket e confere o SHA-256;
//   4. só então troca o ponteiro no banco, de "<tenant>/<uuid>.<ext>" para
//      "s3:<tenant>/<uuid>.<ext>", e só se ele ainda for o lido (UPDATE … WHERE
//      storageKey = o antigo). Se a linha sumiu no meio (lixeira esvaziada), o
//      objeto recém-gravado sai do bucket.
// O arquivo local nunca é apagado aqui: o volume só é limpo depois de uma
// semana sem erro, à mão. Rodar de novo é seguro: o que já tem "s3:" é pulado.

import { sha256Hex } from "./s3.mjs";

export const PREFIXO_S3 = "s3:";
/** O mesmo formato de src/lib/financeiro/pendencias/armazenamento.ts. */
const CHAVE_DO_OBJETO = /^[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+\.[A-Za-z0-9]+$/;

/**
 * @typedef {{ id: string, storageKey: string, sizeBytes: number | bigint, mimeType: string }} LinhaDoArquivo
 * @typedef {{ tamanho: number } | null} NoDisco
 */

/**
 * Separa as linhas do banco: já no bucket, fora do formato, sem o arquivo no
 * disco e a migrar (com o tamanho real, do disco).
 *
 * @param {LinhaDoArquivo[]} linhas
 * @param {(chave: string) => Promise<NoDisco>} noDisco  O tamanho do arquivo "<tenant>/<uuid>.<ext>", ou null se não existe.
 */
export async function previaDaMigracao(linhas, noDisco) {
  const r = {
    total: linhas.length,
    jaNoBucket: 0,
    foraDoFormato: /** @type {string[]} */ ([]),
    faltandoNoDisco: /** @type {string[]} */ ([]),
    aMigrar: /** @type {(LinhaDoArquivo & { tamanhoNoDisco: number })[]} */ ([]),
    bytesAMigrar: 0,
  };
  for (const l of linhas) {
    if (l.storageKey.startsWith(PREFIXO_S3)) {
      r.jaNoBucket++;
      continue;
    }
    if (!CHAVE_DO_OBJETO.test(l.storageKey)) {
      r.foraDoFormato.push(l.id);
      continue;
    }
    const d = await noDisco(l.storageKey);
    if (!d) {
      r.faltandoNoDisco.push(l.id);
      continue;
    }
    r.aMigrar.push({ ...l, tamanhoNoDisco: d.tamanho });
    r.bytesAMigrar += d.tamanho;
  }
  return r;
}

/**
 * @param {object} p
 * @param {(LinhaDoArquivo)[]} p.aMigrar  As linhas a migrar, da prévia.
 * @param {(chave: string) => Promise<Uint8Array>} p.lerDoDisco
 * @param {import("./s3.mjs").ClienteS3} p.bucket
 * @param {(id: string, de: string, para: string) => Promise<boolean>} p.trocarPonteiro  true se a linha mudou.
 * @param {string} [p.pasta]  A pasta no bucket. Padrão: "drive".
 * @param {number} [p.paralelo]  Quantos arquivos ao mesmo tempo. Padrão: 4.
 * @param {(feitos: number, total: number) => void} [p.aoAndar]
 */
export async function aplicarMigracao(p) {
  const pasta = p.pasta ?? "drive";
  const r = {
    migrados: 0,
    bytes: 0,
    mudaramNoMeio: /** @type {string[]} */ ([]),
    erros: /** @type {{ id: string, motivo: string }[]} */ ([]),
  };
  let proximo = 0;
  let feitos = 0;

  async function migrarUm(/** @type {LinhaDoArquivo} */ l) {
    const objeto = `${pasta}/${l.storageKey}`;
    const bytes = await p.lerDoDisco(l.storageKey);
    const hash = sha256Hex(bytes);
    const enviado = await p.bucket.gravar(objeto, bytes, l.mimeType);
    if (enviado !== hash) throw new Error("o hash enviado não é o do disco");
    const devolvido = await p.bucket.ler(objeto);
    if (!devolvido) throw new Error("o objeto não está no bucket depois de gravado");
    if (sha256Hex(devolvido) !== hash) throw new Error("o SHA-256 do bucket não confere com o do disco");
    const trocou = await p.trocarPonteiro(l.id, l.storageKey, `${PREFIXO_S3}${l.storageKey}`);
    if (!trocou) {
      // A linha foi apagada (ou mudou) enquanto o arquivo subia: o objeto não tem dono.
      await p.bucket.apagar(objeto).catch(() => undefined);
      r.mudaramNoMeio.push(l.id);
      return;
    }
    r.migrados++;
    r.bytes += bytes.length;
  }

  async function trabalhador() {
    while (proximo < p.aMigrar.length) {
      const l = p.aMigrar[proximo++];
      try {
        await migrarUm(l);
      } catch (err) {
        r.erros.push({ id: l.id, motivo: err instanceof Error ? err.message : String(err) });
      }
      feitos++;
      p.aoAndar?.(feitos, p.aMigrar.length);
    }
  }

  const n = Math.max(1, Math.min(p.paralelo ?? 4, 16));
  await Promise.all(Array.from({ length: n }, trabalhador));
  return r;
}

/** "1,23 GB" */
export function emGB(bytes) {
  return `${(Number(bytes) / 1024 ** 3).toFixed(2).replace(".", ",")} GB`;
}
