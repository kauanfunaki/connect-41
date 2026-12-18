// Arquivos (Drive) — o que toca o banco e o disco. As regras de quem vê e quem
// mexe estão em ./regras.ts; aqui elas são aplicadas sobre o que o banco
// devolve, e o formato de saída é o de ./tela.ts.
//
// Cada consulta carrega todas as pastas do escopo (uma empresa, ou as internas
// do escritório) e monta o caminho em memória. Uma empresa tem dezenas de
// pastas, não milhares, e o caminho completo é o que decide setor e
// compartilhamento — buscar pai por pai no banco seria uma consulta por nível.

import { randomUUID } from "node:crypto";
import { getPrisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import type { AuthContext } from "@/lib/auth/context";
import { isFullWrite } from "@/lib/auth/papeis";
import { criarArmazenamento, type ArquivoParaGravar } from "@/lib/financeiro/pendencias/armazenamento";
import { getAllSectors } from "@/lib/sectors";
import { nomeExibicao } from "@/lib/companyName";
import { saoPauloParts } from "@/lib/agenda";
import { isModuleEnabled } from "@/lib/modules";
import { rotuloDoLimite, validarArquivoDoDrive } from "./tipoDoArquivo";
import { tamanhoMaximoNoDrive } from "./limiteServidor";
import { dadosDoArquivo, registrarEvento } from "@/lib/webhooks/eventos";
import { podeEditarNotaSigilosa, podeVerNotaSigilosa } from "./notaSigilosa";
import { arquivosComNotaSigilosa, dadosDaNotaSigilosa } from "./notaSigilosaServidor";
import { enfileirarRegraDoArquivo, pastasComRegra, regrasDaPastaNaTela, situacoesDosArquivos } from "./regrasDaPasta/servidor";
import { seloNoArquivo, type OrigemDoEnvio } from "./regrasDaPasta/regras";
import { agendarMiniatura } from "./miniaturaServidor";
import {
  CHAVE_ENVIADOS,
  DIAS_NA_LIXEIRA,
  MODELO_PADRAO,
  MODULO_ARQUIVOS,
  NOME_DE_ENVIADOS,
  caminhoDaPasta,
  caminhoDoCliente,
  caminhoNaLixeira,
  chaveDoModelo,
  clienteVeCaminho,
  ehPastaDaCasa,
  equipeAlcancaCaminho,
  mapaDePastas,
  ordenarPastas,
  podeMexerNoCaminho,
  podeMexerNoDrive,
  podeTirarSetor,
  podeVerCaminho,
  raizesDoCliente,
  type PastaDoDrive,
} from "./regras";
import {
  ARQUIVOS_AO_EXPANDIR,
  ARQUIVOS_POR_PAGINA_DA_EQUIPE,
  ARQUIVOS_POR_PAGINA_DO_PORTAL,
  conteudoDasPastas,
  paginaPedida,
  paginaValida,
  type ArquivoNaTela,
  type ConteudoDaPasta,
  type DestinoNaTela,
  type FilhosNaTela,
  type NavegadorNaTela,
  type Paginacao,
  type PastaNaTela,
  type ResultadoDaBusca,
  maisNovoDasPastas,
  ordenarSubpastas,
  setoresNaTela,
} from "./tela";
import type { ColunaDaPasta, Ordem } from "./ordem";
import { DIAS_SEM_VISTA } from "./listaDeEmpresas";

/**
 * Um arquivo por envio: o Drive manda arquivo a arquivo, com progresso de cada
 * um. O limite é lido a cada arquivo: 100 MB no bucket, 10 MB no disco.
 */
export const armazenamentoDoDrive = criarArmazenamento("drive", {
  validar: (nome, bytes) => validarArquivoDoDrive(nome, bytes, tamanhoMaximoNoDrive()),
  maximoPorEnvio: 1,
});

/** As colunas da pasta que as regras leem. Os setores vêm à parte, por `lerPastas`. */
export const SELECT_PASTA = {
  id: true,
  name: true,
  parentId: true,
  companyId: true,
  systemKey: true,
  sharedWithPortal: true,
  deletedAt: true,
} as const;

type LinhaDaPasta = Omit<PastaDoDrive, "setores">;

/** Junta a cada pasta a lista de setores dela (DriveFolderSector). */
export function comSetores(linhas: readonly LinhaDaPasta[], setores: readonly { folderId: string; sectorCode: string }[]): PastaDoDrive[] {
  const porPasta = new Map<string, string[]>();
  for (const s of setores) {
    const lista = porPasta.get(s.folderId);
    if (lista) lista.push(s.sectorCode);
    else porPasta.set(s.folderId, [s.sectorCode]);
  }
  return linhas.map((p) => ({ ...p, setores: porPasta.get(p.id) ?? [] }));
}

/**
 * As pastas que batem com `where`, cada uma com a lista de setores
 * (11/12/2026, MIG-1120, passo B). Duas consultas, sem lista de ids quando
 * não há `take`: os setores vêm pelo mesmo filtro das pastas, a partir do
 * índice (tenantId, sectorCode) — só as pastas com lista têm linha, e são
 * poucas perto da árvore do escritório inteiro que a busca lê.
 */
export async function lerPastas(
  where: Prisma.DriveFolderWhereInput & { tenantId: string },
  extra: { orderBy?: Prisma.DriveFolderOrderByWithRelationInput; take?: number } = {}
): Promise<PastaDoDrive[]> {
  const prisma = getPrisma();
  const lerSetores = (filtro: Prisma.DriveFolderSectorWhereInput) =>
    prisma.driveFolderSector.findMany({ where: { tenantId: where.tenantId, ...filtro }, select: { folderId: true, sectorCode: true } });
  if (extra.take !== undefined) {
    const linhas = await prisma.driveFolder.findMany({ where, select: SELECT_PASTA, ...extra });
    if (linhas.length === 0) return [];
    return comSetores(linhas, await lerSetores({ folderId: { in: linhas.map((l) => l.id) } }));
  }
  // O escritório inteiro (a busca) não precisa juntar com as pastas: o
  // tenantId do índice já basta.
  const soOEscritorio = Object.keys(where).every((k) => k === "tenantId");
  const [linhas, setores] = await Promise.all([
    prisma.driveFolder.findMany({ where, select: SELECT_PASTA, ...extra }),
    lerSetores(soOEscritorio ? {} : { folder: where }),
  ]);
  return comSetores(linhas, setores);
}

/** Todas as pastas do escopo, lixeira inclusive (o caminho precisa delas para saber o que está dentro de pasta excluída). */
export async function pastasDoEscopo(tenantId: string, companyId: string | null): Promise<PastaDoDrive[]> {
  return lerPastas({ tenantId, companyId });
}

/** Grava a lista de setores de uma pasta no lugar da que estava. */
export async function gravarSetoresDaPasta(
  tx: Pick<Prisma.TransactionClient, "driveFolderSector">,
  tenantId: string,
  folderId: string,
  setores: readonly string[]
) {
  await tx.driveFolderSector.deleteMany({ where: { folderId } });
  if (setores.length > 0) {
    await tx.driveFolderSector.createMany({ data: setores.map((sectorCode) => ({ folderId, tenantId, sectorCode })), skipDuplicates: true });
  }
}

// ─── Modelo e pastas da casa ─────────────────────────────────────────────────

/**
 * O modelo de pastas do escritório, criado com o padrão na primeira vez. O
 * `@@unique([tenantId, name])` com `skipDuplicates` segura duas pessoas abrindo
 * os Arquivos ao mesmo tempo.
 */
export async function modeloDoEscritorio(tenantId: string): Promise<PastaDoModeloDoEscritorio[]> {
  const prisma = getPrisma();
  if ((await prisma.driveTemplateFolder.count({ where: { tenantId } })) === 0) {
    await prisma.driveTemplateFolder.createMany({
      data: MODELO_PADRAO.map((m, i) => ({ tenantId, name: m.name, sharedWithPortal: m.sharedWithPortal, position: i })),
      skipDuplicates: true,
    });
    // Os setores do padrão, pelo nome (o unique do modelo). Quem perdeu a
    // corrida acima chega aqui também; o skipDuplicates segura a repetição.
    const criadas = await prisma.driveTemplateFolder.findMany({ where: { tenantId }, select: { id: true, name: true } });
    const idPorNome = new Map(criadas.map((c) => [c.name, c.id]));
    const setores = MODELO_PADRAO.flatMap((m) => {
      const id = idPorNome.get(m.name);
      return id ? m.setores.map((sectorCode) => ({ templateFolderId: id, sectorCode })) : [];
    });
    if (setores.length > 0) await prisma.driveTemplateFolderSector.createMany({ data: setores, skipDuplicates: true });
  }
  const modelo = await prisma.driveTemplateFolder.findMany({
    where: { tenantId },
    orderBy: [{ position: "asc" }, { name: "asc" }],
    select: { id: true, name: true, sharedWithPortal: true, position: true, active: true, sectors: { select: { sectorCode: true } } },
  });
  return modelo.map(({ sectors, ...m }) => ({ ...m, setores: sectors.map((s) => s.sectorCode) }));
}

export type PastaDoModeloDoEscritorio = {
  id: string;
  name: string;
  sharedWithPortal: boolean;
  position: number;
  active: boolean;
  setores: string[];
};

/** A posição de cada pasta do modelo, pela chave que a pasta da empresa carrega. */
function posicaoDoModelo(modelo: { id: string; position: number }[]): Map<string, number> {
  return new Map(modelo.map((m) => [chaveDoModelo(m.id), m.position]));
}

/**
 * Cria o que falta das pastas da casa de uma empresa: as do modelo ativo e
 * "Enviados pelo cliente". Roda toda vez que alguém abre os Arquivos da empresa
 * — é assim que uma pasta nova no modelo chega a quem já existia. O unique
 * `(tenantId, companyId, systemKey)` com `skipDuplicates` torna a corrida inofensiva.
 */
export async function garantirPastasDaEmpresa(tenantId: string, companyId: string) {
  const prisma = getPrisma();
  const modelo = await modeloDoEscritorio(tenantId);
  const existentes = new Set(
    (
      await prisma.driveFolder.findMany({
        where: { tenantId, companyId, systemKey: { not: null } },
        select: { systemKey: true },
      })
    ).map((p) => p.systemKey)
  );
  const doModelo = modelo.filter((m) => m.active && !existentes.has(chaveDoModelo(m.id)));
  const faltando = [
    ...doModelo.map((m) => ({
      tenantId,
      companyId,
      name: m.name,
      sharedWithPortal: m.sharedWithPortal,
      systemKey: chaveDoModelo(m.id),
    })),
    ...(existentes.has(CHAVE_ENVIADOS)
      ? []
      : [{ tenantId, companyId, name: NOME_DE_ENVIADOS, sharedWithPortal: true, systemKey: CHAVE_ENVIADOS }]),
  ];
  if (faltando.length > 0) {
    await prisma.driveFolder.createMany({ data: faltando, skipDuplicates: true });
    // Os setores de cada pasta do modelo, pela chave (quem perdeu a corrida
    // acha a pasta que o outro criou, e o skipDuplicates segura a repetição).
    const comLista = doModelo.filter((m) => m.setores.length > 0);
    if (comLista.length > 0) {
      const criadas = await prisma.driveFolder.findMany({
        where: { tenantId, companyId, systemKey: { in: comLista.map((m) => chaveDoModelo(m.id)) } },
        select: { id: true, systemKey: true },
      });
      const idPorChave = new Map(criadas.map((c) => [c.systemKey, c.id]));
      const setores = comLista.flatMap((m) => {
        const folderId = idPorChave.get(chaveDoModelo(m.id));
        return folderId ? m.setores.map((sectorCode) => ({ folderId, tenantId, sectorCode })) : [];
      });
      if (setores.length > 0) await prisma.driveFolderSector.createMany({ data: setores, skipDuplicates: true });
    }
  }
  return modelo;
}

/** A empresa, se for do escritório. */
export async function empresaDoDrive(tenantId: string, companyId: string) {
  const empresa = await getPrisma().company.findFirst({
    where: { id: companyId, tenantId },
    select: { id: true, name: true, displayName: true },
  });
  return empresa ? { id: empresa.id, nome: nomeExibicao(empresa) } : null;
}

// ─── Equipe ──────────────────────────────────────────────────────────────────

const SELECT_ARQUIVO = {
  id: true,
  name: true,
  sizeBytes: true,
  mimeType: true,
  createdAt: true,
  modifiedAt: true,
  expiresAt: true,
  folderId: true,
  uploadedByPortalUserId: true,
  uploadedByUser: { select: { name: true } },
  uploadedByPortal: { select: { name: true } },
  thumbnailKey: true,
} as const;

type ArquivoDoBanco = {
  id: string;
  name: string;
  sizeBytes: number;
  mimeType: string;
  createdAt: Date;
  modifiedAt: Date | null;
  expiresAt: Date | null;
  uploadedByPortalUserId: string | null;
  uploadedByUser: { name: string } | null;
  uploadedByPortal: { name: string } | null;
  /** Ausente nas consultas que não pedem a miniatura (o portal). */
  thumbnailKey?: string | null;
};

type AcessosDoArquivo = { vezes: number; ultimo: Date | null };

/**
 * Quantas vezes o cliente abriu cada arquivo e quando foi a última, numa
 * consulta só para a página (MEL-1155, 07/12/2026). O `_count` mais o
 * `accesses: { take: 1 }` por arquivo liam o registro de acessos duas vezes —
 * o `take` aninhado do Prisma 7 traz todas as linhas e corta em memória.
 */
async function acessosDosArquivos(ids: string[]): Promise<Map<string, AcessosDoArquivo>> {
  if (ids.length === 0) return new Map();
  const g = await getPrisma().driveFileAccess.groupBy({
    by: ["fileId"],
    where: { fileId: { in: ids } },
    _count: { _all: true },
    _max: { createdAt: true },
  });
  return new Map(g.map((a) => [a.fileId, { vezes: a._count._all, ultimo: a._max.createdAt }]));
}

const EXTENSOES_COM_PREVIA = new Set(["pdf", "png", "jpg", "jpeg", "gif", "webp"]);

/** Prévia pelo tipo gravado — o mesmo que `tipoNoDrive` decidiu na entrada. */
export function temPrevia(mime: string, nome: string): boolean {
  if (mime === "application/pdf" || mime.startsWith("image/")) return true;
  return EXTENSOES_COM_PREVIA.has(nome.split(".").pop()?.toLowerCase() ?? "");
}

function arquivoNaTela(a: ArquivoDoBanco, acessos: ReadonlyMap<string, AcessosDoArquivo>): ArquivoNaTela {
  const ac = acessos.get(a.id);
  return {
    id: a.id,
    nome: a.name,
    tamanho: a.sizeBytes,
    mime: a.mimeType,
    previa: temPrevia(a.mimeType, a.name),
    modificadoEm: (a.modifiedAt ?? a.createdAt).toISOString(),
    enviadoEm: a.createdAt.toISOString(),
    enviadoPor: a.uploadedByPortal?.name ?? a.uploadedByUser?.name ?? null,
    peloCliente: a.uploadedByPortalUserId !== null,
    acessosDoCliente: ac?.vezes ?? 0,
    ultimoAcessoDoCliente: ac?.ultimo?.toISOString() ?? null,
    venceEm: a.expiresAt ? a.expiresAt.toISOString().slice(0, 10) : null,
    miniatura: !!a.thumbnailKey,
  };
}

/**
 * Uma página dos arquivos de uma pasta (10/11/2026): conta a pasta e busca a
 * página pedida ao mesmo tempo; se ela passou do fim (o último arquivo da
 * última página foi para a lixeira), busca de novo a última que existe.
 */
async function paginaDeArquivos<T>(
  pagina: number,
  porPagina: number,
  contar: () => Promise<number>,
  buscar: (skip: number, take: number) => Promise<T[]>
): Promise<{ arquivos: T[]; paginacao: Paginacao }> {
  const pedida = paginaPedida(pagina);
  const [total, daPedida] = await Promise.all([contar(), buscar((pedida - 1) * porPagina, porPagina)]);
  const valida = paginaValida(pedida, total, porPagina);
  const arquivos = valida === pedida ? daPedida : await buscar((valida - 1) * porPagina, porPagina);
  return { arquivos, paginacao: { pagina: valida, total, porPagina } };
}

/** O primeiro nível não tem arquivos soltos: só pastas. */
const semArquivos = <T>(porPagina: number) => Promise.resolve({ arquivos: [] as T[], paginacao: { pagina: 1, total: 0, porPagina } });

/**
 * O que a tela da equipe mostra numa pasta (ou no primeiro nível, com
 * `pastaId` nulo). `null` quando a empresa não é do escritório, a pasta não
 * existe, está na lixeira ou é de um setor fora do alcance — a página responde
 * 404 nos três casos, sem dizer qual. Os arquivos vêm só os da `pagina`
 * (100 por página, por nome); as subpastas, todas.
 */
export async function navegadorDaEquipe(
  ctx: AuthContext,
  companyId: string | null,
  pastaId: string | null,
  pagina = 1,
  ordem: Ordem<ColunaDaPasta> | null = null
): Promise<NavegadorNaTela | null> {
  const prisma = getPrisma();
  const tenantId = ctx.tenantId;

  let empresa: { id: string; nome: string } | null = null;
  let posicao = new Map<string, number>();
  if (companyId) {
    empresa = await empresaDoDrive(tenantId, companyId);
    if (!empresa) return null;
    posicao = posicaoDoModelo(await garantirPastasDaEmpresa(tenantId, companyId));
  }

  const pastas = await pastasDoEscopo(tenantId, companyId);
  const mapa = mapaDePastas(pastas);
  const visivel = (p: PastaDoDrive) => {
    const c = caminhoDaPasta(p.id, mapa);
    return !!c && !caminhoNaLixeira(c) && podeVerCaminho(ctx, c);
  };

  let caminho: PastaDoDrive[] = [];
  if (pastaId) {
    const c = caminhoDaPasta(pastaId, mapa);
    if (!c || caminhoNaLixeira(c) || !podeVerCaminho(ctx, c)) return null;
    caminho = c;
  }
  const atual = caminho.at(-1) ?? null;

  // Abrir "Enviados pelo cliente" é ver o que o cliente mandou: deixa de ser
  // novidade na lista de empresas dos Arquivos (o "!" da etiqueta).
  if (atual?.systemKey === CHAVE_ENVIADOS) {
    const visto = { seenAt: new Date(), seenByUserId: ctx.userId || null };
    await prisma.driveFolderSeen.upsert({ where: { folderId: atual.id }, create: { folderId: atual.id, tenantId, ...visto }, update: visto });
  }

  const filhas = ordenarPastas(
    pastas.filter((p) => p.parentId === (pastaId ?? null) && p.deletedAt === null && visivel(p)),
    posicao
  );

  const naPasta = pastaId ? { tenantId, folderId: pastaId, deletedAt: null } : null;
  const [daPagina, contagem, todosOsSetores, uso] = await Promise.all([
    naPasta
      ? paginaDeArquivos(
          pagina,
          ARQUIVOS_POR_PAGINA_DA_EQUIPE,
          () => prisma.driveFile.count({ where: naPasta }),
          (skip, take) =>
            prisma.driveFile.findMany({
              where: naPasta,
              orderBy: ordemNoBanco(ordem),
              skip,
              take,
              select: SELECT_ARQUIVO,
            })
        )
      : semArquivos<ArquivoDoBanco>(ARQUIVOS_POR_PAGINA_DA_EQUIPE),
    // Todas as pastas da empresa de uma vez: a conta de cada pasta desce até o fim.
    filhas.length
      ? prisma.driveFile.groupBy({ by: ["folderId"], where: { tenantId, deletedAt: null, folder: { companyId, deletedAt: null } }, _count: { _all: true }, _max: { modifiedAt: true } })
      : Promise.resolve([]),
    // Com os inativos: uma pasta pode ser de um setor que foi desligado.
    getAllSectors(tenantId),
    prisma.driveFile.aggregate({
      where: { tenantId, deletedAt: null, folder: { companyId, deletedAt: null } },
      _count: { _all: true },
      _sum: { sizeBytes: true },
    }),
  ]);

  const rotulos = new Map(todosOsSetores.map((s) => [s.code, s.label]));
  const subpastas = ordenarSubpastas(pastasNaTela(filhas, pastas.filter(visivel), contagem, rotulos), ordem);

  const destinos = destinosDoEscopo(ctx, pastas, mapa);

  // Os atalhos das pastas do primeiro nível (18/12/2026, MEL-1476, D3): com uma
  // pasta aberta, trocar de setor sem voltar. "Enviados pelo cliente" leva o
  // número do que chegou e ninguém abriu (a conta da lista de empresas).
  const raizes = pastaId ? ordenarPastas(pastas.filter((p) => p.parentId === null && p.deletedAt === null && visivel(p)), posicao) : [];
  const enviadosDaRaiz = raizes.find((p) => p.systemKey === CHAVE_ENVIADOS) ?? null;
  const novosNosEnviados = enviadosDaRaiz && enviadosDaRaiz.id !== atual?.id ? await novosDaPasta(tenantId, enviadosDaRaiz.id) : 0;
  const atalhos = raizes.map((p) => ({
    id: p.id,
    nome: p.name,
    daCasa: ehPastaDaCasa(p),
    enviados: p.systemKey === CHAVE_ENVIADOS,
    novos: p.id === enviadosDaRaiz?.id ? novosNosEnviados : 0,
  }));

  const setores = todosOsSetores
    .filter((s) => s.active && podeMexerNoDrive(ctx))
    .map((s) => ({ code: s.code, label: s.label }));
  const setoresQuePodeTirar = todosOsSetores.filter((s) => podeTirarSetor(ctx, s.code)).map((s) => s.code);

  const deCima = atual && !atual.sharedWithPortal ? caminho.find((p) => p.sharedWithPortal) ?? null : null;
  const compartilhadaPor = deCima?.name ?? null;

  // "O cliente abriu N dos M arquivos." no "Quem vê" (04/12/2026, MEL-1065):
  // pelo registro de acessos do portal (`DriveFileAccess`), que já alimenta o
  // "Cliente abriu 2×" de cada arquivo. Só quando o cliente vê a pasta.
  const clienteVe = !!companyId && !!atual && (atual.sharedWithPortal || deCima !== null);
  const idsDaPagina = (daPagina.arquivos as ArquivoDoBanco[]).map((a) => a.id);
  const [abertosPeloCliente, acessos, comNota, regrasDaPasta, situacoes, comRegra] = await Promise.all([
    clienteVe && naPasta && daPagina.paginacao.total > 0
      ? prisma.driveFile.count({ where: { ...naPasta, accesses: { some: {} } } })
      : Promise.resolve(clienteVe ? 0 : null),
    acessosDosArquivos(idsDaPagina),
    // O indicador da nota sigilosa (MIG-1120, passo C): vazio, sem consulta, para quem não é da Controladoria.
    arquivosComNotaSigilosa(ctx, idsDaPagina),
    // As regras automáticas (FUN-1335).
    atual ? regrasDaPastaNaTela(ctx, caminho) : Promise.resolve(null),
    situacoesDosArquivos(tenantId, idsDaPagina),
    pastasComRegra(tenantId, filhas.map((f) => f.id)),
  ]);

  return {
    empresa,
    pasta: atual && {
      id: atual.id,
      nome: atual.name,
      setores: setoresNaTela(atual.setores, rotulos),
      daCasa: ehPastaDaCasa(atual),
      enviados: atual.systemKey === CHAVE_ENVIADOS,
      compartilhada: atual.sharedWithPortal,
      compartilhadaPor,
      compartilhadaPorId: deCima?.id ?? null,
      abertosPeloCliente,
    },
    caminho: caminho.map((p) => ({ id: p.id, nome: p.name })),
    atalhos,
    ordem,
    subpastas: subpastas.map((p) => ({ ...p, comRegra: comRegra.has(p.id) })),
    arquivos: (daPagina.arquivos as ArquivoDoBanco[]).map((a) => {
      const s = situacoes.get(a.id);
      return { ...arquivoNaTela(a, acessos), temNotaSigilosa: comNota.has(a.id), regra: s && seloNoArquivo(s.situacao) ? s : null };
    }),
    paginacao: daPagina.paginacao,
    podeMexer: atual ? podeMexerNoCaminho(ctx, caminho) : podeMexerNoDrive(ctx),
    setores,
    setoresQuePodeTirar,
    podeSetorDaCasa: podeMexerNoDrive(ctx) && isFullWrite(ctx.role),
    listasDoCaminho: caminho
      .filter((p) => p.setores.length > 0)
      .map((p) => ({ id: p.id, nome: p.name, setores: setoresNaTela(p.setores, rotulos) })),
    destinos,
    uso: { arquivos: uso._count._all, bytes: uso._sum.sizeBytes ?? 0 },
    notaSigilosa: podeVerNotaSigilosa(ctx) ? { podeEditar: podeEditarNotaSigilosa(ctx) } : null,
    regras: regrasDaPasta,
    hoje: saoPauloParts(new Date()).dateKey,
    tamanhoMaximo: tamanhoMaximoNoDrive(),
  };
}

type ContagemDasPastas = { folderId: string; _count: { _all: number }; _max: { modifiedAt: Date | null } }[];

/** As pastas `filhas` como a lista mostra, na ordem de sempre: a conta e a data mais nova descem até o fim, só pelas `visiveis`. */
function pastasNaTela(filhas: readonly PastaDoDrive[], visiveis: readonly PastaDoDrive[], contagem: ContagemDasPastas, rotulos: ReadonlyMap<string, string>): PastaNaTela[] {
  const ids = filhas.map((f) => f.id);
  const conteudo = conteudoDasPastas(ids, visiveis, new Map(contagem.map((c) => [c.folderId, c._count._all])));
  const maisNovo = maisNovoDasPastas(ids, visiveis, new Map(contagem.map((c) => [c.folderId, c._max.modifiedAt])));
  return filhas.map((p) => ({
    id: p.id,
    nome: p.name,
    setores: setoresNaTela(p.setores, rotulos),
    daCasa: ehPastaDaCasa(p),
    enviados: p.systemKey === CHAVE_ENVIADOS,
    compartilhada: p.sharedWithPortal,
    conteudo: conteudo.get(p.id)!,
    modificadoEm: maisNovo.get(p.id)?.toISOString() ?? null,
  }));
}

/**
 * O que a setinha ▸ abre embaixo de uma pasta, na própria lista (18/12/2026,
 * MEL-1477, E1): as subpastas que quem pede vê e até `ARQUIVOS_AO_EXPANDIR`
 * arquivos a partir de `desde`, na ordem da lista — as pastas sempre antes,
 * como em cada nível. A régua é a de abrir a pasta (`pastaParaAEquipe`): fora
 * do alcance, na lixeira ou de outro escritório, `null`. Com `desde` (o
 * "Mostrar mais"), só os arquivos.
 *
 * Diferente de abrir a pasta, não marca "Enviados pelo cliente" como visto:
 * espiar não é abrir.
 */
export async function filhosDaPasta(ctx: AuthContext, pastaId: string, ordem: Ordem<ColunaDaPasta> | null, desde = 0): Promise<FilhosNaTela | null> {
  const prisma = getPrisma();
  const tenantId = ctx.tenantId;
  const alvo = await pastaParaAEquipe(ctx, pastaId);
  if (!alvo) return null;
  const { pasta, caminho, pastas, mapa } = alvo;
  const visivel = (p: PastaDoDrive) => equipeAlcancaCaminho(ctx, caminhoDaPasta(p.id, mapa));
  const comPastas = desde === 0;
  const posicao = comPastas ? posicaoDoModelo(await modeloDoEscritorio(tenantId)) : new Map<string, number>();
  const filhas = comPastas ? ordenarPastas(pastas.filter((p) => p.parentId === pasta.id && p.deletedAt === null && visivel(p)), posicao) : [];
  const naPasta = { tenantId, folderId: pasta.id, deletedAt: null };
  const [total, lidos, contagem, todosOsSetores] = await Promise.all([
    prisma.driveFile.count({ where: naPasta }),
    prisma.driveFile.findMany({ where: naPasta, orderBy: ordemNoBanco(ordem), skip: desde, take: ARQUIVOS_AO_EXPANDIR, select: SELECT_ARQUIVO }),
    filhas.length
      ? prisma.driveFile.groupBy({ by: ["folderId"], where: { tenantId, deletedAt: null, folder: { companyId: pasta.companyId, deletedAt: null } }, _count: { _all: true }, _max: { modifiedAt: true } })
      : Promise.resolve([]),
    filhas.length ? getAllSectors(tenantId) : Promise.resolve([]),
  ]);
  const ids = lidos.map((a) => a.id);
  const [acessos, comNota, situacoes, comRegra] = await Promise.all([
    acessosDosArquivos(ids),
    arquivosComNotaSigilosa(ctx, ids),
    situacoesDosArquivos(tenantId, ids),
    pastasComRegra(tenantId, filhas.map((f) => f.id)),
  ]);
  const rotulos = new Map(todosOsSetores.map((s) => [s.code, s.label]));
  const subpastas = ordenarSubpastas(pastasNaTela(filhas, pastas.filter(visivel), contagem, rotulos), ordem);
  return {
    pastaId: pasta.id,
    subpastas: subpastas.map((p) => ({ ...p, comRegra: comRegra.has(p.id) })),
    arquivos: lidos.map((a) => {
      const s = situacoes.get(a.id);
      return { ...arquivoNaTela(a, acessos), temNotaSigilosa: comNota.has(a.id), regra: s && seloNoArquivo(s.situacao) ? s : null };
    }),
    desde,
    total,
    podeMexer: podeMexerNoCaminho(ctx, caminho),
    clienteVe: pasta.companyId !== null && clienteVeCaminho(caminho),
  };
}

/** Os envios do cliente numa pasta depois do último "visto" da equipe, nos últimos 30 dias (como na lista de empresas). */
async function novosDaPasta(tenantId: string, folderId: string): Promise<number> {
  const prisma = getPrisma();
  const visto = await prisma.driveFolderSeen.findUnique({ where: { folderId }, select: { seenAt: true } });
  const janela = new Date(Date.now() - DIAS_SEM_VISTA * 86_400_000);
  const desde = visto && visto.seenAt > janela ? visto.seenAt : janela;
  return prisma.driveFile.count({ where: { tenantId, folderId, deletedAt: null, uploadedByPortalUserId: { not: null }, createdAt: { gt: desde } } });
}

/** A coluna clicada na consulta. O nome e o id desempatam: sem eles, um arquivo pode pular de página. */
function ordemNoBanco(ordem: Ordem<ColunaDaPasta> | null): Prisma.DriveFileOrderByWithRelationInput[] {
  const sentido = ordem?.sentido ?? "asc";
  // "Enviado por" (18/12/2026, MEL-1476, C1): pelo nome de quem da equipe mandou; o que veio do cliente fica junto.
  const pelaColuna = {
    data: { modifiedAt: sentido },
    tipo: { mimeType: sentido },
    tamanho: { sizeBytes: sentido },
    enviadoPor: { uploadedByUser: { name: sentido } },
  } as const;
  if (!ordem || ordem.por === "nome") return [{ name: sentido }, { id: "asc" }];
  return [pelaColuna[ordem.por], { name: "asc" }, { id: "asc" }];
}

/** As pastas do escopo onde quem pede pode pôr arquivo, com o caminho para reconhecer ("Fiscal › 2026"). */
function destinosDoEscopo(ctx: AuthContext, pastas: PastaDoDrive[], mapa: ReadonlyMap<string, PastaDoDrive>): DestinoNaTela[] {
  return pastas
    .filter((p) => p.deletedAt === null)
    .map((p) => caminhoDaPasta(p.id, mapa))
    .filter((c): c is PastaDoDrive[] => !!c && !caminhoNaLixeira(c) && podeMexerNoCaminho(ctx, c))
    .map((c) => ({ id: c.at(-1)!.id, rotulo: c.map((p) => p.name).join(" › "), caminhoIds: c.map((p) => p.id) }))
    .sort((a, b) => a.rotulo.localeCompare(b.rotulo, "pt-BR", { sensitivity: "base", numeric: true }));
}

/**
 * As pastas de uma empresa onde quem pede pode guardar uma cópia — para o
 * "Guardar também em Arquivos" dos módulos. `null` com o módulo desligado ou a
 * empresa fora do escritório: o campo some.
 */
export async function destinosDaEmpresa(ctx: AuthContext, companyId: string): Promise<DestinoNaTela[] | null> {
  if (!(await isModuleEnabled(ctx.tenantId, MODULO_ARQUIVOS))) return null;
  if (!(await empresaDoDrive(ctx.tenantId, companyId))) return null;
  await garantirPastasDaEmpresa(ctx.tenantId, companyId);
  const pastas = await pastasDoEscopo(ctx.tenantId, companyId);
  return destinosDoEscopo(ctx, pastas, mapaDePastas(pastas));
}

/**
 * Guarda cópias numa pasta da empresa: o "Guardar também em Arquivos" dos
 * módulos e o "Guardar numa pasta" do "Do Connect". A pasta tem de ser da
 * mesma empresa do anexo e estar ao alcance de quem guarda; cada arquivo passa
 * pela conferência de tipo do Drive, como um envio comum.
 */
export async function guardarCopias(
  ctx: AuthContext,
  input: { pastaId: string; companyId: string; arquivos: { nome: string; conteudo: Uint8Array }[] }
): Promise<{ guardados: number; erro: string | null }> {
  if (!(await isModuleEnabled(ctx.tenantId, MODULO_ARQUIVOS))) return { guardados: 0, erro: "Os Arquivos estão desligados neste escritório." };
  const alvo = await pastaParaAEquipe(ctx, input.pastaId);
  if (!alvo || alvo.pasta.companyId !== input.companyId) return { guardados: 0, erro: "A pasta escolhida não é desta empresa." };
  if (!podeMexerNoCaminho(ctx, alvo.caminho)) return { guardados: 0, erro: "Você não pode guardar arquivos nessa pasta." };

  let guardados = 0;
  const erros: string[] = [];
  for (const a of input.arquivos) {
    const r = await guardarArquivo({
      tenantId: ctx.tenantId,
      folderId: alvo.pasta.id,
      arquivo: { name: a.nome, bytes: a.conteudo },
      uploadedByUserId: ctx.userId,
    });
    if (r.ok) guardados++;
    else erros.push(r.erro);
  }
  return { guardados, erro: erros.length ? erros.join(" ") : null };
}

/** Busca por nome de arquivo dentro do escopo, respeitando setor e lixeira. */
export async function buscarNoDrive(ctx: AuthContext, companyId: string | null, termo: string): Promise<ResultadoDaBusca[]> {
  const t = termo.trim();
  if (t.length < 2) return [];
  const prisma = getPrisma();
  const [pastas, achados] = await Promise.all([
    pastasDoEscopo(ctx.tenantId, companyId),
    prisma.driveFile.findMany({
      where: { tenantId: ctx.tenantId, deletedAt: null, name: { contains: t }, folder: { companyId } },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: SELECT_ARQUIVO,
    }),
  ]);
  const mapa = mapaDePastas(pastas);
  const vistos = achados.flatMap((a) => {
    const c = caminhoDaPasta(a.folderId, mapa);
    return !c || caminhoNaLixeira(c) || !podeVerCaminho(ctx, c) ? [] : [{ a, c }];
  });
  const acessos = await acessosDosArquivos(vistos.map((v) => v.a.id));
  return vistos.map(({ a, c }) => ({ ...arquivoNaTela(a, acessos), pastaId: a.folderId, pastaRotulo: c.map((p) => p.name).join(" › ") }));
}

/**
 * Uma pasta para a equipe agir, com o caminho já conferido. `null` quando não
 * existe, é de outro escritório, está na lixeira ou é de setor fora do alcance.
 */
export async function pastaParaAEquipe(ctx: AuthContext, pastaId: string) {
  const achada = await getPrisma().driveFolder.findFirst({ where: { id: pastaId, tenantId: ctx.tenantId }, select: { id: true, companyId: true } });
  if (!achada) return null;
  const pastas = await pastasDoEscopo(ctx.tenantId, achada.companyId);
  const mapa = mapaDePastas(pastas);
  const caminho = caminhoDaPasta(achada.id, mapa);
  if (!caminho || !equipeAlcancaCaminho(ctx, caminho)) return null;
  // A pasta com a lista de setores: a mesma do fim do caminho.
  return { pasta: caminho.at(-1)!, caminho, pastas, mapa };
}

/** Um arquivo para a equipe abrir ou mexer. Mesmos `null` de `pastaParaAEquipe`, mais arquivo na lixeira. */
export async function arquivoParaAEquipe(ctx: AuthContext, arquivoId: string) {
  const arquivo = await getPrisma().driveFile.findFirst({
    where: { id: arquivoId, tenantId: ctx.tenantId, deletedAt: null },
    select: { id: true, name: true, mimeType: true, storageKey: true, folderId: true, thumbnailKey: true },
  });
  if (!arquivo) return null;
  const alvo = await pastaParaAEquipe(ctx, arquivo.folderId);
  return alvo ? { arquivo, ...alvo } : null;
}

// ─── Envio ───────────────────────────────────────────────────────────────────

export type ResultadoDoEnvio = { ok: true; arquivoId: string; nome: string } | { ok: false; erro: string };

/** Grava o arquivo e a linha do banco; se o banco falhar, apaga o que foi para o disco. */
export async function guardarArquivo(input: {
  tenantId: string;
  folderId: string;
  arquivo: ArquivoParaGravar;
  uploadedByUserId?: string | null;
  uploadedByPortalUserId?: string | null;
  /** O nome original com senha, que vira nota sigilosa da Controladoria (MIG-1120, passo E). */
  notaSigilosa?: string | null;
  /**
   * Quem mandou (15/12/2026, FUN-1335, R2): só a tela, o portal, a API e o robô
   * da pasta de rede disparam a regra da pasta. Sem origem — o que os módulos
   * guardam sozinhos —, a regra não roda.
   */
  origem?: OrigemDoEnvio;
  /** O envio feito junto: os arquivos de um lote viram um resumo só. */
  loteId?: string | null;
  /** A data de modificação no computador ou na rede de quem mandou (MEL-1418); sem ela, a de agora. */
  modificadoEm?: Date | null;
}): Promise<ResultadoDoEnvio> {
  // O tamanho do `File` é conhecido antes de ler: acima do limite, nem lê.
  const limite = tamanhoMaximoNoDrive();
  if ("size" in input.arquivo && input.arquivo.size > limite) {
    return { ok: false, erro: `${input.arquivo.name}: acima do limite de ${rotuloDoLimite(limite)}.` };
  }
  const gravado = await armazenamentoDoDrive.gravarAnexos(input.tenantId, [input.arquivo]);
  if (!gravado.ok) return { ok: false, erro: gravado.erro };
  const [g] = gravado.anexos;
  try {
    // O id nasce aqui e o `createMany` é um INSERT só (MEL-1155): o `create`
    // com `select` abre transação e relê a linha — na carga da pasta de rede,
    // três idas a mais por arquivo.
    const id = randomUUID();
    await getPrisma().driveFile.createMany({
      data: {
        id,
        tenantId: input.tenantId,
        folderId: input.folderId,
        name: g.fileName,
        storageKey: g.fileUrl,
        mimeType: g.mimeType,
        sizeBytes: g.sizeBytes,
        modifiedAt: input.modificadoEm ?? new Date(),
        uploadedByUserId: input.uploadedByUserId ?? null,
        uploadedByPortalUserId: input.uploadedByPortalUserId ?? null,
        ...(input.notaSigilosa ? dadosDaNotaSigilosa(input.notaSigilosa) : {}),
      },
    });
    // O webhook do escritório (08/12/2026, FUN-1218): logo depois do INSERT, sem
    // transação (o envio fica num INSERT só, MEL-1155); a pasta só é lida se há webhook.
    await registrarEvento(null, input.tenantId, "arquivo.enviado", async () => {
      const pasta = await getPrisma().driveFolder.findFirst({ where: { id: input.folderId, tenantId: input.tenantId }, select: { companyId: true } });
      return dadosDoArquivo({ id, name: g.fileName, folderId: input.folderId, companyId: pasta?.companyId ?? null });
    });
    // A regra da pasta (FUN-1335): só entra na fila; a leitura é de minuto em minuto.
    if (input.origem) {
      await enfileirarRegraDoArquivo({
        tenantId: input.tenantId,
        folderId: input.folderId,
        fileId: id,
        nome: g.fileName,
        mime: g.mimeType,
        origem: input.origem,
        loteId: input.loteId,
      });
    }
    // A miniatura da grade (18/12/2026, MEL-1478): entra numa fila e volta na
    // hora. Se falhar, ou não couber na fila, a grade mostra o ícone — o envio
    // não espera nem cai por ela.
    try {
      agendarMiniatura({ id, tenantId: input.tenantId, storageKey: g.fileUrl, mimeType: g.mimeType, sizeBytes: g.sizeBytes }, armazenamentoDoDrive);
    } catch (err) {
      console.error("[guardarArquivo] miniatura", err);
    }
    return { ok: true, arquivoId: id, nome: g.fileName };
  } catch (err) {
    await armazenamentoDoDrive.apagarAnexosGravados(gravado.anexos);
    throw err;
  }
}

// ─── Cliente (portal) ────────────────────────────────────────────────────────

export type NavegadorDoCliente = {
  empresa: { id: string; nome: string };
  pasta: { id: string; nome: string; enviados: boolean } | null;
  caminho: { id: string; nome: string }[];
  subpastas: { id: string; nome: string; conteudo: ConteudoDaPasta; enviados: boolean }[];
  /** Só os da página aberta; o total da pasta está em `paginacao`. */
  arquivos: { id: string; nome: string; tamanho: number; previa: boolean; enviadoEm: string; seu: boolean }[];
  paginacao: Paginacao;
  enviadosId: string | null;
  /** O limite por arquivo do envio, em bytes (`tamanhoMaximoNoDrive`). */
  tamanhoMaximo: number;
};

/**
 * O que o cliente vê numa empresa: no primeiro nível, as pastas compartilhadas;
 * dentro de uma, o que está nela. `null` quando a pasta não está compartilhada
 * (nem por cima) ou está na lixeira. A empresa já vem conferida contra o
 * alcance do cliente por quem chama. Os arquivos vêm só os da `pagina` (50
 * por página, os mais novos primeiro).
 */
export async function navegadorDoCliente(
  tenantId: string,
  companyId: string,
  pastaId: string | null,
  portalUserId: string,
  pagina = 1
): Promise<NavegadorDoCliente | null> {
  const prisma = getPrisma();
  const empresa = await empresaDoDrive(tenantId, companyId);
  if (!empresa) return null;
  const posicao = posicaoDoModelo(await garantirPastasDaEmpresa(tenantId, companyId));
  const pastas = await pastasDoEscopo(tenantId, companyId);
  const mapa = mapaDePastas(pastas);

  let caminho: PastaDoDrive[] = [];
  if (pastaId) {
    const c = caminhoDaPasta(pastaId, mapa);
    if (!c || !clienteVeCaminho(c)) return null;
    caminho = caminhoDoCliente(c);
  }
  const atual = caminho.at(-1) ?? null;

  const filhas = ordenarPastas(
    atual ? pastas.filter((p) => p.parentId === atual.id && p.deletedAt === null) : raizesDoCliente(pastas),
    posicao
  );

  const naPasta = atual ? { tenantId, folderId: atual.id, deletedAt: null } : null;
  const [daPagina, contagem] = await Promise.all([
    naPasta
      ? paginaDeArquivos(
          pagina,
          ARQUIVOS_POR_PAGINA_DO_PORTAL,
          () => prisma.driveFile.count({ where: naPasta }),
          (skip, take) =>
            prisma.driveFile.findMany({
              where: naPasta,
              orderBy: [{ createdAt: "desc" }, { id: "desc" }],
              skip,
              take,
              select: { id: true, name: true, sizeBytes: true, mimeType: true, createdAt: true, uploadedByPortalUserId: true },
            })
        )
      : semArquivos<{ id: string; name: string; sizeBytes: number; mimeType: string; createdAt: Date; uploadedByPortalUserId: string | null }>(
          ARQUIVOS_POR_PAGINA_DO_PORTAL
        ),
    // Todas as pastas da empresa de uma vez: a conta de cada pasta desce até o fim.
    filhas.length
      ? prisma.driveFile.groupBy({ by: ["folderId"], where: { tenantId, deletedAt: null, folder: { companyId, deletedAt: null } }, _count: { _all: true } })
      : Promise.resolve([]),
  ]);
  const porPasta = new Map(contagem.map((c) => [c.folderId, c._count._all]));
  const conteudo = conteudoDasPastas(filhas.map((f) => f.id), pastas.filter((p) => p.deletedAt === null), porPasta);

  return {
    empresa,
    pasta: atual && { id: atual.id, nome: atual.name, enviados: atual.systemKey === CHAVE_ENVIADOS },
    caminho: caminho.map((p) => ({ id: p.id, nome: p.name })),
    subpastas: filhas.map((p) => ({
      id: p.id,
      nome: p.name,
      conteudo: conteudo.get(p.id)!,
      enviados: p.systemKey === CHAVE_ENVIADOS,
    })),
    paginacao: daPagina.paginacao,
    arquivos: daPagina.arquivos.map((a) => ({
      id: a.id,
      nome: a.name,
      tamanho: a.sizeBytes,
      previa: temPrevia(a.mimeType, a.name),
      enviadoEm: a.createdAt.toISOString(),
      seu: a.uploadedByPortalUserId === portalUserId,
    })),
    enviadosId: pastas.find((p) => p.systemKey === CHAVE_ENVIADOS && p.deletedAt === null)?.id ?? null,
    tamanhoMaximo: tamanhoMaximoNoDrive(),
  };
}

/** Um arquivo que o cliente pode abrir: da empresa no alcance dele e numa pasta compartilhada fora da lixeira. */
export async function arquivoParaOCliente(tenantId: string, companyIds: string[], arquivoId: string) {
  const arquivo = await getPrisma().driveFile.findFirst({
    where: { id: arquivoId, tenantId, deletedAt: null, folder: { companyId: { in: companyIds } } },
    select: { id: true, name: true, mimeType: true, storageKey: true, folderId: true, folder: { select: { companyId: true } } },
  });
  if (!arquivo?.folder.companyId) return null;
  const pastas = await pastasDoEscopo(tenantId, arquivo.folder.companyId);
  const caminho = caminhoDaPasta(arquivo.folderId, mapaDePastas(pastas));
  if (!caminho || !clienteVeCaminho(caminho)) return null;
  return arquivo;
}

/** A pasta "Enviados pelo cliente" da empresa, criada se faltar. */
export async function pastaDeEnviados(tenantId: string, companyId: string): Promise<string> {
  await garantirPastasDaEmpresa(tenantId, companyId);
  const pasta = await getPrisma().driveFolder.findFirstOrThrow({
    where: { tenantId, companyId, systemKey: CHAVE_ENVIADOS },
    select: { id: true },
  });
  return pasta.id;
}

// ─── Lixeira ─────────────────────────────────────────────────────────────────

export type ItemDaLixeira = {
  tipo: "pasta" | "arquivo";
  id: string;
  nome: string;
  /** "Empresa › Fiscal › 2026" ou "Pastas internas › Modelos". */
  onde: string;
  excluidoEm: string;
  /** Some de vez nesta data. */
  someEm: string;
  podeRestaurar: boolean;
  /** Por que não dá para restaurar, quando não dá. */
  motivo: string | null;
};

/** O que está na lixeira e quem pede pode ver, das pastas e arquivos de todas as empresas e das internas. */
export async function lixeiraDaEquipe(ctx: AuthContext): Promise<ItemDaLixeira[]> {
  const prisma = getPrisma();
  const tenantId = ctx.tenantId;
  const [pastasExcluidas, arquivosExcluidos] = await Promise.all([
    lerPastas({ tenantId, deletedAt: { not: null } }, { orderBy: { deletedAt: "desc" }, take: 300 }),
    prisma.driveFile.findMany({
      where: { tenantId, deletedAt: { not: null } },
      select: { id: true, name: true, deletedAt: true, folderId: true, folder: { select: { companyId: true } } },
      orderBy: { deletedAt: "desc" },
      take: 300,
    }),
  ]);

  const escopos = new Set<string | null>([
    ...pastasExcluidas.map((p) => p.companyId),
    ...arquivosExcluidos.map((a) => a.folder.companyId),
  ]);
  const ids = [...escopos].filter((x): x is string => x !== null);
  const [pastasDosEscopos, empresas] = await Promise.all([
    lerPastas({ tenantId, OR: [{ companyId: { in: ids } }, ...(escopos.has(null) ? [{ companyId: null }] : [])] }),
    prisma.company.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, name: true, displayName: true } }),
  ]);
  const mapa = mapaDePastas(pastasDosEscopos);
  const nomeDaEmpresa = new Map(empresas.map((e) => [e.id, nomeExibicao(e)]));
  const dono = (companyId: string | null) => (companyId ? nomeDaEmpresa.get(companyId) ?? "Empresa" : "Pastas internas");
  const someEm = (d: Date) => new Date(d.getTime() + DIAS_NA_LIXEIRA * 86_400_000).toISOString();

  const itens: ItemDaLixeira[] = [];
  for (const p of pastasExcluidas) {
    const c = caminhoDaPasta(p.id, mapa);
    if (!c || !podeVerCaminho(ctx, c)) continue;
    const acimaNaLixeira = c.slice(0, -1).some((x) => x.deletedAt !== null);
    itens.push({
      tipo: "pasta",
      id: p.id,
      nome: p.name,
      onde: [dono(p.companyId), ...c.slice(0, -1).map((x) => x.name)].join(" › "),
      excluidoEm: p.deletedAt!.toISOString(),
      someEm: someEm(p.deletedAt!),
      podeRestaurar: !acimaNaLixeira && podeMexerNoCaminho(ctx, c),
      motivo: acimaNaLixeira ? "Restaure antes a pasta de cima." : null,
    });
  }
  for (const a of arquivosExcluidos) {
    const c = caminhoDaPasta(a.folderId, mapa);
    if (!c || !podeVerCaminho(ctx, c)) continue;
    const pastaNaLixeira = caminhoNaLixeira(c);
    itens.push({
      tipo: "arquivo",
      id: a.id,
      nome: a.name,
      onde: [dono(a.folder.companyId), ...c.map((x) => x.name)].join(" › "),
      excluidoEm: a.deletedAt!.toISOString(),
      someEm: someEm(a.deletedAt!),
      podeRestaurar: !pastaNaLixeira && podeMexerNoCaminho(ctx, c),
      motivo: pastaNaLixeira ? "A pasta dele também está na lixeira: restaure a pasta antes." : null,
    });
  }
  return itens.sort((x, y) => y.excluidoEm.localeCompare(x.excluidoEm));
}

