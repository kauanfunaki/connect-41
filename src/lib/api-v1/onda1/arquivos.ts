import type { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import type { AtorDaChave } from "@/lib/chaves-api/servidor";
import type { Prisma } from "@/generated/prisma/client";
import { armazenamentoDoDrive } from "@/lib/drive/servidor";
import { ErroApi } from "../erros";
import { naoEncontrado, type SaidaDaRota } from "../comChave";
import { consultaDeArquivos, saidaDoArquivo } from "./contrato";
import { ORDEM_DA_PAGINA, lerConsulta, lerPaginacao, montarPagina, ondeDaPagina } from "../paginacao";

// `GET /api/v1/arquivos` e `/{id}/conteudo` (07/12/2026, FUN-1161, leitura da
// onda 1): os Arquivos do escritório da chave — as pastas das empresas e as
// internas. A chave é do escritório, e vê as pastas de setor também, como o
// administrador que a criou. O que foi para a lixeira continua na lista, com
// `deletedAt`, para a sincronização apagar do lado de lá; o conteúdo dele não sai.

const campos = {
  id: true, name: true, mimeType: true, sizeBytes: true, expiresAt: true, uploadedByPortalUserId: true, createdAt: true, updatedAt: true, deletedAt: true,
  folder: { select: { id: true, name: true, companyId: true, sharedWithPortal: true, deletedAt: true, sectors: { select: { sectorCode: true } } } },
} as const satisfies Prisma.DriveFileSelect;
type Linha = Prisma.DriveFileGetPayload<{ select: typeof campos }>;

export function arquivoNaApi(a: Linha): z.infer<typeof saidaDoArquivo> {
  const apagado = a.deletedAt ?? a.folder.deletedAt;
  // A pasta tem uma lista de setores desde 11/12/2026 (MIG-1120): `sectors`.
  // O `sector` de antes fica, com o primeiro da lista, para quem já lê a API.
  const setores = a.folder.sectors.map((s) => s.sectorCode).sort();
  return {
    id: a.id, name: a.name, mimeType: a.mimeType, sizeBytes: a.sizeBytes, companyId: a.folder.companyId,
    folder: { id: a.folder.id, name: a.folder.name, sector: setores[0] ?? null, sectors: setores, sharedWithPortal: a.folder.sharedWithPortal },
    sentByClient: Boolean(a.uploadedByPortalUserId), expiresAt: a.expiresAt ? a.expiresAt.toISOString().slice(0, 10) : null,
    createdAt: a.createdAt.toISOString(), updatedAt: a.updatedAt.toISOString(), deletedAt: apagado?.toISOString() ?? null,
  };
}

export async function listarArquivos(ator: AtorDaChave, params: Record<string, string>): Promise<SaidaDaRota> {
  const c = lerConsulta(consultaDeArquivos, params);
  const pagina = lerPaginacao(c);
  const onde: Prisma.DriveFileWhereInput = {
    AND: [
      { tenantId: ator.tenantId },
      ...(c.empresa ? [{ folder: { is: { tenantId: ator.tenantId, companyId: c.empresa } } }] : []),
      ...(c.pasta ? [{ folderId: c.pasta }] : []),
      ...(ondeDaPagina(pagina) as Prisma.DriveFileWhereInput[]),
    ],
  };
  const linhas = await getPrisma().driveFile.findMany({ where: onde, select: campos, orderBy: [...ORDEM_DA_PAGINA], take: pagina.limite + 1 });
  const corpo = montarPagina(linhas, pagina.limite, arquivoNaApi);
  return { corpo, registros: corpo.data.length };
}

/** Um arquivo do escritório no formato da lista (a resposta do envio, fase 2). */
export async function arquivoPorId(tenantId: string, id: string): Promise<z.infer<typeof saidaDoArquivo> | null> {
  const a = await getPrisma().driveFile.findFirst({ where: { id, tenantId }, select: campos });
  return a ? arquivoNaApi(a) : null;
}

/** O conteúdo do arquivo, como ele entrou (o tipo foi conferido pelos bytes na entrada). Nada da lixeira. */
export async function conteudoDoArquivo(ator: AtorDaChave, id: string): Promise<SaidaDaRota> {
  const a = await getPrisma().driveFile.findFirst({
    where: { id, tenantId: ator.tenantId },
    select: { name: true, mimeType: true, storageKey: true, deletedAt: true, folder: { select: { deletedAt: true } } },
  });
  if (!a) naoEncontrado("Arquivo não encontrado.");
  if (a.deletedAt || a.folder.deletedAt) throw new ErroApi("not_found", "Este arquivo está na lixeira.");
  // Em fluxo (12/12/2026, MIG-1120): o arquivo de até 100 MB sai aos pedaços.
  const aberto = await armazenamentoDoDrive.abrirAnexo(a.storageKey);
  if (!aberto) throw new ErroApi("not_found", "O arquivo não está no armazenamento do Connect.");
  return { arquivo: { stream: aberto.stream, tamanho: aberto.tamanho, tipo: a.mimeType, nome: a.name } };
}
