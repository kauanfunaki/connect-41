// A planilha de lançamentos preenchida pelo escritório, importada no lugar do extrato (porte de
// `extrato/planilha_manual.py`, contabil-core `1042439`, 08/12/2026; chamado aprovado pela coordenação).
//
// O leitor de planilha do extrato (`planilha.ts`) lê o que o BANCO exportou e se adapta ao arquivo. Aqui a
// fonte é uma pessoa digitando: o escritório monta a planilha à mão para escrever o histórico do jeito que vai
// classificar. O risco é o erro humano (data trocada, sinal invertido, linha digitada duas vezes, lançamento
// esquecido) sem documento do banco para desmentir. Por isso as regras são o oposto das do extrato:
//
// - MODELO FIXO: DATA, HISTORICO, VALOR e SALDO (opcional), na primeira aba. Nada de adivinhar layout.
// - TUDO OU NADA: qualquer linha com problema recusa o arquivo inteiro, com a lista linha a linha.
// - SALDO CONFERIDO: entre dois saldos informados, o segundo é o primeiro mais os valores entre eles. Sem
//   saldo, importa com aviso de que nada foi conferido.
// - ORDEM CRONOLÓGICA: data voltando é recusada, e não reordenada às cegas.
// - ORIGEM REGISTRADA: o lote nasce com `origem = "planilha_manual"` e a importação vai para a auditoria.

import { strip } from "@/lib/revisao-contabil/motor/py";
import type { Celula } from "../planilha/celula";
import { compara, dec, decimal, ehZero, igual, NAO_FINITO, reescala, soma, somaTodos, subtrai, modulo, type Dec } from "../motor/decimal";
import type { TransacaoOfx } from "../motor/ofx";
import { ehLinhaDeSaldo, reais } from "../motor/valorConfiavel";
import { gerarFitid } from "./comum";
import { lerLinhas, paraData, paraDecimal } from "./planilha";

export const EXTENSOES_DA_PLANILHA_MANUAL = [".xlsx", ".xlsm", ".xls", ".csv"] as const;
export const COLUNAS_DO_MODELO = ["DATA", "HISTORICO", "VALOR", "SALDO"] as const;
export const MAX_LANCAMENTOS = 5000;
/** `CoreTransacao.historico` é VARCHAR(500): cortar calado mudaria o texto escrito para classificar. */
export const MAX_HISTORICO = 500;
/** Mais que isso a tela não ajuda: o problema costuma ser o arquivo inteiro. */
export const MAX_ERROS = 100;
const TOLERANCIA_SALDO = dec("0.01");
const DATA_MINIMA = "2000-01-01";

/** Rótulos aceitos no cabeçalho, sem acento e em minúsculas. O modelo usa o primeiro. */
const ROTULOS: Record<Papel, readonly string[]> = {
  data: ["data"],
  historico: ["historico", "descricao", "lancamento"],
  valor: ["valor", "valor (r$)", "valor r$"],
  saldo: ["saldo", "saldo (r$)", "saldo r$"],
};
type Papel = "data" | "historico" | "valor" | "saldo";

/** Onde está o problema (a linha como o Excel mostra; o cabeçalho é a linha 1 do modelo) e o que corrigir. */
export type ErroDaLinha = { linha: number | null; coluna: string | null; mensagem: string };

export function textoDoErro(e: ErroDaLinha): string {
  const onde = [e.linha !== null ? `linha ${e.linha}` : null, e.coluna ? `coluna ${e.coluna}` : null].filter(Boolean);
  return (onde.length ? onde.join(", ") + ": " : "") + e.mensagem;
}

export class PlanilhaManualInvalida extends Error {
  constructor(readonly erros: ErroDaLinha[]) {
    const resumo = erros.slice(0, 3).map(textoDoErro).join("; ");
    super(`A planilha tem ${erros.length} problema(s): ${resumo}${erros.length > 3 ? ` (e mais ${erros.length - 3})` : ""}`);
    this.name = "PlanilhaManualInvalida";
  }
}

export type PlanilhaManualLida = {
  transacoes: TransacaoOfx[];
  avisos: string[];
  periodoInicio: string;
  periodoFim: string;
  totalEntradas: Dec;
  totalSaidas: Dec;
  saldoInicial: Dec | null;
  saldoFinal: Dec | null;
  /** Só quando há ao menos dois saldos e a cadeia fechou. Falso não é "errado" (errado recusa): é "não houve como conferir". */
  saldoConferido: boolean;
};

const ZERO = dec("0");

function chaveDoRotulo(valor: Celula): string {
  const t = typeof valor === "string" ? valor : valor === null ? "" : "valor" in valor ? String(valor.valor) : "";
  const semAcento = t.trim().toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");
  return semAcento.split(/\s+/).filter(Boolean).join(" ");
}

function acharCabecalho(linhas: Celula[][]): { indice: number; colunas: Partial<Record<Papel, number>> } | null {
  for (let indice = 0; indice < Math.min(20, linhas.length); indice++) {
    const colunas: Partial<Record<Papel, number>> = {};
    linhas[indice].forEach((celula, coluna) => {
      const c = chaveDoRotulo(celula);
      for (const papel of Object.keys(ROTULOS) as Papel[]) {
        if (ROTULOS[papel].includes(c) && colunas[papel] === undefined) colunas[papel] = coluna;
      }
    });
    if (colunas.data !== undefined && colunas.historico !== undefined && colunas.valor !== undefined) return { indice, colunas };
  }
  return null;
}

/**
 * O número da célula. O float do Excel vem com ruído quando a célula é fórmula (=A2+B2 dá 1234.5600000000002):
 * arredonda para centavos se o ruído for só isso, e deixa as casas a mais aparecerem se forem de verdade.
 */
function numero(valor: Celula): Dec | null {
  if (valor !== null && typeof valor !== "string" && valor.tipo === "float") {
    const centavos = Math.round(valor.valor * 100) / 100;
    if (Math.abs(valor.valor - centavos) < 1e-6) {
      const d = decimal(centavos.toFixed(2));
      return d === null || d === NAO_FINITO ? null : d;
    }
  }
  return paraDecimal(valor);
}

const vazia = (v: Celula) => v === null || (typeof v === "string" && !v.trim());
const textoDaCelula = (v: Celula) => (v === null ? "" : typeof v === "string" ? v : "valor" in v ? String(v.valor) : "");
const dataBr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const centavos = (d: Dec) => reescala(d, -2);

type Lida = { numero: number; data: string; historico: string; valor: Dec; saldo: Dec | null };

/** Valida a planilha inteira e devolve os lançamentos, ou recusa com a lista de problemas (`PlanilhaManualInvalida`). */
/** Hoje ("AAAA-MM-DD") no fuso do escritório, como o `date.today()` do servidor do original. */
export function hojeNoEscritorio(agora = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit" }).format(agora);
}

export function lerPlanilhaManual(bytes: Uint8Array, nomeArquivo: string, hoje: string = hojeNoEscritorio()): PlanilhaManualLida {
  const nome = (nomeArquivo || "").toLowerCase();
  if (!EXTENSOES_DA_PLANILHA_MANUAL.some((e) => nome.endsWith(e))) {
    throw new PlanilhaManualInvalida([{ linha: null, coluna: null, mensagem: "Envie a planilha em Excel (.xlsx ou .xls) ou CSV." }]);
  }
  let linhas: Celula[][];
  try {
    linhas = lerLinhas(bytes, nome);
  } catch {
    throw new PlanilhaManualInvalida([{ linha: null, coluna: null, mensagem: "Não foi possível abrir o arquivo como planilha." }]);
  }
  const achado = acharCabecalho(linhas);
  if (!achado) {
    throw new PlanilhaManualInvalida([
      {
        linha: null,
        coluna: null,
        mensagem:
          "Cabeçalho do modelo não encontrado. A primeira aba precisa ter as colunas DATA, HISTORICO e VALOR (SALDO é opcional). Baixe o modelo e cole os lançamentos nele.",
      },
    ]);
  }
  const { indice: linhaDoCabecalho, colunas } = achado;
  const celula = (linha: Celula[], papel: Papel): Celula => {
    const p = colunas[papel];
    return p === undefined || p >= linha.length ? null : linha[p];
  };
  const anoDeReferencia = Number(hoje.slice(0, 4));

  const erros: ErroDaLinha[] = [];
  const lidas: Lida[] = [];
  let ultimaData: string | null = null;
  for (let indice = linhaDoCabecalho + 1; indice < linhas.length; indice++) {
    if (erros.length >= MAX_ERROS) break;
    const linha = linhas[indice];
    const numeroDaLinha = indice + 1;
    const brutoData = celula(linha, "data");
    const brutoHist = celula(linha, "historico");
    const brutoValor = celula(linha, "valor");
    const brutoSaldo = celula(linha, "saldo");
    if ([brutoData, brutoHist, brutoValor, brutoSaldo].every(vazia)) continue;
    const daLinha: ErroDaLinha[] = [];
    const erro = (coluna: string, mensagem: string) => daLinha.push({ linha: numeroDaLinha, coluna, mensagem });

    let data: string | null = null;
    if (vazia(brutoData)) erro("DATA", "data não preenchida.");
    else {
      data = paraData(brutoData, anoDeReferencia);
      if (data === null) erro("DATA", `“${textoDaCelula(brutoData)}” não é uma data válida (use DD/MM/AAAA).`);
      else if (data > hoje) {
        erro("DATA", `${dataBr(data)} é uma data futura.`);
        data = null;
      } else if (data < DATA_MINIMA) {
        erro("DATA", `${dataBr(data)} parece digitada errado.`);
        data = null;
      }
    }

    const historico = textoDaCelula(brutoHist).split(/\s+/).filter(Boolean).join(" ");
    if (!historico) erro("HISTORICO", "histórico não preenchido.");
    else if ([...historico].length > MAX_HISTORICO) erro("HISTORICO", `histórico com ${[...historico].length} caracteres; o limite é ${MAX_HISTORICO}.`);
    else if (ehLinhaDeSaldo(historico)) {
      erro("HISTORICO", `“${historico}” é linha de saldo, não lançamento. Apague a linha e, se quiser conferir o saldo, informe-o na coluna SALDO do lançamento.`);
    }

    let valor: Dec | null = null;
    if (vazia(brutoValor)) erro("VALOR", "valor não preenchido.");
    else {
      valor = numero(brutoValor);
      if (valor === null) erro("VALOR", `“${textoDaCelula(brutoValor)}” não é um valor numérico.`);
      else if (ehZero(valor)) {
        erro("VALOR", "valor zerado.");
        valor = null;
      } else if (!igual(valor, centavos(valor))) {
        erro("VALOR", `${strip(textoDaCelula(brutoValor))} tem mais de duas casas decimais.`);
        valor = null;
      }
    }

    let saldo: Dec | null = null;
    if (!vazia(brutoSaldo)) {
      saldo = numero(brutoSaldo);
      if (saldo === null) erro("SALDO", `“${textoDaCelula(brutoSaldo)}” não é um valor numérico.`);
    }

    if (data !== null && ultimaData !== null && data < ultimaData) {
      erro(
        "DATA",
        `${dataBr(data)} é anterior à data da linha de cima (${dataBr(ultimaData)}). Os lançamentos devem estar em ordem cronológica, do mais antigo para o mais recente.`,
      );
    }
    if (data !== null && (ultimaData === null || data > (ultimaData as string))) ultimaData = data;

    if (daLinha.length) {
      erros.push(...daLinha);
      continue;
    }
    lidas.push({ numero: numeroDaLinha, data: data!, historico, valor: centavos(valor!), saldo: saldo ? centavos(saldo) : null });
  }

  if (!erros.length && !lidas.length) erros.push({ linha: null, coluna: null, mensagem: "A planilha não tem nenhum lançamento." });
  if (!erros.length && lidas.length > MAX_LANCAMENTOS) {
    erros.push({ linha: null, coluna: null, mensagem: `A planilha tem ${lidas.length} lançamentos; o limite é ${MAX_LANCAMENTOS} por arquivo. Divida por mês.` });
  }
  if (erros.length) throw new PlanilhaManualInvalida(erros);
  erros.push(...conferirSaldos(lidas));
  if (erros.length) throw new PlanilhaManualInvalida(erros);
  return montar(lidas);
}

/** Entre dois saldos informados, o segundo é o primeiro mais os valores das linhas entre eles (inclusive a dele). */
function conferirSaldos(lidas: readonly Lida[]): ErroDaLinha[] {
  const erros: ErroDaLinha[] = [];
  let anterior: { numero: number; saldo: Dec } | null = null;
  let acumulado = ZERO;
  for (const l of lidas) {
    acumulado = soma(acumulado, l.valor);
    if (l.saldo === null) continue;
    if (anterior) {
      const esperado = soma(anterior.saldo, acumulado);
      const diferenca = subtrai(l.saldo, esperado);
      if (compara(modulo(diferenca), TOLERANCIA_SALDO) > 0) {
        erros.push({
          linha: l.numero,
          coluna: "SALDO",
          mensagem:
            `saldo informado ${reais(l.saldo)}, mas o saldo da linha ${anterior.numero} (${reais(anterior.saldo)}) mais os valores até aqui dá ${reais(esperado)} — ` +
            `diferença de ${reais(diferenca)}. Confira se falta lançamento, se algum sinal está trocado ou se o saldo foi digitado errado.`,
        });
        if (erros.length >= MAX_ERROS) break;
      }
    }
    anterior = { numero: l.numero, saldo: l.saldo };
    acumulado = ZERO;
  }
  return erros;
}

function montar(lidas: readonly Lida[]): PlanilhaManualLida {
  // A identidade de cada lançamento (a chave de duplicidade): data, histórico, valor e a ocorrência dessa
  // combinação no arquivo. Não a posição: reimportar a planilha com uma linha nova no meio importa só a nova.
  const ocorrencias = new Map<string, number[]>();
  const transacoes: TransacaoOfx[] = lidas.map((l, i) => {
    const historicoMaiusculo = l.historico.toUpperCase();
    const chave = `${l.data}|${historicoMaiusculo}|${l.valor.negativo ? "-" : ""}${l.valor.coeficiente}e${l.valor.expoente}`;
    const vistas = [...(ocorrencias.get(chave) ?? []), l.numero];
    ocorrencias.set(chave, vistas);
    return {
      fitid: gerarFitid(l.data, historicoMaiusculo, l.valor, vistas.length),
      data: l.data,
      valor: l.valor,
      historico: l.historico,
      tipoOfx: compara(l.valor, ZERO) > 0 ? "CREDIT" : "DEBIT",
      saldoApos: l.saldo,
      ordem: i + 1,
    };
  });

  const avisos: string[] = [];
  const repetidas = [...ocorrencias.values()].filter((ls) => ls.length > 1);
  for (const ls of repetidas.slice(0, 10)) {
    avisos.push(`As linhas ${ls.join(", ")} têm a mesma data, histórico e valor. Se não forem lançamentos diferentes de verdade, é digitação dupla.`);
  }
  if (repetidas.length > 10) avisos.push(`E mais ${repetidas.length - 10} grupos de linhas repetidas.`);

  const resultado: PlanilhaManualLida = {
    transacoes,
    avisos,
    periodoInicio: lidas[0].data,
    periodoFim: lidas[lidas.length - 1].data,
    totalEntradas: somaTodos(lidas.filter((l) => compara(l.valor, ZERO) > 0).map((l) => l.valor)),
    totalSaidas: somaTodos(lidas.filter((l) => compara(l.valor, ZERO) < 0).map((l) => l.valor)),
    saldoInicial: null,
    saldoFinal: null,
    saldoConferido: false,
  };

  const comSaldo = lidas.flatMap((l, i) => (l.saldo !== null ? [{ i, saldo: l.saldo }] : []));
  if (comSaldo.length) {
    const primeiro = comSaldo[0];
    const ultimo = comSaldo[comSaldo.length - 1];
    resultado.saldoInicial = subtrai(primeiro.saldo, somaTodos(lidas.slice(0, primeiro.i + 1).map((l) => l.valor)));
    resultado.saldoFinal = soma(ultimo.saldo, somaTodos(lidas.slice(ultimo.i + 1).map((l) => l.valor)));
    resultado.saldoConferido = comSaldo.length >= 2;
    if (comSaldo.length === 1) {
      avisos.push("Só uma linha tem SALDO preenchido: não há com o que conferir. Preencha o saldo ao menos no primeiro e no último lançamento.");
    } else if (ultimo.i !== lidas.length - 1) {
      avisos.push("O último lançamento não tem SALDO: os lançamentos depois do último saldo informado não foram conferidos.");
    }
  } else {
    avisos.push(
      "A coluna SALDO está vazia, então nada foi conferido: um lançamento esquecido ou com sinal trocado entra sem aviso. Preencha o saldo ao menos no primeiro e no último lançamento.",
    );
  }
  return resultado;
}

/** As instruções da aba do modelo (as mesmas do original). */
export const INSTRUCOES_DO_MODELO = [
  "Como preencher",
  "",
  "• Um lançamento por linha, a partir da linha 2 da aba Lançamentos. Não mude nem apague o cabeçalho.",
  "• DATA: data do lançamento, DD/MM/AAAA. Em ordem cronológica, do mais antigo para o mais recente.",
  "• HISTORICO: a descrição do lançamento (até 500 caracteres). É ela que a classificação usa.",
  "• VALOR: entrada positiva, saída NEGATIVA (com sinal de menos). Sem R$.",
  "• SALDO: o saldo da conta depois do lançamento, como está no extrato do banco. Opcional, mas recomendado ao menos no primeiro e no último lançamento: é a única conferência de que nenhum lançamento ficou de fora ou com sinal trocado.",
  "• Não inclua linhas de saldo (SALDO ANTERIOR, SALDO DO DIA, SALDO FINAL...) como lançamento.",
  "",
  "Atenção",
  "",
  "Esta planilha substitui o extrato do banco e é digitada à mão. O sistema confere o formato e, quando informado, o saldo — mas não tem como saber se o conteúdo corresponde ao que de fato aconteceu na conta. Confira com o extrato antes de importar.",
] as const;

/**
 * O modelo que a tela oferece para download: o cabeçalho, as validações de data e valor e a aba de instruções.
 * Gerado aqui, e não guardado como arquivo, para o modelo e a regra que o lê nunca divergirem.
 */
export async function modeloDaPlanilhaManual(): Promise<Uint8Array> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Lançamentos", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.addRow([...COLUNAS_DO_MODELO]);
  ws.getRow(1).eachCell((c) => {
    c.font = { bold: true };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDDEBF7" } };
  });
  [12, 60, 16, 16].forEach((largura, i) => (ws.getColumn(i + 1).width = largura));
  ws.getColumn(1).numFmt = "DD/MM/YYYY";
  ws.getColumn(3).numFmt = "#,##0.00;-#,##0.00";
  ws.getColumn(4).numFmt = "#,##0.00;-#,##0.00";
  for (let linha = 2; linha <= MAX_LANCAMENTOS + 1; linha++) {
    ws.getCell(linha, 1).dataValidation = {
      type: "date", operator: "greaterThan", formulae: [new Date(Date.UTC(2000, 0, 1))], allowBlank: true,
      showErrorMessage: true, errorTitle: "Data inválida", error: "Digite a data no formato DD/MM/AAAA.",
    };
    ws.getCell(linha, 3).dataValidation = {
      type: "decimal", operator: "notEqual", formulae: [0], allowBlank: true,
      showErrorMessage: true, errorTitle: "Valor inválido", error: "Digite um número diferente de zero. Saída com sinal de menos.",
    };
  }
  const instrucoes = wb.addWorksheet("Instruções");
  instrucoes.getColumn(1).width = 110;
  for (const texto of INSTRUCOES_DO_MODELO) instrucoes.addRow([texto]);
  for (const linha of [1, 11]) instrucoes.getCell(linha, 1).font = { bold: true, size: 12 };
  instrucoes.getColumn(1).alignment = { wrapText: true, vertical: "top" };
  return new Uint8Array(await wb.xlsx.writeBuffer());
}
