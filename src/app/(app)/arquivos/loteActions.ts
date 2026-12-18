"use server";

// As ações em lote dos Arquivos (16/12/2026, FUN-1400, decisão R7 do FUN-1335):
// mover, renomear pelo padrão e mandar para a lixeira vários arquivos de uma
// pasta, com prévia antes e "Desfazer" depois. A régua é a das ações de um
// arquivo só (./actions.ts): a pasta é carregada com o caminho inteiro, e quem
// age tem de poder mexer nela e, ao mover, também na de destino. Cada lote vira
// uma linha na Auditoria, com a lista dos arquivos.
//
// Valem para todos os que mexem na pasta. Renomear pelo padrão usa a leitura das
// regras automáticas, só nos padrões que leem na hora (`PADROES_NO_LOTE`).
//
// Desde 18/12/2026 (MEL-1477, E1) a seleção pode juntar itens das pastas de
// dentro da aberta, que a setinha ▸ mostra na própria lista: cada item é
// conferido no caminho dele (`pastasDoLote`), e o "Desfazer" devolve cada um à
// pasta de onde saiu.

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, type AuthContext } from "@/lib/auth/context";
import { isModuleEnabled } from "@/lib/modules";
import { logAudit } from "@/lib/audit";
import {
  MAXIMO_DE_LEITURAS,
  chaveDoNome,
  contarArquivos,
  lerIds,
  lerLoteFeito,
  lerNomes,
  lerSelecao,
  marcarRepetidos,
  pastaQueLeva,
  quantosNoLote,
  type AcaoDoLote,
  type LinhaDoLote,
  type LoteFeito,
  type NomeNovo,
  type PreviaDoLote,
} from "@/lib/drive/lote";
import {
  MODULO_ARQUIVOS,
  caminhoDaPasta,
  caminhoNaLixeira,
  clienteVeCaminho,
  ehPastaDaCasa,
  moverCriaCiclo,
  podeMexerNoCaminho,
  podeVerCaminho,
  validarNomeDoArquivo,
  type PastaDoDrive,
} from "@/lib/drive/regras";
import { armazenamentoDoDrive, pastaParaAEquipe } from "@/lib/drive/servidor";
import { analisarArquivo } from "@/lib/drive/regrasDaPasta/leitura";
import { DEFINICAO_DO_TIPO, OPCOES_PADRAO, PADROES_NO_LOTE, arquivoEntraNaRegra, type PadraoDeNome } from "@/lib/drive/regrasDaPasta/tipos";

type Erro = { error: string };

const ERRO_DA_SELECAO = "Escolha os arquivos de novo: a seleção não chegou inteira.";
const SO_ARQUIVOS = "Esta ação vale só para arquivos: desmarque as pastas.";

async function contexto(): Promise<AuthContext | Erro> {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return { error: "Sua sessão expirou. Entre de novo." };
  if (!(await isModuleEnabled(ctx.tenantId, MODULO_ARQUIVOS))) return { error: "Os Arquivos estão desligados neste escritório." };
  return ctx;
}

/** As telas que mostram a pasta, as mesmas de ./actions.ts. */
function revalidar(companyId: string | null) {
  revalidatePath("/arquivos", "layout");
  if (companyId) revalidatePath(`/empresas/${companyId}`);
  revalidatePath("/portal/arquivos");
}

async function pastaParaMexer(ctx: AuthContext, id: string) {
  const alvo = await pastaParaAEquipe(ctx, id);
  if (!alvo) return { error: "Pasta não encontrada." } as const;
  if (!podeMexerNoCaminho(ctx, alvo.caminho)) return { error: "Você não pode mexer nesta pasta." } as const;
  return alvo;
}

type Alvo = Exclude<Awaited<ReturnType<typeof pastaParaMexer>>, Erro>;

/**
 * As pastas onde o lote age (E1): a aberta e as de dentro dela, fora da
 * lixeira, que quem age vê e onde pode mexer. O item de outra pasta não entra —
 * conta entre os que "não estão mais aqui".
 */
function pastasDoLote(ctx: AuthContext, alvo: Alvo): Set<string> {
  const dentro = new Set<string>();
  for (const p of alvo.mapa.values()) {
    if (p.deletedAt !== null) continue;
    const c = caminhoDaPasta(p.id, alvo.mapa);
    if (c && c.some((x) => x.id === alvo.pasta.id) && !caminhoNaLixeira(c) && podeVerCaminho(ctx, c) && podeMexerNoCaminho(ctx, c)) dentro.add(p.id);
  }
  return dentro;
}

const paiNoMapa = (alvo: Alvo) => (id: string) => alvo.mapa.get(id)?.parentId ?? null;

/** "Vai junto com a pasta “2026”." — o arquivo ou a pasta de dentro de uma pasta marcada. */
const vaiJunto = (alvo: Alvo, id: string) => `Vai junto com a pasta “${alvo.mapa.get(id)?.name ?? ""}”.`;

/** O destino de um lote: do mesmo lugar (a mesma empresa, ou as internas), à vista e onde quem age pode mexer. */
function destinoNoAlvo(ctx: AuthContext, alvo: Alvo, destinoId: string): Erro | { caminho: PastaDoDrive[] } {
  const caminho = alvo.mapa.has(destinoId) ? caminhoDaPasta(destinoId, alvo.mapa) : null;
  if (!caminho || caminhoNaLixeira(caminho) || !podeVerCaminho(ctx, caminho)) return { error: "Pasta de destino não encontrada." };
  if (!podeMexerNoCaminho(ctx, caminho)) return { error: "Você não pode mexer na pasta de destino." };
  if (destinoId === alvo.pasta.id) return { error: "Os arquivos já estão nessa pasta. Escolha outra." };
  return { caminho };
}

const SELECT = { id: true, name: true, mimeType: true, storageKey: true, folderId: true, createdAt: true } as const;

/** Os arquivos do lote que ainda estão nas pastas do lote, fora da lixeira, na ordem da tela. */
function arquivosDoLote(tenantId: string, pastas: ReadonlySet<string>, ids: string[]) {
  return getPrisma().driveFile.findMany({
    where: { tenantId, folderId: { in: [...pastas] }, id: { in: ids }, deletedAt: null },
    orderBy: [{ name: "asc" }, { id: "asc" }],
    select: SELECT,
  });
}

/** Os nomes, entre os dados, que já estão numa pasta. `fora` são os arquivos que não contam. */
async function nomesOcupados(tenantId: string, folderId: string, nomes: string[], fora: string[] = []): Promise<string[]> {
  if (nomes.length === 0) return [];
  const achados = await getPrisma().driveFile.findMany({
    where: { tenantId, folderId, deletedAt: null, name: { in: nomes }, ...(fora.length ? { id: { notIn: fora } } : {}) },
    select: { name: true },
  });
  return achados.map((a) => a.name);
}

type ArquivoDoLote = Awaited<ReturnType<typeof arquivosDoLote>>[number];

/**
 * O que muda de lugar: fica onde está quem tem o nome repetido no destino, quem
 * já está nele e quem vai junto com uma pasta marcada (E1).
 */
async function linhasDeMover(tenantId: string, alvo: Alvo, destinoId: string, arquivos: ArquivoDoLote[], pastasMarcadas: ReadonlySet<string>): Promise<LinhaDoLote[]> {
  const linhas = arquivos.map((a) => {
    const leva = pastaQueLeva(a.folderId, pastasMarcadas, paiNoMapa(alvo), alvo.pasta.id);
    const motivo = leva ? vaiJunto(alvo, leva) : a.folderId === destinoId ? "Já está na pasta de destino." : null;
    return { arquivoId: a.id, nomeAntes: a.name, nomeDepois: null, motivo };
  });
  return marcarRepetidos(linhas, await nomesOcupados(tenantId, destinoId, arquivos.map((a) => a.name)), "na pasta de destino");
}

/** Lê um arquivo e monta o nome pelo padrão, com a mesma análise da regra da pasta (a pasta do próprio arquivo). */
async function lerNomeNovo(tenantId: string, padrao: PadraoDeNome, a: ArquivoDoLote): Promise<LinhaDoLote> {
  const pastaId = a.folderId;
  const linha = { arquivoId: a.id, nomeAntes: a.name, nomeDepois: null };
  const { tipo, codigo } = padrao;
  if (!arquivoEntraNaRegra(tipo, a.name, a.mimeType)) return { ...linha, motivo: `Este padrão lê só ${DEFINICAO_DO_TIPO[tipo].arquivos}.` };
  const bytes = await armazenamentoDoDrive.lerAnexo(a.storageKey).catch(() => null);
  if (!bytes) return { ...linha, motivo: "Não deu para ler o arquivo." };
  const analise = await analisarArquivo({ id: "lote", tenantId, folderId: pastaId, tipo, padrao: codigo, moverParaPrestador: false, opcoes: OPCOES_PADRAO }, a, bytes);
  if (analise.situacao !== "FEITO" || !analise.nomeDepois) return { ...linha, motivo: analise.motivo ?? "Não deu para montar o nome." };
  // A extensão continua a do arquivo, como no "Renomear" de um só: a prévia mostra o nome que vai ser gravado.
  const v = validarNomeDoArquivo(analise.nomeDepois, a.name);
  if (!v.ok) return { ...linha, motivo: v.erro };
  if (v.nome === a.name) return { ...linha, motivo: "Já está com o nome do padrão." };
  return { ...linha, nomeDepois: v.nome, motivo: null };
}

/** Quantos arquivos são lidos ao mesmo tempo na prévia do "Renomear". */
const LEITURAS_JUNTAS = 3;

async function linhasDeRenomear(tenantId: string, padrao: PadraoDeNome, arquivos: ArquivoDoLote[]): Promise<LinhaDoLote[]> {
  const linhas: LinhaDoLote[] = [];
  for (let i = 0; i < arquivos.length; i += LEITURAS_JUNTAS) {
    linhas.push(...(await Promise.all(arquivos.slice(i, i + LEITURAS_JUNTAS).map((a) => lerNomeNovo(tenantId, padrao, a)))));
  }
  // O nome repetido se confere pasta a pasta (E1: o lote pode juntar arquivos de pastas diferentes).
  const pastaDe = new Map(arquivos.map((a) => [a.id, a.folderId]));
  const saida = new Map<string, LinhaDoLote>();
  for (const pastaId of new Set(arquivos.map((a) => a.folderId))) {
    const daPasta = linhas.filter((l) => pastaDe.get(l.arquivoId) === pastaId);
    const novos = daPasta.flatMap((l) => (l.nomeDepois ? [l.nomeDepois] : []));
    for (const l of marcarRepetidos(daPasta, await nomesOcupados(tenantId, pastaId, novos), "nesta pasta")) saida.set(l.arquivoId, l);
  }
  return linhas.map((l) => saida.get(l.arquivoId) ?? l);
}

/**
 * As pastas que vão junto (18/12/2026, MEL-1476, F1): só as de dentro da pasta
 * aberta, fora do modelo, onde quem age pode mexer, que não vão para dentro de
 * si mesmas e cujo nome não existe no destino. A que saiu daqui (outra pessoa
 * moveu ou excluiu) não aparece: entra na conta das que sumiram.
 *
 * Desde a setinha ▸ (MEL-1477, E1), "de dentro" é qualquer nível abaixo da
 * aberta; a pasta de dentro de outra marcada vai junto com ela.
 */
function linhasDePastas(ctx: AuthContext, alvo: Alvo, destinoId: string, ids: string[], doLote: ReadonlySet<string>): LinhaDoLote[] {
  const marcadas = new Set(ids);
  const noDestino = new Set(
    [...alvo.mapa.values()].filter((p) => p.parentId === destinoId && p.deletedAt === null).map((p) => chaveDoNome(p.name))
  );
  const linhas: LinhaDoLote[] = [];
  for (const id of ids) {
    const p = alvo.mapa.get(id);
    const caminho = p ? caminhoDaPasta(id, alvo.mapa) : null;
    if (!p || !caminho || !p.parentId || !doLote.has(p.parentId) || caminhoNaLixeira(caminho) || !podeVerCaminho(ctx, caminho)) continue;
    const linha = { arquivoId: p.id, nomeAntes: p.name, nomeDepois: null, pasta: true };
    const leva = pastaQueLeva(p.parentId, marcadas, paiNoMapa(alvo), alvo.pasta.id);
    if (leva) linhas.push({ ...linha, motivo: vaiJunto(alvo, leva) });
    else if (ehPastaDaCasa(p)) linhas.push({ ...linha, motivo: "As pastas do modelo e “Enviados pelo cliente” não mudam de lugar." });
    else if (p.parentId === destinoId) linhas.push({ ...linha, motivo: "Já está na pasta de destino." });
    else if (!podeMexerNoCaminho(ctx, caminho)) linhas.push({ ...linha, motivo: "Você não pode mexer nesta pasta." });
    else if (moverCriaCiclo(p.id, destinoId, alvo.mapa)) linhas.push({ ...linha, motivo: "O destino fica dentro desta pasta." });
    else if (noDestino.has(chaveDoNome(p.name))) linhas.push({ ...linha, motivo: `Já existe a pasta “${p.name}” na pasta de destino.` });
    else {
      noDestino.add(chaveDoNome(p.name));
      linhas.push({ ...linha, motivo: null });
    }
  }
  return linhas;
}

// ─── Prévia ──────────────────────────────────────────────────────────────────

/** Mostra o que a ação faria com cada arquivo (e pasta, ao mover), sem mudar nada. */
export async function verPreviaDoLote(pastaId: string, arquivoIds: string[], acao: AcaoDoLote, pastaIds: string[] = []): Promise<({ ok: true } & PreviaDoLote) | Erro> {
  const ctx = await contexto();
  if ("error" in ctx) return ctx;
  const sel = lerSelecao(arquivoIds, pastaIds);
  if (!sel) return { error: ERRO_DA_SELECAO };
  if (sel.pastas.length > 0 && acao?.tipo !== "mover") return { error: SO_ARQUIVOS };
  const ids = sel.arquivos;
  if (acao?.tipo !== "mover" && ids.length === 0) return { error: ERRO_DA_SELECAO };
  const alvo = await pastaParaMexer(ctx, pastaId);
  if ("error" in alvo) return alvo;

  const avisos: string[] = [];
  let linhas: LinhaDoLote[];
  const doLote = pastasDoLote(ctx, alvo);
  const arquivos = ids.length > 0 ? await arquivosDoLote(ctx.tenantId, doLote, ids) : [];
  let pastasQueSumiram = 0;
  if (acao?.tipo === "mover") {
    const destino = destinoNoAlvo(ctx, alvo, acao.destinoId);
    if ("error" in destino) return destino;
    const dePastas = linhasDePastas(ctx, alvo, acao.destinoId, sel.pastas, doLote);
    pastasQueSumiram = sel.pastas.length - dePastas.length;
    linhas = [...dePastas, ...(await linhasDeMover(ctx.tenantId, alvo, acao.destinoId, arquivos, new Set(sel.pastas)))];
    const via = clienteVeCaminho(alvo.caminho);
    const vera = clienteVeCaminho(destino.caminho);
    if (vera && !via) avisos.push("O cliente vê a pasta de destino: os arquivos passam a aparecer no portal.");
    if (via && !vera) avisos.push("O cliente não vê a pasta de destino: os arquivos saem do portal.");
  } else if (acao?.tipo === "renomear") {
    const padrao = PADROES_NO_LOTE.find((p) => p.codigo === acao.padrao);
    if (!padrao) return { error: "Escolha o padrão do nome." };
    if (ids.length > MAXIMO_DE_LEITURAS) return { error: `Para renomear pelo padrão, escolha até ${MAXIMO_DE_LEITURAS} arquivos por vez.` };
    linhas = await linhasDeRenomear(ctx.tenantId, padrao, arquivos);
  } else if (acao?.tipo === "lixeira") {
    linhas = arquivos.map((a) => ({ arquivoId: a.id, nomeAntes: a.name, nomeDepois: null, motivo: null }));
  } else return { error: "Ação desconhecida." };

  const sumiram = ids.length - arquivos.length;
  if (sumiram > 0) avisos.push(sumiram === 1 ? "1 arquivo escolhido não está mais nesta pasta." : `${sumiram} arquivos escolhidos não estão mais nesta pasta.`);
  if (pastasQueSumiram > 0) avisos.push(pastasQueSumiram === 1 ? "1 pasta escolhida não está mais aqui." : `${pastasQueSumiram} pastas escolhidas não estão mais aqui.`);
  return { ok: true, linhas, avisos };
}

// ─── Aplicar ─────────────────────────────────────────────────────────────────

type ResultadoDoLote = { ok: true; feito: LoteFeito } | Erro;

const NADA_A_FAZER = "Nenhum arquivo mudou: eles saíram desta pasta ou mudaram de nome depois da prévia.";

async function registrar(ctx: AuthContext, alvo: Alvo, action: string, metadata: Record<string, string | number | null | Record<string, string>[]>) {
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action,
    entityType: "DriveFolder",
    entityId: alvo.pasta.id,
    metadata: { nome: alvo.pasta.name, companyId: alvo.pasta.companyId, ...metadata },
  });
  revalidar(alvo.pasta.companyId);
}

export async function moverEmLote(pastaId: string, arquivoIds: string[], destinoId: string, pastaIds: string[] = []): Promise<ResultadoDoLote> {
  const ctx = await contexto();
  if ("error" in ctx) return ctx;
  const sel = lerSelecao(arquivoIds, pastaIds);
  if (!sel) return { error: ERRO_DA_SELECAO };
  const ids = sel.arquivos;
  const alvo = await pastaParaMexer(ctx, pastaId);
  if ("error" in alvo) return alvo;
  const destino = destinoNoAlvo(ctx, alvo, destinoId);
  if ("error" in destino) return destino;

  const prisma = getPrisma();
  const doLote = pastasDoLote(ctx, alvo);
  // De onde saiu cada item, quando não da própria pasta aberta (E1): o "Desfazer" devolve cada um ao seu lugar.
  const origens: Record<string, string> = {};
  // As pastas primeiro, uma por vez, com a pasta de antes no filtro: o "Desfazer" só traz de volta o que este lote levou.
  const pastasMovidas: LinhaDoLote[] = [];
  for (const l of linhasDePastas(ctx, alvo, destinoId, sel.pastas, doLote).filter((l) => !l.motivo)) {
    const de = alvo.mapa.get(l.arquivoId)!.parentId!;
    const r = await prisma.driveFolder.updateMany({ where: { id: l.arquivoId, tenantId: ctx.tenantId, parentId: de, deletedAt: null }, data: { parentId: destinoId } });
    if (r.count > 0) {
      pastasMovidas.push(l);
      if (de !== pastaId) origens[l.arquivoId] = de;
    }
  }
  const arquivos = ids.length > 0 ? await arquivosDoLote(ctx.tenantId, doLote, ids) : [];
  const pastaDoArquivo = new Map(arquivos.map((a) => [a.id, a.folderId]));
  const linhas = await linhasDeMover(ctx.tenantId, alvo, destinoId, arquivos, new Set(sel.pastas));
  const vao = linhas.filter((l) => !l.motivo);
  const movidos: LinhaDoLote[] = [];
  // Um por vez, com a pasta de antes no filtro: o "Desfazer" só leva de volta o que este lote moveu.
  for (const l of vao) {
    const de = pastaDoArquivo.get(l.arquivoId)!;
    const r = await prisma.driveFile.updateMany({ where: { id: l.arquivoId, tenantId: ctx.tenantId, folderId: de, deletedAt: null }, data: { folderId: destinoId } });
    if (r.count > 0) {
      movidos.push(l);
      if (de !== pastaId) origens[l.arquivoId] = de;
    }
  }
  if (movidos.length + pastasMovidas.length === 0) return { error: NADA_A_FAZER };
  await registrar(ctx, alvo, "drive.batch_move", {
    total: movidos.length + pastasMovidas.length,
    de: pastaId,
    para: destinoId,
    arquivos: movidos.map((l) => ({ id: l.arquivoId, nome: l.nomeAntes })),
    ...(pastasMovidas.length ? { pastas: pastasMovidas.map((l) => ({ id: l.arquivoId, nome: l.nomeAntes })) } : {}),
  });
  const pastas = pastasMovidas.map((l) => l.arquivoId);
  const comOrigens = Object.keys(origens).length ? { origens } : {};
  return { ok: true, feito: { tipo: "mover", pastaId, destinoId, ids: movidos.map((l) => l.arquivoId), ...(pastas.length ? { pastas } : {}), ...comOrigens } };
}

/** Grava os nomes que a prévia mostrou. Quem mudou de nome ou saiu da pasta depois dela fica como está. */
export async function renomearEmLote(pastaId: string, nomesNovos: NomeNovo[]): Promise<ResultadoDoLote> {
  const ctx = await contexto();
  if ("error" in ctx) return ctx;
  const pedidos = lerNomes(nomesNovos);
  if (!pedidos) return { error: ERRO_DA_SELECAO };
  const alvo = await pastaParaMexer(ctx, pastaId);
  if ("error" in alvo) return alvo;

  const validos: NomeNovo[] = [];
  for (const n of pedidos) {
    const v = validarNomeDoArquivo(n.depois, n.antes);
    if (!v.ok) return { error: v.erro };
    validos.push({ ...n, depois: v.nome });
  }
  // Cada arquivo na pasta dele (E1), dentro das pastas do lote.
  const pastaDe = new Map((await arquivosDoLote(ctx.tenantId, pastasDoLote(ctx, alvo), validos.map((n) => n.id))).map((a) => [a.id, a.folderId]));
  // O nome que alguém ocupou depois da prévia fica de fora, pasta a pasta.
  const ocupados = new Map<string, Set<string>>();
  for (const folderId of new Set(pastaDe.values())) {
    const daPasta = validos.filter((n) => pastaDe.get(n.id) === folderId).map((n) => n.depois);
    ocupados.set(folderId, new Set((await nomesOcupados(ctx.tenantId, folderId, daPasta)).map(chaveDoNome)));
  }
  const nomes: NomeNovo[] = [];
  for (const n of validos) {
    const folderId = pastaDe.get(n.id);
    const naPasta = folderId ? ocupados.get(folderId) : undefined;
    const chave = chaveDoNome(n.depois);
    if (!folderId || !naPasta || naPasta.has(chave)) continue;
    const r = await getPrisma().driveFile.updateMany({
      where: { id: n.id, tenantId: ctx.tenantId, folderId, deletedAt: null, name: n.antes },
      data: { name: n.depois },
    });
    if (r.count === 0) continue;
    naPasta.add(chave);
    nomes.push(n);
  }
  if (nomes.length === 0) return { error: NADA_A_FAZER };
  await registrar(ctx, alvo, "drive.batch_rename", {
    total: nomes.length,
    arquivos: nomes.map((n) => ({ id: n.id, nome: `${n.antes} → ${n.depois}` })),
  });
  return { ok: true, feito: { tipo: "renomear", pastaId, nomes } };
}

export async function excluirEmLote(pastaId: string, arquivoIds: string[]): Promise<ResultadoDoLote> {
  const ctx = await contexto();
  if ("error" in ctx) return ctx;
  const ids = lerIds(arquivoIds);
  if (!ids) return { error: ERRO_DA_SELECAO };
  const alvo = await pastaParaMexer(ctx, pastaId);
  if ("error" in alvo) return alvo;

  const prisma = getPrisma();
  const em = new Date();
  const doLote = [...pastasDoLote(ctx, alvo)];
  await prisma.driveFile.updateMany({
    where: { tenantId: ctx.tenantId, folderId: { in: doLote }, id: { in: ids }, deletedAt: null },
    data: { deletedAt: em, deletedById: ctx.userId },
  });
  const foram = await prisma.driveFile.findMany({
    where: { tenantId: ctx.tenantId, folderId: { in: doLote }, id: { in: ids }, deletedAt: em, deletedById: ctx.userId },
    select: { id: true, name: true },
  });
  if (foram.length === 0) return { error: NADA_A_FAZER };
  await registrar(ctx, alvo, "drive.batch_delete", { total: foram.length, arquivos: foram.map((a) => ({ id: a.id, nome: a.name })) });
  return { ok: true, feito: { tipo: "lixeira", pastaId, em: em.toISOString(), ids: foram.map((a) => a.id) } };
}

// ─── Desfazer ────────────────────────────────────────────────────────────────

/**
 * Volta o lote: só o que continua como ele deixou. O arquivo que alguém moveu,
 * renomeou ou restaurou depois fica como está, e a frase diz quantos.
 */
export async function desfazerLote(loteFeito: LoteFeito): Promise<{ ok: true; aviso: string | null } | Erro> {
  const ctx = await contexto();
  if ("error" in ctx) return ctx;
  const feito = lerLoteFeito(loteFeito);
  if (!feito) return { error: "Não deu para desfazer: o lote não chegou inteiro." };
  const alvo = await pastaParaMexer(ctx, feito.pastaId);
  if ("error" in alvo) return alvo;

  const prisma = getPrisma();
  const tenantId = ctx.tenantId;
  const doLote = pastasDoLote(ctx, alvo);
  let voltaram = 0;
  if (feito.tipo === "mover") {
    // Tirar do destino também é mexer nele.
    const destino = destinoNoAlvo(ctx, alvo, feito.destinoId);
    if ("error" in destino) return destino;
    // Cada item volta para a pasta de onde saiu (E1), se ela ainda é do lote.
    const voltaPara = (id: string) => feito.origens?.[id] ?? feito.pastaId;
    const porOrigem = (ids: readonly string[]) => {
      const grupos = new Map<string, string[]>();
      for (const id of ids) {
        const para = voltaPara(id);
        if (doLote.has(para)) grupos.set(para, [...(grupos.get(para) ?? []), id]);
      }
      return grupos;
    };
    for (const [para, ids] of porOrigem(feito.ids)) {
      const r = await prisma.driveFile.updateMany({ where: { tenantId, id: { in: ids }, folderId: feito.destinoId, deletedAt: null }, data: { folderId: para } });
      voltaram += r.count;
    }
    for (const [para, ids] of porOrigem(feito.pastas ?? [])) {
      const r = await prisma.driveFolder.updateMany({ where: { tenantId, id: { in: ids }, parentId: feito.destinoId, deletedAt: null }, data: { parentId: para } });
      voltaram += r.count;
    }
  } else if (feito.tipo === "renomear") {
    for (const n of feito.nomes) {
      const v = validarNomeDoArquivo(n.antes, n.depois);
      if (!v.ok) continue;
      const r = await prisma.driveFile.updateMany({ where: { tenantId, id: n.id, folderId: { in: [...doLote] }, deletedAt: null, name: n.depois }, data: { name: v.nome } });
      voltaram += r.count;
    }
  } else {
    const r = await prisma.driveFile.updateMany({
      where: { tenantId, id: { in: feito.ids }, folderId: { in: [...doLote] }, deletedAt: new Date(feito.em), deletedById: ctx.userId },
      data: { deletedAt: null, deletedById: null },
    });
    voltaram = r.count;
  }
  if (voltaram === 0) return { error: "Nada a desfazer: os arquivos já mudaram depois do lote." };
  await registrar(ctx, alvo, "drive.batch_undo", {
    total: voltaram,
    desfez: { mover: "mover", renomear: "renomear", lixeira: "mandar para a lixeira" }[feito.tipo],
    arquivos: feito.tipo === "renomear" ? feito.nomes.map((n) => ({ id: n.id, nome: `${n.depois} → ${n.antes}` })) : feito.ids.map((id) => ({ id })),
    ...(feito.tipo === "mover" && feito.pastas?.length ? { pastas: feito.pastas.map((id) => ({ id })) } : {}),
  });
  const ficaram = quantosNoLote(feito) - voltaram;
  return { ok: true, aviso: ficaram > 0 ? `${contarArquivos(ficaram)} ${ficaram === 1 ? "mudou depois do lote e ficou como está" : "mudaram depois do lote e ficaram como estão"}.` : null };
}
