// As regras da pasta dos Arquivos no servidor (15/12/2026, FUN-1335, lote 1):
// enfileirar no envio, a fila de minuto em minuto, o que a tela mostra e o
// "Tentar de novo". As regras sem banco estão em ./regras.ts, o catálogo dos
// tipos em ./tipos.ts e a leitura de cada documento em ./leitura.ts.
//
// O arquivo nunca é apagado aqui: a regra renomeia, move ou cria outro ao lado,
// ou marca o arquivo ("Precisa de revisão", "Duplicado") e deixa onde chegou.

import { randomUUID } from "node:crypto";
import { getPrisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { MAX_NOME_DO_ARQUIVO, type PastaDoDrive } from "@/lib/drive/regras";
import type { RegrasNaTela } from "@/lib/drive/tela";
import type { AuthContext } from "@/lib/auth/context";
import { analisarArquivo, type Analise, type DestinoDaRegra } from "./leitura";
import {
  EXECUCOES_POR_PASSADA,
  MAXIMO_DE_TENTATIVAS,
  RESERVA_EM_MINUTOS,
  TEMPO_DA_PASSADA_MS,
  escopoDaRegra,
  esperaDaTentativa,
  podeConfigurarRegra,
  podeTentarDeNovo,
  regraDoCaminho,
  resumoDoLote,
  type OrigemDaExecucao,
  type OrigemDoEnvio,
  type SituacaoDaExecucao,
} from "./regras";
import { DEFINICAO_DO_TIPO, FORMATOS, OPCOES_PADRAO, arquivoEntraNaRegra, lerOpcoes, type OpcoesDaRegra, type TipoDeRegra } from "./tipos";

// ─── Enfileirar no envio (R2) ────────────────────────────────────────────────

/** O caminho de uma pasta, da raiz até ela, subindo pelo `parentId`. */
async function idsDoCaminho(tenantId: string, folderId: string): Promise<{ ids: string[]; companyId: string | null } | null> {
  const prisma = getPrisma();
  const ids: string[] = [];
  let atual: string | null = folderId;
  let companyId: string | null = null;
  for (let i = 0; atual && i < 20; i++) {
    const pasta: { id: string; parentId: string | null; companyId: string | null; deletedAt: Date | null } | null = await prisma.driveFolder.findFirst({
      where: { id: atual, tenantId },
      select: { id: true, parentId: true, companyId: true, deletedAt: true },
    });
    if (!pasta || pasta.deletedAt) return null;
    ids.unshift(pasta.id);
    companyId = pasta.companyId;
    atual = pasta.parentId;
  }
  return { ids, companyId };
}

/**
 * Põe o arquivo na fila da regra da pasta, quando há regra ligada que vale para
 * ela. Chamado por `guardarArquivo` só nas origens que disparam (R2). Nunca
 * derruba o envio: falhou, fica no log e o arquivo segue sem regra.
 */
export async function enfileirarRegraDoArquivo(input: {
  tenantId: string;
  folderId: string;
  fileId: string;
  nome: string;
  mime: string;
  origem: OrigemDoEnvio;
  loteId?: string | null;
}): Promise<void> {
  try {
    const prisma = getPrisma();
    // A tabela de regras é pequena: uma leitura por envio, e o caminho só é lido quando há regra.
    const regras = await prisma.driveFolderRule.findMany({
      where: { tenantId: input.tenantId, ativa: true },
      select: { id: true, folderId: true, incluirSubpastas: true, tipo: true },
    });
    if (regras.length === 0) return;
    const caminho = await idsDoCaminho(input.tenantId, input.folderId);
    if (!caminho) return;
    const regra = regraDoCaminho(regras, caminho.ids);
    if (!regra || !arquivoEntraNaRegra(regra.tipo, input.nome, input.mime)) return;
    await prisma.driveRuleRun.createMany({
      data: {
        id: randomUUID(),
        tenantId: input.tenantId,
        ruleId: regra.id,
        fileId: input.fileId,
        loteId: input.loteId ?? randomUUID(),
        origem: input.origem,
        escopo: escopoDaRegra(caminho.companyId),
        nomeAntes: input.nome,
        pastaAntesId: input.folderId,
      },
      skipDuplicates: true,
    });
  } catch (err) {
    console.error("[drive/regras] não deu para pôr o arquivo na fila da regra", err instanceof Error ? err.name : "erro");
  }
}

// ─── Os ajustes da regra ─────────────────────────────────────────────────────

/** A coluna `opcoes` ainda não está no banco: o código chegou antes da migration 20261217150000. */
export function faltaAColuna(err: unknown): boolean {
  return typeof err === "object" && err !== null && "code" in err && err.code === "P2022";
}

/**
 * Os ajustes gravados de cada regra. Lidos à parte do resto: sem a migration
 * aplicada, as regras de nota que já existem seguem com o padrão, sem cair.
 */
export async function opcoesDasRegras(tenantId: string, ids: readonly string[]): Promise<Map<string, OpcoesDaRegra>> {
  if (ids.length === 0) return new Map();
  try {
    const linhas = await getPrisma().driveFolderRule.findMany({ where: { tenantId, id: { in: [...ids] } }, select: { id: true, opcoes: true } });
    return new Map(linhas.map((l) => [l.id, lerOpcoes(l.opcoes)]));
  } catch (err) {
    if (!faltaAColuna(err)) throw err;
    return new Map();
  }
}

// ─── Onde o arquivo vai ──────────────────────────────────────────────────────

/** A subpasta com esse nome: a que existe, ou uma nova. `null` quando a de cima foi para a lixeira. */
async function subpasta(tenantId: string, dentroDe: string, nome: string): Promise<string | null> {
  const prisma = getPrisma();
  const dona = await prisma.driveFolder.findFirst({ where: { id: dentroDe, tenantId, deletedAt: null }, select: { companyId: true, name: true } });
  if (!dona) return null;
  const existente = await prisma.driveFolder.findFirst({
    where: { tenantId, companyId: dona.companyId, parentId: dentroDe, name: nome, deletedAt: null },
    select: { id: true },
  });
  if (existente) return existente.id;
  const nova = await prisma.driveFolder.create({ data: { tenantId, companyId: dona.companyId, parentId: dentroDe, name: nome }, select: { id: true } });
  return nova.id;
}

/** A pasta de destino, criada se faltar. O que já chegou dentro da subpasta de destino fica nela. */
async function pastaDeDestino(tenantId: string, regraFolderId: string, chegouEm: string, destino: DestinoDaRegra): Promise<string | null> {
  if (destino.apartirDe === "chegada" && destino.pastas.length === 1) {
    const atual = await getPrisma().driveFolder.findFirst({ where: { id: chegouEm, tenantId, deletedAt: null }, select: { name: true } });
    if (atual?.name === destino.pastas[0]) return chegouEm;
  }
  let pasta: string | null = destino.apartirDe === "regra" ? regraFolderId : chegouEm;
  for (const nome of destino.pastas) {
    if (!pasta) return null;
    pasta = await subpasta(tenantId, pasta, nome);
  }
  return pasta;
}

type Gerado = { situacao: "FEITO" | "IGNORADO" | "REVISAO"; motivo: string | null; nome: string | null; arquivoId: string | null };

/**
 * Cria o arquivo da regra ao lado do original. Vai sem `origem`: o que a regra
 * cria não dispara regra. Se a passada caiu depois de criar e antes de anotar, o
 * arquivo criado é reconhecido, e não sai outro igual.
 */
async function criarAoLado(tenantId: string, pastaId: string, nome: string, gerado: NonNullable<Analise["gerado"]>, desde: Date): Promise<Gerado> {
  const prisma = getPrisma();
  const comEsseNome = (n: string) =>
    prisma.driveFile.findFirst({
      where: { tenantId, folderId: pastaId, name: n, deletedAt: null },
      select: { id: true, createdAt: true, sizeBytes: true, uploadedByUserId: true, uploadedByPortalUserId: true },
    });
  const ponto = nome.lastIndexOf(".");
  let livre = nome;
  for (let i = 2; ; i++) {
    const ocupado = await comEsseNome(livre);
    if (!ocupado) break;
    const daRegra = ocupado.createdAt >= desde && ocupado.uploadedByUserId === null && ocupado.uploadedByPortalUserId === null;
    if (daRegra && ocupado.sizeBytes === gerado.bytes.length) return { situacao: "FEITO", motivo: null, nome: livre, arquivoId: ocupado.id };
    if (gerado.seExistir === "pular") return { situacao: "IGNORADO", motivo: `Já havia “${livre}” nesta pasta: nada foi criado.`, nome: livre, arquivoId: null };
    if (i > 99) return { situacao: "REVISAO", motivo: `Já existem muitos arquivos “${nome}” nesta pasta.`, nome: null, arquivoId: null };
    const fim = ` (${i})${nome.slice(ponto)}`;
    livre = `${nome.slice(0, Math.min(ponto, MAX_NOME_DO_ARQUIVO - fim.length))}${fim}`;
  }
  const { guardarArquivo } = await import("@/lib/drive/servidor");
  const r = await guardarArquivo({ tenantId, folderId: pastaId, arquivo: { name: livre, bytes: gerado.bytes } });
  return r.ok ? { situacao: "FEITO", motivo: null, nome: r.nome, arquivoId: r.arquivoId } : { situacao: "REVISAO", motivo: r.erro, nome: null, arquivoId: null };
}

// ─── A fila ──────────────────────────────────────────────────────────────────

type Conclusao = {
  situacao: SituacaoDaExecucao;
  motivo: string | null;
  sha256?: string | null;
  chaveDaNota?: string | null;
  nomeDepois?: string | null;
  pastaDepoisId?: string | null;
  dados?: Record<string, unknown> | null;
};

async function concluir(id: string, c: Conclusao) {
  await getPrisma().driveRuleRun.update({
    where: { id },
    data: {
      situacao: c.situacao,
      motivo: c.motivo?.slice(0, 255) ?? null,
      ...(c.sha256 !== undefined ? { sha256: c.sha256 } : {}),
      ...(c.chaveDaNota !== undefined ? { chaveDaNota: c.chaveDaNota } : {}),
      ...(c.nomeDepois !== undefined ? { nomeDepois: c.nomeDepois } : {}),
      ...(c.pastaDepoisId !== undefined ? { pastaDepoisId: c.pastaDepoisId } : {}),
      ...(c.dados !== undefined ? { dados: (c.dados ?? undefined) as Prisma.InputJsonValue | undefined } : {}),
      concluidaEm: c.situacao === "PENDENTE" ? null : new Date(),
    },
  });
}

/** Roda uma execução já reservada. Falha técnica volta para a fila, até `MAXIMO_DE_TENTATIVAS`. */
async function rodarExecucao(execucao: { id: string; tenantId: string; ruleId: string; fileId: string; escopo: string; tentativas: number; createdAt: Date }) {
  const prisma = getPrisma();
  try {
    const [regra, arquivo] = await Promise.all([
      prisma.driveFolderRule.findFirst({
        where: { id: execucao.ruleId, tenantId: execucao.tenantId },
        select: { id: true, tenantId: true, folderId: true, tipo: true, padrao: true, moverParaPrestador: true, ativa: true },
      }),
      prisma.driveFile.findFirst({
        where: { id: execucao.fileId, tenantId: execucao.tenantId },
        select: { id: true, name: true, mimeType: true, storageKey: true, folderId: true, createdAt: true, deletedAt: true },
      }),
    ]);
    if (!regra || !regra.ativa) return concluir(execucao.id, { situacao: "IGNORADO", motivo: "A regra foi desligada antes da leitura." });
    if (!arquivo || arquivo.deletedAt) return concluir(execucao.id, { situacao: "IGNORADO", motivo: "O arquivo foi para a lixeira antes da leitura." });

    const { armazenamentoDoDrive } = await import("@/lib/drive/servidor");
    const bytes = await armazenamentoDoDrive.lerAnexo(arquivo.storageKey);
    if (!bytes) throw new Error("arquivo sem conteúdo no armazenamento");

    const opcoes = (await opcoesDasRegras(regra.tenantId, [regra.id])).get(regra.id) ?? OPCOES_PADRAO;
    const analise = await analisarArquivo({ ...regra, opcoes }, arquivo, bytes, { execucaoId: execucao.id, escopo: execucao.escopo, criadaEm: execucao.createdAt });
    const base = { sha256: analise.sha256, chaveDaNota: analise.chaveDaNota, dados: analise.dados };
    if (analise.situacao !== "FEITO" || !analise.nomeDepois) {
      return concluir(execucao.id, { ...base, situacao: analise.situacao, motivo: analise.motivo, nomeDepois: analise.nomeDepois });
    }

    if (analise.gerado) {
      const g = await criarAoLado(regra.tenantId, arquivo.folderId, analise.nomeDepois, analise.gerado, execucao.createdAt);
      return concluir(execucao.id, {
        ...base,
        dados: { ...analise.dados, geradoId: g.arquivoId },
        situacao: g.situacao,
        motivo: g.motivo ?? analise.motivo,
        nomeDepois: g.nome ?? analise.nomeDepois,
        pastaDepoisId: arquivo.folderId,
      });
    }

    const destino = analise.destino ? await pastaDeDestino(regra.tenantId, regra.folderId, arquivo.folderId, analise.destino) : arquivo.folderId;
    if (!destino) return concluir(execucao.id, { ...base, situacao: "REVISAO", motivo: "A pasta da regra foi para a lixeira." });
    const mesmoNome = await prisma.driveFile.findFirst({
      where: { tenantId: regra.tenantId, folderId: destino, name: analise.nomeDepois, deletedAt: null, id: { not: arquivo.id } },
      select: { id: true },
    });
    if (mesmoNome) {
      return concluir(execucao.id, { ...base, situacao: "REVISAO", motivo: `Já existe “${analise.nomeDepois}” na pasta de destino.`, nomeDepois: analise.nomeDepois });
    }
    // Só renomeia e move se o arquivo ainda está como chegou (ninguém mexeu nele enquanto estava na fila).
    const mudou = await prisma.driveFile.updateMany({
      where: { id: arquivo.id, tenantId: regra.tenantId, deletedAt: null, name: arquivo.name, folderId: arquivo.folderId },
      data: { name: analise.nomeDepois, folderId: destino },
    });
    if (mudou.count === 0) {
      return concluir(execucao.id, { ...base, situacao: "REVISAO", motivo: "Alguém renomeou ou moveu o arquivo antes da leitura; a regra não mexeu." });
    }
    return concluir(execucao.id, { ...base, situacao: "FEITO", motivo: analise.motivo, nomeDepois: analise.nomeDepois, pastaDepoisId: destino });
  } catch (err) {
    console.error("[drive/regras] execução", execucao.id, err instanceof Error ? err.message : "erro");
    const tentativas = execucao.tentativas + 1;
    if (tentativas >= MAXIMO_DE_TENTATIVAS) {
      return getPrisma().driveRuleRun.update({
        where: { id: execucao.id },
        data: { situacao: "REVISAO", motivo: "Falha técnica na leitura, três vezes. Tente de novo mais tarde.", tentativas, concluidaEm: new Date() },
      });
    }
    return getPrisma().driveRuleRun.update({
      where: { id: execucao.id },
      data: { situacao: "PENDENTE", tentativas, proximaEm: new Date(Date.now() + esperaDaTentativa(tentativas)) },
    });
  }
}

/**
 * A passada da fila (de minuto em minuto, como os webhooks): devolve à fila o
 * que ficou "Lendo" de uma passada que caiu, reserva até `EXECUCOES_POR_PASSADA`
 * e roda uma por vez; com a fila cheia, pega mais até `TEMPO_DA_PASSADA_MS` — um
 * mês de XMLs são milhares de arquivos de uma vez. A reserva é por linha
 * (`updateMany` com a situação de antes): duas passadas juntas nunca rodam a
 * mesma execução.
 */
export async function rodarRegrasDosArquivos(agora = new Date()): Promise<{ rodadas: number }> {
  const prisma = getPrisma();
  const comecou = Date.now();
  await prisma.driveRuleRun.updateMany({
    where: { situacao: "PROCESSANDO", updatedAt: { lt: new Date(agora.getTime() - RESERVA_EM_MINUTOS * 60_000) } },
    data: { situacao: "PENDENTE" },
  });
  let rodadas = 0;
  for (;;) {
    const candidatas = await prisma.driveRuleRun.findMany({
      where: { situacao: "PENDENTE", proximaEm: { lte: agora } },
      orderBy: [{ proximaEm: "asc" }, { createdAt: "asc" }, { id: "asc" }],
      take: EXECUCOES_POR_PASSADA,
      select: { id: true, tenantId: true, ruleId: true, fileId: true, escopo: true, tentativas: true, createdAt: true },
    });
    for (const c of candidatas) {
      const reservada = await prisma.driveRuleRun.updateMany({ where: { id: c.id, situacao: "PENDENTE" }, data: { situacao: "PROCESSANDO" } });
      if (reservada.count === 0) continue;
      await rodarExecucao(c);
      rodadas++;
      if (Date.now() - comecou > TEMPO_DA_PASSADA_MS) return { rodadas };
    }
    if (candidatas.length < EXECUCOES_POR_PASSADA) return { rodadas };
  }
}

// ─── Tela ────────────────────────────────────────────────────────────────────

/** A situação da última execução de cada arquivo, para o selo na lista. */
export async function situacoesDosArquivos(tenantId: string, ids: readonly string[]): Promise<Map<string, { situacao: string; motivo: string | null; execucaoId: string }>> {
  if (ids.length === 0) return new Map();
  const linhas = await getPrisma().driveRuleRun.findMany({
    where: { tenantId, fileId: { in: [...ids] } },
    orderBy: { updatedAt: "asc" },
    select: { id: true, fileId: true, situacao: true, motivo: true },
  });
  return new Map(linhas.map((l) => [l.fileId, { situacao: l.situacao, motivo: l.motivo, execucaoId: l.id }]));
}

/** As pastas, entre as dadas, que têm regra ligada — o selo "Com regra". */
export async function pastasComRegra(tenantId: string, ids: readonly string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const linhas = await getPrisma().driveFolderRule.findMany({ where: { tenantId, folderId: { in: [...ids] }, ativa: true }, select: { folderId: true } });
  return new Set(linhas.map((l) => l.folderId));
}

/** A regra que vale para a pasta aberta: a dela, ou a de uma pasta de cima que vale para as subpastas. */
export async function regraQueValeNoCaminho(tenantId: string, caminho: readonly PastaDoDrive[]) {
  if (caminho.length === 0) return null;
  const regras = await getPrisma().driveFolderRule.findMany({
    where: { tenantId, folderId: { in: caminho.map((p) => p.id) } },
    select: { id: true, folderId: true, incluirSubpastas: true, ativa: true },
  });
  const ativas = regras.filter((r) => r.ativa);
  const vale = regraDoCaminho(ativas, caminho.map((p) => p.id));
  const propria = regras.find((r) => r.folderId === caminho[caminho.length - 1].id) ?? null;
  return { vale, propria };
}

/** O que a pasta aberta mostra das regras: `null` fora de uma pasta. */
export async function regrasDaPastaNaTela(
  ctx: { tenantId: string; role: AuthContext["role"]; sectors: string[]; subscriptionReadOnly: boolean },
  caminho: readonly PastaDoDrive[]
): Promise<RegrasNaTela | null> {
  if (caminho.length === 0) return null;
  const achadas = await regraQueValeNoCaminho(ctx.tenantId, caminho);
  const atual = caminho[caminho.length - 1];
  const herdadaDe = achadas?.vale && achadas.vale.folderId !== atual.id ? caminho.find((p) => p.id === achadas.vale!.folderId) ?? null : null;
  return {
    podeConfigurar: podeConfigurarRegra(ctx, caminho),
    daPasta: achadas?.propria ? { id: achadas.propria.id, ativa: achadas.propria.ativa } : null,
    herdada: herdadaDe ? { pastaId: herdadaDe.id, pastaNome: herdadaDe.name } : null,
  };
}

// ─── O painel "Regras desta pasta" ───────────────────────────────────────────

export type ExecucaoNoPainel = {
  id: string;
  nomeAntes: string;
  nomeDepois: string | null;
  situacao: string;
  motivo: string | null;
  origem: string;
  quando: string;
};

export type LoteNoPainel = { loteId: string; quando: string; resumo: string; execucoes: ExecucaoNoPainel[] };

/** Quantos lotes o histórico mostra. */
export const LOTES_NO_HISTORICO = 15;

/** O histórico da regra, do lote mais novo para o mais velho, com o resumo de cada lote. */
export async function historicoDaRegra(tenantId: string, regraId: string): Promise<LoteNoPainel[]> {
  const linhas = await getPrisma().driveRuleRun.findMany({
    where: { tenantId, ruleId: regraId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 200,
    select: { id: true, loteId: true, nomeAntes: true, nomeDepois: true, situacao: true, motivo: true, origem: true, createdAt: true },
  });
  const lotes = new Map<string, LoteNoPainel>();
  for (const l of linhas) {
    let lote = lotes.get(l.loteId);
    if (!lote) {
      if (lotes.size >= LOTES_NO_HISTORICO) continue;
      lote = { loteId: l.loteId, quando: l.createdAt.toISOString(), resumo: "", execucoes: [] };
      lotes.set(l.loteId, lote);
    }
    lote.execucoes.push({
      id: l.id,
      nomeAntes: l.nomeAntes,
      nomeDepois: l.nomeDepois,
      situacao: l.situacao,
      motivo: l.motivo,
      origem: l.origem,
      quando: l.createdAt.toISOString(),
    });
  }
  return [...lotes.values()].map((lote) => ({ ...lote, resumo: resumoDoLote(lote.execucoes) }));
}

export type LinhaDaPrevia = { arquivoId: string; nomeAntes: string; nomeDepois: string | null; situacao: string; motivo: string | null; destino: string | null };

/** Quantos arquivos a prévia lê: os mais novos da pasta. Com IA, menos: cada um é cobrado. */
export const arquivosNaPrevia = (tipo: TipoDeRegra) => (DEFINICAO_DO_TIPO[tipo].usaIa ? 2 : 5);

/**
 * A prévia da regra antes de ligar: lê os arquivos mais novos da pasta e mostra
 * como cada um ficaria, sem mexer em nada.
 */
export async function previaDaRegra(
  regra: { tenantId: string; folderId: string; tipo: TipoDeRegra; padrao: string; moverParaPrestador: boolean; opcoes: OpcoesDaRegra }
): Promise<LinhaDaPrevia[]> {
  const prisma = getPrisma();
  const formatos = DEFINICAO_DO_TIPO[regra.tipo].formatos.map((f) => FORMATOS[f]);
  const arquivos = await prisma.driveFile.findMany({
    where: { tenantId: regra.tenantId, folderId: regra.folderId, deletedAt: null, OR: formatos.flatMap((f) => [{ mimeType: { in: [...f.mimes] } }, ...f.fins.map((fim) => ({ name: { endsWith: fim } }))]) },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: arquivosNaPrevia(regra.tipo),
    select: { id: true, name: true, mimeType: true, storageKey: true, folderId: true, createdAt: true },
  });
  const { armazenamentoDoDrive } = await import("@/lib/drive/servidor");
  const linhas: LinhaDaPrevia[] = [];
  for (const a of arquivos) {
    const bytes = await armazenamentoDoDrive.lerAnexo(a.storageKey).catch(() => null);
    if (!bytes) {
      linhas.push({ arquivoId: a.id, nomeAntes: a.name, nomeDepois: null, situacao: "REVISAO", motivo: "Não deu para ler o arquivo.", destino: null });
      continue;
    }
    // Na prévia não há fila para tentar de novo: a falha passageira (a IA fora do ar) vira a frase da linha.
    const analise = await analisarArquivo({ id: "previa", ...regra }, a, bytes).catch(() => null);
    if (!analise) {
      linhas.push({ arquivoId: a.id, nomeAntes: a.name, nomeDepois: null, situacao: "REVISAO", motivo: "Não deu para ler agora. Tente a prévia de novo em alguns minutos.", destino: null });
      continue;
    }
    linhas.push({
      arquivoId: a.id,
      nomeAntes: a.name,
      nomeDepois: analise.nomeDepois,
      situacao: analise.situacao,
      motivo: analise.motivo,
      destino: analise.destino?.pastas.join(" › ") ?? null,
    });
  }
  return linhas;
}

/** Põe a execução de volta na fila ("Tentar de novo"). `false` se ela não existe ou não está numa situação que permite. */
export async function voltarParaAFila(tenantId: string, execucaoId: string): Promise<{ fileId: string } | null> {
  const prisma = getPrisma();
  const execucao = await prisma.driveRuleRun.findFirst({ where: { id: execucaoId, tenantId }, select: { id: true, fileId: true, situacao: true } });
  if (!execucao || !podeTentarDeNovo(execucao.situacao)) return null;
  const voltou = await prisma.driveRuleRun.updateMany({
    where: { id: execucao.id, situacao: execucao.situacao },
    data: { situacao: "PENDENTE", origem: "manual" satisfies OrigemDaExecucao, motivo: null, tentativas: 0, proximaEm: new Date(), concluidaEm: null },
  });
  return voltou.count > 0 ? { fileId: execucao.fileId } : null;
}
