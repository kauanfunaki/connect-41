// Arquivos — a busca em todas as empresas (09/11/2026): o que toca o banco. As
// regras (quem vê, o que cada palavra procura, o tipo) estão em ./busca.ts.
//
// Com texto, a busca parte do nome do arquivo e lê só as pastas do que achou
// (17/12/2026, BUG-1419), como a busca do topo (`arquivosParaABuscaDoTopo`).
// Antes toda busca lia a árvore de pastas do escritório inteiro e listava os
// milhares de arquivos da empresa digitada. Só o filtro por tipo, sem texto ou
// numa pasta do modelo, ainda parte da árvore: aí é ela que estreita.

import { getPrisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import type { AuthContext } from "@/lib/auth/context";
import { isModuleEnabled } from "@/lib/modules";
import { nomeExibicao } from "@/lib/companyName";
import { caminhoDaPasta, equipeAlcancaCaminho, MODULO_ARQUIVOS, PROFUNDIDADE_MAXIMA, type PastaDoDrive } from "./regras";
import { SELECT_PASTA, comSetores, lerPastas, temPrevia } from "./servidor";
import { clausulaDaBusca, desdeDoChegou, empresasDaPalavra, fraseDoIndice, lerFiltroDaBusca, nomeTemAPalavra, opcoesDoTipo, type FiltroDaBusca, type OpcaoDoTipo } from "./busca";
import { ROTULO_DAS_INTERNAS, enderecoDoAchado, type ArquivoAchado } from "./tela";

export type ResultadoDaBuscaGeral = { itens: ArquivoAchado[]; temMais: boolean };

/**
 * Os arquivos que quem pede vê, em todas as empresas e nas pastas do
 * escritório, mais novos primeiro, até `limite`. `temMais` diz se a lista
 * parou no limite.
 */
export async function buscarEmTodasAsEmpresas(
  ctx: AuthContext,
  filtro: Pick<FiltroDaBusca, "palavras" | "tipo" | "limite" | "chegou">,
  agora = new Date()
): Promise<ResultadoDaBuscaGeral> {
  const desde = desdeDoChegou(filtro.chegou, agora);
  if (filtro.palavras.length > 0 && !(filtro.tipo && "pasta" in filtro.tipo)) return buscarPeloNome(ctx, filtro, desde);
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
    desde,
  });
  if (!escopo) return { itens: [], temMais: false };

  const achados = await prisma.driveFile.findMany({
    where: escopo.where,
    // O `id` desempata: dois arquivos do mesmo envio têm a mesma hora, e sem
    // ele o "Mostrar mais" poderia repetir um e pular outro.
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: filtro.limite + 1,
    select: selectDoAchado(tenantId),
  });
  const temMais = achados.length > filtro.limite;
  // A consulta já veio pela régua. Esta conferência pega a pasta criada entre
  // a leitura da árvore e a dos arquivos, que a régua não conhecia.
  const vistos = achados.slice(0, filtro.limite).filter((a) => escopo.caminhos.has(a.folderId));

  return { temMais, itens: await paraATela(tenantId, vistos, escopo.caminhos) };
}

const selectDoAchado = (tenantId: string) =>
  ({
    id: true,
    name: true,
    sizeBytes: true,
    mimeType: true,
    createdAt: true,
    modifiedAt: true,
    folderId: true,
    _count: { select: { guias: { where: { tenantId } }, certidoes: { where: { tenantId } } } },
  }) as const;

type AchadoDoBanco = {
  id: string;
  name: string;
  sizeBytes: number;
  mimeType: string;
  createdAt: Date;
  modifiedAt: Date | null;
  folderId: string;
  _count: { guias: number; certidoes: number };
};

async function paraATela(tenantId: string, vistos: AchadoDoBanco[], caminhos: ReadonlyMap<string, PastaDoDrive[]>): Promise<ArquivoAchado[]> {
  const ids = [...new Set(vistos.map((a) => caminhos.get(a.folderId)!.at(-1)!.companyId).filter((c): c is string => !!c))];
  const empresas = ids.length
    ? await getPrisma().company.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, name: true, displayName: true, cnpj: true } })
    : [];
  const empresaPorId = new Map(empresas.map((e) => [e.id, { id: e.id, nome: nomeExibicao(e), cnpj: e.cnpj }]));
  return vistos.map((a) => {
    const caminho = caminhos.get(a.folderId)!;
    const companyId = caminho.at(-1)!.companyId;
    return {
      id: a.id,
      nome: a.name,
      tamanho: a.sizeBytes,
      previa: temPrevia(a.mimeType, a.name),
      modificadoEm: (a.modifiedAt ?? a.createdAt).toISOString(),
      empresa: companyId ? (empresaPorId.get(companyId) ?? { id: companyId, nome: "Empresa", cnpj: null }) : null,
      pastaId: a.folderId,
      pastaRotulo: caminho.map((p) => p.name).join(" › "),
      vinculo: a._count.guias > 0 ? "guia" : a._count.certidoes > 0 ? "certidao" : null,
    };
  });
}

/** Quantas levas de candidatos a busca pelo nome lê antes de parar: quem só vê um setor descarta muitos. */
const LEVAS_DE_CANDIDATOS = 4;

/**
 * A busca com texto (17/12/2026, BUG-1419). Pelo menos uma palavra tem de estar
 * no **nome do arquivo**; as outras, no nome ou na empresa dona — "contrato
 * padaria" acha o contrato da padaria, e só "padaria" não traz os milhares de
 * arquivos dela: a empresa já vem no grupo "Empresas".
 *
 * A régua das pastas vem depois, sobre as pastas dos candidatos, com as de
 * cima. Os candidatos vêm em levas crescentes até encher o limite.
 */
async function buscarPeloNome(ctx: AuthContext, filtro: Pick<FiltroDaBusca, "palavras" | "tipo" | "limite">, desde: Date | null): Promise<ResultadoDaBuscaGeral> {
  const prisma = getPrisma();
  const tenantId = ctx.tenantId;
  const { palavras, limite } = filtro;
  const vinculo = filtro.tipo && "vinculo" in filtro.tipo ? filtro.tipo.vinculo : null;

  let condicao: Prisma.DriveFileWhereInput[];
  if (palavras.length === 1) condicao = [nomeTemAPalavra(palavras[0])];
  else {
    const donas = await Promise.all(
      palavras.map(async (p) => (await prisma.company.findMany({ where: empresasDaPalavra(tenantId, p), select: { id: true } })).map((e) => e.id))
    );
    const frases = palavras.map(fraseDoIndice);
    condicao = [
      // Uma das palavras no nome: com o índice, uma consulta só para todas (sem o "+", o MATCH é "qualquer uma").
      frases.every((f) => f !== null)
        ? { name: { search: frases.map((f) => (f!.includes(" ") ? `(${f})` : f!.slice(1))).join(" ") } }
        : { OR: palavras.map((p) => ({ name: { contains: p } })) },
      ...palavras.map((p, i) => (donas[i].length > 0 ? { OR: [{ name: { contains: p } }, { folder: { companyId: { in: donas[i] } } }] } : { name: { contains: p } })),
    ];
  }
  const where: Prisma.DriveFileWhereInput = {
    tenantId,
    deletedAt: null,
    ...(desde ? { createdAt: { gte: desde } } : {}),
    AND: condicao,
    ...(vinculo === "guia" ? { guias: { some: { tenantId } } } : {}),
    ...(vinculo === "certidao" ? { certidoes: { some: { tenantId } } } : {}),
  };

  const caminhos = new Map<string, PastaDoDrive[]>();
  const vistos: AchadoDoBanco[] = [];
  const lidas = new Map<string, PastaDoDrive>();
  let pular = 0;
  let acabou = false;
  for (let leva = 0; leva < LEVAS_DE_CANDIDATOS && vistos.length <= limite && !acabou; leva++) {
    const take = (limite + 1) * (leva === 0 ? 2 : 6);
    // A janela dos recentes não olha o período: com o "Chegou", vai direto ao índice.
    const candidatos = await candidatosDaBusca(tenantId, palavras, vinculo === null && palavras.length === 1 && !desde, where, pular, take);
    acabou = candidatos.length < take;
    pular += candidatos.length;
    const novas = [...new Set(candidatos.map((a) => a.folderId))].filter((id) => !lidas.has(id));
    for (const [id, p] of await pastasComAsDeCima(tenantId, novas, lidas)) lidas.set(id, p);
    for (const a of candidatos) {
      const caminho = caminhos.get(a.folderId) ?? caminhoDaPasta(a.folderId, lidas);
      if (!caminho || !equipeAlcancaCaminho(ctx, caminho)) continue;
      caminhos.set(a.folderId, caminho);
      vistos.push(a);
    }
  }
  return { temMais: vistos.length > limite || !acabou, itens: await paraATela(tenantId, vistos.slice(0, limite), caminhos) };
}

/**
 * Uma leva de candidatos, mais novos primeiro. Com uma palavra só, a primeira
 * leva tenta os arquivos mais novos do escritório (`JANELA_DOS_RECENTES`): termo
 * comum ("balancete") enche ali, sem ordenar dezenas de milhares de achados.
 */
async function candidatosDaBusca(tenantId: string, palavras: string[], comJanela: boolean, where: Prisma.DriveFileWhereInput, skip: number, take: number): Promise<AchadoDoBanco[]> {
  const prisma = getPrisma();
  const orderBy = [{ createdAt: "desc" as const }, { id: "desc" as const }];
  if (comJanela) {
    const ids = (await idsNosRecentes(tenantId, palavras, skip + take)).slice(skip);
    if (ids.length === take) return prisma.driveFile.findMany({ where: { tenantId, id: { in: ids } }, orderBy, select: selectDoAchado(tenantId) });
  }
  return prisma.driveFile.findMany({ where, orderBy, skip, take, select: selectDoAchado(tenantId) });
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

/** Os arquivos da janela dos recentes com todas as palavras no nome, mais novos primeiro. */
async function nosRecentes(tenantId: string, palavras: string[], limite: number): Promise<Candidato[]> {
  const todas = Prisma.join(
    palavras.map((p) => Prisma.sql`r.name LIKE ${`%${comoLetra(p)}%`}`),
    " AND "
  );
  return getPrisma().$queryRaw<Candidato[]>`
    SELECT r.id, r.name, r.folderId FROM (
      SELECT id, name, folderId, createdAt FROM drive_files
       WHERE tenantId = ${tenantId} AND deletedAt IS NULL
       ORDER BY createdAt DESC, id DESC LIMIT ${JANELA_DOS_RECENTES}
    ) r
     WHERE ${todas}
     ORDER BY r.createdAt DESC, r.id DESC LIMIT ${limite}`;
}

const idsNosRecentes = async (tenantId: string, palavras: string[], limite: number) => (await nosRecentes(tenantId, palavras, limite)).map((a) => a.id);

/**
 * Os candidatos da busca do topo, mais novos primeiro: a janela dos recentes
 * pelo índice de data; se ela não der `CANDIDATOS_NA_BUSCA_DO_TOPO`, o índice
 * FULLTEXT em todos os arquivos (`nomeTemAPalavra`).
 */
async function candidatosDoTopo(tenantId: string, palavras: string[]): Promise<Candidato[]> {
  const recentes = await nosRecentes(tenantId, palavras, CANDIDATOS_NA_BUSCA_DO_TOPO);
  if (recentes.length >= CANDIDATOS_NA_BUSCA_DO_TOPO) return recentes;
  return getPrisma().driveFile.findMany({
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
export async function pastasComAsDeCima(tenantId: string, ids: string[], jaLidas: ReadonlyMap<string, PastaDoDrive> = new Map()): Promise<Map<string, PastaDoDrive>> {
  const mapa = new Map(jaLidas);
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
