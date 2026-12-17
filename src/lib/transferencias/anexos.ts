// Os documentos de uma transferência (17/12/2026, FUN-1421, pedido do Kauan):
// subidos do computador ou copiados dos Arquivos da empresa. Quem vê a
// transferência baixa; quem pode comentar nela anexa.
//
// Os bytes ficam no armazenamento dos Arquivos (`armazenamentoDoDrive`: o
// bucket, ou storage/drive) — os mesmos formatos, o mesmo limite e o mesmo
// backup, sem pasta nova para o servidor perder a cada deploy.

import type { AuthContext } from "@/lib/auth/context";
import { scopedHandoffWhere } from "@/lib/auth/scope";
import { isModuleEnabled } from "@/lib/modules";
import { getPrisma } from "@/lib/prisma";
import { MODULO_ARQUIVOS } from "@/lib/drive/regras";
import { armazenamentoDoDrive, arquivoParaAEquipe, buscarNoDrive } from "@/lib/drive/servidor";
import type { AnexoGravado, ArquivoParaGravar } from "@/lib/financeiro/pendencias/armazenamento";
import { MAXIMO_DE_ANEXOS_DA_TRANSFERENCIA, type AnexoNaTela, type ArquivoEscolhido } from "./anexosNaTela";

type Gravacao = { ok: true; anexos: AnexoGravado[] } | { ok: false; erro: string };

/** Grava um lote: se um arquivo é recusado, os que já entraram saem. */
async function gravar(tenantId: string, arquivos: readonly ArquivoParaGravar[]): Promise<Gravacao> {
  const anexos: AnexoGravado[] = [];
  try {
    // O armazenamento dos Arquivos grava um por vez.
    for (const arquivo of arquivos) {
      const r = await armazenamentoDoDrive.gravarAnexos(tenantId, [arquivo]);
      if (!r.ok) {
        await armazenamentoDoDrive.apagarAnexosGravados(anexos);
        return r;
      }
      anexos.push(...r.anexos);
    }
  } catch (err) {
    await armazenamentoDoDrive.apagarAnexosGravados(anexos);
    throw err;
  }
  return { ok: true, anexos };
}

/** Os arquivos escolhidos nos Arquivos, lidos pela régua de lá (setor, lixeira) e só da empresa da transferência. */
async function lerDosArquivos(
  ctx: AuthContext,
  companyId: string,
  ids: readonly string[]
): Promise<{ ok: true; arquivos: ArquivoParaGravar[] } | { ok: false; erro: string }> {
  if (!(await isModuleEnabled(ctx.tenantId, MODULO_ARQUIVOS))) return { ok: false, erro: "Os Arquivos estão desligados neste escritório." };
  const arquivos: ArquivoParaGravar[] = [];
  for (const id of ids) {
    const alvo = await arquivoParaAEquipe(ctx, id);
    const bytes = alvo && alvo.pasta.companyId === companyId ? await armazenamentoDoDrive.lerAnexo(alvo.arquivo.storageKey) : null;
    if (!alvo || !bytes) return { ok: false, erro: "Um dos arquivos escolhidos não está mais nos Arquivos desta empresa. Escolha de novo." };
    arquivos.push({ name: alvo.arquivo.name, bytes: new Uint8Array(bytes) });
  }
  return { ok: true, arquivos };
}

/**
 * Guarda os bytes dos anexos de uma transferência, do computador e dos
 * Arquivos, ainda sem a linha no banco. Quem chama grava a linha e, se não
 * der, desfaz com `desfazerAnexos`.
 */
export async function guardarAnexosDaTransferencia(
  ctx: AuthContext,
  input: { companyId: string | null; enviados: readonly ArquivoParaGravar[]; dosArquivos: readonly string[]; jaTem?: number }
): Promise<Gravacao> {
  const ids = [...new Set(input.dosArquivos)];
  const total = input.enviados.length + ids.length;
  if (total === 0) return { ok: true, anexos: [] };
  if ((input.jaTem ?? 0) + total > MAXIMO_DE_ANEXOS_DA_TRANSFERENCIA) {
    return { ok: false, erro: `Uma transferência guarda até ${MAXIMO_DE_ANEXOS_DA_TRANSFERENCIA} documentos.` };
  }
  if (ids.length > 0 && !input.companyId) return { ok: false, erro: "Só a transferência de uma empresa traz documentos dos Arquivos." };
  const copiados = ids.length > 0 ? await lerDosArquivos(ctx, input.companyId!, ids) : { ok: true as const, arquivos: [] };
  if (!copiados.ok) return copiados;
  return gravar(ctx.tenantId, [...input.enviados, ...copiados.arquivos]);
}

export const desfazerAnexos = (anexos: AnexoGravado[]) => armazenamentoDoDrive.apagarAnexosGravados(anexos);

/** Os documentos da transferência, do mais antigo para o mais novo. Quem chama já conferiu que a pessoa a vê. */
export async function anexosDaTransferencia(ctx: AuthContext, handoff: { id: string }, podeTirarTodos: boolean): Promise<AnexoNaTela[]> {
  const linhas = await getPrisma().handoffAttachment.findMany({
    where: { handoffId: handoff.id, tenantId: ctx.tenantId },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, fileName: true, mimeType: true, sizeBytes: true, contrato: true, createdAt: true, uploadedByUserId: true, uploadedByUser: { select: { name: true } } },
  });
  return linhas.map((a) => ({
    id: a.id,
    nome: a.fileName,
    tamanho: a.sizeBytes,
    enviadoEm: a.createdAt.toISOString(),
    enviadoPor: a.uploadedByUser?.name ?? null,
    podeTirar: podeTirarTodos || (!!ctx.userId && a.uploadedByUserId === ctx.userId),
    contrato: a.contrato,
  }));
}

/** O documento, se a pessoa vê a transferência dele. */
export async function anexoDaTransferencia(ctx: AuthContext, id: string) {
  return getPrisma().handoffAttachment.findFirst({
    where: { id, tenantId: ctx.tenantId, handoff: scopedHandoffWhere(ctx) },
    select: {
      id: true,
      fileName: true,
      fileUrl: true,
      mimeType: true,
      uploadedByUserId: true,
      contrato: true,
      handoff: { select: { id: true, requestedBy: true, fromSector: true, entityType: true, entityId: true, contratoExigido: true } },
    },
  });
}

/** A busca do "Escolher dos Arquivos": pelo nome, nas pastas da empresa que a pessoa vê. */
export async function arquivosParaATransferencia(ctx: AuthContext, companyId: string, termo: string): Promise<ArquivoEscolhido[]> {
  if (!(await isModuleEnabled(ctx.tenantId, MODULO_ARQUIVOS))) return [];
  return (await buscarNoDrive(ctx, companyId, termo)).slice(0, 20).map((a) => ({ id: a.id, nome: a.nome, pasta: a.pastaRotulo }));
}
