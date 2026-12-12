// Arquivos — a busca em todas as empresas (09/11/2026): o que toca o banco. As
// regras (quem vê, o que cada palavra procura, o tipo) estão em ./busca.ts.
//
// Três idas ao banco por busca: a árvore de pastas do escritório junto com as
// empresas de cada palavra, os arquivos (já com a régua e o limite) e o nome
// das empresas dos arquivos que voltaram. A busca do topo (Ctrl+K) tem
// caminho próprio, sem a árvore: `arquivosParaABuscaDoTopo`.

import { getPrisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import type { AuthContext } from "@/lib/auth/context";
import { isModuleEnabled } from "@/lib/modules";
import { nomeExibicao } from "@/lib/companyName";
import { caminhoDaPasta, equipeAlcancaCaminho, MODULO_ARQUIVOS, PROFUNDIDADE_MAXIMA, type PastaDoDrive } from "./regras";
import { SELECT_PASTA, comSetores, lerPastas, temPrevia } from "./servidor";
import { clausulaDaBusca, empresasDaPalavra, lerFiltroDaBusca, nomeTemAPalavra, opcoesDoTipo, type FiltroDaBusca, type OpcaoDoTipo } from "./busca";
import { ROTULO_DAS_INTERNAS, enderecoDoAchado, type ArquivoAchado } from "./tela";

export type ResultadoDaBuscaGeral = { itens: ArquivoAchado[]; temMais: boolean };

/**
 * Os arquivos que quem pede vê, em todas as empresas e nas pastas do
 * escritório, mais novos primeiro, até `limite`. `temMais` diz se a lista
 * parou no limite.
 */
export async function buscarEmTodasAsEmpresas(
  ctx: AuthContext,
  filtro: Pick<FiltroDaBusca, "palavras" | "tipo" | "limite">
): Promise<ResultadoDaBuscaGeral> {
  const prisma = getPrisma();
  const tenantId = ctx.tenantId;
  const [pastas, empresasPorPalavra] = await Promise.all([
    // A árvore inteira, lixeira inclusive: o caminho precisa dela para saber o
    // que está dentro de pasta excluída ou de pasta de setor. Os setores vêm
    // numa consulta à parte, pelo tenantId (lerPastas).
    lerPastas({ tenantId }),
    Promise.all(
      filtro.palavras.map(async (palavra) =>
        (await prisma.company.findMany({ where: empresasDaPalavra(tenantId, palavra), select: { id: true } })).map((e) => e.id)
      )
    ),
  ]);

  const escopo = clausulaDaBusca({
    tenantId,
    quem: ctx,
    pastas,
    tipo: filtro.tipo,
    palavras: filtro.palavras.map((palavra, i) => ({ palavra, empresas: empresasPorPalavra[i] })),
  });
  if (!escopo) return { itens: [], temMais: false };

  const achados = await prisma.driveFile.findMany({
    where: escopo.where,
    // O `id` desempata: dois arquivos do mesmo envio têm a mesma hora, e sem
    // ele o "Mostrar mais" poderia repetir um e pular outro.
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: filtro.limite + 1,
    select: {
      id: true,
      name: true,
      sizeBytes: true,
      mimeType: true,
      createdAt: true,
      folderId: true,
      _count: { select: { guias: { where: { tenantId } }, certidoes: { where: { tenantId } } } },
    },
  });
  const temMais = achados.length > filtro.limite;
  // A consulta já veio pela régua. Esta conferência pega a pasta criada entre
  // a leitura da árvore e a dos arquivos, que a régua não conhecia.
  const vistos = achados.slice(0, filtro.limite).filter((a) => escopo.caminhos.has(a.folderId));

  const ids = [...new Set(vistos.map((a) => escopo.caminhos.get(a.folderId)!.at(-1)!.companyId).filter((c): c is string => !!c))];
  const empresas = ids.length
    ? await prisma.company.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, name: true, displayName: true, cnpj: true } })
    : [];
  const empresaPorId = new Map(empresas.map((e) => [e.id, { id: e.id, nome: nomeExibicao(e), cnpj: e.cnpj }]));

  return {
    temMais,
    itens: vistos.map((a) => {
      const caminho = escopo.caminhos.get(a.folderId)!;
      const companyId = caminho.at(-1)!.companyId;
      return {
        id: a.id,
        nome: a.name,
        tamanho: a.sizeBytes,
        previa: temPrevia(a.mimeType, a.name),
        enviadoEm: a.createdAt.toISOString(),
        empresa: companyId ? (empresaPorId.get(companyId) ?? { id: companyId, nome: "Empresa", cnpj: null }) : null,
        pastaId: a.folderId,
        pastaRotulo: caminho.map((p) => p.name).join(" › "),
        vinculo: a._count.guias > 0 ? "guia" : a._count.certidoes > 0 ? "certidao" : null,
      };
    }),
  };
}

/** As opções do filtro "Tipo" deste escritório, para quem pede. */
export async function opcoesDoTipoDoEscritorio(ctx: AuthContext): Promise<OpcaoDoTipo[]> {
  const modelo = await getPrisma().driveTemplateFolder.findMany({
    where: { tenantId: ctx.tenantId },
    orderBy: [{ position: "asc" }, { name: "asc" }],
    select: { id: true, name: true, sectors: { select: { sectorCode: true } } },
  });
  return opcoesDoTipo(ctx, modelo.map((m) => ({ id: m.id, name: m.name, setores: m.sectors.map((s) => s.sectorCode) })));
}

// ─── Busca do topo (Ctrl+K) ──────────────────────────────────────────────────

/** Quantos arquivos a busca do topo mostra; o resto fica no "Ver todos". */
export const ARQUIVOS_NA_BUSCA_DO_TOPO = 5;

export type ArquivoNaBuscaDoTopo = { id: string; name: string; detalhe: string; href: string };

const NADA_NO_TOPO = { itens: [] as ArquivoNaBuscaDoTopo[], mais: false };

/**
 * Quantos arquivos a busca do topo traz do banco antes da régua: os que caem
 * em pasta fora do alcance (setor, lixeira) saem depois, e sobra folga para os
 * 5 da tela.
 */
const CANDIDATOS_NA_BUSCA_DO_TOPO = 40;

/**
 * Os arquivos mais novos do escritório que a busca do topo olha antes do
 * índice. Com termo comum ("balancete", "2025"), o FULLTEXT devolve dezenas de
 * milhares de linhas para ordenar por data, e andar pelos mais novos com o
 * LIKE acha os 40 em poucos milissegundos; com termo raro, a janela não
 * enche, e o índice acha sem ler a tabela.
 */
const JANELA_DOS_RECENTES = 2000;

type Candidato = { id: string; name: string; folderId: string };

/** O `%`, o `_` e a barra do termo valem como letra no LIKE, como no `contains` do Prisma. */
const comoLetra = (t: string) => t.replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * Os candidatos da busca do topo, mais novos primeiro: a janela dos recentes
 * pelo índice de data; se ela não der `CANDIDATOS_NA_BUSCA_DO_TOPO`, o índice
 * FULLTEXT em todos os arquivos (`nomeTemAPalavra`).
 */
async function candidatosDoTopo(tenantId: string, palavras: string[]): Promise<Candidato[]> {
  const prisma = getPrisma();
  const todas = Prisma.join(
    palavras.map((p) => Prisma.sql`r.name LIKE ${`%${comoLetra(p)}%`}`),
    " AND "
  );
  const recentes = await prisma.$queryRaw<Candidato[]>`
    SELECT r.id, r.name, r.folderId FROM (
      SELECT id, name, folderId, createdAt FROM drive_files
       WHERE tenantId = ${tenantId} AND deletedAt IS NULL
       ORDER BY createdAt DESC, id DESC LIMIT ${JANELA_DOS_RECENTES}
    ) r
     WHERE ${todas}
     ORDER BY r.createdAt DESC, r.id DESC LIMIT ${CANDIDATOS_NA_BUSCA_DO_TOPO}`;
  if (recentes.length >= CANDIDATOS_NA_BUSCA_DO_TOPO) return recentes;
  return prisma.driveFile.findMany({
    where: { tenantId, deletedAt: null, AND: palavras.map(nomeTemAPalavra) },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: CANDIDATOS_NA_BUSCA_DO_TOPO,
    select: { id: true, name: true, folderId: true },
  });
}

/**
 * As pastas dadas e todas as de cima delas, subindo pelo `parentId` — no
 * máximo `PROFUNDIDADE_MAXIMA` idas ao banco, quase sempre duas ou três.
 */
async function pastasComAsDeCima(tenantId: string, ids: string[]): Promise<Map<string, PastaDoDrive>> {
  const mapa = new Map<string, PastaDoDrive>();
  let faltam = [...new Set(ids)];
  for (let nivel = 0; faltam.length > 0 && nivel <= PROFUNDIDADE_MAXIMA; nivel++) {
    const [linhas, setores] = await Promise.all([
      getPrisma().driveFolder.findMany({ where: { tenantId, id: { in: faltam } }, select: SELECT_PASTA }),
      getPrisma().driveFolderSector.findMany({ where: { tenantId, folderId: { in: faltam } }, select: { folderId: true, sectorCode: true } }),
    ]);
    const lidas = comSetores(linhas, setores);
    for (const p of lidas) mapa.set(p.id, p);
    faltam = [...new Set(lidas.map((p) => p.parentId).filter((id): id is string => !!id && !mapa.has(id)))];
  }
  return mapa;
}

/**
 * Os arquivos da busca do topo (09/11/2026): pelo nome, com a régua dos
 * Arquivos. Abrem na pasta onde estão — o arquivo em si se baixa de lá. Com o
 * módulo desligado, nada: as telas dele respondem 404 (src/app/(app)/arquivos/acesso.ts).
 *
 * Desde 07/12/2026 (MEL-1155), sem a árvore inteira do escritório a cada
 * tecla: o nome vai pelos recentes ou pelo índice FULLTEXT (`candidatosDoTopo`), e só as pastas
 * dos arquivos achados (com as de cima, para o caminho) vêm do banco. A régua
 * é a mesma da busca dos Arquivos (`equipeAlcancaCaminho`), aplicada depois.
 */
export async function arquivosParaABuscaDoTopo(ctx: AuthContext, q: string): Promise<{ itens: ArquivoNaBuscaDoTopo[]; mais: boolean }> {
  if (!ctx.tenantId || !ctx.userId) return NADA_NO_TOPO;
  const { palavras } = lerFiltroDaBusca({ q });
  if (palavras.length === 0) return NADA_NO_TOPO;
  if (!(await isModuleEnabled(ctx.tenantId, MODULO_ARQUIVOS))) return NADA_NO_TOPO;
  const prisma = getPrisma();
  const tenantId = ctx.tenantId;
  const achados = await candidatosDoTopo(tenantId, palavras);
  if (achados.length === 0) return NADA_NO_TOPO;

  const mapa = await pastasComAsDeCima(tenantId, achados.map((a) => a.folderId));
  const vistos = achados.flatMap((a) => {
    const caminho = caminhoDaPasta(a.folderId, mapa);
    return caminho && equipeAlcancaCaminho(ctx, caminho) ? [{ a, companyId: caminho.at(-1)!.companyId }] : [];
  });
  const naTela = vistos.slice(0, ARQUIVOS_NA_BUSCA_DO_TOPO);
  const ids = [...new Set(naTela.map((v) => v.companyId).filter((c): c is string => !!c))];
  const empresas = ids.length
    ? await prisma.company.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, name: true, displayName: true, cnpj: true } })
    : [];
  const nomeDa = new Map(empresas.map((e) => [e.id, nomeExibicao(e)]));
  return {
    mais: vistos.length > ARQUIVOS_NA_BUSCA_DO_TOPO || achados.length === CANDIDATOS_NA_BUSCA_DO_TOPO,
    itens: naTela.map(({ a, companyId }) => ({
      id: a.id,
      name: a.name,
      detalhe: companyId ? (nomeDa.get(companyId) ?? "Empresa") : ROTULO_DAS_INTERNAS,
      href: enderecoDoAchado({ empresa: companyId ? { id: companyId, nome: "", cnpj: null } : null, pastaId: a.folderId }),
    })),
  };
}
