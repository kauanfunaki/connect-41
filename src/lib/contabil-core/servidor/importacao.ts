import "server-only";

// Importação de extrato OFX (Fase 2, 09/11/2026), PDF (Fase 4) e planilha (Fase 4b, 10/11/2026):
// porte de `ExtratoService.importar_ofx`, de `importar_transacoes_raw`, de `extrato/importacoes.py`
// e da conferência de identidade da conta.
//
// A ordem é a do original:
// 1. a conta do arquivo confere com a escolhida (outra conta recusa; sem dados suficientes, exige
//    confirmação explícita);
// 2. o mesmo arquivo com transações vivas na empresa recusa ("já importado"), antes de abrir lote;
// 3. o lote nasce ANTES da leitura, para a tentativa ficar registrada mesmo se o arquivo for ilegível;
// 4. cada transação passa pela barreira do valor suspeito e pela chave de duplicidade (igual à do
//    Python), e entra com a coluna `hashAtivo`;
// 5. o saldo declarado (`LEDGERBAL`) é conferido contra o lote anterior da mesma conta (aviso).
//
// O arquivo não é guardado: só o SHA-256 (minimização de dado bancário de cliente).

import { getPrisma } from "@/lib/prisma";
import { formatInstantDate } from "@/lib/format";
import { conferirFechamento } from "../motor/conferencia";
import { hashAtivo } from "../motor/chaves";
import { fixo, modulo, naoNegativo, somaTodos, type Dec } from "../motor/decimal";
import { hashDedup, hashDoArquivo } from "../motor/dedup";
import { conferirIdentidade, identidadeDaPlanilha, identidadeDoOfx, identidadeDoPdf } from "../motor/identidade";
import { ErroOfx, lerOfx, type TransacaoOfx } from "../motor/ofx";
import { abrirPdf, lerExtratoPdf, type PdfAberto } from "../extrato/pdf";
import { ErroDeLeitura } from "../extrato/leitura";
import { ErroDePlanilha, EXTENSOES, lerLinhas, lerPlanilha } from "../extrato/planilha";
import { strPy, type Celula } from "../planilha/celula";
import { historicoPareceLinhaCrua, motivoValorNaoConfiavel } from "../motor/valorConfiavel";
import { corta } from "@/lib/revisao-contabil/motor/py";
import { dataDoDia, decDoBanco, dia, empresaDoTenant, falha, NAO_ENCONTRADA, ok, paraBanco, type Resultado } from "./base";
import { cancelarLancamento } from "./neo";
import { lerPlanilhaManual, PlanilhaManualInvalida, type ErroDaLinha, type PlanilhaManualLida } from "../extrato/planilhaManual";
import { rotuloDaAgencia } from "../tela";
import { descricaoDaAgencia } from "./cadastros";

/** O maior extrato aceito. O OFX de um ano inteiro de uma conta movimentada fica bem abaixo disto. */
export const MB_POR_EXTRATO = 10;

export type ResultadoDaImportacao = {
  importacaoId: string;
  totalNoArquivo: number;
  importadas: number;
  duplicadas: number;
  erros: number;
  rejeitadas: number;
  motivosRejeicao: string[];
  errosDeLeitura: string[];
  alertaSaldo: string | null;
  /** A conta do arquivo não pôde ser conferida inteira e a pessoa confirmou: vai para a auditoria. */
  identidadeConfirmada: boolean;
};

export type RecusaDaImportacao = {
  erro: string;
  precisaConfirmar?: boolean;
  /** O mesmo arquivo já tem importação viva na empresa (18/12/2026, FUN-1462): a tela diz "já importado". */
  jaImportado?: boolean;
};

/** Decodifica como o original: UTF-8 estrito; se não for, latin-1 (cada byte é um caractere). */
export function decodificar(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    let s = "";
    for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return s;
  }
}

/** O arquivo parece OFX pelo conteúdo, e não pela extensão. */
export function pareceOfx(texto: string): boolean {
  const inicio = texto.slice(0, 4096).toUpperCase();
  return inicio.includes("OFXHEADER") || inicio.includes("<OFX>") || /<\?OFX/.test(inicio);
}

/** O arquivo é um PDF pelo conteúdo (a assinatura `%PDF` no começo). */
export function parecePdf(bytes: Uint8Array): boolean {
  let i = 0;
  while (i < bytes.length && i < 1024 && (bytes[i] === 0x20 || bytes[i] === 0x09 || bytes[i] === 0x0a || bytes[i] === 0x0d)) i++;
  return bytes[i] === 0x25 && bytes[i + 1] === 0x50 && bytes[i + 2] === 0x44 && bytes[i + 3] === 0x46;
}

/** O arquivo é planilha pela extensão ou pela assinatura (zip do xlsx, OLE do xls). */
export function parecePlanilha(bytes: Uint8Array, nome: string): boolean {
  const n = nome.toLowerCase();
  if (EXTENSOES.some((e) => n.endsWith(e))) return true;
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return true;
  return bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0;
}

/** O que a leitura entrega, venha de OFX, PDF ou planilha. */
type Leitura = {
  transacoes: TransacaoOfx[];
  totalNoArquivo: number;
  erros: string[];
  saldoDeclarado: Dec | null;
  dataSaldo: string | null;
  /** Histórico quando a linha vem sem: o tipo no OFX, "EXTRATO PDF" no PDF (como o original). */
  semHistorico: (t: TransacaoOfx) => string;
};

/** O mesmo arquivo com transações vivas na empresa: a frase da recusa, com a data, a conta e o que fazer. */
async function arquivoJaImportado(empresaId: string, hashArquivo: string): Promise<string | null> {
  const anterior = await getPrisma().coreImportacao.findFirst({
    where: { empresaId, hashArquivo, deletedAt: null, canceladaEm: null, transacoes: { some: { deletedAt: null } } },
    include: { agencia: true, _count: { select: { transacoes: { where: { deletedAt: null } } } } },
    orderBy: { createdAt: "asc" },
  });
  if (!anterior) return null;
  return (
    `Este arquivo já foi importado em ${formatInstantDate(anterior.createdAt)} na conta ${rotuloDaAgencia(anterior.agencia)} ` +
    `(${anterior.nomeArquivo}, ${anterior._count.transacoes} transações no sistema). Para importá-lo de novo, desfaça aquela importação na aba Importações.`
  );
}

/**
 * Grava as transações lidas no lote: a barreira do valor suspeito, a chave de duplicidade (igual à do Python,
 * no arquivo e contra as linhas vivas da empresa) e a coluna `hashAtivo`. `conferirValorNoHistorico` desliga a
 * recusa da linha cujo valor não aparece no histórico: ela existe porque o leitor de PDF às vezes pega o saldo
 * no lugar do valor; na planilha manual o valor vem de coluna própria, e um histórico com número ("NF 1.234,56
 * parcela 2") seria recusado sem motivo (o `conferir_valor_no_historico` do original).
 */
async function gravarTransacoes(
  tenantId: string,
  empresaId: string,
  agenciaId: string,
  loteId: string,
  transacoes: readonly TransacaoOfx[],
  semHistorico: (t: TransacaoOfx) => string,
  opcoes: { conferirValorNoHistorico?: boolean } = {},
): Promise<{ gravadas: number; duplicadas: number; rejeitadas: number; motivosRejeicao: string[] }> {
  const prisma = getPrisma();
  const conferir = opcoes.conferirValorNoHistorico ?? true;
  const motivosRejeicao: string[] = [];
  let rejeitadas = 0;
  let duplicadas = 0;
  const vistos = new Set<string>();
  const novas: { hash: string; t: TransacaoOfx }[] = [];
  for (const t of transacoes) {
    const motivo = conferir ? motivoValorNaoConfiavel(t.historico, t.valor) : null;
    if (motivo) {
      // Não entra: valor errado contamina o razão em silêncio; a linha que falta aparece na conciliação.
      rejeitadas++;
      motivosRejeicao.push(`${corta(t.historico, 80)} — ${motivo}`);
      continue;
    }
    if (historicoPareceLinhaCrua(t.historico)) console.warn("[contabil-core] extrato com histórico de linha crua");
    const hash = hashDedup(empresaId, agenciaId, t.fitid);
    if (vistos.has(hash)) {
      duplicadas++;
      continue;
    }
    vistos.add(hash);
    novas.push({ hash, t });
  }
  // Só linha VIVA duplica: a de uma importação desfeita não ocupa mais o lugar.
  const existentes = new Set(
    (await prisma.coreTransacao.findMany({ where: { empresaId, hashAtivo: { in: novas.map((n) => n.hash) } }, select: { hashDedup: true } })).map((t) => t.hashDedup),
  );
  const paraGravar = novas.filter((n) => !existentes.has(n.hash));
  duplicadas += novas.length - paraGravar.length;
  // `skipDuplicates`: se outra importação do mesmo extrato entrou nesse meio-tempo, a coluna única recusa a linha repetida.
  const gravadas = paraGravar.length
    ? (
        await prisma.coreTransacao.createMany({
          data: paraGravar.map(({ hash, t }) => ({
            tenantId, empresaId, agenciaId, importacaoId: loteId,
            data: dataDoDia(t.data),
            valor: paraBanco(modulo(t.valor)),
            saldoApos: t.saldoApos ? paraBanco(t.saldoApos) : null,
            historico: corta(t.historico || semHistorico(t), 500),
            dc: naoNegativo(t.valor) ? "C" : "D",
            ordem: t.ordem,
            hashDedup: hash,
            hashAtivo: hashAtivo({ hashDedup: hash, deletedAt: null }),
            status: "pendente",
          })),
          skipDuplicates: true,
        })
      ).count
    : 0;
  duplicadas += paraGravar.length - gravadas;
  return { gravadas, duplicadas, rejeitadas, motivosRejeicao };
}

export async function importarExtrato(
  tenantId: string,
  userId: string,
  empresaId: string,
  agenciaId: string,
  nomeArquivo: string,
  bytes: Uint8Array,
  confirmarConta: boolean,
  /** De onde veio, quando não foi do computador: o arquivo dos Arquivos (18/12/2026, FUN-1462). */
  origem: { driveFileId?: string | null } = {},
): Promise<{ ok: true; valor: ResultadoDaImportacao } | ({ ok: false } & RecusaDaImportacao)> {
  if (!(await empresaDoTenant(tenantId, empresaId))) return { ok: false, erro: NAO_ENCONTRADA };
  const prisma = getPrisma();
  const agencia = await prisma.coreAgencia.findFirst({ where: { id: agenciaId, tenantId, empresaId, deletedAt: null } });
  if (!agencia) return { ok: false, erro: "Conta bancária não encontrada nesta empresa." };

  // 1. O mesmo arquivo já está no sistema? Vem antes da conta (09/12/2026): reenviar um arquivo já
  // importado pedia a confirmação da conta e só depois dizia que ele já estava lá. Também não abre o arquivo.
  const hashArquivo = hashDoArquivo(bytes);
  const jaImportado = await arquivoJaImportado(empresaId, hashArquivo);
  if (jaImportado) return { ok: false, erro: jaImportado, jaImportado: true };

  // O tipo vem do conteúdo, não da extensão.
  const ehPdf = parecePdf(bytes);
  const ehPlanilha = !ehPdf && parecePlanilha(bytes, nomeArquivo);
  let pdf: PdfAberto | null = null;
  let texto = "";
  let identidade;
  if (ehPlanilha) {
    try {
      identidade = ehTexto(bytes)
        ? identidadeDaPlanilha(null, new TextDecoder("utf-8").decode(bytes))
        : identidadeDaPlanilha(lerLinhas(bytes, nomeArquivo).map((l) => l.filter((c) => c !== null).map(textoDaCelula)), null);
    } catch (e) {
      return { ok: false, erro: `Planilha inválida: Não foi possível abrir a planilha: ${e instanceof Error ? e.message : String(e)}` };
    }
  } else if (ehPdf) {
    try {
      pdf = await abrirPdf(bytes);
    } catch (e) {
      if (e instanceof ErroDeLeitura) return { ok: false, erro: e.message };
      throw e;
    }
    identidade = identidadeDoPdf(pdf.topos);
  } else {
    texto = decodificar(bytes);
    if (!pareceOfx(texto)) {
      return { ok: false, erro: "Este arquivo não é um extrato que o Connect lê: envie o OFX, o PDF ou a planilha do banco (.xlsx, .xls ou .csv)." };
    }
    identidade = identidadeDoOfx(texto);
  }

  // 2. A conta do arquivo.
  const conferencia = conferirIdentidade(identidade, agencia);
  if (conferencia.estado === "DIVERGENTE") return { ok: false, erro: `Extrato de outra conta. ${conferencia.mensagens.join(" ")}` };
  if (conferencia.estado === "CONFIRMAR" && !confirmarConta) {
    return {
      ok: false,
      precisaConfirmar: true,
      // O motivo da dúvida vem da conferência (07/12/2026): dígito ou agência diferentes, dado que
      // falta, formato de número desconhecido.
      erro: `${conferencia.mensagens.join(" ") || "O arquivo não diz todos os dados da conta."} Confira se ele é mesmo de ${rotuloDaAgencia(agencia)} e confirme para importar.`,
    };
  }

  // 3. O lote, antes da leitura: a tentativa fica registrada mesmo se o arquivo for recusado.
  const lote = await prisma.coreImportacao.create({
    data: { tenantId, empresaId, agenciaId, nomeArquivo: corta(nomeArquivo || "sem-nome", 255), hashArquivo, criadoPorId: userId, driveFileId: origem.driveFileId ?? null },
    select: { id: true },
  });

  let leitura: Leitura;
  if (ehPlanilha) {
    try {
      const transacoes = lerPlanilha(bytes, nomeArquivo);
      leitura = { transacoes, totalNoArquivo: transacoes.length, erros: [], saldoDeclarado: null, dataSaldo: null, semHistorico: () => "EXTRATO PDF" };
    } catch (e) {
      if (e instanceof ErroDePlanilha) return { ok: false, erro: `Planilha inválida: ${e.message}` };
      throw e;
    }
  } else if (pdf) {
    try {
      // O leitor vem da sigla da agência cadastrada; o PDF só confirma.
      const lido = lerExtratoPdf(pdf, agencia.bancoSigla);
      leitura = { transacoes: lido.transacoes, totalNoArquivo: lido.transacoes.length, erros: [], saldoDeclarado: null, dataSaldo: null, semHistorico: () => "EXTRATO PDF" };
    } catch (e) {
      if (e instanceof ErroDeLeitura) return { ok: false, erro: `Arquivo PDF inválido: ${e.message}` };
      throw e;
    }
  } else {
    try {
      const lido = lerOfx(texto);
      if (lido.totalBlocos === 0) return { ok: false, erro: "Nenhuma transação encontrada no arquivo OFX." };
      leitura = { transacoes: lido.transacoes, totalNoArquivo: lido.totalBlocos, erros: lido.erros, saldoDeclarado: lido.saldoDeclarado, dataSaldo: lido.dataSaldo, semHistorico: (t) => t.tipoOfx };
    } catch (e) {
      if (e instanceof ErroOfx) return { ok: false, erro: `Arquivo OFX inválido: ${e.message}` };
      throw e;
    }
  }

  // 4. As transações.
  const { gravadas, duplicadas, rejeitadas, motivosRejeicao } = await gravarTransacoes(tenantId, empresaId, agenciaId, lote.id, leitura.transacoes, leitura.semHistorico);

  // 5. O saldo declarado (só o OFX traz) contra o lote anterior da conta.
  let alertaSaldo: string | null = null;
  if (leitura.saldoDeclarado && leitura.dataSaldo) {
    const ancora = await prisma.coreImportacao.findFirst({
      where: { empresaId, agenciaId, deletedAt: null, canceladaEm: null, dataSaldoDeclarado: { not: null, lt: dataDoDia(leitura.dataSaldo) } },
      orderBy: { dataSaldoDeclarado: "desc" },
      select: { saldoDeclarado: true, dataSaldoDeclarado: true },
    });
    if (ancora?.saldoDeclarado && ancora.dataSaldoDeclarado) {
      alertaSaldo = conferirFechamento({
        saldoAnterior: decDoBanco(ancora.saldoDeclarado),
        dataAnterior: dia(ancora.dataSaldoDeclarado),
        // O movimento é o de TODAS as transações lidas do arquivo, não só as novas: reenvio parcial não acusa diferença.
        movimento: somaTodos(leitura.transacoes.map((t) => t.valor)),
        saldoDeclarado: leitura.saldoDeclarado,
        dataDeclarada: leitura.dataSaldo,
      });
    }
  }

  await prisma.coreImportacao.update({
    where: { id: lote.id },
    data: {
      totalNoArquivo: leitura.totalNoArquivo, importadas: gravadas, duplicadas, rejeitadas,
      saldoDeclarado: leitura.saldoDeclarado ? paraBanco(leitura.saldoDeclarado) : null,
      dataSaldoDeclarado: leitura.dataSaldo ? dataDoDia(leitura.dataSaldo) : null,
      alertaSaldo,
    },
  });

  return {
    ok: true,
    valor: {
      importacaoId: lote.id, totalNoArquivo: leitura.totalNoArquivo, importadas: gravadas, duplicadas, erros: leitura.erros.length,
      rejeitadas, motivosRejeicao, errosDeLeitura: leitura.erros, alertaSaldo, identidadeConfirmada: conferencia.estado === "CONFIRMAR",
    },
  };
}

// ─── Planilha manual (no lugar do extrato do banco, 09/12/2026) ─────────────

export type PreviaDaPlanilhaManual =
  | { valido: false; erros: ErroDaLinha[] }
  | {
      valido: true;
      avisos: string[];
      lancamentos: number;
      periodoInicio: string;
      periodoFim: string;
      totalEntradas: string;
      totalSaidas: string;
      saldoInicial: string | null;
      saldoFinal: string | null;
      saldoConferido: boolean;
      /** Importar por cima do extrato do banco duplica tudo, e a chave de duplicidade não pega (origens diferentes). */
      transacoesExistentesNoPeriodo: number;
    };

const dataBr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/**
 * Valida a planilha e resume o que ela traria, sem gravar nada (`POST /planilha-manual/previa` do original).
 * A recusa não é erro: a tela precisa da lista inteira para a pessoa corrigir tudo de uma vez.
 */
export async function previaDaPlanilhaManual(
  tenantId: string,
  empresaId: string,
  agenciaId: string,
  nomeArquivo: string,
  bytes: Uint8Array,
): Promise<Resultado<PreviaDaPlanilhaManual>> {
  if (!(await empresaDoTenant(tenantId, empresaId))) return falha(NAO_ENCONTRADA);
  const prisma = getPrisma();
  if (!(await prisma.coreAgencia.findFirst({ where: { id: agenciaId, tenantId, empresaId, deletedAt: null }, select: { id: true } }))) {
    return falha("Conta bancária não encontrada nesta empresa.");
  }
  let lida: PlanilhaManualLida;
  try {
    lida = lerPlanilhaManual(bytes, nomeArquivo);
  } catch (e) {
    if (e instanceof PlanilhaManualInvalida) return ok({ valido: false, erros: e.erros });
    throw e;
  }
  const existentes = await prisma.coreTransacao.count({
    where: { tenantId, empresaId, agenciaId, deletedAt: null, data: { gte: dataDoDia(lida.periodoInicio), lte: dataDoDia(lida.periodoFim) } },
  });
  const avisos = [...lida.avisos];
  if (existentes) {
    avisos.unshift(
      `A conta já tem ${existentes} transação(ões) entre ${dataBr(lida.periodoInicio)} e ${dataBr(lida.periodoFim)}. Se elas vieram do extrato do banco, importar a planilha vai DUPLICAR os lançamentos: desfaça a importação anterior em Importações antes.`,
    );
  }
  if (await arquivoJaImportado(empresaId, hashDoArquivo(bytes))) avisos.unshift("Este mesmo arquivo já foi importado.");
  return ok({
    valido: true,
    avisos,
    lancamentos: lida.transacoes.length,
    periodoInicio: lida.periodoInicio,
    periodoFim: lida.periodoFim,
    totalEntradas: fixo(lida.totalEntradas, 2),
    totalSaidas: fixo(lida.totalSaidas, 2),
    saldoInicial: lida.saldoInicial ? fixo(lida.saldoInicial, 2) : null,
    saldoFinal: lida.saldoFinal ? fixo(lida.saldoFinal, 2) : null,
    saldoConferido: lida.saldoConferido,
    transacoesExistentesNoPeriodo: existentes,
  });
}

/** O que a auditoria guarda da planilha manual, além do resultado: quem confirmou já está no registro. */
export type ResumoDaPlanilhaManual = { lancamentos: number; periodo: [string, string]; saldoConferido: boolean; conta: string; arquivoHash: string };

/**
 * Importa a planilha manual (`executar_importacao_planilha_manual` do original). Lê de novo (a prévia pode ter
 * sido de outro arquivo), recusa o arquivo já importado, abre o lote como `planilha_manual` e grava sem a recusa
 * do valor no histórico. Sem conferência da conta: a planilha não traz banco, agência nem conta; quem escolhe a
 * conta é a pessoa, e a confirmação de que conferiu com o extrato do banco (`cienteDoRisco`) é obrigatória.
 */
export async function importarPlanilhaManual(
  tenantId: string,
  userId: string,
  empresaId: string,
  agenciaId: string,
  nomeArquivo: string,
  bytes: Uint8Array,
  cienteDoRisco: boolean,
): Promise<Resultado<ResultadoDaImportacao & { resumo: ResumoDaPlanilhaManual }>> {
  if (!cienteDoRisco) return falha("Confirme que conferiu a planilha com o extrato do banco antes de importar.");
  if (!(await empresaDoTenant(tenantId, empresaId))) return falha(NAO_ENCONTRADA);
  const prisma = getPrisma();
  const agencia = await prisma.coreAgencia.findFirst({ where: { id: agenciaId, tenantId, empresaId, deletedAt: null } });
  if (!agencia) return falha("Conta bancária não encontrada nesta empresa.");
  let lida: PlanilhaManualLida;
  try {
    lida = lerPlanilhaManual(bytes, nomeArquivo);
  } catch (e) {
    if (e instanceof PlanilhaManualInvalida) return falha(e.message);
    throw e;
  }
  const hashArquivo = hashDoArquivo(bytes);
  const jaImportado = await arquivoJaImportado(empresaId, hashArquivo);
  if (jaImportado) return falha(jaImportado);

  const lote = await prisma.coreImportacao.create({
    data: { tenantId, empresaId, agenciaId, nomeArquivo: corta(nomeArquivo || "sem-nome", 255), hashArquivo, criadoPorId: userId, origem: "planilha_manual" },
    select: { id: true },
  });
  const r = await gravarTransacoes(tenantId, empresaId, agenciaId, lote.id, lida.transacoes, () => "PLANILHA MANUAL", { conferirValorNoHistorico: false });
  await prisma.coreImportacao.update({
    where: { id: lote.id },
    data: { totalNoArquivo: lida.transacoes.length, importadas: r.gravadas, duplicadas: r.duplicadas, rejeitadas: r.rejeitadas },
  });
  return ok({
    importacaoId: lote.id, totalNoArquivo: lida.transacoes.length, importadas: r.gravadas, duplicadas: r.duplicadas, erros: 0,
    rejeitadas: r.rejeitadas, motivosRejeicao: r.motivosRejeicao, errosDeLeitura: [], alertaSaldo: null, identidadeConfirmada: false,
    resumo: {
      lancamentos: lida.transacoes.length,
      periodo: [lida.periodoInicio, lida.periodoFim],
      saldoConferido: lida.saldoConferido,
      conta: descricaoDaAgencia(agencia),
      arquivoHash: hashArquivo,
    },
  });
}

export async function listarImportacoes(tenantId: string, empresaId: string) {
  if (!(await empresaDoTenant(tenantId, empresaId))) return [];
  return getPrisma().coreImportacao.findMany({
    where: { tenantId, empresaId, deletedAt: null },
    select: {
      id: true, nomeArquivo: true, createdAt: true, totalNoArquivo: true, importadas: true, duplicadas: true, rejeitadas: true,
      canceladaEm: true, motivoCancelamento: true, alertaSaldo: true, saldoDeclarado: true, dataSaldoDeclarado: true, origem: true, driveFileId: true,
      agencia: { select: { bancoSigla: true, agencia: true, numero: true, digito: true } },
      _count: { select: { transacoes: { where: { deletedAt: null } } } },
    },
    orderBy: { createdAt: "desc" },
    take: 200,
  });
}

/**
 * Desfaz um envio inteiro: cancela o lançamento de cada transação classificada (que volta a ser
 * pendente e sai da fila do automático), e só então apaga a transação. Na ordem inversa ficaria, no
 * meio, uma transação apagada com partidas vivas no razão.
 */
export async function desfazerImportacao(
  tenantId: string,
  userId: string,
  empresaId: string,
  importacaoId: string,
  motivo: string,
): Promise<Resultado<{ nome: string; transacoes: number; lancamentos: number }>> {
  if (!(await empresaDoTenant(tenantId, empresaId))) return falha(NAO_ENCONTRADA);
  const texto = motivo.trim();
  if (texto.length < 3) return falha("Diga por que a importação está sendo desfeita.");
  const prisma = getPrisma();
  return prisma.$transaction(
    async (tx) => {
      const lote = await tx.coreImportacao.findFirst({ where: { id: importacaoId, tenantId, empresaId, deletedAt: null } });
      if (!lote) return falha<{ nome: string; transacoes: number; lancamentos: number }>("Importação não encontrada.");
      if (lote.canceladaEm) return falha<{ nome: string; transacoes: number; lancamentos: number }>("Esta importação já foi desfeita.");
      const transacoes = await tx.coreTransacao.findMany({ where: { importacaoId, empresaId, deletedAt: null }, select: { id: true, hashDedup: true } });
      const agora = new Date();
      let lancamentos = 0;
      for (const t of transacoes) {
        const { partidas } = await cancelarLancamento(tx, { tenantId, empresaId }, t.id, `Importação cancelada: ${texto}`, userId);
        lancamentos += partidas / 2;
      }
      // A transação sai e solta o hash: o mesmo extrato pode entrar de novo (o fluxo de conserto).
      await tx.coreTransacao.updateMany({ where: { id: { in: transacoes.map((t) => t.id) } }, data: { deletedAt: agora, hashAtivo: null } });
      await tx.coreImportacao.update({ where: { id: lote.id }, data: { canceladaEm: agora, canceladaPorId: userId, motivoCancelamento: corta(texto, 300) } });
      return ok({ nome: lote.nomeArquivo, transacoes: transacoes.length, lancamentos });
    },
    { timeout: 60_000 },
  );
}

/** Para a conferência da conta, o original decide pelo conteúdo: nem zip nem OLE é texto (CSV). */
/**
 * O texto de uma célula do cabeçalho da planilha (`_texto_celula`). No .xls do Itaú Empresas a célula
 * "Agência" é numérica e chega como 8488.0: com o `str` do Python o ponto entrava no número e a
 * agência virava 84880 na conferência — o extrato da conta certa era recusado (07/12/2026).
 */
function textoDaCelula(c: Celula): string {
  if (c !== null && typeof c !== "string" && c.tipo === "float" && Number.isInteger(c.valor)) return String(c.valor);
  return strPy(c);
}

function ehTexto(bytes: Uint8Array): boolean {
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) return false;
  return !(bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0);
}
