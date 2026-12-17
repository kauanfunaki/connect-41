// As regras da pasta dos Arquivos no servidor (15/12/2026, FUN-1335, lote 1):
// enfileirar no envio, a fila de minuto em minuto, a leitura da nota, o que a
// tela mostra e o "Tentar de novo". As regras sem banco estão em ./regras.ts
// e a leitura em ./nfse.ts e ./nfe.ts.
//
// O arquivo nunca é apagado aqui: a regra renomeia e move, ou marca o arquivo
// ("Precisa de revisão", "Duplicado") e deixa onde chegou.

import { createHash, randomUUID } from "node:crypto";
import { extractTextItems } from "unpdf";
import { getPrisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import { nomeExibicao } from "@/lib/companyName";
import { filtroDeCasamento, lerDocumentoFiscal } from "@/lib/companyTaxId";
import type { PastaDoDrive } from "@/lib/drive/regras";
import type { RegrasNaTela } from "@/lib/drive/tela";
import type { AuthContext } from "@/lib/auth/context";
import { passaPelaManutencao } from "@/lib/manutencao/regras";
import { ehNotaRecebida, lerDanfe, lerNfeDoXml, nomeSemDocumento, textoDoXml, valorNoFormatoDaNota, type NfeLida } from "./nfe";
import { lerNfse, temTexto, type NfseLida, type ParteDaNota, type PedacoDoPdf } from "./nfse";
import {
  EXECUCOES_POR_PASSADA,
  MAXIMO_DE_TENTATIVAS,
  RESERVA_EM_MINUTOS,
  TEXTOS_DO_TIPO,
  arquivoEntraNaRegra,
  chaveDaNfe,
  chaveDaNota,
  ehXml,
  escopoDaRegra,
  esperaDaTentativa,
  faltasDaNfe,
  faltasDaNota,
  montarNome,
  montarNomeDaNfe,
  motivoDasFaltas,
  nomeDaPastaDoPrestador,
  podeConfigurarRegra,
  podeTentarDeNovo,
  regraDoCaminho,
  resumoDoLote,
  type OrigemDaExecucao,
  type OrigemDoEnvio,
  type SituacaoDaExecucao,
  type TipoDeRegra,
} from "./regras";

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
    if (!regra || !arquivoEntraNaRegra(regra.tipo as TipoDeRegra, input.nome, input.mime)) return;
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

// ─── Leitura ─────────────────────────────────────────────────────────────────

/** Os pedaços de texto de cada página. Lança se o arquivo não for um PDF legível. */
export async function pedacosDoPdf(bytes: Uint8Array): Promise<PedacoDoPdf[][]> {
  // O pdf.js toma posse do buffer: uma cópia.
  const { items } = await extractTextItems(new Uint8Array(bytes));
  return items;
}

/**
 * A nota que o Connect já tem no acervo fiscal (o XML), pelo CNPJ do prestador
 * e o número. O que o XML traz vale mais que o PDF: o valor, se foi cancelada
 * e o tomador. O município não está no acervo, e fica o do PDF.
 */
async function completarPeloAcervo(tenantId: string, nota: NfseLida): Promise<{ nota: NfseLida; doAcervo: boolean }> {
  if (!nota.prestador.documento || !nota.numero) return { nota, doAcervo: false };
  const doc = await getPrisma().fiscalDocument.findFirst({
    where: { tenantId, type: "NFSE", issuerDocument: nota.prestador.documento, number: nota.numero },
    select: { amount: true, situation: true, recipientName: true, recipientDocument: true },
  });
  if (!doc) return { nota, doAcervo: false };
  return {
    doAcervo: true,
    nota: {
      ...nota,
      valor: doc.amount !== null ? valorNoFormatoDaNota(Number(doc.amount)) : nota.valor,
      cancelada: nota.cancelada || doc.situation === "CANCELADA",
      tomador: { nome: doc.recipientName ?? nota.tomador.nome, documento: doc.recipientDocument ?? nota.tomador.documento },
    },
  };
}

type RegraParaRodar = {
  id: string;
  tenantId: string;
  folderId: string;
  tipo: string;
  padrao: string;
  moverParaPrestador: boolean;
};

type ArquivoParaRodar = { id: string; name: string; mimeType: string; storageKey: string; folderId: string; createdAt: Date };

/** O que a regra decidiu para um arquivo, antes de mexer em qualquer coisa. */
export type Analise = {
  situacao: Extract<SituacaoDaExecucao, "FEITO" | "REVISAO" | "DUPLICADO">;
  motivo: string | null;
  sha256: string | null;
  chaveDaNota: string | null;
  nomeDepois: string | null;
  /** A empresa de quem emitiu (o prestador, o emitente) no Connect, quando a regra move. */
  prestador: { id: string; nome: string } | null;
  dados: Record<string, unknown> | null;
};

/** O que a leitura de um documento trouxe, igual para todos os tipos de regra. */
type Leitura =
  | { ok: false; motivo: string }
  | {
      ok: true;
      /** A chave do duplicado (`chaveDaNota`, `chaveDaNfe`). */
      chave: string | null;
      numero: string | null;
      emitente: ParteDaNota;
      nomeDepois: string | null;
      /** Por que a nota não segue, quando não segue. */
      revisao: string | null;
      dados: Record<string, unknown>;
    };

/** A primeira página do PDF, ou a frase do que impede a leitura. */
async function primeiraPagina(bytes: Uint8Array): Promise<{ ok: true; pedacos: PedacoDoPdf[] } | { ok: false; motivo: string }> {
  let paginas: PedacoDoPdf[][];
  try {
    paginas = await pedacosDoPdf(bytes);
  } catch {
    return { ok: false, motivo: "Não deu para abrir o PDF: o arquivo pode estar corrompido ou com senha." };
  }
  if (!temTexto(paginas)) {
    return { ok: false, motivo: "Sem texto: o PDF é uma imagem (escaneado). A leitura por OCR ainda não está nos Arquivos." };
  }
  return { ok: true, pedacos: paginas[0] ?? [] };
}

/** A nota de serviço (NFS-e), do PDF. */
async function lerComoNfse(regra: RegraParaRodar, bytes: Uint8Array): Promise<Leitura> {
  const pagina = await primeiraPagina(bytes);
  if (!pagina.ok) return pagina;
  const { nota, doAcervo } = await completarPeloAcervo(regra.tenantId, lerNfse(pagina.pedacos));
  return {
    ok: true,
    chave: chaveDaNota("nfs", nota.prestador.documento, nota.numero),
    numero: nota.numero,
    emitente: nota.prestador,
    nomeDepois: montarNome(regra.padrao, nota),
    revisao: motivoDasFaltas(faltasDaNota(regra.padrao, nota, regra.moverParaPrestador)) || null,
    dados: {
      numero: nota.numero,
      prestador: nota.prestador.nome,
      prestadorDocumento: nota.prestador.documento,
      tomador: nota.tomador.nome,
      cidade: nota.cidade,
      valor: nota.valor,
      cancelada: nota.cancelada,
      doAcervo,
    },
  };
}

/**
 * A NF-e do PDF, completada pelo acervo fiscal (o XML que o Connect já tem,
 * pela chave de acesso). Do XML enviado só falta saber se foi cancelada: o
 * cancelamento vem em outro arquivo, e quem o conhece é o acervo.
 */
async function completarNfePeloAcervo(tenantId: string, nota: NfeLida, doXml: boolean): Promise<{ nota: NfeLida; doAcervo: boolean }> {
  if (!nota.chave) return { nota, doAcervo: false };
  const doc = await getPrisma().fiscalDocument.findFirst({
    where: { tenantId, type: "NFE", accessKey: nota.chave },
    select: { amount: true, situation: true, issuerName: true, recipientName: true, recipientDocument: true },
  });
  if (!doc) return { nota, doAcervo: false };
  const cancelada = nota.cancelada || doc.situation === "CANCELADA";
  if (doXml) return { doAcervo: true, nota: { ...nota, cancelada } };
  return {
    doAcervo: true,
    nota: {
      ...nota,
      cancelada,
      valor: doc.amount !== null ? valorNoFormatoDaNota(Number(doc.amount)) : nota.valor,
      emitente: { ...nota.emitente, nome: doc.issuerName || nota.emitente.nome },
      destinatario: { nome: nomeSemDocumento(doc.recipientName) ?? nota.destinatario.nome, documento: doc.recipientDocument ?? nota.destinatario.documento },
    },
  };
}

/** A NF-e de saída, do XML ou do PDF. */
async function lerComoNfe(regra: RegraParaRodar, arquivo: ArquivoParaRodar, bytes: Uint8Array): Promise<Leitura> {
  const doXml = ehXml(arquivo.name, arquivo.mimeType);
  let lida: NfeLida;
  if (doXml) {
    const r = lerNfeDoXml(textoDoXml(bytes));
    if (!r.ok) return r;
    lida = r.nota;
  } else {
    const pagina = await primeiraPagina(bytes);
    if (!pagina.ok) return pagina;
    lida = lerDanfe(pagina.pedacos);
  }
  const { nota, doAcervo } = await completarNfePeloAcervo(regra.tenantId, lida, doXml);
  const pasta = await getPrisma().driveFolder.findFirst({
    where: { id: regra.folderId, tenantId: regra.tenantId },
    select: { company: { select: { cnpj: true, cpf: true } } },
  });
  const faltas = motivoDasFaltas(faltasDaNfe(regra.padrao, nota), doXml ? "XML" : "PDF");
  return {
    ok: true,
    chave: chaveDaNfe(nota.chave, doXml ? "xml" : "pdf"),
    numero: nota.numero,
    emitente: nota.emitente,
    nomeDepois: montarNomeDaNfe(regra.padrao, nota, doXml ? ".xml" : ".pdf"),
    revisao:
      faltas ||
      (ehNotaRecebida(nota, pasta?.company?.cnpj ?? pasta?.company?.cpf ?? null)
        ? "É uma nota recebida: a empresa desta pasta é a destinatária. Esta regra é das notas de saída."
        : null),
    dados: {
      chaveDeAcesso: nota.chave,
      numero: nota.numero,
      emitente: nota.emitente.nome,
      emitenteDocumento: nota.emitente.documento,
      destinatario: nota.destinatario.nome,
      valor: nota.valor,
      cancelada: nota.cancelada,
      doAcervo,
    },
  };
}

/**
 * Lê e decide, sem gravar nada: a fila e a prévia usam a mesma análise. O
 * duplicado só é conferido na fila (`execucaoId`), contra as execuções mais
 * antigas do mesmo escopo.
 */
export async function analisarArquivo(
  regra: RegraParaRodar,
  arquivo: ArquivoParaRodar,
  bytes: Uint8Array,
  duplicado?: { execucaoId: string; escopo: string; criadaEm: Date }
): Promise<Analise> {
  const prisma = getPrisma();
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const vazio = { sha256, chaveDaNota: null, nomeDepois: null, prestador: null, dados: null };

  const antesDesta = (d: NonNullable<typeof duplicado>) => ({
    tenantId: regra.tenantId,
    escopo: d.escopo,
    id: { not: d.execucaoId },
    fileId: { not: arquivo.id },
    arquivo: { deletedAt: null },
    OR: [{ createdAt: { lt: d.criadaEm } }, { createdAt: d.criadaEm, id: { lt: d.execucaoId } }],
  });

  if (duplicado) {
    const igual = await prisma.driveRuleRun.findFirst({
      where: { ...antesDesta(duplicado), sha256 },
      select: { arquivo: { select: { name: true } } },
    });
    if (igual) return { ...vazio, situacao: "DUPLICADO", motivo: `O mesmo arquivo já chegou antes: “${igual.arquivo.name}”.` };
  }

  const lido = regra.tipo === "nfe" ? await lerComoNfe(regra, arquivo, bytes) : await lerComoNfse(regra, bytes);
  if (!lido.ok) return { ...vazio, situacao: "REVISAO", motivo: lido.motivo };
  const { chave, dados, nomeDepois, emitente } = lido;
  const quemEmite = TEXTOS_DO_TIPO[regra.tipo as TipoDeRegra]?.emitente ?? "emitente";

  if (duplicado && chave) {
    const mesma = await prisma.driveRuleRun.findFirst({
      where: { ...antesDesta(duplicado), chaveDaNota: chave },
      select: { arquivo: { select: { name: true } } },
    });
    if (mesma) {
      return { ...vazio, chaveDaNota: chave, dados, situacao: "DUPLICADO", motivo: `A mesma nota (nº ${lido.numero}, do mesmo ${quemEmite}) já chegou antes: “${mesma.arquivo.name}”.` };
    }
  }

  if (lido.revisao || !nomeDepois) {
    return { ...vazio, chaveDaNota: chave, dados, situacao: "REVISAO", motivo: lido.revisao || "Não deu para montar o nome pelo padrão." };
  }

  let prestador: Analise["prestador"] = null;
  if (regra.moverParaPrestador) {
    const doc = lerDocumentoFiscal(emitente.documento);
    const empresa = doc
      ? await prisma.company.findFirst({ where: { tenantId: regra.tenantId, ...filtroDeCasamento(doc) }, select: { id: true, name: true, displayName: true } })
      : null;
    if (!empresa) {
      return {
        ...vazio,
        chaveDaNota: chave,
        dados,
        nomeDepois,
        situacao: "REVISAO",
        motivo: `O ${quemEmite}${emitente.nome ? ` (${emitente.nome})` : ""} não está cadastrado no Connect pelo ${doc?.tipo ?? "CNPJ"} ${emitente.documento ?? "lido"}.`,
      };
    }
    prestador = { id: empresa.id, nome: nomeExibicao(empresa) };
  }
  return { sha256, chaveDaNota: chave, nomeDepois, prestador, dados, situacao: "FEITO", motivo: null };
}

/** A subpasta do prestador dentro da pasta da regra: a que existe, ou uma nova. */
async function pastaDoPrestador(tenantId: string, regraFolderId: string, nome: string): Promise<string | null> {
  const prisma = getPrisma();
  const dona = await prisma.driveFolder.findFirst({ where: { id: regraFolderId, tenantId, deletedAt: null }, select: { companyId: true } });
  if (!dona) return null;
  const nomeDaPasta = nomeDaPastaDoPrestador(nome);
  const existente = await prisma.driveFolder.findFirst({
    where: { tenantId, companyId: dona.companyId, parentId: regraFolderId, name: nomeDaPasta, deletedAt: null },
    select: { id: true },
  });
  if (existente) return existente.id;
  const nova = await prisma.driveFolder.create({
    data: { tenantId, companyId: dona.companyId, parentId: regraFolderId, name: nomeDaPasta },
    select: { id: true },
  });
  return nova.id;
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

    const analise = await analisarArquivo(regra, arquivo, bytes, { execucaoId: execucao.id, escopo: execucao.escopo, criadaEm: execucao.createdAt });
    const base = { sha256: analise.sha256, chaveDaNota: analise.chaveDaNota, dados: analise.dados };
    if (analise.situacao !== "FEITO" || !analise.nomeDepois) {
      return concluir(execucao.id, { ...base, situacao: analise.situacao, motivo: analise.motivo, nomeDepois: analise.nomeDepois });
    }

    const destino = analise.prestador ? await pastaDoPrestador(regra.tenantId, regra.folderId, analise.prestador.nome) : arquivo.folderId;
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
    return concluir(execucao.id, { ...base, situacao: "FEITO", motivo: null, nomeDepois: analise.nomeDepois, pastaDepoisId: destino });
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
 * e roda uma por vez. A reserva é por linha (`updateMany` com a situação de
 * antes): duas passadas juntas nunca rodam a mesma execução.
 */
export async function rodarRegrasDosArquivos(agora = new Date()): Promise<{ rodadas: number }> {
  const prisma = getPrisma();
  await prisma.driveRuleRun.updateMany({
    where: { situacao: "PROCESSANDO", updatedAt: { lt: new Date(agora.getTime() - RESERVA_EM_MINUTOS * 60_000) } },
    data: { situacao: "PENDENTE" },
  });
  const candidatas = await prisma.driveRuleRun.findMany({
    where: { situacao: "PENDENTE", proximaEm: { lte: agora } },
    orderBy: [{ proximaEm: "asc" }, { createdAt: "asc" }, { id: "asc" }],
    take: EXECUCOES_POR_PASSADA,
    select: { id: true, tenantId: true, ruleId: true, fileId: true, escopo: true, tentativas: true, createdAt: true },
  });
  let rodadas = 0;
  for (const c of candidatas) {
    const reservada = await prisma.driveRuleRun.updateMany({ where: { id: c.id, situacao: "PENDENTE" }, data: { situacao: "PROCESSANDO" } });
    if (reservada.count === 0) continue;
    await rodarExecucao(c);
    rodadas++;
  }
  return { rodadas };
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


/**
 * As regras aparecem só para quem testa (a Tech e o Super Admin) até o Kauan
 * aprovar no escritório de teste (FUN-1335; memória "poucos PRs por dia"). Para
 * liberar a todos, `ARQUIVOS_REGRAS_LIBERADAS=todos` no ambiente.
 */
export function regrasLiberadasPara(quem: { role: string; sectors: readonly string[] }): boolean {
  return process.env.ARQUIVOS_REGRAS_LIBERADAS === "todos" || passaPelaManutencao(quem);
}

/** O que a pasta aberta mostra das regras: `null` para quem ainda não as vê. */
export async function regrasDaPastaNaTela(
  ctx: { tenantId: string; role: AuthContext["role"]; sectors: string[]; subscriptionReadOnly: boolean },
  caminho: readonly PastaDoDrive[]
): Promise<RegrasNaTela | null> {
  if (!regrasLiberadasPara(ctx) || caminho.length === 0) return null;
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

const PDF = { mimes: ["application/pdf"], fim: ".pdf" };
const XML = { mimes: ["application/xml", "text/xml"], fim: ".xml" };

/** Os formatos de `arquivoEntraNaRegra`, no jeito que o banco filtra. */
const FORMATOS_DO_TIPO: Record<TipoDeRegra, { mimes: string[]; fim: string }[]> = { nfs: [PDF], nfe: [PDF, XML] };

/** Quantos arquivos a prévia lê: os mais novos da pasta. */
export const ARQUIVOS_NA_PREVIA = 5;

/**
 * A prévia da regra antes de ligar: lê os arquivos mais novos da pasta e mostra
 * como cada um ficaria, sem mexer em nada.
 */
export async function previaDaRegra(
  regra: { tenantId: string; folderId: string; tipo: TipoDeRegra; padrao: string; moverParaPrestador: boolean }
): Promise<LinhaDaPrevia[]> {
  const prisma = getPrisma();
  const arquivos = await prisma.driveFile.findMany({
    where: { tenantId: regra.tenantId, folderId: regra.folderId, deletedAt: null, OR: FORMATOS_DO_TIPO[regra.tipo].flatMap((f) => [{ mimeType: { in: f.mimes } }, { name: { endsWith: f.fim } }]) },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: ARQUIVOS_NA_PREVIA,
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
    const analise = await analisarArquivo({ id: "previa", ...regra }, a, bytes);
    linhas.push({
      arquivoId: a.id,
      nomeAntes: a.name,
      nomeDepois: analise.nomeDepois,
      situacao: analise.situacao,
      motivo: analise.motivo,
      destino: analise.prestador ? nomeDaPastaDoPrestador(analise.prestador.nome) : null,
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
