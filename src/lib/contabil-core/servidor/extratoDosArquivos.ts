import "server-only";

// Extrato tirado dos Arquivos, sem baixar (18/12/2026, FUN-1462). Três coisas:
// - a lista para a janela "Importar dos Arquivos" (os extratos da pasta da empresa);
// - a lista curta "para importar" (o que o cliente mandou pelo portal e parece extrato);
// - a importação de um arquivo, que lê os bytes do armazenamento dos Arquivos pelo servidor e chama a
//   MESMA `importarExtrato` do envio manual (conta, "já importado" pelo SHA-256, leitura, duplicidade).
//
// Quem vê: a régua da equipe nos Arquivos (`equipeAlcancaCaminho`, a mesma do download), além do acesso
// ao Contábil Core que a action confere. Arquivo de pasta de setor fora do alcance, na lixeira ou de
// outra empresa não aparece e não importa — a resposta é "não encontrado", sem dizer qual dos casos.
// O critério do extrato do cliente está em `../extratoDosArquivos.ts`.

import { getPrisma } from "@/lib/prisma";
import type { AuthContext } from "@/lib/auth/context";
import { isModuleEnabled } from "@/lib/modules";
import { MODULO_ARQUIVOS, caminhoDaPasta, equipeAlcancaCaminho, mapaDePastas, type PastaDoDrive } from "@/lib/drive/regras";
import { armazenamentoDoDrive, arquivoParaAEquipe, pastasDoEscopo } from "@/lib/drive/servidor";
import {
  EXTENSOES_DO_EXTRATO,
  MAX_NA_ESCOLHA,
  MAX_PARA_IMPORTAR,
  ehArquivoDeExtrato,
  faltamImportar,
  inicioDaJanelaDoPortal,
  pareceExtratoDoCliente,
  type ExtratoNosArquivos,
} from "../extratoDosArquivos";
import { empresaDoTenant, falha, NAO_ENCONTRADA, ok, type Resultado } from "./base";
import { importarExtrato, MB_POR_EXTRATO, type RecusaDaImportacao, type ResultadoDaImportacao } from "./importacao";

export const ARQUIVOS_DESLIGADOS = "Os Arquivos não estão ligados neste escritório.";
export const ARQUIVO_NAO_ENCONTRADO = "Arquivo não encontrado nos Arquivos desta empresa.";

// Quem pede: o contexto inteiro, porque a régua dos Arquivos (`arquivoParaAEquipe`) o recebe assim.
type Quem = AuthContext;

/** Os arquivos com extensão de extrato: a consulta já filtra pelo nome; a regra pura confere de novo. */
const COM_EXTENSAO_DE_EXTRATO = { OR: EXTENSOES_DO_EXTRATO.map((e) => ({ name: { endsWith: `.${e}` } })) };

const SELECT = { id: true, name: true, folderId: true, sizeBytes: true, createdAt: true, uploadedByPortalUserId: true } as const;

type Linha = { id: string; name: string; folderId: string; sizeBytes: number; createdAt: Date; uploadedByPortalUserId: string | null };

/** Os arquivos que já têm importação VIVA (com transações no sistema) nesta empresa — a mesma régua do "já importado". */
export async function arquivosJaImportados(empresaId: string, ids: readonly string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const lotes = await getPrisma().coreImportacao.findMany({
    where: { empresaId, driveFileId: { in: [...ids] }, deletedAt: null, canceladaEm: null, transacoes: { some: { deletedAt: null } } },
    select: { driveFileId: true },
  });
  return new Set(lotes.flatMap((l) => (l.driveFileId ? [l.driveFileId] : [])));
}

/** A empresa do Contábil Core e a do cadastro (a dona das pastas). */
async function empresaComPastas(quem: Quem, empresaId: string): Promise<Resultado<{ companyId: string; mapa: Map<string, PastaDoDrive> }>> {
  if (!(await isModuleEnabled(quem.tenantId, MODULO_ARQUIVOS))) return falha(ARQUIVOS_DESLIGADOS);
  const empresa = await empresaDoTenant(quem.tenantId, empresaId);
  if (!empresa) return falha(NAO_ENCONTRADA);
  return ok({ companyId: empresa.companyId, mapa: mapaDePastas(await pastasDoEscopo(quem.tenantId, empresa.companyId)) });
}

/** Só o que a pessoa alcança nos Arquivos, com o caminho para mostrar e para o critério do portal. */
function visiveis(quem: Quem, linhas: readonly Linha[], mapa: ReadonlyMap<string, PastaDoDrive>): { linha: Linha; caminho: PastaDoDrive[] }[] {
  return linhas.flatMap((linha) => {
    if (!ehArquivoDeExtrato(linha.name)) return [];
    const caminho = caminhoDaPasta(linha.folderId, mapa);
    return caminho && equipeAlcancaCaminho(quem, caminho) ? [{ linha, caminho }] : [];
  });
}

function naTela(linha: Linha, caminho: readonly PastaDoDrive[], importados: ReadonlySet<string>): ExtratoNosArquivos {
  return {
    id: linha.id,
    nome: linha.name,
    pasta: caminho.map((p) => p.name).join(" › "),
    tamanho: linha.sizeBytes,
    enviadoEm: linha.createdAt.toISOString(),
    peloCliente: linha.uploadedByPortalUserId !== null,
    jaImportado: importados.has(linha.id),
  };
}

/**
 * Os extratos da pasta da empresa nos Arquivos, do mais novo ao mais velho, para a janela "Importar dos
 * Arquivos". `busca` filtra pelo nome. São muitos (dezenas de milhares no escritório, centenas numa
 * empresa): a janela mostra os `MAX_NA_ESCOLHA` mais novos e a busca acha o resto.
 */
export async function extratosNosArquivos(
  quem: Quem,
  empresaId: string,
  busca: string | null,
): Promise<Resultado<{ itens: ExtratoNosArquivos[]; temMais: boolean }>> {
  const base = await empresaComPastas(quem, empresaId);
  if (!base.ok) return falha(base.erro);
  const termo = busca?.trim().slice(0, 100) || null;
  // Lê o dobro: parte pode ficar de fora pela régua dos setores.
  const linhas = await getPrisma().driveFile.findMany({
    where: {
      tenantId: quem.tenantId,
      deletedAt: null,
      folder: { companyId: base.valor.companyId, deletedAt: null },
      AND: [COM_EXTENSAO_DE_EXTRATO, ...(termo ? [{ name: { contains: termo } }] : [])],
    },
    orderBy: { createdAt: "desc" },
    take: MAX_NA_ESCOLHA * 2,
    select: SELECT,
  });
  const vistos = visiveis(quem, linhas, base.valor.mapa);
  const mostrados = vistos.slice(0, MAX_NA_ESCOLHA);
  const importados = await arquivosJaImportados(empresaId, mostrados.map((v) => v.linha.id));
  return ok({ itens: mostrados.map((v) => naTela(v.linha, v.caminho, importados)), temMais: vistos.length > MAX_NA_ESCOLHA || linhas.length === MAX_NA_ESCOLHA * 2 });
}

/**
 * O extrato que o cliente mandou pelo portal e ainda não foi importado: a lista curta "para importar"
 * das Importações. Critério em `../extratoDosArquivos.ts`. Arquivos desligados não é erro aqui: a lista
 * só fica vazia.
 */
export async function extratosDoClienteParaImportar(quem: Quem, empresaId: string, agora: Date = new Date()): Promise<{ itens: ExtratoNosArquivos[]; total: number }> {
  const base = await empresaComPastas(quem, empresaId);
  if (!base.ok) return { itens: [], total: 0 };
  const linhas = await getPrisma().driveFile.findMany({
    where: {
      tenantId: quem.tenantId,
      deletedAt: null,
      uploadedByPortalUserId: { not: null },
      createdAt: { gte: inicioDaJanelaDoPortal(agora) },
      folder: { companyId: base.valor.companyId, deletedAt: null },
      ...COM_EXTENSAO_DE_EXTRATO,
    },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: SELECT,
  });
  const extratos = visiveis(quem, linhas, base.valor.mapa).filter((v) => pareceExtratoDoCliente(v.linha.name, v.caminho.map((p) => p.name)));
  const importados = await arquivosJaImportados(empresaId, extratos.map((v) => v.linha.id));
  const faltam = faltamImportar(extratos.map((v) => ({ id: v.linha.id, v })), importados).map((f) => f.v);
  return { itens: faltam.slice(0, MAX_PARA_IMPORTAR).map((v) => naTela(v.linha, v.caminho, importados)), total: faltam.length };
}

/**
 * Lê um extrato dos Arquivos pelo servidor, com a régua da equipe e a empresa conferidas: arquivo de
 * outra empresa, de pasta fora do alcance ou na lixeira é "não encontrado".
 */
export async function lerExtratoDosArquivos(quem: Quem, empresaId: string, driveFileId: string): Promise<Resultado<{ nome: string; bytes: Uint8Array }>> {
  if (!(await isModuleEnabled(quem.tenantId, MODULO_ARQUIVOS))) return falha(ARQUIVOS_DESLIGADOS);
  const empresa = await empresaDoTenant(quem.tenantId, empresaId);
  if (!empresa) return falha(NAO_ENCONTRADA);
  const alvo = await arquivoParaAEquipe(quem, driveFileId);
  if (!alvo || alvo.pasta.companyId !== empresa.companyId) return falha(ARQUIVO_NAO_ENCONTRADO);
  if (!ehArquivoDeExtrato(alvo.arquivo.name)) return falha(`${alvo.arquivo.name}: não é um extrato que o Connect lê (OFX, PDF ou planilha .xlsx, .xls ou .csv).`);
  const tamanho = await getPrisma().driveFile.findFirst({ where: { id: alvo.arquivo.id, tenantId: quem.tenantId }, select: { sizeBytes: true } });
  if ((tamanho?.sizeBytes ?? 0) > MB_POR_EXTRATO * 1024 * 1024) return falha(`${alvo.arquivo.name}: o arquivo passa de ${MB_POR_EXTRATO} MB.`);
  const bytes = await armazenamentoDoDrive.lerAnexo(alvo.arquivo.storageKey).catch(() => null);
  if (!bytes) return falha(`${alvo.arquivo.name}: não deu para ler o arquivo nos Arquivos.`);
  if (bytes.length > MB_POR_EXTRATO * 1024 * 1024) return falha(`${alvo.arquivo.name}: o arquivo passa de ${MB_POR_EXTRATO} MB.`);
  return ok({ nome: alvo.arquivo.name, bytes: new Uint8Array(bytes) });
}

/** Importa um extrato dos Arquivos pelo mesmo caminho do envio manual, guardando de qual arquivo veio. */
export async function importarDosArquivos(
  quem: Quem,
  empresaId: string,
  agenciaId: string,
  driveFileId: string,
  confirmarConta: boolean,
): Promise<({ ok: true; nome: string; valor: ResultadoDaImportacao }) | ({ ok: false; nome: string | null } & RecusaDaImportacao)> {
  const lido = await lerExtratoDosArquivos(quem, empresaId, driveFileId);
  if (!lido.ok) return { ok: false, nome: null, erro: lido.erro };
  const r = await importarExtrato(quem.tenantId, quem.userId, empresaId, agenciaId, lido.valor.nome, lido.valor.bytes, confirmarConta, { driveFileId });
  return r.ok ? { ok: true, nome: lido.valor.nome, valor: r.valor } : { ...r, nome: lido.valor.nome };
}
