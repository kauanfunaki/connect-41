import "server-only";

// O ConcilPro no servidor (Bloco D, Fase D3b, 30/11/2026): porte de `src/api/v1/concilpro.py` do Contábil
// Core, com o banco. A parte pura (a gravação do Razão lido, a conciliação FIFO, o reenvio, as respostas das
// consultas e as linhas das exportações) está em `concilpro/servico.ts`; a leitura do arquivo, em
// `concilpro/razao.ts` (D3a).
//
// - Envio (`upload_arquivo`): o SHA-256 dos bytes identifica o arquivo na empresa. Numa transação que trava a
//   linha da empresa (`FOR UPDATE`, para dois envios do mesmo arquivo não passarem os dois), o arquivo novo
//   nasce "PROCESSANDO"; o repetido segue `decidirReenvio` (já em processamento, recusado, ou reprocessado,
//   apagando o que foi lido dele antes). O arquivo vai para o disco (`originaisConcilpro.ts`), apagado se a
//   transação não vingar.
// - Processamento (`_processar_arquivo_background`): roda depois da resposta (`after`, o `BackgroundTasks` do
//   original), fora de qualquer transação na leitura, com a IA do escritório atrás da chave e com o orçamento
//   do arquivo. A gravação é UMA transação que trava a linha do arquivo e só grava se ele ainda estiver na
//   mesma tentativa ("PROCESSANDO" e o mesmo `updatedAt`): o resultado de um processamento vencido é
//   descartado. A falha vira "ERRO", com a frase.
// - Consultas e exportações: toda leitura confere tenant e empresa (`empresaDoTenant`) e o registro DESTA
//   empresa; id de outro escritório ou de outra empresa é "não encontrado".
// - Auditoria: a rota registra o envio (o original só escrevia no log).

import { randomUUID } from "node:crypto";
import { getPrisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";
import { reescala, type Dec } from "../motor/decimal";
import { linhasParaCsvBr, linhasParaTxt } from "../motor/dominio";
import { planilhaDasLinhas } from "../exportacao/planilha";
import type { DependenciasDaIa } from "../ia/leituraPorIa";
import { calcularHashArquivo, detectarFormatoArquivo, type DiagnosticoDoRazao } from "../concilpro/leitor";
import { lerRazaoDeFornecedores } from "../concilpro/razao";
import {
  ARQUIVO_NAO_ENCONTRADO,
  ARQUIVO_RECEBIDO,
  COLUNAS_DO_EXCEL,
  COLUNAS_DOS_LANCAMENTOS,
  decidirReenvio,
  EM_PROCESSAMENTO,
  ESTILO_DO_CONCILPRO,
  FOLHA_DO_EXCEL,
  FOLHA_DOS_LANCAMENTOS,
  FORNECEDOR_NAO_ENCONTRADO,
  gravacaoDoRazao,
  JA_IMPORTADO,
  linhasDoExcel,
  linhasDosLancamentos,
  mensagemDaFalha,
  REPROCESSAMENTO_INICIADO,
  respostaDaFifo,
  respostaDasDivergencias,
  respostaDoFornecedor,
  respostaDoResumo,
  respostaDoStatus,
  respostaDosArquivos,
  respostaDosFornecedores,
  SEGUNDOS_DO_PROCESSAMENTO,
  type ArquivoLido,
  type FiltroDosFornecedores,
  type FormatoDosLancamentos,
  type FornecedorLido,
  type Gravacao,
  type LancamentoLido,
  type TipoDoExcel,
} from "../concilpro/servico";
import { dataDoDia, decDoBanco, dia, empresaDoTenant, NAO_ENCONTRADA, paraBanco } from "./base";
import { iaLiberadaParaDocumentos } from "./notas";
import { apagarArquivo, chaveDoArquivo, gravarArquivo, lerArquivo, type ExtensaoDoRazao } from "./originaisConcilpro";

export const ACOES_DO_CONCILPRO = {
  arquivoEnviado: "contabil.core.concilpro.arquivo.enviado", // log do upload no original
  arquivoReprocessado: "contabil.core.concilpro.arquivo.reprocessado", // "♻️ Reprocessando arquivo_id=…"
} as const;

export type Contexto = { tenantId: string; empresaId: string; userId?: string | null };
export type CodigoErroConcilpro = "NAO_ENCONTRADA" | "JA_IMPORTADO" | "INVALIDA";
export type ResultadoConcilpro<T> = { ok: true; valor: T } | { ok: false; erro: string; codigo: CodigoErroConcilpro };
export type AuditoriaDoConcilpro = { entidade: string; entidadeId: string; acao: string; dados: Record<string, unknown> };

const naoEncontrado = <T>(erro: string): ResultadoConcilpro<T> => ({ ok: false, erro, codigo: "NAO_ENCONTRADA" });

// ─── Conversões do banco ────────────────────────────────────────────────────

/** `Decimal(15,2)` do banco → Dec com as 2 casas (o `Decimal` do PostgreSQL vem sempre com a escala). */
const din = (v: Prisma.Decimal | null): Dec | null => (v === null ? null : reescala(decDoBanco(v), -2));
/** Dec → texto para `Decimal(15,2)`, arredondado como o banco (meio para longe do zero). */
const paraColuna = paraBanco;

const SELECT_DO_ARQUIVO = {
  id: true,
  nomeArquivo: true,
  status: true,
  totalFornecedores: true,
  totalLancamentos: true,
  dataInicio: true,
  dataFim: true,
  mensagemErro: true,
  diagnostico: true,
  createdAt: true,
  updatedAt: true,
} as const;

type ArquivoDoBanco = Prisma.CoreConcilproArquivoGetPayload<{ select: typeof SELECT_DO_ARQUIVO }>;
const arquivoLido = (a: ArquivoDoBanco): ArquivoLido => ({
  ...a,
  dataInicio: a.dataInicio ? dia(a.dataInicio) : null,
  dataFim: a.dataFim ? dia(a.dataFim) : null,
});

const SELECT_DO_FORNECEDOR = {
  id: true,
  ordem: true,
  codigoConta: true,
  contaContabil: true,
  nomeFornecedor: true,
  cnpj: true,
  saldoAnterior: true,
  totalDebito: true,
  totalCredito: true,
  saldoFinal: true,
  valorAPagar: true,
  statusPagamento: true,
  qtdNfsPendentes: true,
  qtdNfsParciais: true,
  divergenciaCalculo: true,
  mensagemErro: true,
} as const;

type FornecedorDoBanco = Prisma.CoreConcilproFornecedorGetPayload<{ select: typeof SELECT_DO_FORNECEDOR }>;
const fornecedorLido = (f: FornecedorDoBanco): FornecedorLido => ({
  ...f,
  saldoAnterior: din(f.saldoAnterior),
  totalDebito: din(f.totalDebito),
  totalCredito: din(f.totalCredito),
  saldoFinal: din(f.saldoFinal),
  valorAPagar: din(f.valorAPagar),
});

const SELECT_DO_LANCAMENTO = {
  id: true,
  ordem: true,
  dataLancamento: true,
  lote: true,
  historico: true,
  contaPartida: true,
  valorDebito: true,
  valorCredito: true,
  saldoAposLancamento: true,
  tipoOperacao: true,
  numeroNf: true,
  valorPagoParcial: true,
  valorSaldo: true,
  statusPagamento: true,
} as const;

type LancamentoDoBanco = Prisma.CoreConcilproLancamentoGetPayload<{ select: typeof SELECT_DO_LANCAMENTO }>;
const lancamentoLido = (l: LancamentoDoBanco): LancamentoLido => ({
  ...l,
  dataLancamento: dia(l.dataLancamento),
  valorDebito: din(l.valorDebito),
  valorCredito: din(l.valorCredito),
  saldoAposLancamento: din(l.saldoAposLancamento),
  valorPagoParcial: din(l.valorPagoParcial),
  valorSaldo: din(l.valorSaldo),
});

// ─── O envio (`upload_arquivo`) ─────────────────────────────────────────────

/** A extensão pelo conteúdo, como o leitor decide o formato. */
function extensaoDoConteudo(b: Uint8Array): ExtensaoDoRazao {
  if (b.length >= 4 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return "pdf";
  try {
    const f = detectarFormatoArquivo(b);
    return f === "XLSX" ? "xlsx" : f === "XLS" ? "xls" : f === "ZIP" ? "zip" : "bin";
  } catch {
    return "bin";
  }
}

export type RespostaDoEnvio = { arquivoId: string; status: "PROCESSANDO"; message: string };
export type Envio = { resposta: RespostaDoEnvio; processar: boolean; auditoria: AuditoriaDoConcilpro | null };

/**
 * `upload_arquivo`: o arquivo novo entra "PROCESSANDO"; o mesmo arquivo (o SHA-256 dos bytes) segue
 * `decidirReenvio`. Quando `processar` vem verdadeiro, quem chama dispara `processarArquivo` depois da resposta.
 */
export async function enviarArquivo(c: Contexto, conteudo: Uint8Array, nome: string): Promise<ResultadoConcilpro<Envio>> {
  if (!(await empresaDoTenant(c.tenantId, c.empresaId))) return naoEncontrado(NAO_ENCONTRADA);
  const hash = calcularHashArquivo(conteudo);
  const extensao = extensaoDoConteudo(conteudo);
  const nomeArquivo = [...(nome || "razao")].slice(0, 255).join("");
  let gravado: string | null = null;
  try {
    return await getPrisma().$transaction(
      async (tx): Promise<ResultadoConcilpro<Envio>> => {
        // Um envio por vez na empresa: a conferência do arquivo repetido e a gravação não se intercalam.
        await tx.$queryRaw`SELECT id FROM core_empresas WHERE id = ${c.empresaId} FOR UPDATE`;
        const existente = await tx.coreConcilproArquivo.findFirst({
          where: { tenantId: c.tenantId, empresaId: c.empresaId, hashArquivo: hash },
          select: { id: true, status: true, totalFornecedores: true, updatedAt: true },
        });
        if (existente) {
          const decisao = decidirReenvio({ status: existente.status, totalFornecedores: existente.totalFornecedores, atualizadoEm: existente.updatedAt });
          if (decisao === "processando") {
            return { ok: true, valor: { resposta: { arquivoId: existente.id, status: "PROCESSANDO", message: EM_PROCESSAMENTO }, processar: false, auditoria: null } };
          }
          if (decisao === "recusar") return { ok: false, erro: JA_IMPORTADO, codigo: "JA_IMPORTADO" };
          // ERRO, CONCLUIDO sem fornecedores ou processamento interrompido: apaga o que foi lido e processa de novo.
          const fornecedores = (await tx.coreConcilproFornecedor.findMany({ where: { empresaId: c.empresaId, arquivoId: existente.id }, select: { id: true } })).map((f) => f.id);
          if (fornecedores.length) {
            await tx.coreConcilproConciliacao.deleteMany({ where: { empresaId: c.empresaId, fornecedorId: { in: fornecedores } } });
            await tx.coreConcilproDivergencia.deleteMany({ where: { empresaId: c.empresaId, fornecedorId: { in: fornecedores } } });
            await tx.coreConcilproLancamento.deleteMany({ where: { empresaId: c.empresaId, fornecedorId: { in: fornecedores } } });
            await tx.coreConcilproFornecedor.deleteMany({ where: { empresaId: c.empresaId, arquivoId: existente.id } });
          }
          const chave = chaveDoArquivo(c.tenantId, existente.id, extensao);
          await tx.coreConcilproArquivo.update({
            where: { id: existente.id },
            data: {
              status: "PROCESSANDO",
              totalFornecedores: 0,
              totalLancamentos: 0,
              mensagemErro: null,
              empresaDoRazao: null,
              cnpjDoRazao: null,
              dataInicio: null,
              dataFim: null,
              diagnostico: Prisma.DbNull,
              storageKey: chave,
              tamanho: conteudo.length,
            },
          });
          // O mesmo hash: os bytes são os mesmos (o que veio da carga não tinha arquivo em disco).
          await gravarArquivo(c.tenantId, chave, conteudo);
          return {
            ok: true,
            valor: {
              resposta: { arquivoId: existente.id, status: "PROCESSANDO", message: REPROCESSAMENTO_INICIADO },
              processar: true,
              auditoria: {
                entidade: "CoreConcilproArquivo",
                entidadeId: existente.id,
                acao: ACOES_DO_CONCILPRO.arquivoReprocessado,
                dados: { empresa_id: c.empresaId, arquivo_id: existente.id, hash, status_anterior: existente.status, fornecedores_apagados: fornecedores.length },
              },
            },
          };
        }

        const id = randomUUID();
        const chave = chaveDoArquivo(c.tenantId, id, extensao);
        await tx.coreConcilproArquivo.create({
          data: { id, tenantId: c.tenantId, empresaId: c.empresaId, nomeArquivo, hashArquivo: hash, status: "PROCESSANDO", storageKey: chave, tamanho: conteudo.length },
        });
        gravado = chave;
        await gravarArquivo(c.tenantId, chave, conteudo);
        return {
          ok: true,
          valor: {
            resposta: { arquivoId: id, status: "PROCESSANDO", message: ARQUIVO_RECEBIDO },
            processar: true,
            auditoria: { entidade: "CoreConcilproArquivo", entidadeId: id, acao: ACOES_DO_CONCILPRO.arquivoEnviado, dados: { empresa_id: c.empresaId, arquivo_id: id, hash, tamanho: conteudo.length, formato: extensao } },
          },
        };
      },
      { timeout: 60_000, maxWait: 15_000 },
    );
  } catch (e) {
    if (gravado) await apagarArquivo(c.tenantId, gravado);
    throw e;
  }
}

// ─── O processamento (`_processar_arquivo_background`) ──────────────────────

/** O processamento de outra tentativa: o resultado é descartado, sem marcar ERRO. */
class TentativaVencida extends Error {}

/** Uma falha com a frase para a tela (o arquivo sumiu do disco). */
class FalhaComFrase extends Error {}

/** A frase da falha: a do arquivo que sumiu do disco, ou a de `mensagemDaFalha` (a recusa do leitor ou a do original). */
const fraseDaFalha = (e: unknown): string => (e instanceof FalhaComFrase ? e.message : mensagemDaFalha(e));

const TEMPO_DO_PROCESSAMENTO_MS = SEGUNDOS_DO_PROCESSAMENTO * 1000;
const LOTE = 500;

export type OpcoesDoProcessamento = { ia?: DependenciasDaIa };

/**
 * Lê o arquivo, monta a gravação (`gravacaoDoRazao`: os fornecedores, os lançamentos, a conciliação FIFO e a
 * posição) e grava tudo numa transação, só se o arquivo ainda estiver na mesma tentativa. Falha vira ERRO.
 */
export async function processarArquivo(arquivoId: string, userId: string | null, opcoes: OpcoesDoProcessamento = {}): Promise<void> {
  const prisma = getPrisma();
  let tentativa: Date | null = null;
  try {
    const a = await prisma.coreConcilproArquivo.findUnique({ where: { id: arquivoId }, select: { status: true, updatedAt: true, tenantId: true, empresaId: true, storageKey: true } });
    if (!a || a.status !== "PROCESSANDO") return;
    tentativa = a.updatedAt;
    const conteudo = a.storageKey ? await lerArquivo(a.tenantId, a.storageKey) : null;
    if (!conteudo) throw new FalhaComFrase("O arquivo deste Razão não foi encontrado no servidor. Envie de novo.");
    const quem = {
      tenantId: a.tenantId,
      documentosFinanceirosLiberados: await iaLiberadaParaDocumentos(a.tenantId),
      userId,
      empresaId: a.empresaId,
      contexto: { userId, entityType: "core_empresa", entityId: a.empresaId },
    };
    let relogio: ReturnType<typeof setTimeout> | undefined;
    const limite = new Promise<never>((_, rejeitar) => {
      relogio = setTimeout(() => rejeitar(new Error("tempo esgotado")), TEMPO_DO_PROCESSAMENTO_MS);
    });
    const lido = await Promise.race([lerRazaoDeFornecedores(new Uint8Array(conteudo), quem, { ia: opcoes.ia }), limite]).finally(() => clearTimeout(relogio));
    const gravacao = gravacaoDoRazao(lido.razao);
    await gravar(arquivoId, a.tenantId, a.empresaId, tentativa, gravacao, lido.diagnostico);
  } catch (e) {
    if (tentativa === null || e instanceof TentativaVencida) return;
    if (!(e instanceof FalhaComFrase) && !(e instanceof Error && e.name === "ValueError")) {
      console.error("[contabil-core] concilpro: processamento do arquivo", e instanceof Error ? e.name : "erro");
    }
    await prisma.coreConcilproArquivo.updateMany({ where: { id: arquivoId, status: "PROCESSANDO", updatedAt: tentativa }, data: { status: "ERRO", mensagemErro: fraseDaFalha(e) } });
  }
}

async function gravar(arquivoId: string, tenantId: string, empresaId: string, tentativa: Date, g: Gravacao, diagnostico: DiagnosticoDoRazao | null): Promise<void> {
  await getPrisma().$transaction(
    async (tx) => {
      const [linha] = await tx.$queryRaw<{ status: string; updatedAt: Date }[]>`SELECT status, updatedAt FROM core_concilpro_arquivos WHERE id = ${arquivoId} FOR UPDATE`;
      if (!linha || linha.status !== "PROCESSANDO" || new Date(linha.updatedAt).getTime() !== tentativa.getTime()) throw new TentativaVencida();
      const fornecedores = g.fornecedores.map((f) => ({ f, id: randomUUID() }));
      for (let i = 0; i < fornecedores.length; i += LOTE) {
        await tx.coreConcilproFornecedor.createMany({
          data: fornecedores.slice(i, i + LOTE).map(({ f, id }) => ({
            id,
            tenantId,
            empresaId,
            arquivoId,
            ordem: f.ordem,
            codigoConta: f.codigoConta,
            contaContabil: f.contaContabil,
            nomeFornecedor: f.nomeFornecedor,
            saldoAnterior: paraColuna(f.saldoAnterior),
            saldoAnteriorTipo: f.saldoAnteriorTipo,
            totalDebito: paraColuna(f.totalDebito),
            totalCredito: paraColuna(f.totalCredito),
            saldoFinal: paraColuna(f.saldoFinal),
            saldoFinalTipo: f.saldoFinalTipo,
            statusPagamento: f.statusPagamento,
            valorAPagar: paraColuna(f.valorAPagar),
            qtdNfsPendentes: f.qtdNfsPendentes,
            qtdNfsParciais: f.qtdNfsParciais,
            divergenciaCalculo: f.divergenciaCalculo,
            mensagemErro: f.mensagemErro,
          })),
        });
      }
      const lancamentos = fornecedores.flatMap(({ f, id }) => f.lancamentos.map((l) => ({ l, fornecedorId: id })));
      for (let i = 0; i < lancamentos.length; i += LOTE) {
        await tx.coreConcilproLancamento.createMany({
          data: lancamentos.slice(i, i + LOTE).map(({ l, fornecedorId }) => ({
            tenantId,
            empresaId,
            fornecedorId,
            ordem: l.ordem,
            dataLancamento: dataDoDia(l.dataLancamento),
            lote: l.lote,
            historico: l.historico,
            contaPartida: l.contaPartida,
            valorDebito: paraColuna(l.valorDebito),
            valorCredito: paraColuna(l.valorCredito),
            saldoAposLancamento: paraColuna(l.saldoAposLancamento),
            saldoTipo: l.saldoTipo,
            tipoOperacao: l.tipoOperacao,
            numeroNf: l.numeroNf,
            cnpjHistorico: l.cnpjHistorico,
            valorPagoParcial: paraColuna(l.valorPagoParcial),
            valorSaldo: paraColuna(l.valorSaldo),
            statusPagamento: l.statusPagamento,
            classificadoPorIa: l.classificadoPorIa,
          })),
        });
      }
      await tx.coreConcilproArquivo.update({
        where: { id: arquivoId },
        data: {
          status: "CONCLUIDO",
          empresaDoRazao: g.arquivo.empresaDoRazao,
          cnpjDoRazao: g.arquivo.cnpjDoRazao,
          dataInicio: g.arquivo.dataInicio ? dataDoDia(g.arquivo.dataInicio) : null,
          dataFim: g.arquivo.dataFim ? dataDoDia(g.arquivo.dataFim) : null,
          totalFornecedores: g.arquivo.totalFornecedores,
          totalLancamentos: g.arquivo.totalLancamentos,
          mensagemErro: null,
          diagnostico: diagnostico ? (diagnostico as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
        },
      });
    },
    { timeout: 120_000, maxWait: 15_000 },
  );
}

// ─── As consultas ───────────────────────────────────────────────────────────

async function arquivoDaEmpresa(c: Contexto, arquivoId: string): Promise<ArquivoLido | null> {
  const a = await getPrisma().coreConcilproArquivo.findFirst({ where: { id: arquivoId, tenantId: c.tenantId, empresaId: c.empresaId }, select: SELECT_DO_ARQUIVO });
  return a ? arquivoLido(a) : null;
}

async function fornecedoresDoArquivo(c: Contexto, arquivoId: string): Promise<FornecedorLido[]> {
  const fs = await getPrisma().coreConcilproFornecedor.findMany({ where: { tenantId: c.tenantId, empresaId: c.empresaId, arquivoId }, select: SELECT_DO_FORNECEDOR });
  return fs.map(fornecedorLido);
}

async function fornecedorDaEmpresa(c: Contexto, fornecedorId: string): Promise<FornecedorLido | null> {
  const f = await getPrisma().coreConcilproFornecedor.findFirst({ where: { id: fornecedorId, tenantId: c.tenantId, empresaId: c.empresaId }, select: SELECT_DO_FORNECEDOR });
  return f ? fornecedorLido(f) : null;
}

async function lancamentosDoFornecedor(c: Contexto, fornecedorId: string, tipos?: string[]): Promise<LancamentoLido[]> {
  const ls = await getPrisma().coreConcilproLancamento.findMany({
    where: { tenantId: c.tenantId, empresaId: c.empresaId, fornecedorId, ...(tipos ? { tipoOperacao: { in: tipos } } : {}) },
    select: SELECT_DO_LANCAMENTO,
    orderBy: [{ dataLancamento: "asc" }, { ordem: "asc" }],
  });
  return ls.map(lancamentoLido);
}

/** `/arquivos` */
export async function listarArquivos(c: Contexto, agora: Date = new Date()) {
  if (!(await empresaDoTenant(c.tenantId, c.empresaId))) return naoEncontrado<ReturnType<typeof respostaDosArquivos>>(NAO_ENCONTRADA);
  const as = await getPrisma().coreConcilproArquivo.findMany({ where: { tenantId: c.tenantId, empresaId: c.empresaId }, select: SELECT_DO_ARQUIVO });
  return { ok: true as const, valor: respostaDosArquivos(as.map(arquivoLido), agora) };
}

/** `/arquivos/{id}/status` */
export async function statusDoArquivo(c: Contexto, arquivoId: string, agora: Date = new Date()) {
  if (!(await empresaDoTenant(c.tenantId, c.empresaId))) return naoEncontrado<ReturnType<typeof respostaDoStatus>>(NAO_ENCONTRADA);
  const a = await arquivoDaEmpresa(c, arquivoId);
  if (!a) return naoEncontrado<ReturnType<typeof respostaDoStatus>>(ARQUIVO_NAO_ENCONTRADO);
  return { ok: true as const, valor: respostaDoStatus(a, agora) };
}

/** `/resumo/{id}` */
export async function resumoDoArquivo(c: Contexto, arquivoId: string) {
  if (!(await empresaDoTenant(c.tenantId, c.empresaId))) return naoEncontrado<ReturnType<typeof respostaDoResumo>>(NAO_ENCONTRADA);
  const a = await arquivoDaEmpresa(c, arquivoId);
  if (!a) return naoEncontrado<ReturnType<typeof respostaDoResumo>>(ARQUIVO_NAO_ENCONTRADO);
  return { ok: true as const, valor: respostaDoResumo(a, await fornecedoresDoArquivo(c, arquivoId)) };
}

/** `/fornecedores` (o original não confere se o arquivo existe: o de outra empresa só não tem fornecedores). */
export async function listarFornecedores(c: Contexto, filtro: FiltroDosFornecedores & { arquivoId: string }) {
  if (!(await empresaDoTenant(c.tenantId, c.empresaId))) return naoEncontrado<ReturnType<typeof respostaDosFornecedores>>(NAO_ENCONTRADA);
  return { ok: true as const, valor: respostaDosFornecedores(await fornecedoresDoArquivo(c, filtro.arquivoId), filtro) };
}

/** `/fornecedores/{id}` */
export async function fornecedorDetalhado(c: Contexto, fornecedorId: string) {
  if (!(await empresaDoTenant(c.tenantId, c.empresaId))) return naoEncontrado<ReturnType<typeof respostaDoFornecedor>>(NAO_ENCONTRADA);
  const f = await fornecedorDaEmpresa(c, fornecedorId);
  if (!f) return naoEncontrado<ReturnType<typeof respostaDoFornecedor>>(FORNECEDOR_NAO_ENCONTRADO);
  return { ok: true as const, valor: respostaDoFornecedor(f, await lancamentosDoFornecedor(c, fornecedorId)) };
}

/** `/fornecedores/{id}/conciliacao-fifo` */
export async function conciliacaoFifo(c: Contexto, fornecedorId: string) {
  if (!(await empresaDoTenant(c.tenantId, c.empresaId))) return naoEncontrado<ReturnType<typeof respostaDaFifo>>(NAO_ENCONTRADA);
  const f = await fornecedorDaEmpresa(c, fornecedorId);
  if (!f) return naoEncontrado<ReturnType<typeof respostaDaFifo>>(FORNECEDOR_NAO_ENCONTRADO);
  return { ok: true as const, valor: respostaDaFifo(await lancamentosDoFornecedor(c, fornecedorId, ["COMPRA", "PAGAMENTO"])) };
}

/** `/divergencias` */
export async function listarDivergencias(c: Contexto, arquivoId: string) {
  if (!(await empresaDoTenant(c.tenantId, c.empresaId))) return naoEncontrado<ReturnType<typeof respostaDasDivergencias>>(NAO_ENCONTRADA);
  const fornecedores = new Set(
    (await getPrisma().coreConcilproFornecedor.findMany({ where: { tenantId: c.tenantId, empresaId: c.empresaId, arquivoId }, select: { id: true } })).map((f) => f.id),
  );
  const ds = fornecedores.size
    ? await getPrisma().coreConcilproDivergencia.findMany({
        where: { tenantId: c.tenantId, empresaId: c.empresaId, fornecedorId: { in: [...fornecedores] }, resolvido: false },
        select: { id: true, ordem: true, fornecedorId: true, tipo: true, severidade: true, descricao: true, diferenca: true, resolvido: true, createdAt: true },
      })
    : [];
  return { ok: true as const, valor: respostaDasDivergencias(ds.map((d) => ({ ...d, diferenca: din(d.diferenca) })), fornecedores) };
}

// ─── As exportações ─────────────────────────────────────────────────────────

export type ArquivoExportado = { bytes: Uint8Array; tipoDeMidia: string; nome: string };

const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** `/export/excel/{id}`: a planilha dos fornecedores do arquivo (todos, em aberto ou com divergência). */
export async function exportarExcel(c: Contexto, arquivoId: string, tipo: TipoDoExcel): Promise<ResultadoConcilpro<ArquivoExportado>> {
  if (!(await empresaDoTenant(c.tenantId, c.empresaId))) return naoEncontrado(NAO_ENCONTRADA);
  if (!(await arquivoDaEmpresa(c, arquivoId))) return naoEncontrado(ARQUIVO_NAO_ENCONTRADO);
  const linhas = linhasDoExcel(await fornecedoresDoArquivo(c, arquivoId), tipo);
  const bytes = await planilhaDasLinhas(linhas, COLUNAS_DO_EXCEL, FOLHA_DO_EXCEL, ESTILO_DO_CONCILPRO);
  return { ok: true, valor: { bytes, tipoDeMidia: XLSX, nome: `conciliacao_${tipo}.xlsx` } };
}

/** `/export/lancamentos/{id}`: os lançamentos do arquivo no layout de importação contábil (XLSX, CSV ou TXT). */
export async function exportarLancamentos(c: Contexto, arquivoId: string, formato: FormatoDosLancamentos): Promise<ResultadoConcilpro<ArquivoExportado>> {
  if (!(await empresaDoTenant(c.tenantId, c.empresaId))) return naoEncontrado(NAO_ENCONTRADA);
  if (!(await arquivoDaEmpresa(c, arquivoId))) return naoEncontrado(ARQUIVO_NAO_ENCONTRADO);
  const ls = await getPrisma().coreConcilproLancamento.findMany({
    where: { tenantId: c.tenantId, empresaId: c.empresaId, fornecedor: { arquivoId, empresaId: c.empresaId } },
    select: { ...SELECT_DO_LANCAMENTO, fornecedor: { select: { codigoConta: true, nomeFornecedor: true } } },
  });
  const linhas = linhasDosLancamentos(ls.map(({ fornecedor, ...l }) => ({ ...lancamentoLido(l), codigoConta: fornecedor.codigoConta, nomeFornecedor: fornecedor.nomeFornecedor })));
  const nome = `lancamentos_importacao_${arquivoId}.${formato}`;
  if (formato === "csv") return { ok: true, valor: { bytes: new TextEncoder().encode(linhasParaCsvBr(linhas, COLUNAS_DOS_LANCAMENTOS)), tipoDeMidia: "text/csv; charset=utf-8", nome } };
  if (formato === "txt") return { ok: true, valor: { bytes: new TextEncoder().encode(linhasParaTxt(linhas, COLUNAS_DOS_LANCAMENTOS)), tipoDeMidia: "text/plain; charset=utf-8", nome } };
  const bytes = await planilhaDasLinhas(linhas, COLUNAS_DOS_LANCAMENTOS, FOLHA_DOS_LANCAMENTOS, ESTILO_DO_CONCILPRO);
  return { ok: true, valor: { bytes, tipoDeMidia: XLSX, nome } };
}
