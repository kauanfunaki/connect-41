// Testes-gabarito do serviço do ConcilPro (porte de `src/api/v1/concilpro.py` e de
// `src/domain/concilpro/conciliacao_intel.py`; Bloco D, Fase D3b, 30/11/2026).
//
// `gabarito/servico/servico-*.json` foi gerado por `scripts/contabil-core/gabarito_concilpro_servico.py`: as
// chamadas das rotas feitas pela suíte do original e as funções puras que ela chama, o processamento do envio
// (o Razão lido inventado, os casos da conciliação FIFO e os arquivos fictícios da D3a lidos com a IA
// desligada), o envio repetido em cada estado, as consultas e as exportações em mundos inventados e as chamadas
// diretas. Aqui o banco é simulado pela entrada (só as linhas da empresa, como o servidor lê), e a resposta sai
// das mesmas funções que o servidor usa. As divergências deliberadas são contadas uma a uma.

import ExcelJS from "exceljs";
import { readdirSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { afterAll, describe, expect, test, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { compara, dec, fixo, texto as textoDec, type Dec } from "../motor/decimal";
import { linhasParaCsv, linhasParaTxt } from "../motor/dominio";
import { planilhaDasLinhas } from "../exportacao/planilha";
import { lerRazaoDeFornecedores } from "./razao";
import { deduplicarHistoricoLinha, type FornecedorDoRazao, type LancamentoDoRazao, type RazaoDeFornecedores } from "./leitor";
import {
  ARQUIVO_NAO_ENCONTRADO,
  calcularPosicaoFornecedor,
  celulaTextoSegura,
  COLUNAS_DO_EXCEL,
  COLUNAS_DOS_LANCAMENTOS,
  converterDataBr,
  decidirReenvio,
  EM_PROCESSAMENTO,
  ESTILO_DO_CONCILPRO,
  FALHA_NO_PROCESSAMENTO,
  FOLHA_DO_EXCEL,
  FOLHA_DOS_LANCAMENTOS,
  FORNECEDOR_NAO_ENCONTRADO,
  gravacaoDoRazao,
  JA_IMPORTADO,
  linhasDoExcel,
  linhasDosLancamentos,
  mensagemDaFalha,
  moeda,
  processamentoExpirado,
  RecusaDoBanco,
  REPROCESSAMENTO_INICIADO,
  ARQUIVO_RECEBIDO,
  respostaDaFifo,
  respostaDasDivergencias,
  respostaDoFornecedor,
  respostaDoResumo,
  respostaDoStatus,
  respostaDosArquivos,
  respostaDosFornecedores,
  saldoAnteriorAssinado,
  SEGUNDOS_DO_PROCESSAMENTO,
  valorDaColuna,
  conciliarFornecedor,
  type ArquivoLido,
  type DivergenciaLida,
  type FornecedorLido,
  type Gravacao,
  type LancamentoLido,
  type TipoDoExcel,
  type FormatoDosLancamentos,
} from "./servico";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Caso = { id: number; tipo: string; origem: "suite" | "inventado" | "arquivo" | "direto"; entrada: any; saida: any };

const PASTA = path.join(__dirname, "gabarito", "servico");
const PASTA_D3A = path.join(__dirname, "gabarito");
const casos: Caso[] = readdirSync(PASTA)
  .filter((n) => /^servico-\d+\.json$/.test(n))
  .flatMap((n) => JSON.parse(readFileSync(path.join(PASTA, n), "utf8")) as Caso[]);
const mundos: Record<string, any> = JSON.parse(readFileSync(path.join(PASTA, "servico-mundos.json"), "utf8"));
const doTipo = (...tipos: string[]) => casos.filter((c) => tipos.includes(c.tipo));

/** As divergências deliberadas, contadas uma a uma (ver "Fase D3b" em docs/CONTABIL-CORE.md). */
const divergencias = {
  /** O ERRO do processamento mostra a recusa do leitor (formato, PDF que não abre), não a frase genérica. */
  mensagemDaRecusa: 0,
  /** O reenvio do arquivo em processamento (PROCESSANDO sem fornecedores) não reprocessa enquanto não passa do prazo. */
  reenvioEmAndamento: 0,
};

/** O `Decimal(15,2)` como o banco devolve: com as 2 casas. */
const d2 = (v: string | null | undefined): Dec | null => (v === null || v === undefined ? null : valorDaColuna(dec(v)));
const coluna = (d: Dec) => fixo(valorDaColuna(d), 2);

// ─── Conversões ─────────────────────────────────────────────────────────────

function razaoDaEntrada(d: any): RazaoDeFornecedores {
  return {
    hashArquivo: d.hash_arquivo,
    empresa: d.empresa,
    cnpj: d.cnpj,
    periodoInicio: d.periodo_inicio,
    periodoFim: d.periodo_fim,
    totalFornecedores: d.total_fornecedores,
    totalLancamentos: d.total_lancamentos,
    fornecedores: d.fornecedores.map(
      (f: any): FornecedorDoRazao => ({
        codigoConta: f.codigo_conta,
        contaContabil: f.conta_contabil,
        nomeFornecedor: f.nome_fornecedor,
        saldoAnterior: dec(f.saldo_anterior),
        saldoAnteriorTipo: f.saldo_anterior_tipo,
        totalDebito: dec(f.total_debito),
        totalCredito: dec(f.total_credito),
        conciliacaoIa: [],
        resumoIa: new Map(),
        validacaoIa: new Map(),
        lancamentos: f.lancamentos.map(
          (l: any): LancamentoDoRazao => ({
            dataLancamento: l.data_lancamento,
            lote: l.lote,
            historico: l.historico,
            contaPartida: l.conta_partida,
            valorDebito: dec(l.valor_debito),
            valorCredito: dec(l.valor_credito),
            saldoAposLancamento: dec(l.saldo_apos_lancamento),
            saldoTipo: l.saldo_tipo,
            tipoOperacao: l.tipo_operacao,
            numeroNf: l.numero_nf,
            cnpjHistorico: l.cnpj_historico,
            classificacaoIncerta: l.classificacao_incerta,
            classificadoPorIa: l.classificado_por_ia,
          }),
        ),
      }),
    ),
  };
}

/** O que ficou gravado, como o gabarito o despeja (o dinheiro como a coluna guarda). */
function gravado(g: Gravacao) {
  return {
    status: "CONCLUIDO",
    mensagem_erro: null,
    empresa: g.arquivo.empresaDoRazao,
    cnpj_empresa: g.arquivo.cnpjDoRazao,
    data_inicio: g.arquivo.dataInicio,
    data_fim: g.arquivo.dataFim,
    total_fornecedores: g.arquivo.totalFornecedores,
    total_lancamentos: g.arquivo.totalLancamentos,
    fornecedores: g.fornecedores.map((f) => ({
      codigo_conta: f.codigoConta,
      conta_contabil: f.contaContabil,
      nome_fornecedor: f.nomeFornecedor,
      cnpj: null,
      saldo_anterior: coluna(f.saldoAnterior),
      saldo_anterior_tipo: f.saldoAnteriorTipo,
      total_debito: coluna(f.totalDebito),
      total_credito: coluna(f.totalCredito),
      saldo_final: coluna(f.saldoFinal),
      saldo_final_tipo: f.saldoFinalTipo,
      status_pagamento: f.statusPagamento,
      valor_a_pagar: coluna(f.valorAPagar),
      qtd_nfs_pendentes: f.qtdNfsPendentes,
      qtd_nfs_parciais: f.qtdNfsParciais,
      divergencia_calculo: f.divergenciaCalculo,
      mensagem_erro: f.mensagemErro,
      lancamentos: f.lancamentos.map((l) => ({
        data_lancamento: l.dataLancamento,
        lote: l.lote,
        historico: l.historico,
        conta_partida: l.contaPartida,
        valor_debito: coluna(l.valorDebito),
        valor_credito: coluna(l.valorCredito),
        saldo_apos_lancamento: coluna(l.saldoAposLancamento),
        saldo_tipo: l.saldoTipo,
        tipo_operacao: l.tipoOperacao,
        numero_nf: l.numeroNf,
        cnpj_historico: l.cnpjHistorico,
        valor_pago_parcial: coluna(l.valorPagoParcial),
        valor_saldo: coluna(l.valorSaldo),
        status_pagamento: l.statusPagamento,
        classificado_por_ia: l.classificadoPorIa,
      })),
    })),
  };
}

const naoEsta = (x: any) => x.empresa !== "esta";
const instante = (iso: string) => new Date(`${iso}Z`);

/** O relógio das consultas: as linhas acabaram de ser atualizadas (nenhum processamento passou do prazo). */
const AGORA = new Date(Date.UTC(2030, 0, 1));

function arquivoLido(a: any): ArquivoLido {
  const criado = instante(a.created_at);
  return {
    id: String(a.id),
    nomeArquivo: a.nome_arquivo,
    status: a.status,
    totalFornecedores: a.total_fornecedores,
    totalLancamentos: a.total_lancamentos,
    dataInicio: a.data_inicio,
    dataFim: a.data_fim,
    mensagemErro: a.mensagem_erro,
    diagnostico: null,
    createdAt: criado,
    updatedAt: AGORA,
  };
}

const fornecedorLido = (f: any): FornecedorLido => ({
  id: String(f.id),
  ordem: f.id,
  codigoConta: f.codigo_conta,
  contaContabil: f.conta_contabil,
  nomeFornecedor: f.nome_fornecedor,
  cnpj: f.cnpj,
  saldoAnterior: d2(f.saldo_anterior),
  totalDebito: d2(f.total_debito),
  totalCredito: d2(f.total_credito),
  saldoFinal: d2(f.saldo_final),
  valorAPagar: d2(f.valor_a_pagar),
  statusPagamento: f.status_pagamento,
  qtdNfsPendentes: f.qtd_nfs_pendentes,
  qtdNfsParciais: f.qtd_nfs_parciais,
  divergenciaCalculo: f.divergencia_calculo,
  mensagemErro: f.mensagem_erro,
});

const lancamentoLido = (l: any): LancamentoLido => ({
  id: String(l.id),
  ordem: l.id,
  dataLancamento: l.data_lancamento,
  lote: l.lote,
  historico: l.historico,
  contaPartida: l.conta_partida,
  valorDebito: d2(l.valor_debito),
  valorCredito: d2(l.valor_credito),
  saldoAposLancamento: d2(l.saldo_apos_lancamento),
  tipoOperacao: l.tipo_operacao,
  numeroNf: l.numero_nf,
  valorPagoParcial: d2(l.valor_pago_parcial),
  valorSaldo: d2(l.valor_saldo),
  statusPagamento: l.status_pagamento,
});

const divergenciaLida = (d: any): DivergenciaLida => ({
  id: String(d.id),
  ordem: d.id,
  fornecedorId: d.fornecedor_id === null ? null : String(d.fornecedor_id),
  tipo: d.tipo,
  severidade: d.severidade,
  descricao: d.descricao,
  diferenca: d2(d.diferenca),
  resolvido: d.resolvido,
  createdAt: instante(d.created_at),
});

/** A resposta do porte com as chaves do original (snake_case) e os ids numéricos do gabarito. */
function comoOriginal(v: unknown, chave = ""): unknown {
  if (Array.isArray(v)) return v.map((x) => comoOriginal(x, chave));
  if (v && typeof v === "object") {
    return Object.fromEntries(
      Object.entries(v as Record<string, unknown>).map(([k, x]) => {
        const snake = k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
        return [snake, comoOriginal(x, snake)];
      }),
    );
  }
  if ((chave === "id" || chave === "fornecedor_id") && typeof v === "string") return Number(v);
  return v;
}

/** O servidor sobre o mundo: as linhas DESTA empresa, como `servidor/concilpro.ts` as lê. */
function servidor(m: any) {
  const arquivos = m.arquivos.filter((a: any) => !naoEsta(a));
  const fornecedores = m.fornecedores.filter((f: any) => !naoEsta(f));
  const lancamentos = m.lancamentos.filter((l: any) => !naoEsta(l));
  return {
    arquivo: (id: number) => arquivos.find((a: any) => a.id === id) ?? null,
    fornecedor: (id: number) => fornecedores.find((f: any) => f.id === id) ?? null,
    arquivos: arquivos.map(arquivoLido) as ArquivoLido[],
    fornecedoresDo: (arquivoId: number) => fornecedores.filter((f: any) => f.arquivo_id === arquivoId).map(fornecedorLido) as FornecedorLido[],
    lancamentosDo: (fornecedorId: number) => lancamentos.filter((l: any) => l.fornecedor_id === fornecedorId).map(lancamentoLido) as LancamentoLido[],
    divergencias: m.divergencias.filter((d: any) => !naoEsta(d) && d.resolvido === false).map(divergenciaLida) as DivergenciaLida[],
    lancamentosDoArquivo: (arquivoId: number) =>
      lancamentos
        .filter((l: any) => fornecedores.some((f: any) => f.id === l.fornecedor_id && f.arquivo_id === arquivoId))
        .map((l: any) => {
          const f = fornecedores.find((x: any) => x.id === l.fornecedor_id);
          return { ...lancamentoLido(l), codigoConta: f.codigo_conta, nomeFornecedor: f.nome_fornecedor };
        }),
  };
}

// ─── A planilha lida de volta ───────────────────────────────────────────────

async function despejo(conteudo: Uint8Array) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(conteudo as unknown as ArrayBuffer);
  return wb.worksheets.map((ws) => {
    const linhas: (string | number | null)[][] = [];
    const negrito: string[] = [];
    const formatos: [string, string][] = [];
    for (let r = 1; r <= ws.rowCount; r++) {
      const row = ws.getRow(r);
      const valores: (string | number | null)[] = [];
      for (let k = 1; k <= row.cellCount; k++) {
        const c = row.getCell(k);
        if (c.font?.bold) negrito.push(c.address);
        if (c.numFmt && c.numFmt !== "General") formatos.push([c.address, c.numFmt]);
        const v = c.value;
        if (v === null || v === undefined) valores.push(null);
        else if (typeof v === "number") valores.push(v === 0 ? 0 : v);
        else if (typeof v === "string") valores.push(v);
        else throw new Error(`valor inesperado em ${c.address}`);
      }
      while (valores.length && valores[valores.length - 1] === null) valores.pop();
      linhas.push(valores);
    }
    while (linhas.length && linhas[linhas.length - 1].length === 0) linhas.pop();
    const cabecalho = linhas.length
      ? Array.from({ length: ws.getRow(1).cellCount }, (_, i) => {
          const c = ws.getRow(1).getCell(i + 1);
          const fill = c.fill as ExcelJS.FillPattern | undefined;
          return { cor: c.font?.color?.argb?.slice(-6) ?? null, fundo: fill?.fgColor?.argb?.slice(-6) ?? null, preenchimento: fill?.pattern ?? null };
        })
      : [];
    const larguras = Array.from({ length: ws.columnCount }, (_, i) => ws.getColumn(i + 1).width ?? null);
    return { titulo: ws.name, linhas, negrito, formatos, cabecalho, larguras };
  });
}

// ─── O processamento ────────────────────────────────────────────────────────

describe("processamento: do Razão lido ao que fica gravado (gravação, conciliação FIFO e posição)", () => {
  const inventados = doTipo("processar").filter((c) => c.origem === "inventado");
  test("há casos", () => expect(inventados.length).toBeGreaterThan(250));
  test.each(inventados.map((c) => [c.id, c]))("caso %i", (_id, c) => {
    const r = razaoDaEntrada(c.entrada.dados);
    let g: Gravacao;
    try {
      g = gravacaoDoRazao(r, { comoOriginal: true });
    } catch (e) {
      expect(e, `caso ${c.id}`).toBeInstanceOf(RecusaDoBanco);
      expect(c.saida.status).toBe("ERRO");
      expect(c.saida.mensagem_erro).toBe(FALHA_NO_PROCESSAMENTO);
      expect(mensagemDaFalha(e)).toBe(FALHA_NO_PROCESSAMENTO);
      expect(c.saida.fornecedores).toEqual([]);
      return;
    }
    expect(JSON.stringify(gravado(g), null, 1), `caso ${c.id}`).toBe(JSON.stringify(c.saida, null, 1));
  });
});

describe("processamento dos arquivos fictícios da D3a, do envio ao gravado (IA desligada)", () => {
  const arquivos = doTipo("processar").filter((c) => c.origem === "arquivo");
  test("há casos", () => expect(arquivos.length).toBeGreaterThan(40));
  test.each(arquivos.map((c) => [c.id, c]))("caso %i", async (_id, c) => {
    const bytes = new Uint8Array(readFileSync(path.join(PASTA_D3A, c.entrada.arquivo)));
    let g: Gravacao;
    try {
      const lido = await lerRazaoDeFornecedores(bytes, { tenantId: "t", documentosFinanceirosLiberados: false });
      g = gravacaoDoRazao(lido.razao, { comoOriginal: true });
    } catch (e) {
      expect(c.saida.status, `caso ${c.id}: ${String(e)}`).toBe("ERRO");
      expect(c.saida.mensagem_erro).toBe(FALHA_NO_PROCESSAMENTO);
      const nosso = mensagemDaFalha(e);
      if (nosso !== FALHA_NO_PROCESSAMENTO) {
        // A recusa do leitor (o `ValueError` com frase) vai para a tela; no original, a frase genérica.
        expect((e as Error).name).toBe("ValueError");
        expect(nosso).toBe((e as Error).message);
        divergencias.mensagemDaRecusa++;
      }
      return;
    }
    expect(JSON.stringify(gravado(g), null, 1), `caso ${c.id}`).toBe(JSON.stringify(c.saida, null, 1));
  });
});

// ─── O envio ────────────────────────────────────────────────────────────────

describe("envio: o arquivo novo e o repetido em cada estado", () => {
  const envios = doTipo("upload");
  test("há casos", () => expect(envios.length).toBeGreaterThanOrEqual(27));
  test.each(envios.map((c) => [c.id, c]))("caso %i", (_id, c) => {
    const m = mundos[c.entrada.mundo];
    const hash = createHash("sha256").update(Buffer.from(c.entrada.args.conteudo, "latin1")).digest("hex");
    const existente = m.arquivos.find((a: any) => a.empresa === "esta" && a.hash_arquivo === hash);
    const depois = c.saida.depois;
    if (!existente) {
      expect(c.saida.corpo).toMatchObject({ success: true, status: "PROCESSANDO", message: ARQUIVO_RECEBIDO });
      expect(c.saida.tarefas).toBe(1);
      const novo = depois.arquivos.find((a: any) => a.empresa === "esta" && a.hash_arquivo === hash);
      expect(novo).toMatchObject({ status: "PROCESSANDO", nome_arquivo: c.entrada.args.nome });
      return;
    }
    const passado = new Date(Date.UTC(2026, 0, 1));
    const agora = new Date(passado.getTime() + (SEGUNDOS_DO_PROCESSAMENTO + 61) * 1000);
    const decisao = decidirReenvio({ status: existente.status, totalFornecedores: existente.total_fornecedores, atualizadoEm: passado }, agora);
    if (decisao === "recusar") {
      expect(c.saida.erro).toEqual({ status: 400, detail: JA_IMPORTADO });
      return;
    }
    if (decisao === "processando") {
      expect(c.saida.corpo).toEqual({ success: true, arquivo_id: existente.id, status: "PROCESSANDO", message: EM_PROCESSAMENTO });
      expect(c.saida.tarefas).toBe(0);
      return;
    }
    // Reprocessar: a mesma linha (o nome antigo fica), zerada, sem os fornecedores, lançamentos e divergências dela.
    expect(c.saida.corpo).toEqual({ success: true, arquivo_id: existente.id, status: "PROCESSANDO", message: REPROCESSAMENTO_INICIADO });
    expect(c.saida.tarefas).toBe(1);
    const linha = depois.arquivos.find((a: any) => a.id === existente.id);
    expect(linha).toMatchObject({ status: "PROCESSANDO", total_fornecedores: 0, total_lancamentos: 0, mensagem_erro: null, data_inicio: null, data_fim: null, nome_arquivo: existente.nome_arquivo });
    const dele = new Set(m.fornecedores.filter((f: any) => f.arquivo_id === existente.id).map((f: any) => f.id));
    expect(depois.fornecedores.filter((f: any) => dele.has(f.id))).toEqual([]);
    expect(depois.lancamentos.filter((l: any) => dele.has(l.fornecedor_id))).toEqual([]);
    expect(depois.divergencias.filter((d: any) => dele.has(d.fornecedor_id))).toEqual([]);
    expect(depois.fornecedores.length).toBe(m.fornecedores.length - dele.size);
    // O arquivo em processamento SEM fornecedores (todo processamento em andamento, no original): o original
    // reprocessava na hora; aqui, só depois do prazo. Com o processamento recente, responde "já está sendo processado".
    if (existente.status === "PROCESSANDO") {
      expect(decidirReenvio({ status: existente.status, totalFornecedores: existente.total_fornecedores, atualizadoEm: agora }, agora)).toBe("processando");
      divergencias.reenvioEmAndamento++;
    }
  });
});

// ─── As consultas e as exportações ──────────────────────────────────────────

async function respostaDoPorte(chamada: string, m: any, args: any): Promise<any> {
  const s = servidor(m);
  const nao = (detail: string) => ({ erro: { status: 404, detail } });
  const corpo = (v: unknown) => ({ corpo: comoOriginal(v) });
  switch (chamada) {
    case "arquivos":
      return corpo(respostaDosArquivos(s.arquivos, AGORA));
    case "status": {
      const a = s.arquivo(args.arquivo_id);
      if (!a) return nao(ARQUIVO_NAO_ENCONTRADO);
      const { diagnostico, ...resto } = respostaDoStatus(arquivoLido(a), AGORA);
      expect(diagnostico).toBeNull();
      return corpo(resto);
    }
    case "resumo": {
      const a = s.arquivo(args.arquivo_id);
      if (!a) return nao(ARQUIVO_NAO_ENCONTRADO);
      return corpo(respostaDoResumo(arquivoLido(a), s.fornecedoresDo(a.id)));
    }
    case "fornecedores":
      return corpo(respostaDosFornecedores(s.fornecedoresDo(args.arquivo_id), { status: args.status ?? null, skip: args.skip ?? 0, limit: args.limit ?? 500 }));
    case "detalhe": {
      const f = s.fornecedor(args.fornecedor_id);
      if (!f) return nao(FORNECEDOR_NAO_ENCONTRADO);
      return corpo(respostaDoFornecedor(fornecedorLido(f), s.lancamentosDo(f.id)));
    }
    case "fifo": {
      const f = s.fornecedor(args.fornecedor_id);
      if (!f) return nao(FORNECEDOR_NAO_ENCONTRADO);
      return corpo(respostaDaFifo(s.lancamentosDo(f.id).filter((l) => l.tipoOperacao === "COMPRA" || l.tipoOperacao === "PAGAMENTO")));
    }
    case "divergencias": {
      const ids = new Set(s.fornecedoresDo(args.arquivo_id).map((f) => f.id));
      return corpo(respostaDasDivergencias(s.divergencias, ids));
    }
    case "excel": {
      const a = s.arquivo(args.arquivo_id);
      if (!a) return nao(ARQUIVO_NAO_ENCONTRADO);
      const tipo = (args.tipo ?? "completo") as TipoDoExcel;
      const bytes = await planilhaDasLinhas(linhasDoExcel(s.fornecedoresDo(a.id), tipo), COLUNAS_DO_EXCEL, FOLHA_DO_EXCEL, ESTILO_DO_CONCILPRO);
      return {
        arquivo: { planilha: await despejo(bytes) },
        tipo: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        disposicao: `attachment; filename=conciliacao_${tipo}.xlsx`,
      };
    }
    case "lancamentos": {
      const a = s.arquivo(args.arquivo_id);
      if (!a) return nao(ARQUIVO_NAO_ENCONTRADO);
      const formato = (args.formato ?? "xlsx") as FormatoDosLancamentos;
      const linhas = linhasDosLancamentos(s.lancamentosDoArquivo(a.id));
      const disposicao = `attachment; filename=lancamentos_importacao_${a.id}.${formato}`;
      if (formato === "csv") return { arquivo: { texto: linhasParaCsv(linhas, COLUNAS_DOS_LANCAMENTOS) }, tipo: "text/csv; charset=utf-8", disposicao };
      if (formato === "txt") return { arquivo: { texto: linhasParaTxt(linhas, COLUNAS_DOS_LANCAMENTOS) }, tipo: "text/plain; charset=utf-8", disposicao };
      const bytes = await planilhaDasLinhas(linhas, COLUNAS_DOS_LANCAMENTOS, FOLHA_DOS_LANCAMENTOS, ESTILO_DO_CONCILPRO);
      return { arquivo: { planilha: await despejo(bytes) }, tipo: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", disposicao };
    }
  }
  throw new Error(chamada);
}

const CONSULTAS = ["arquivos", "status", "resumo", "fornecedores", "detalhe", "fifo", "divergencias", "excel", "lancamentos"];

describe("consultas e exportações (a suíte do original e os mundos inventados)", () => {
  const consultas = doTipo(...CONSULTAS);
  test("há casos de cada rota, inclusive da suíte", () => {
    for (const t of CONSULTAS) expect(doTipo(t).length, t).toBeGreaterThan(20);
    expect(consultas.filter((c) => c.origem === "suite").length).toBeGreaterThanOrEqual(6);
  });
  test.each(consultas.map((c) => [c.id, c.tipo, c]))("caso %i (%s)", async (_id, tipo, c) => {
    const nosso = await respostaDoPorte(tipo, mundos[c.entrada.mundo], c.entrada.args);
    // O texto do CSV/TXT sai com o BOM; o gabarito o decodifica do UTF-8 com o BOM também.
    expect(JSON.stringify(nosso, null, 1), `caso ${c.id}`).toBe(JSON.stringify(c.saida, null, 1));
  });
});

// ─── As funções puras ───────────────────────────────────────────────────────

describe("funções puras (a suíte e as chamadas diretas)", () => {
  const zeroOu = (v: any): Dec => (v === null || v === undefined ? dec("0") : dec(String(v)));
  test.each(doTipo("posicao", "puro_calcular_posicao_fornecedor").map((c) => [c.id, c]))("posição, caso %i", (_id, c) => {
    const [sa, tipo, td, tc, tem] = c.entrada;
    const p = calcularPosicaoFornecedor(zeroOu(sa), tipo, zeroOu(td), zeroOu(tc), tem);
    expect([fixo(p.saldo, 2), p.tipo, p.status]).toEqual(c.saida);
  });
  test.each(doTipo("moeda").map((c) => [c.id, c]))("_moeda, caso %i", (_id, c) => {
    expect(textoDec(moeda(c.entrada === null ? null : dec(c.entrada)))).toBe(c.saida);
  });
  test.each(doTipo("saldo_anterior").map((c) => [c.id, c]))("_saldo_anterior_assinado, caso %i", (_id, c) => {
    const [v, t] = c.entrada;
    expect(textoDec(saldoAnteriorAssinado(v === null ? null : dec(v), t))).toBe(c.saida);
  });
  test.each(doTipo("celula", "puro_celula_texto_segura").map((c) => [c.id, c]))("_celula_texto_segura, caso %i", (_id, c) => {
    expect(celulaTextoSegura(Array.isArray(c.entrada) ? c.entrada[0] : c.entrada)).toBe(c.saida);
  });
  test.each(doTipo("data_br").map((c) => [c.id, c]))("_converter_data_br, caso %i", (_id, c) => {
    expect(converterDataBr(c.entrada)).toBe(c.saida);
  });
  test.each(doTipo("puro_is_open").map((c) => [c.id, c]))("_is_open, caso %i", (_id, c) => {
    expect(compara(moeda(d2(c.entrada[0].valor_saldo)), dec("0")) > 0).toBe(c.saida);
  });
});

// ─── Testes próprios ────────────────────────────────────────────────────────

describe("o que o gabarito não cobre", () => {
  test("o processamento que passou do prazo aparece como ERRO, com a frase do original ao reiniciar", () => {
    const criado = new Date(Date.UTC(2026, 10, 30, 12));
    const a: ArquivoLido = { ...arquivoLido({ id: 1, nome_arquivo: "r.pdf", status: "PROCESSANDO", total_fornecedores: 0, total_lancamentos: 0, data_inicio: null, data_fim: null, mensagem_erro: null, created_at: "2026-11-30T12:00:00" }), updatedAt: criado };
    const cedo = new Date(criado.getTime() + (SEGUNDOS_DO_PROCESSAMENTO + 60) * 1000);
    const tarde = new Date(cedo.getTime() + 1000);
    expect(respostaDoStatus(a, cedo).status).toBe("PROCESSANDO");
    expect(respostaDoStatus(a, tarde)).toMatchObject({ status: "ERRO", mensagemErro: "Processamento interrompido (servidor reiniciado). Faça o upload novamente para reprocessar." });
    expect(respostaDosArquivos([a], tarde)[0].status).toBe("ERRO");
    expect(processamentoExpirado({ status: "CONCLUIDO", atualizadoEm: criado }, tarde)).toBe(false);
    expect(decidirReenvio({ status: "PROCESSANDO", totalFornecedores: 0, atualizadoEm: criado }, tarde)).toBe("reprocessar");
    expect(decidirReenvio({ status: "PROCESSANDO", totalFornecedores: 0, atualizadoEm: criado }, cedo)).toBe("processando");
  });

  test("o último fornecedor do arquivo é conciliado como os outros (09/12/2026); no modo do original, não", () => {
    const L = (dia: number, tipo: string, deb: string, cred: string): LancamentoDoRazao => ({
      dataLancamento: `2026-03-0${dia} 00:00:00`, lote: "1", historico: tipo, contaPartida: null, valorDebito: dec(deb), valorCredito: dec(cred),
      saldoAposLancamento: dec("0"), saldoTipo: "C", tipoOperacao: tipo, numeroNf: null, cnpjHistorico: null, classificacaoIncerta: false, classificadoPorIa: false,
    });
    const F = (cod: string): FornecedorDoRazao => ({
      codigoConta: cod, contaContabil: "2.1", nomeFornecedor: cod, saldoAnterior: dec("0"), saldoAnteriorTipo: "", totalDebito: dec("0"), totalCredito: dec("0"),
      lancamentos: [L(1, "COMPRA", "0", "100.00"), L(2, "PAGAMENTO", "40.00", "0")], conciliacaoIa: [], resumoIa: new Map(), validacaoIa: new Map(),
    });
    const razao = { hashArquivo: "h", empresa: "", cnpj: "", periodoInicio: null, periodoFim: null, totalFornecedores: 2, totalLancamentos: 4, fornecedores: [F("1"), F("2")] };
    const g = gravacaoDoRazao(razao);
    for (const f of g.fornecedores) {
      expect([f.qtdNfsPendentes, f.qtdNfsParciais, f.lancamentos[0].statusPagamento]).toEqual([1, 1, "PARCIAL"]);
      expect(fixo(f.lancamentos[0].valorSaldo, 2)).toBe("60.00");
    }
    const o = gravacaoDoRazao(razao, { comoOriginal: true });
    expect([o.fornecedores[0].qtdNfsPendentes, o.fornecedores[0].qtdNfsParciais, o.fornecedores[0].lancamentos[0].statusPagamento]).toEqual([1, 1, "PARCIAL"]);
    expect([o.fornecedores[1].qtdNfsPendentes, o.fornecedores[1].qtdNfsParciais, o.fornecedores[1].lancamentos[0].statusPagamento]).toEqual([0, 0, null]);
    expect(fixo(o.fornecedores[1].lancamentos[0].valorSaldo, 2)).toBe("100.00");
    expect(o.fornecedores[1].statusPagamento).toBe("EM_ABERTO");
  });

  test("a conciliação FIFO sozinha: adiantamento antes da compra e o empate no mesmo dia", () => {
    const l = (ordem: number, dia: string, tipo: string, deb: string | null, cred: string | null) => ({
      ordem, dataLancamento: dia, tipoOperacao: tipo, valorDebito: deb === null ? null : dec(deb), valorCredito: cred === null ? null : dec(cred), valorPagoParcial: null, valorSaldo: null, statusPagamento: null,
    });
    const ls = [l(0, "2026-01-05", "COMPRA", null, "100.00"), l(1, "2026-01-01", "PAGAMENTO", "30.00", null), l(2, "2026-01-05", "PAGAMENTO", "70.00", null), l(3, "2026-01-05", "COMPRA", null, "10.00")];
    expect(conciliarFornecedor(ls)).toEqual([1, 0]);
    expect(ls.map((x) => [x.statusPagamento, x.valorSaldo && fixo(x.valorSaldo, 2)])).toEqual([["PAGO", "0.00"], [null, null], [null, null], ["PENDENTE", "10.00"]]);
  });

  test("o histórico repetido com hífen (Formato 4) não derruba a leitura (achado nos arquivos reais)", () => {
    const linha = "10/01/2026 FÉRIAS - PERÍODO 2025 12 FÉRIAS - PERÍODO 2025 FÉRIAS - PERÍODO 2025 9 1.118,34 FÉRIAS - PERÍODO 2025 4.095,27C";
    const r = deduplicarHistoricoLinha(linha);
    expect(r.length).toBe(linha.length);
    expect(r.split("FÉRIAS - PERÍODO 2025").length - 1).toBe(1);
  });

  test("a falha do leitor com frase vai para a tela; o resto, a frase do original", () => {
    const recusa = Object.assign(new Error("Formato 'ZIP' não suportado. Envie o Razão em PDF, XLSX ou XLS."), { name: "ValueError" });
    expect(mensagemDaFalha(recusa)).toBe(recusa.message);
    expect(mensagemDaFalha(new TypeError("x"))).toBe(FALHA_NO_PROCESSAMENTO);
    expect(mensagemDaFalha(new RecusaDoBanco("cp_arquivo.empresa"))).toBe(FALHA_NO_PROCESSAMENTO);
  });
});

afterAll(() => {
  // As contagens das divergências deliberadas (o teste falha se mudarem sem a documentação acompanhar).
  console.info("[concilpro/servico] divergências deliberadas:", JSON.stringify(divergencias));
  expect(divergencias).toEqual(DIVERGENCIAS_ESPERADAS);
});

/** Conferidas uma a uma em docs/CONTABIL-CORE.md ("Fase D3b"). */
const DIVERGENCIAS_ESPERADAS = { mensagemDaRecusa: 17, reenvioEmAndamento: 6 };
