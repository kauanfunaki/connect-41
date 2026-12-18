// O ConcilPro sem o banco (Bloco D, Fase D3b, 30/11/2026): as partes puras de `src/api/v1/concilpro.py` e
// de `src/domain/concilpro/conciliacao_intel.py` do Contábil Core.
//
// - O que o processamento do envio grava depois da leitura (`_processar_arquivo_background`): os campos do
//   arquivo, cada fornecedor com os totais (a soma dos lançamentos vence o total declarado), a divergência
//   entre os dois, a posição (`_calcular_posicao_fornecedor`) e cada lançamento com os cortes das colunas;
//   depois a conciliação FIFO (`conciliar_todos_fornecedores_inteligente`). Também o que o PostgreSQL
//   recusaria na gravação (texto mais longo que a coluna, valor acima de `Numeric(15,2)`), que lá derrubava
//   o processamento inteiro (ERRO).
// - A conciliação FIFO (`conciliar_fornecedor_inteligente`): as compras são as notas, os pagamentos abatem a
//   mais antiga em aberto, e o pagamento sem nota em aberto vira adiantamento, que abate as compras seguintes.
// - O reenvio do mesmo arquivo (`upload_arquivo`): o que fazer com o arquivo que já existe.
// - As respostas das consultas (`/arquivos`, `/arquivos/{id}/status`, `/resumo/{id}`, `/fornecedores`,
//   `/fornecedores/{id}`, `/fornecedores/{id}/conciliacao-fifo`, `/divergencias`) a partir das linhas lidas, e
//   as linhas das duas exportações (`/export/excel/{id}` e `/export/lancamentos/{id}`).
// Quem lê e grava no banco é `servidor/concilpro.ts`.
//
// Achado do original (ver "Fase D3b" em docs/CONTABIL-CORE.md): a sessão síncrona tem `autoflush=False`, e os
// lançamentos do ÚLTIMO fornecedor do arquivo ainda não estão no banco quando a conciliação FIFO os procura.
// Esse fornecedor nunca era conciliado: 0 notas pendentes e parciais, e as compras dele sem status, com o saldo
// igual ao valor e nada pago. Corrigido em 09/12/2026 (decisão do Angelo): todos são conciliados. O
// comportamento do original fica atrás de `comoOriginal`, para o gabarito.

import { corta, len, strip } from "@/lib/revisao-contabil/motor/py";
import { centavosDoBanco, compara, deCentavos, dec, ehZero, fixo, modulo, oposto, reescala, soma, somaTodos, subtrai, texto as textoDec, type Dec } from "../motor/decimal";
import { COLUNAS_LANCAMENTOS_IMPORTACAO, type Linha } from "../motor/dominio";
import type { DiagnosticoDoRazao, FornecedorDoRazao, LancamentoDoRazao, RazaoDeFornecedores } from "./leitor";

// ─── Frases, estados e limites ──────────────────────────────────────────────

export const STATUS_DO_ARQUIVO = ["PROCESSANDO", "CONCLUIDO", "ERRO"] as const;
export type StatusDoArquivo = (typeof STATUS_DO_ARQUIVO)[number];
export const STATUS_DO_FORNECEDOR = ["QUITADO", "EM_ABERTO", "ADIANTADO", "SEM_MOVIMENTO"] as const;
export const TIPOS_DO_EXCEL = ["completo", "em_aberto", "divergencias"] as const;
export type TipoDoExcel = (typeof TIPOS_DO_EXCEL)[number];
export const FORMATOS_DOS_LANCAMENTOS = ["xlsx", "csv", "txt"] as const;
export type FormatoDosLancamentos = (typeof FORMATOS_DOS_LANCAMENTOS)[number];

export const ARQUIVO_NAO_ENCONTRADO = "Arquivo não encontrado";
export const FORNECEDOR_NAO_ENCONTRADO = "Fornecedor não encontrado";
export const JA_IMPORTADO = "Arquivo já foi importado anteriormente";
export const EM_PROCESSAMENTO = "Arquivo já está sendo processado.";
export const REPROCESSAMENTO_INICIADO = "Reprocessamento iniciado — consulte o status para acompanhar.";
export const ARQUIVO_RECEBIDO = "Arquivo recebido. Processamento em andamento — consulte o status para acompanhar.";
/** A frase do original para qualquer falha do processamento (a exceção ia só para o log). */
export const FALHA_NO_PROCESSAMENTO = "Não foi possível processar o arquivo. Tente novamente.";
/**
 * O processamento que passou do prazo sem terminar: a frase com que o original marcava, ao subir o servidor,
 * os arquivos que ficaram "PROCESSANDO" (`_resetar_concilpro_travados` em `src/api/app.py`).
 */
export const PROCESSAMENTO_INTERROMPIDO = "Processamento interrompido (servidor reiniciado). Faça o upload novamente para reprocessar.";

/**
 * A frase da falha do processamento. O original escrevia sempre `FALHA_NO_PROCESSAMENTO` (a exceção ia para o
 * log). Aqui, a recusa do leitor (o formato não suportado, o PDF que não abre, a planilha que não é Razão: o
 * `ValueError` com frase) vai para a tela; o resto continua com a frase do original.
 */
export function mensagemDaFalha(e: unknown): string {
  if (e instanceof Error && e.name === "ValueError" && e.message) return corta(e.message, 2000);
  return FALHA_NO_PROCESSAMENTO;
}

/**
 * O prazo do processamento em segundo plano: a leitura com a IA tem orçamento de 300 s por arquivo
 * (`concilpro/ia.ts`); o resto (o texto do PDF, a gravação) cabe com folga. Passado o prazo mais 60 s, a linha
 * que continua "PROCESSANDO" é dada como interrompida (aparece como ERRO e o reenvio reprocessa), como a
 * `leitura_expirada` da fatura (C3).
 */
export const SEGUNDOS_DO_PROCESSAMENTO = 600;
export function processamentoExpirado(a: { status: string; atualizadoEm: Date }, agora: Date = new Date()): boolean {
  return a.status === "PROCESSANDO" && (agora.getTime() - a.atualizadoEm.getTime()) / 1000 > SEGUNDOS_DO_PROCESSAMENTO + 60;
}

const ZERO = dec("0");
const ZERO_CENTAVOS = dec("0.00");
const UM_CENTAVO = dec("0.01");
/** O maior valor de `Numeric(15,2)` (13 dígitos inteiros). */
const LIMITE_DO_BANCO = dec("10000000000000");

// ─── Dinheiro e posição (`_moeda`, `_saldo_anterior_assinado`, `_calcular_posicao_fornecedor`) ──

/** `_moeda` e o `_d` da conciliação: `Decimal(str(valor or "0")).quantize(CENTAVO)`, meio para par. */
export function moeda(valor: Dec | null | undefined): Dec {
  return reescala(valor ?? ZERO, -2);
}

/** `_saldo_anterior_assinado`: fornecedor tem natureza credora; C aumenta a obrigação e D a reduz. */
export function saldoAnteriorAssinado(valor: Dec | null | undefined, tipo: string | null | undefined): Dec {
  const m = modulo(moeda(valor));
  return strip(tipo ?? "").toUpperCase() === "D" ? oposto(m) : m;
}

export type Posicao = { saldo: Dec; tipo: string; status: string };

/** `_calcular_posicao_fornecedor`: saldo assinado, o tipo (C/D/"") e o status pela mesma equação contábil. */
export function calcularPosicaoFornecedor(
  saldoAnterior: Dec | null | undefined,
  saldoAnteriorTipo: string | null | undefined,
  totalDebito: Dec | null | undefined,
  totalCredito: Dec | null | undefined,
  temLancamentos: boolean,
): Posicao {
  const abertura = saldoAnteriorAssinado(saldoAnterior, saldoAnteriorTipo);
  const debitos = moeda(totalDebito);
  const creditos = moeda(totalCredito);
  const saldo = reescala(subtrai(soma(abertura, creditos), debitos), -2);
  let status: string;
  if (!temLancamentos && ehZero(abertura) && ehZero(debitos) && ehZero(creditos)) status = "SEM_MOVIMENTO";
  else if (ehZero(saldo)) status = "QUITADO";
  else if (compara(saldo, ZERO) < 0) status = "ADIANTADO";
  else status = "EM_ABERTO";
  const positivo = compara(saldo, ZERO);
  return { saldo, tipo: positivo > 0 ? "C" : positivo < 0 ? "D" : "", status };
}

/** `_celula_texto_segura`: o texto que o Excel leria como fórmula ganha o apóstrofo; nulo continua nulo. */
export function celulaTextoSegura(valor: string | null | undefined): string | null {
  if (valor === null || valor === undefined) return null;
  return /^[=+\-@]/.test(strip(valor)) ? "'" + valor : valor;
}

/**
 * `_converter_data_br`: o `datetime` que a leitura devolve (aqui, o `str()` dele, "AAAA-MM-DD HH:MM:SS") passa
 * como está; o texto "DD/MM/AAAA" é lido; o resto é nulo. Devolve o dia ("AAAA-MM-DD").
 */
export function converterDataBr(valor: string | null | undefined): string | null {
  if (!valor) return null;
  const m = /^(\d{4}-\d{2}-\d{2}) \d{2}:\d{2}:\d{2}$/.exec(valor);
  if (m) return m[1];
  const br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(valor);
  if (!br) return null;
  const [d, mes, a] = [Number(br[1]), Number(br[2]), Number(br[3])];
  const dt = new Date(Date.UTC(a, mes - 1, d));
  if (a < 1 || dt.getUTCMonth() !== mes - 1 || dt.getUTCDate() !== d) return null;
  return `${String(a).padStart(4, "0")}-${String(mes).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

// ─── A gravação do Razão lido (`_processar_arquivo_background`) ──────────────

export type LancamentoGravado = {
  /** A posição do lançamento no arquivo (todos os fornecedores), a ordem de gravação do original. */
  ordem: number;
  /** "AAAA-MM-DD" */
  dataLancamento: string;
  lote: string | null;
  historico: string;
  contaPartida: string | null;
  valorDebito: Dec;
  valorCredito: Dec;
  saldoAposLancamento: Dec;
  saldoTipo: string;
  tipoOperacao: string;
  numeroNf: string | null;
  cnpjHistorico: string | null;
  valorPagoParcial: Dec;
  valorSaldo: Dec;
  statusPagamento: string | null;
  classificadoPorIa: boolean;
};

export type FornecedorGravado = {
  ordem: number;
  codigoConta: string;
  contaContabil: string;
  nomeFornecedor: string;
  saldoAnterior: Dec;
  saldoAnteriorTipo: string;
  totalDebito: Dec;
  totalCredito: Dec;
  saldoFinal: Dec;
  saldoFinalTipo: string;
  valorAPagar: Dec;
  statusPagamento: string;
  qtdNfsPendentes: number;
  qtdNfsParciais: number;
  divergenciaCalculo: boolean;
  mensagemErro: string | null;
  lancamentos: LancamentoGravado[];
};

export type ArquivoGravado = {
  empresaDoRazao: string;
  cnpjDoRazao: string;
  dataInicio: string | null;
  dataFim: string | null;
  totalFornecedores: number;
  totalLancamentos: number;
};

export type Gravacao = { arquivo: ArquivoGravado; fornecedores: FornecedorGravado[] };

/** O que o PostgreSQL recusaria ao gravar (o processamento inteiro vira ERRO, como lá). */
export class RecusaDoBanco extends Error {
  constructor(readonly coluna: string) {
    super(`valor fora da coluna ${coluna}`);
    this.name = "RecusaDoBanco";
  }
}

const TOLERANCIA_DA_DIVERGENCIA = UM_CENTAVO;

/** `sum(Decimal(str(l.get(campo, 0))) for l in lancamentos)`: a soma exata (o `int` 0 quando vazia). */
const somaDe = (lancamentos: readonly LancamentoDoRazao[], campo: "valorDebito" | "valorCredito") => somaTodos(lancamentos.map((l) => l[campo]));

/** A linha de divergência entre a soma dos lançamentos e o total declarado ("débito: PDF declara …"). */
function divergenciasDoFornecedor(f: FornecedorDoRazao): string[] {
  const linhas: string[] = [];
  const pares: [string, Dec, Dec][] = [
    ["débito", somaDe(f.lancamentos, "valorDebito"), f.totalDebito],
    ["crédito", somaDe(f.lancamentos, "valorCredito"), f.totalCredito],
  ];
  for (const [rotulo, calc, declarado] of pares) {
    if (compara(declarado, ZERO) > 0 && compara(modulo(subtrai(calc, declarado)), TOLERANCIA_DA_DIVERGENCIA) > 0) {
      linhas.push(`${rotulo}: PDF declara ${textoDec(declarado)}, lançamentos somam ${textoDec(calc)}`);
    }
  }
  return linhas;
}

/** `(texto or "")[:n] or None` */
const cortadoOuNulo = (t: string | null | undefined, n: number): string | null => corta(t || "", n) || null;

function lancamentoGravado(l: LancamentoDoRazao, ordem: number): LancamentoGravado {
  return {
    ordem,
    dataLancamento: l.dataLancamento.slice(0, 10),
    lote: cortadoOuNulo(l.lote, 50),
    historico: l.historico,
    contaPartida: cortadoOuNulo(l.contaPartida, 20),
    valorDebito: l.valorDebito,
    valorCredito: l.valorCredito,
    saldoAposLancamento: l.saldoAposLancamento,
    saldoTipo: corta(l.saldoTipo || "", 1),
    tipoOperacao: corta(l.tipoOperacao || "OUTRO", 20),
    numeroNf: cortadoOuNulo(l.numeroNf, 50),
    cnpjHistorico: l.cnpjHistorico,
    // O `default=Decimal("0.00")` da coluna; a conciliação FIFO reescreve o da compra.
    valorPagoParcial: ZERO_CENTAVOS,
    valorSaldo: l.tipoOperacao === "COMPRA" ? l.valorCredito : ZERO,
    statusPagamento: null,
    classificadoPorIa: l.classificadoPorIa,
  };
}

/**
 * O processamento do Razão lido (o que `_processar_arquivo_background` grava depois de
 * `parsear_arquivo_razao`, `consolidar_todos_fornecedores` e `classificar_lancamentos_incertos`): os campos do
 * arquivo e os fornecedores com os lançamentos, já com a conciliação FIFO e a posição. Os valores saem como o
 * original os atribui; quem grava arredonda para a coluna (`paraBanco`). Lança `RecusaDoBanco` quando o
 * PostgreSQL recusaria a gravação.
 */
export function gravacaoDoRazao(razao: RazaoDeFornecedores, opcoes: { comoOriginal?: boolean } = {}): Gravacao {
  let ordemDoLancamento = 0;
  const fornecedores = razao.fornecedores.map((f, i): FornecedorGravado => {
    const calcDebito = somaDe(f.lancamentos, "valorDebito");
    const calcCredito = somaDe(f.lancamentos, "valorCredito");
    const totalDebito = compara(calcDebito, ZERO) > 0 ? calcDebito : f.totalDebito;
    const totalCredito = compara(calcCredito, ZERO) > 0 ? calcCredito : f.totalCredito;
    const divergencias = divergenciasDoFornecedor(f);
    const saldoAnteriorTipo = corta(f.saldoAnteriorTipo || "", 1);
    const posicao = calcularPosicaoFornecedor(f.saldoAnterior, saldoAnteriorTipo, totalDebito, totalCredito, f.lancamentos.length > 0);
    return {
      ordem: i,
      codigoConta: corta(f.codigoConta, 10),
      contaContabil: corta(f.contaContabil, 50),
      nomeFornecedor: f.nomeFornecedor,
      saldoAnterior: f.saldoAnterior,
      saldoAnteriorTipo,
      totalDebito,
      totalCredito,
      saldoFinal: posicao.saldo,
      saldoFinalTipo: posicao.tipo,
      valorAPagar: posicao.saldo,
      statusPagamento: posicao.status,
      qtdNfsPendentes: 0,
      qtdNfsParciais: 0,
      divergenciaCalculo: divergencias.length > 0,
      mensagemErro: corta(divergencias.join("; "), 2000) || null,
      lancamentos: f.lancamentos.map((l) => lancamentoGravado(l, ordemDoLancamento++)),
    };
  });

  const comoOriginal = opcoes.comoOriginal ?? false;
  conciliarTodosFornecedores(fornecedores, comoOriginal);
  recalcularPosicoes(fornecedores, razao.fornecedores, comoOriginal);

  const gravacao: Gravacao = {
    arquivo: {
      empresaDoRazao: razao.empresa,
      cnpjDoRazao: razao.cnpj,
      dataInicio: converterDataBr(razao.periodoInicio),
      dataFim: converterDataBr(razao.periodoFim),
      totalFornecedores: razao.totalFornecedores,
      totalLancamentos: razao.totalLancamentos,
    },
    fornecedores,
  };
  conferirColunas(gravacao);
  return gravacao;
}

/** O valor que `Numeric(15,2)` guarda: 2 casas, meio para longe do zero (como o PostgreSQL e o MySQL). */
export function valorDaColuna(d: Dec): Dec {
  return deCentavos(centavosDoBanco(d));
}

const BYTES_DO_TEXT = 65_535;
const bytes = (t: string) => Buffer.byteLength(t, "utf8");

/**
 * O que o banco recusaria (no original, o PostgreSQL; aqui, o MySQL): texto mais longo que a coluna (o
 * `cnpj_historico`, a empresa e o CNPJ do relatório não são cortados), valor acima de `Numeric(15,2)` e, só no
 * MySQL, texto acima dos 65.535 bytes do `TEXT` (o `text` do PostgreSQL não tem limite).
 */
export function conferirColunas(g: Gravacao): void {
  const texto = (v: string | null, n: number, coluna: string) => {
    if (v !== null && len(v) > n) throw new RecusaDoBanco(coluna);
  };
  const longo = (v: string | null, coluna: string) => {
    if (v !== null && bytes(v) > BYTES_DO_TEXT) throw new RecusaDoBanco(coluna);
  };
  const valor = (d: Dec, coluna: string) => {
    if (compara(modulo(valorDaColuna(d)), LIMITE_DO_BANCO) >= 0) throw new RecusaDoBanco(coluna);
  };
  texto(g.arquivo.empresaDoRazao, 255, "cp_arquivo.empresa");
  texto(g.arquivo.cnpjDoRazao, 18, "cp_arquivo.cnpj_empresa");
  for (const f of g.fornecedores) {
    longo(f.nomeFornecedor, "cp_fornecedor.nome_fornecedor");
    longo(f.mensagemErro, "cp_fornecedor.mensagem_erro");
    for (const [d, c] of [
      [f.saldoAnterior, "saldo_anterior"],
      [f.totalDebito, "total_debito"],
      [f.totalCredito, "total_credito"],
      [f.saldoFinal, "saldo_final"],
    ] as const) valor(d, `cp_fornecedor.${c}`);
    for (const l of f.lancamentos) {
      texto(l.cnpjHistorico, 18, "cp_lancamento.cnpj_historico");
      longo(l.historico, "cp_lancamento.historico");
      for (const [d, c] of [
        [l.valorDebito, "valor_debito"],
        [l.valorCredito, "valor_credito"],
        [l.saldoAposLancamento, "saldo_apos_lancamento"],
        [l.valorPagoParcial, "valor_pago_parcial"],
        [l.valorSaldo, "valor_saldo"],
      ] as const) valor(d, `cp_lancamento.${c}`);
    }
  }
}

// ─── A conciliação FIFO (`conciliacao_intel.py`) ─────────────────────────────

/** O que a conciliação lê e escreve de um lançamento. */
export type LancamentoDaFifo = {
  ordem: number;
  dataLancamento: string;
  tipoOperacao: string | null;
  valorDebito: Dec | null;
  valorCredito: Dec | null;
  valorPagoParcial: Dec | null;
  valorSaldo: Dec | null;
  statusPagamento: string | null;
};

/**
 * O sentido da conciliação FIFO (18/12/2026, FUN-1471): no fornecedor (o ConcilPro), o título é a COMPRA no
 * crédito e a baixa é o PAGAMENTO no débito; no cliente, o título é a VENDA no débito e a baixa é o RECEBIMENTO
 * no crédito. O motor é o mesmo; só troca o lado.
 */
export type SentidoDaFifo = { titulo: string; baixa: string; ladoDoTitulo: "valorCredito" | "valorDebito" };
export const SENTIDO_FORNECEDOR: SentidoDaFifo = { titulo: "COMPRA", baixa: "PAGAMENTO", ladoDoTitulo: "valorCredito" };
export const SENTIDO_CLIENTE: SentidoDaFifo = { titulo: "VENDA", baixa: "RECEBIMENTO", ladoDoTitulo: "valorDebito" };

const porData = <T extends { dataLancamento: string; ordem: number }>(a: T, b: T) =>
  a.dataLancamento < b.dataLancamento ? -1 : a.dataLancamento > b.dataLancamento ? 1 : a.ordem - b.ordem;

/**
 * `conciliar_fornecedor_inteligente`: aplica todos os pagamentos às compras, as mais antigas primeiro. O
 * pagamento sem compra em aberto vira adiantamento, que abate as compras seguintes. Escreve em cada compra o
 * pago, o saldo e o status (PAGO, PARCIAL, PENDENTE) e devolve [notas com saldo, notas parciais]. As compras e
 * os pagamentos saem na ordem da data; no mesmo dia, na ordem do arquivo, e a compra antes do pagamento.
 */
export function conciliarFornecedor(lancamentos: readonly LancamentoDaFifo[], sentido: SentidoDaFifo = SENTIDO_FORNECEDOR): [number, number] {
  const valorDoTitulo = (l: LancamentoDaFifo) => l[sentido.ladoDoTitulo];
  const compras = lancamentos.filter((l) => l.tipoOperacao === sentido.titulo).sort(porData);
  const pagamentos = lancamentos.filter((l) => l.tipoOperacao === sentido.baixa).sort(porData);
  if (!compras.length) return [0, 0];

  for (const c of compras) {
    c.valorPagoParcial = ZERO;
    c.valorSaldo = moeda(valorDoTitulo(c));
    c.statusPagamento = "PENDENTE";
  }

  // `events.sort(key=lambda t: (t[0], t[1]))`, estável: a compra (0) antes do pagamento (1) no mesmo dia.
  type Evento = { data: string; tipo: 0 | 1; seq: number; obj: LancamentoDaFifo };
  const eventos: Evento[] = [
    ...compras.map((obj, seq): Evento => ({ data: obj.dataLancamento, tipo: 0, seq, obj })),
    ...pagamentos.map((obj, seq): Evento => ({ data: obj.dataLancamento, tipo: 1, seq: compras.length + seq, obj })),
  ].sort((a, b) => (a.data < b.data ? -1 : a.data > b.data ? 1 : a.tipo - b.tipo || a.seq - b.seq));

  const fila: LancamentoDaFifo[] = [];
  let adiantamento = ZERO;
  const aberta = (c: LancamentoDaFifo) => compara(moeda(c.valorSaldo), ZERO) > 0;

  for (const { tipo, obj } of eventos) {
    if (tipo === 0) {
      if (compara(adiantamento, ZERO) > 0 && aberta(obj)) {
        const saldo = moeda(obj.valorSaldo);
        const abate = compara(adiantamento, saldo) <= 0 ? adiantamento : saldo;
        obj.valorPagoParcial = abate;
        obj.valorSaldo = subtrai(moeda(valorDoTitulo(obj)), abate);
        adiantamento = subtrai(adiantamento, abate);
        if (ehZero(moeda(obj.valorSaldo))) {
          obj.valorSaldo = ZERO;
          obj.statusPagamento = "PAGO";
        } else {
          obj.statusPagamento = "PARCIAL";
          fila.push(obj);
        }
      } else if (aberta(obj)) {
        fila.push(obj);
      }
      continue;
    }

    const valorPagamento = moeda(sentido.ladoDoTitulo === "valorCredito" ? obj.valorDebito : obj.valorCredito);
    if (compara(valorPagamento, ZERO) <= 0) continue;
    let restante = valorPagamento;
    while (fila.length && !aberta(fila[0])) fila.shift();
    while (compara(restante, ZERO) > 0) {
      if (!fila.length) {
        adiantamento = soma(adiantamento, restante);
        restante = ZERO;
        break;
      }
      const nf = fila[0];
      const falta = moeda(nf.valorSaldo);
      const abate = compara(falta, restante) < 0 ? falta : restante;
      nf.valorPagoParcial = soma(moeda(nf.valorPagoParcial), abate);
      nf.valorSaldo = subtrai(moeda(valorDoTitulo(nf)), moeda(nf.valorPagoParcial));
      if (ehZero(moeda(nf.valorSaldo))) {
        nf.valorSaldo = ZERO;
        nf.statusPagamento = "PAGO";
        fila.shift();
      } else {
        nf.statusPagamento = "PARCIAL";
      }
      restante = subtrai(restante, abate);
    }
  }

  const pendentes = compras.filter((c) => compara(moeda(c.valorSaldo), ZERO) > 0).length;
  const parciais = compras.filter((c) => c.statusPagamento === "PARCIAL").length;
  return [pendentes, parciais];
}

/**
 * `conciliar_todos_fornecedores_inteligente` dentro do processamento: concilia cada fornecedor com crédito ou
 * débito e grava as contagens. `comoOriginal` (o gabarito): como o `autoflush=False` da sessão síncrona, a
 * conciliação do ÚLTIMO fornecedor não vê os lançamentos dele, que ainda não foram gravados, e ele fica sem
 * conciliação. Sem ele (09/12/2026), o último é tratado como os outros.
 */
export function conciliarTodosFornecedores(fornecedores: FornecedorGravado[], comoOriginal = false): void {
  fornecedores.forEach((f, i) => {
    const ultimo = comoOriginal && i === fornecedores.length - 1;
    // Os outros fornecedores e os lançamentos deles a conciliação lê do banco (os objetos da gravação já foram
    // soltos pela sessão): os valores são os da coluna, arredondados meio para longe do zero.
    const total = (d: Dec) => (ultimo ? d : valorDaColuna(d));
    if (compara(moeda(total(f.totalCredito)), ZERO) > 0 || compara(moeda(total(f.totalDebito)), ZERO) > 0) {
      if (!ultimo) {
        for (const l of f.lancamentos) {
          l.valorDebito = valorDaColuna(l.valorDebito);
          l.valorCredito = valorDaColuna(l.valorCredito);
          l.valorSaldo = valorDaColuna(l.valorSaldo);
        }
      }
      [f.qtdNfsPendentes, f.qtdNfsParciais] = conciliarFornecedor(ultimo ? [] : f.lancamentos);
    }
  });
}

/**
 * O recálculo da posição depois da conciliação (o segundo laço do processamento). O original relê os
 * fornecedores do banco: só o último continua sendo o objeto da gravação (a variável do laço o segura), com os
 * valores como vieram da leitura; os outros voltam com os valores da coluna (arredondados meio para longe do
 * zero, onde a primeira conta arredondava meio para par).
 */
function recalcularPosicoes(fornecedores: FornecedorGravado[], lidos: readonly FornecedorDoRazao[], comoOriginal: boolean): void {
  fornecedores.forEach((f, i) => {
    const ultimo = comoOriginal && i === fornecedores.length - 1;
    const v = (d: Dec) => (ultimo ? d : valorDaColuna(d));
    const p = calcularPosicaoFornecedor(v(f.saldoAnterior), f.saldoAnteriorTipo, v(f.totalDebito), v(f.totalCredito), lidos[i].lancamentos.length > 0);
    f.saldoFinal = p.saldo;
    f.saldoFinalTipo = p.tipo;
    f.valorAPagar = p.saldo;
    f.statusPagamento = p.status;
  });
}

// ─── O reenvio (`upload_arquivo`) ────────────────────────────────────────────

export type ArquivoExistente = { status: string; totalFornecedores: number | null; atualizadoEm: Date };

/**
 * O que fazer com o arquivo de mesmo hash que a empresa já tem:
 * - "processando": responde que já está sendo processado (o processamento continua);
 * - "recusar": "Arquivo já foi importado anteriormente" (CONCLUIDO com fornecedores);
 * - "reprocessar": apaga o que foi lido dele e processa de novo (ERRO, CONCLUIDO sem fornecedores e o
 *   processamento interrompido).
 *
 * Divergência deliberada: no original, "PROCESSANDO com 0 fornecedores" era tomado por processamento
 * interrompido e reprocessava na hora; mas o processamento só grava os totais no fim, então TODO arquivo em
 * andamento tem 0 fornecedores, e reenviá-lo começava um segundo processamento em paralelo (e o primeiro
 * gravava fornecedores em dobro). Aqui só reprocessa quando passou do prazo (`processamentoExpirado`).
 */
export function decidirReenvio(e: ArquivoExistente, agora: Date = new Date()): "processando" | "recusar" | "reprocessar" {
  const total = e.totalFornecedores ?? 0;
  if (e.status === "PROCESSANDO") {
    if (total > 0) return "processando";
    return processamentoExpirado({ status: e.status, atualizadoEm: e.atualizadoEm }, agora) ? "reprocessar" : "processando";
  }
  if (e.status === "CONCLUIDO" && total > 0) return "recusar";
  return "reprocessar";
}

// ─── As consultas ────────────────────────────────────────────────────────────

export type ArquivoLido = {
  id: string;
  nomeArquivo: string;
  status: string;
  totalFornecedores: number | null;
  totalLancamentos: number | null;
  dataInicio: string | null;
  dataFim: string | null;
  mensagemErro: string | null;
  diagnostico: unknown;
  createdAt: Date;
  updatedAt: Date;
};

export type FornecedorLido = {
  id: string;
  ordem: number;
  codigoConta: string;
  contaContabil: string;
  nomeFornecedor: string;
  cnpj: string | null;
  saldoAnterior: Dec | null;
  totalDebito: Dec | null;
  totalCredito: Dec | null;
  saldoFinal: Dec | null;
  valorAPagar: Dec | null;
  statusPagamento: string | null;
  qtdNfsPendentes: number | null;
  qtdNfsParciais: number | null;
  divergenciaCalculo: boolean | null;
  mensagemErro: string | null;
};

export type LancamentoLido = {
  id: string;
  ordem: number;
  /** "AAAA-MM-DD" */
  dataLancamento: string;
  lote: string | null;
  historico: string;
  contaPartida: string | null;
  valorDebito: Dec | null;
  valorCredito: Dec | null;
  saldoAposLancamento: Dec | null;
  tipoOperacao: string | null;
  numeroNf: string | null;
  valorPagoParcial: Dec | null;
  valorSaldo: Dec | null;
  statusPagamento: string | null;
};

export type DivergenciaLida = {
  id: string;
  ordem: number;
  fornecedorId: string | null;
  tipo: string;
  severidade: string | null;
  descricao: string;
  diferenca: Dec | null;
  resolvido: boolean | null;
  createdAt: Date;
};

/** O dinheiro da resposta: o `valor or Decimal("0.00")` do original, com 2 casas. */
export const dinheiro = (v: Dec | null | undefined): string => fixo(v ?? ZERO_CENTAVOS, 2);

/** O `isoformat()` do `datetime` sem fuso que o original grava (UTC). */
export function isoformatSemFuso(d: Date): string {
  const iso = d.toISOString();
  const ms = d.getUTCMilliseconds();
  return `${iso.slice(0, 19)}${ms ? `.${String(ms).padStart(3, "0")}000` : ""}`;
}

/** O status que a tela vê: o processamento que passou do prazo aparece como ERRO, com a frase. */
function estadoVisto(a: ArquivoLido, agora: Date): { status: string; mensagemErro: string | null } {
  if (processamentoExpirado({ status: a.status, atualizadoEm: a.updatedAt }, agora)) return { status: "ERRO", mensagemErro: PROCESSAMENTO_INTERROMPIDO };
  return { status: a.status, mensagemErro: a.mensagemErro };
}

/** `/arquivos`: os da empresa, o mais novo primeiro (no mesmo instante, pelo id). */
export function respostaDosArquivos(arquivos: readonly ArquivoLido[], agora: Date = new Date()) {
  return [...arquivos]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0))
    .map((a) => ({
      id: a.id,
      nomeArquivo: a.nomeArquivo,
      status: estadoVisto(a, agora).status,
      totalFornecedores: a.totalFornecedores,
      totalLancamentos: a.totalLancamentos,
      periodoInicio: a.dataInicio,
      periodoFim: a.dataFim,
      createdAt: isoformatSemFuso(a.createdAt),
    }));
}

/** `/arquivos/{id}/status` (mais o diagnóstico da leitura, que o original só escrevia no log). */
export function respostaDoStatus(a: ArquivoLido, agora: Date = new Date()) {
  const visto = estadoVisto(a, agora);
  return {
    id: a.id,
    status: visto.status,
    totalFornecedores: a.totalFornecedores ?? 0,
    totalLancamentos: a.totalLancamentos ?? 0,
    mensagemErro: visto.mensagemErro,
    diagnostico: (a.diagnostico ?? null) as DiagnosticoDoRazao | null,
  };
}

/** `/resumo/{id}`: as contagens por status e o total a pagar dos fornecedores do arquivo. */
export function respostaDoResumo(a: ArquivoLido, fornecedores: readonly FornecedorLido[]) {
  const conta = (status: string) => fornecedores.filter((f) => f.statusPagamento === status).length;
  return {
    arquivo: { id: a.id, nome: a.nomeArquivo, periodoInicio: a.dataInicio, periodoFim: a.dataFim },
    estatisticas: {
      totalFornecedores: fornecedores.length,
      totalLancamentos: a.totalLancamentos,
      fornecedoresQuitados: conta("QUITADO"),
      fornecedoresEmAberto: conta("EM_ABERTO"),
      fornecedoresAdiantados: conta("ADIANTADO"),
      fornecedoresSemMovimento: conta("SEM_MOVIMENTO"),
      fornecedoresComDivergencia: fornecedores.filter((f) => f.divergenciaCalculo === true).length,
      valorTotalAPagar: fixo(somaTodos([ZERO_CENTAVOS, ...fornecedores.map((f) => f.valorAPagar ?? ZERO_CENTAVOS)]), 2),
    },
  };
}

/**
 * `ORDER BY valor_a_pagar DESC` do PostgreSQL: o nulo primeiro; no mesmo valor, a ordem do arquivo (o
 * original não desempatava: valia a do disco).
 */
export function porValorAPagar(a: FornecedorLido, b: FornecedorLido): number {
  if (a.valorAPagar === null || b.valorAPagar === null) {
    if (a.valorAPagar === null && b.valorAPagar !== null) return -1;
    if (b.valorAPagar === null && a.valorAPagar !== null) return 1;
  } else {
    const c = compara(b.valorAPagar, a.valorAPagar);
    if (c) return c;
  }
  return a.ordem - b.ordem;
}

/** O filtro da lista: o status (vazio é todos) e o `skip`/`limit` do original (padrão 0 e 500). */
export type FiltroDosFornecedores = { status?: string | null; skip?: number; limit?: number };

/** `/fornecedores`: os do arquivo (com o status, se pedido), pelo valor a pagar, com `skip` e `limit`. */
export function respostaDosFornecedores(fornecedores: readonly FornecedorLido[], filtro: FiltroDosFornecedores) {
  return fornecedores
    .filter((f) => !filtro.status || f.statusPagamento === filtro.status)
    .sort(porValorAPagar)
    .slice(filtro.skip ?? 0, (filtro.skip ?? 0) + (filtro.limit ?? 500))
    .map((f) => ({
      id: f.id,
      codigoConta: f.codigoConta,
      contaContabil: f.contaContabil,
      nomeFornecedor: f.nomeFornecedor,
      totalCredito: dinheiro(f.totalCredito),
      totalDebito: dinheiro(f.totalDebito),
      saldoFinal: dinheiro(f.saldoFinal),
      valorAPagar: dinheiro(f.valorAPagar),
      statusPagamento: f.statusPagamento,
      qtdNfsPendentes: f.qtdNfsPendentes,
      qtdNfsParciais: f.qtdNfsParciais,
      divergenciaCalculo: f.divergenciaCalculo,
    }));
}

/** `/fornecedores/{id}`: o fornecedor, as compras com saldo e todos os lançamentos, pela data. */
export function respostaDoFornecedor(f: FornecedorLido, lancamentos: readonly LancamentoLido[]) {
  const ordenados = [...lancamentos].sort(porData);
  return {
    fornecedor: {
      id: f.id,
      codigoConta: f.codigoConta,
      contaContabil: f.contaContabil,
      nomeFornecedor: f.nomeFornecedor,
      cnpj: f.cnpj,
      saldoAnterior: dinheiro(f.saldoAnterior),
      totalCredito: dinheiro(f.totalCredito),
      totalDebito: dinheiro(f.totalDebito),
      saldoFinal: dinheiro(f.saldoFinal),
      valorAPagar: dinheiro(f.valorAPagar),
      statusPagamento: f.statusPagamento,
      divergenciaCalculo: f.divergenciaCalculo,
      divergenciaMotivo: f.mensagemErro,
    },
    comprasPendentes: ordenados
      .filter((l) => l.tipoOperacao === "COMPRA" && compara(l.valorSaldo ?? ZERO, ZERO) > 0)
      .map((c) => ({
        id: c.id,
        dataLancamento: c.dataLancamento,
        numeroNf: c.numeroNf,
        historico: c.historico,
        valorTotal: dinheiro(c.valorCredito),
        valorPagoParcial: dinheiro(c.valorPagoParcial),
        valorSaldo: dinheiro(c.valorSaldo),
        statusPagamento: c.statusPagamento,
      })),
    todosLancamentos: ordenados.map((l) => ({
      id: l.id,
      data: l.dataLancamento,
      lote: l.lote,
      historico: l.historico,
      tipoOperacao: l.tipoOperacao,
      valorDebito: dinheiro(l.valorDebito),
      valorCredito: dinheiro(l.valorCredito),
      saldoApos: dinheiro(l.saldoAposLancamento),
    })),
  };
}

/**
 * `/fornecedores/{id}/conciliacao-fifo`: as compras pela data, cada uma com o rastro dos pagamentos que a
 * abateram. O rastro é refeito aqui como no original (os pagamentos pela data, cada um nas compras com saldo,
 * sem o adiantamento); o pago, o saldo e o status vêm do que a conciliação gravou na compra.
 */
export function respostaDaFifo(lancamentos: readonly LancamentoLido[]) {
  const compras = lancamentos.filter((l) => l.tipoOperacao === "COMPRA").sort(porData);
  const pagamentos = lancamentos.filter((l) => l.tipoOperacao === "PAGAMENTO").sort(porData);
  const saldo = new Map(compras.map((c) => [c.id, moeda(c.valorCredito)]));
  type Rastro = { dataPagamento: string | null; historico: string; valorPago: string; saldoRestante: string };
  const rastro = new Map<string, Rastro[]>(compras.map((c) => [c.id, []]));
  for (const p of pagamentos) {
    let restante = moeda(p.valorDebito);
    for (const c of compras) {
      if (compara(saldo.get(c.id)!, ZERO) <= 0) continue;
      if (compara(restante, ZERO) <= 0) break;
      const aplicado = compara(saldo.get(c.id)!, restante) < 0 ? saldo.get(c.id)! : restante;
      saldo.set(c.id, subtrai(saldo.get(c.id)!, aplicado));
      restante = subtrai(restante, aplicado);
      rastro.get(c.id)!.push({ dataPagamento: p.dataLancamento, historico: p.historico, valorPago: fixo(aplicado, 2), saldoRestante: fixo(saldo.get(c.id)!, 2) });
    }
  }
  return {
    conciliacao: compras.map((c) => {
      const pags = rastro.get(c.id)!;
      return {
        numeroNf: c.numeroNf || "—",
        dataLancamento: c.dataLancamento,
        historico: c.historico,
        valorTotal: dinheiro(c.valorCredito),
        valorPago: dinheiro(c.valorPagoParcial),
        dataPagamento: pags.length ? pags[pags.length - 1].dataPagamento : null,
        valorSaldo: dinheiro(c.valorSaldo),
        status: c.statusPagamento || "PENDENTE",
        pagamentos: pags,
      };
    }),
  };
}

/** `/divergencias`: as não resolvidas (`resolvido IS false`: a nula fica de fora) dos fornecedores do arquivo. */
export function respostaDasDivergencias(divergencias: readonly DivergenciaLida[], fornecedoresDoArquivo: ReadonlySet<string>) {
  return divergencias
    .filter((d) => d.fornecedorId !== null && fornecedoresDoArquivo.has(d.fornecedorId) && d.resolvido === false)
    .sort((a, b) => a.ordem - b.ordem)
    .map((d) => ({
      id: d.id,
      fornecedorId: d.fornecedorId,
      tipo: d.tipo,
      severidade: d.severidade,
      descricao: d.descricao,
      diferenca: dinheiro(d.diferenca),
      createdAt: isoformatSemFuso(d.createdAt),
    }));
}

// ─── As exportações ──────────────────────────────────────────────────────────

/** A identidade visual que o escritório já recebe nos dois relatórios (cabeçalho azul, texto branco, largura 22). */
export const ESTILO_DO_CONCILPRO = { fundo: "4472C4", texto: "FFFFFF", largura: 22 } as const;

export const COLUNAS_DO_EXCEL = [
  "Código", "Conta Contábil", "Fornecedor", "CNPJ", "Total Compras", "Total Pagamentos", "Saldo a Pagar", "Status", "NFs Pendentes", "Divergência",
] as const;
export const FOLHA_DO_EXCEL = "Conciliação Fornecedores";
export const FOLHA_DOS_LANCAMENTOS = "Importação Lançamentos";

/** `/export/excel/{id}`: uma linha por fornecedor do arquivo (todos, em aberto, ou com divergência), pelo valor a pagar. */
export function linhasDoExcel(fornecedores: readonly FornecedorLido[], tipo: TipoDoExcel): Linha[] {
  return fornecedores
    .filter((f) => (tipo === "em_aberto" ? f.statusPagamento === "EM_ABERTO" : tipo === "divergencias" ? f.divergenciaCalculo === true : true))
    .sort(porValorAPagar)
    .map((f): Linha => ({
      "Código": f.codigoConta,
      "Conta Contábil": f.contaContabil,
      "Fornecedor": f.nomeFornecedor,
      ...(f.cnpj !== null ? { CNPJ: f.cnpj } : {}),
      "Total Compras": f.totalCredito ?? ZERO_CENTAVOS,
      "Total Pagamentos": f.totalDebito ?? ZERO_CENTAVOS,
      "Saldo a Pagar": f.valorAPagar ?? ZERO_CENTAVOS,
      ...(f.statusPagamento !== null ? { Status: f.statusPagamento } : {}),
      ...(f.qtdNfsPendentes !== null ? { "NFs Pendentes": dec(String(f.qtdNfsPendentes)) } : {}),
      "Divergência": f.divergenciaCalculo ? "Sim" : "Não",
    }));
}

export type LancamentoDaExportacao = LancamentoLido & { codigoConta: string; nomeFornecedor: string };

/**
 * `/export/lancamentos/{id}`: um lançamento por linha, no layout de importação contábil, pela data e pelo nome
 * do fornecedor (no mesmo dia e fornecedor, a ordem do arquivo). A conta do fornecedor é um dos lados; qual,
 * decide o próprio débito (débito no fornecedor: a conta dele a débito e a contrapartida a crédito). A
 * contrapartida só existe quando o Razão trazia a coluna; sem ela, sai em branco.
 */
export function linhasDosLancamentos(lancamentos: readonly LancamentoDaExportacao[]): Linha[] {
  return [...lancamentos]
    .sort((a, b) =>
      a.dataLancamento < b.dataLancamento ? -1 : a.dataLancamento > b.dataLancamento ? 1 : a.nomeFornecedor < b.nomeFornecedor ? -1 : a.nomeFornecedor > b.nomeFornecedor ? 1 : a.ordem - b.ordem,
    )
    .map((l): Linha => {
      const debitoNoFornecedor = l.valorDebito !== null && !ehZero(l.valorDebito);
      const [contaDebito, contaCredito] = debitoNoFornecedor ? [l.codigoConta, l.contaPartida] : [l.contaPartida, l.codigoConta];
      const valor = debitoNoFornecedor ? l.valorDebito : l.valorCredito;
      const [a, m, d] = l.dataLancamento.split("-");
      return {
        Data: `${d}/${m}/${a}`,
        "Cód. Conta Debito": contaDebito || "",
        "Cód. Conta Credito": contaCredito || "",
        Valor: valor && !ehZero(valor) ? valor : ZERO_CENTAVOS,
        "Cód. Histórico": "",
        "Complemento Histórico": l.historico || "",
        "Inicia Lote": l.lote || "",
        "Código Matriz/Filial": "",
        "Centro de Custo Débito": "",
        "Centro de Custo Crédito": "",
      };
    });
}

export const COLUNAS_DOS_LANCAMENTOS = COLUNAS_LANCAMENTOS_IMPORTACAO;
