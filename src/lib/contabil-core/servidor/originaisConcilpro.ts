import "server-only";

// Os arquivos do Razão de fornecedores em disco (ConcilPro, Bloco D, Fase D3b, 30/11/2026), no molde das
// faturas (`originaisFaturas.ts`, C3) e dos comprovantes (`originaisComprovantes.ts`, C2).
//
// O original não guardava o arquivo: calculava o hash e passava os bytes, na memória, ao processamento em
// segundo plano. Aqui o processamento roda depois da resposta (`after`) e lê o arquivo do disco, em
// `storage/` (fora de `public/`): `storage/contabil-core/concilpro/<tenantId>/<id do arquivo>.<pdf|xlsx|xls|zip|bin>`.
// A chave gravada no banco (`storageKey`) nunca vem de quem envia, e quem lê confere o formato e o tenant antes
// de abrir qualquer caminho. A exclusão da empresa apaga estes arquivos depois do commit
// (`src/lib/exclusao/arquivos.ts`, pasta "contabil-core/concilpro").

import { mkdir, unlink, writeFile } from "fs/promises";
import path from "path";
import { criarArmazenamento } from "@/lib/financeiro/pendencias/armazenamento";

export const PASTA_DO_CONCILPRO = "contabil-core/concilpro";

const RAIZ = path.join(process.cwd(), "storage", "contabil-core", "concilpro");
const CHAVE = /^([^/\\]+)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.(pdf|xlsx|xls|zip|bin)$/;

const armazenamento = criarArmazenamento(PASTA_DO_CONCILPRO);

export type ExtensaoDoRazao = "pdf" | "xlsx" | "xls" | "zip" | "bin";

/** A chave do arquivo: "<tenantId>/<id do arquivo>.<extensão do formato lido>". */
export function chaveDoArquivo(tenantId: string, arquivoId: string, extensao: ExtensaoDoRazao): string {
  return `${tenantId}/${arquivoId.toLowerCase()}.${extensao}`;
}

/** A chave é deste armazenamento e deste tenant? (Um valor adulterado no banco não vira leitura fora da pasta.) */
export function chaveValida(tenantId: string, chave: string): boolean {
  const m = CHAVE.exec(chave);
  return !!m && m[1] === tenantId;
}

function caminho(chave: string): string {
  const alvo = path.resolve(RAIZ, chave);
  if (!alvo.startsWith(path.resolve(RAIZ) + path.sep)) throw new Error("Caminho do Razão inválido.");
  return alvo;
}

/** Grava o arquivo. Chamar dentro da transação, depois da linha; se ela falhar, `apagarArquivo`. */
export async function gravarArquivo(tenantId: string, chave: string, conteudo: Uint8Array): Promise<void> {
  if (!chaveValida(tenantId, chave)) throw new Error("Chave do Razão inválida.");
  const alvo = caminho(chave);
  await mkdir(path.dirname(alvo), { recursive: true });
  await writeFile(alvo, conteudo);
}

/** Lê o arquivo. `null` quando a chave não é deste tenant ou o arquivo sumiu. */
export async function lerArquivo(tenantId: string, chave: string): Promise<Buffer | null> {
  if (!chaveValida(tenantId, chave)) return null;
  return armazenamento.lerAnexo(chave);
}

/** Desfaz a gravação quando a transação do banco não vingou. Arquivo que já não existe não é erro. */
export async function apagarArquivo(tenantId: string, chave: string): Promise<void> {
  if (!chaveValida(tenantId, chave)) return;
  await unlink(caminho(chave)).catch(() => undefined);
}
