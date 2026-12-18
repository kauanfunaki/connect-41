// A lista de empresas da tela inicial dos Arquivos: quantos documentos cada uma
// tem e o que o cliente mandou que a equipe ainda não abriu. Regras puras em
// ./listaDeEmpresas.
//
// Desde 16/11/2026 (melhoria-716) são duas listas com a mesma conta: a do
// início (as ativas, por página) e o grupo "Empresas" do resultado da busca
// (as que batem com o termo, com teto). A busca própria da lista saiu.

import { getPrisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import type { AuthContext } from "@/lib/auth/context";
import { nomeExibicao } from "@/lib/companyName";
import { caminhoDaPasta, caminhoNaLixeira, CHAVE_ENVIADOS, equipeAlcancaCaminho, mapaDePastas, podeVerCaminho } from "./regras";
import { lerPastas } from "./servidor";
import { totaisDoConnect } from "./doConnect";
import { MAXIMO_DE_EMPRESAS, empresasDoTermo } from "./busca";
import { pastasComAsDeCima } from "./buscaServidor";
import type { Ordem } from "./ordem";
import { novosPorPasta, ordenarEmpresas, ordenarPelaColuna, paginar, precisaDaConta, type ColunaDasEmpresas, type EmpresaNaLista } from "./listaDeEmpresas";

export type EmpresaDosArquivos = EmpresaNaLista & {
  /** Arquivos + "Do Connect": o número da etiqueta. */
  documentos: number;
  /** Abre direto em "Enviados pelo cliente" quando há novidade. */
  pastaDeEnviados: string | null;
};

const SELECT_EMPRESA = { id: true, name: true, displayName: true, cnpj: true } as const;
type EmpresaDoBanco = { id: string; name: string; displayName: string | null; cnpj: string | null };

/**
 * A lista do início: as empresas ativas, por página. Sem coluna escolhida, só
 * as da página têm os arquivos contados (17/12/2026, BUG-1419): contar as 400
 * para mostrar uma página lia a árvore do escritório a cada abertura. Ordenar
 * por data ou por quantidade precisa da conta de todas.
 */
export async function empresasDosArquivos(
  ctx: AuthContext,
  { pagina, ordem = null, termo = "", agora = new Date() }: { pagina: number; ordem?: Ordem<ColunaDasEmpresas> | null; termo?: string; agora?: Date }
): Promise<{ itens: EmpresaDosArquivos[]; pagina: number; paginas: number; total: number; comNovidade: number }> {
  // Com texto na caixa (18/12/2026, MEL-1476, B1), a lista filtra pelo nome,
  // apelido, nome fantasia ou CNPJ — e acha também a empresa inativa, como a
  // busca de empresa sempre achou. Termo curto demais não filtra.
  const doTermo = termo ? empresasDoTermo(ctx.tenantId, termo) : null;
  const empresas = await getPrisma().company.findMany({
    where: doTermo ?? { tenantId: ctx.tenantId, status: "ACTIVE" },
    select: SELECT_EMPRESA,
  });
  if (empresas.length === 0) return { itens: [], pagina: 1, paginas: 1, total: 0, comNovidade: 0 };

  // O "Do Connect" é sempre só da página: contar os módulos das 400 empresas
  // custaria seis varreduras grandes.
  if (ordem && precisaDaConta(ordem.por)) {
    const { lista, enviadosDa } = await contarNasPastas(ctx, empresas, agora);
    const pag = paginar(ordenarPelaColuna(lista, ordem.por, ordem.sentido), pagina);
    return { ...pag, itens: await comODoConnect(ctx, pag.itens, enviadosDa), comNovidade: lista.filter((e) => e.novos > 0).length };
  }
  const novidades = await novidadesDosClientes(ctx, agora);
  const semConta = empresas.map((e) => ({
    ...e,
    nome: nomeExibicao(e),
    arquivos: 0,
    ultimoMovimento: null,
    novos: novidades.get(e.id)?.novos ?? 0,
    ultimoNovo: novidades.get(e.id)?.ultimo ?? null,
  }));
  const pag = paginar(ordem ? ordenarPelaColuna(semConta, ordem.por, ordem.sentido) : ordenarEmpresas(semConta), pagina);
  const { lista, enviadosDa } = await contarNasPastas(ctx, pag.itens, agora);
  return { ...pag, itens: await comODoConnect(ctx, lista, enviadosDa), comNovidade: semConta.filter((e) => e.novos > 0).length };
}

/** O que os clientes mandaram e ninguém abriu, por empresa, nas pastas que quem pede vê. */
async function novidadesDosClientes(ctx: AuthContext, agora: Date): Promise<Map<string, { novos: number; ultimo: Date }>> {
  const prisma = getPrisma();
  const tenantId = ctx.tenantId;
  const [envios, vistas] = await Promise.all([
    prisma.driveFile.findMany({ where: { tenantId, deletedAt: null, uploadedByPortalUserId: { not: null } }, select: { folderId: true, createdAt: true } }),
    prisma.driveFolderSeen.findMany({ where: { tenantId }, select: { folderId: true, seenAt: true } }),
  ]);
  const novos = novosPorPasta(envios.map((e) => ({ folderId: e.folderId, criadoEm: e.createdAt })), new Map(vistas.map((v) => [v.folderId, v.seenAt])), agora);
  const pastas = await pastasComAsDeCima(tenantId, [...novos.keys()]);
  const porEmpresa = new Map<string, { novos: number; ultimo: Date }>();
  for (const [folderId, n] of novos) {
    const caminho = caminhoDaPasta(folderId, pastas);
    const companyId = caminho?.at(-1)?.companyId;
    if (!companyId || !equipeAlcancaCaminho(ctx, caminho)) continue;
    const e = porEmpresa.get(companyId);
    porEmpresa.set(companyId, { novos: (e?.novos ?? 0) + n.novos, ultimo: e && e.ultimo > n.ultimo ? e.ultimo : n.ultimo });
  }
  return porEmpresa;
}

/**
 * O grupo "Empresas" do resultado da busca (16/11/2026, melhoria-716): as
 * empresas que batem com o termo (`empresasDoTermo`), até `limite` — nunca
 * mais que 40 —, e quantas batem ao todo. O banco corta pela razão social; as
 * que ficaram à vista saem na ordem da lista com busca: envio novo do cliente
 * primeiro, depois o nome. A conta dos documentos e a régua das pastas são as
 * da lista do início, só para as empresas que voltaram.
 */
export async function empresasDaBusca(
  ctx: AuthContext,
  { termo, limite, agora = new Date() }: { termo: string; limite: number; agora?: Date }
): Promise<{ itens: EmpresaDosArquivos[]; total: number }> {
  const where = empresasDoTermo(ctx.tenantId, termo);
  if (!where) return { itens: [], total: 0 };
  const prisma = getPrisma();
  const [empresas, total] = await Promise.all([
    prisma.company.findMany({
      where,
      // O `id` desempata duas empresas de mesma razão social, para o "Mostrar
      // mais" só acrescentar.
      orderBy: [{ name: "asc" }, { id: "asc" }],
      take: Math.min(Math.max(1, Math.floor(limite) || 1), MAXIMO_DE_EMPRESAS),
      select: SELECT_EMPRESA,
    }),
    prisma.company.count({ where }),
  ]);
  if (empresas.length === 0) return { itens: [], total: 0 };

  const { lista, enviadosDa } = await contarNasPastas(ctx, empresas, agora);
  return { itens: await comODoConnect(ctx, ordenarEmpresas(lista), enviadosDa), total: Math.max(total, empresas.length) };
}

/** O índice de cobertura de `drive_files` (migration 20261206090000_indices_de_consulta). */
const INDICE_DE_COBERTURA = "drive_files_tenantId_folderId_deletedAt_createdAt_sizeBytes_idx";

type ArquivosDaPasta = { folderId: string; arquivos: number; ultimo: Date | null };

/**
 * Quantos arquivos vivos cada pasta das empresas dadas tem, e o mais novo
 * (MEL-1155, 07/12/2026, opção A do Kauan). O `groupBy` do Prisma é a mesma
 * conta, mas o MySQL escolhia o índice `(tenantId, folderId)` e lia a linha de
 * cada arquivo para olhar o `deletedAt`: com 160 mil arquivos, 240 ms só aqui.
 * Com o índice de cobertura forçado, a conta fica no índice (~60 ms), sem ler
 * linha nenhuma. Sem o índice no banco (migration não aplicada), volta ao
 * `groupBy` — mais lento, mesmo resultado.
 */
async function arquivosPorPasta(tenantId: string, ids: string[]): Promise<ArquivosDaPasta[]> {
  const prisma = getPrisma();
  try {
    const linhas = await prisma.$queryRaw<{ folderId: string; arquivos: bigint | number; ultimo: Date | string | null }[]>`
      SELECT a.folderId, COUNT(*) AS arquivos, MAX(a.createdAt) AS ultimo
        FROM drive_files a FORCE INDEX (${Prisma.raw(INDICE_DE_COBERTURA)})
       WHERE a.tenantId = ${tenantId} AND a.deletedAt IS NULL
         AND a.folderId IN (SELECT f.id FROM drive_folders f WHERE f.companyId IN (${Prisma.join(ids)}))
       GROUP BY a.folderId`;
    return linhas.map((l) => ({ folderId: l.folderId, arquivos: Number(l.arquivos), ultimo: l.ultimo === null ? null : new Date(l.ultimo) }));
  } catch (err) {
    if (!String(err instanceof Error ? err.message : err).includes(INDICE_DE_COBERTURA)) throw err;
    console.warn(`[arquivos] sem o índice ${INDICE_DE_COBERTURA}: contando pelo groupBy`);
    const g = await prisma.driveFile.groupBy({
      by: ["folderId"],
      where: { tenantId, deletedAt: null, folder: { companyId: { in: ids } } },
      _count: { _all: true },
      _max: { createdAt: true },
    });
    return g.map((x) => ({ folderId: x.folderId, arquivos: x._count._all, ultimo: x._max.createdAt }));
  }
}

/**
 * Para as empresas dadas: quantos arquivos cada uma tem nas pastas que quem
 * pede vê, e o que o cliente mandou que a equipe ainda não abriu.
 */
async function contarNasPastas(
  ctx: AuthContext,
  empresas: EmpresaDoBanco[],
  agora: Date
): Promise<{ lista: EmpresaNaLista[]; enviadosDa: Map<string, string> }> {
  const prisma = getPrisma();
  const tenantId = ctx.tenantId;
  const ids = empresas.map((e) => e.id);

  // As pastas das empresas, para contar só o que quem pede vê (pasta de setor,
  // lixeira) — a mesma régua do navegador.
  const [pastas, porPasta, envios, vistas] = await Promise.all([
    lerPastas({ tenantId, companyId: { in: ids } }),
    arquivosPorPasta(tenantId, ids),
    prisma.driveFile.findMany({
      where: { tenantId, deletedAt: null, uploadedByPortalUserId: { not: null }, folder: { companyId: { in: ids } } },
      select: { folderId: true, createdAt: true },
    }),
    prisma.driveFolderSeen.findMany({ where: { tenantId }, select: { folderId: true, seenAt: true } }),
  ]);
  const mapa = mapaDePastas(pastas);
  const visivel = new Map<string, string>(); // pasta visível → empresa
  const enviadosDa = new Map<string, string>(); // empresa → pasta de envios
  for (const p of pastas) {
    const c = caminhoDaPasta(p.id, mapa);
    if (!p.companyId || !c || caminhoNaLixeira(c) || !podeVerCaminho(ctx, c)) continue;
    visivel.set(p.id, p.companyId);
    if (p.systemKey === CHAVE_ENVIADOS) enviadosDa.set(p.companyId, p.id);
  }

  const novos = novosPorPasta(
    envios.filter((e) => visivel.has(e.folderId)).map((e) => ({ folderId: e.folderId, criadoEm: e.createdAt })),
    new Map(vistas.map((v) => [v.folderId, v.seenAt])),
    agora
  );
  const porEmpresa = new Map<string, { arquivos: number; ultimo: Date | null; novos: number; ultimoNovo: Date | null }>();
  const daEmpresa = (id: string) => {
    let e = porEmpresa.get(id);
    if (!e) porEmpresa.set(id, (e = { arquivos: 0, ultimo: null, novos: 0, ultimoNovo: null }));
    return e;
  };
  for (const g of porPasta) {
    const companyId = visivel.get(g.folderId);
    if (!companyId) continue;
    const e = daEmpresa(companyId);
    e.arquivos += g.arquivos;
    if (g.ultimo && (!e.ultimo || g.ultimo > e.ultimo)) e.ultimo = g.ultimo;
  }
  for (const [folderId, n] of novos) {
    const e = daEmpresa(visivel.get(folderId)!);
    e.novos += n.novos;
    if (!e.ultimoNovo || n.ultimo > e.ultimoNovo) e.ultimoNovo = n.ultimo;
  }

  const lista: EmpresaNaLista[] = empresas.map((emp) => {
    const e = porEmpresa.get(emp.id);
    return {
      id: emp.id,
      nome: nomeExibicao(emp),
      cnpj: emp.cnpj,
      arquivos: e?.arquivos ?? 0,
      novos: e?.novos ?? 0,
      ultimoNovo: e?.ultimoNovo ?? null,
      ultimoMovimento: e?.ultimo ?? null,
    };
  });
  return { lista, enviadosDa };
}

/** Soma o "Do Connect" de cada empresa da lista (só as que vão para a tela). */
async function comODoConnect(ctx: AuthContext, itens: EmpresaNaLista[], enviadosDa: ReadonlyMap<string, string>): Promise<EmpresaDosArquivos[]> {
  const doConnect = await totaisDoConnect(
    ctx,
    itens.map((e) => e.id)
  );
  return itens.map((e) => ({
    ...e,
    documentos: e.arquivos + (doConnect.get(e.id) ?? 0),
    pastaDeEnviados: enviadosDa.get(e.id) ?? null,
  }));
}

/**
 * A linha "Pastas do escritório" do início (18/12/2026, MEL-1476, A1): quantos
 * arquivos as pastas internas têm e quando chegou o último, contando só as
 * pastas que quem pede vê — a mesma régua das empresas. Antes a linha dizia
 * "12 pastas" enquanto as empresas contavam arquivos.
 */
export async function arquivosDoEscritorio(ctx: AuthContext): Promise<{ arquivos: number; ultimo: Date | null }> {
  const prisma = getPrisma();
  const pastas = await lerPastas({ tenantId: ctx.tenantId, companyId: null });
  const mapa = mapaDePastas(pastas);
  const visiveis = pastas.filter((p) => {
    const c = caminhoDaPasta(p.id, mapa);
    return !!c && !caminhoNaLixeira(c) && podeVerCaminho(ctx, c);
  });
  if (visiveis.length === 0) return { arquivos: 0, ultimo: null };
  const g = await prisma.driveFile.aggregate({
    where: { tenantId: ctx.tenantId, deletedAt: null, folderId: { in: visiveis.map((p) => p.id) } },
    _count: { _all: true },
    _max: { createdAt: true },
  });
  return { arquivos: g._count._all, ultimo: g._max.createdAt ?? null };
}
