// Os leitores do balancete e do razão exportados da Domínio (18/12/2026, FUN-1463).
//
// Nada é lido do zero: os leitores que o Connect já tem fazem a leitura, e aqui só se junta o
// resultado no formato da consulta, com o que ficou de fora e por quê.
//
// - Balancete em PDF (ou TXT com o mesmo texto): `parsePages`, o leitor do motor da Revisão do
//   fechamento (src/lib/revisao-contabil/motor/leitura.ts), com e sem a coluna Classificação.
// - Balancete em planilha (.xlsx, .xls, .csv, .txt separado): as células pelos leitores de planilha do
//   Contábil Core (src/lib/contabil-core/planilha) e o cabeçalho achado pelo nome das colunas, em
//   qualquer uma das primeiras 40 linhas (a Domínio põe empresa, CNPJ e período em cima).
// - Razão em PDF (ou TXT): `parseLedger`, o mesmo motor da Revisão; o débito/crédito sai da cadeia de
//   saldo, nunca presumido.
// - Razão em planilha (.xlsx, .xls): `parsearPlanilhaRazao` / `parsearXlsRazao`, o leitor determinístico
//   do ConcilPro (src/lib/contabil-core/conciliacao/razaoPlanilha.ts), sem IA.
//
// Sem banco: os testes rodam com arquivos fictícios escritos no próprio teste.

import { paginasDoPdf, decodificarTexto } from "@/lib/revisao-contabil/motor/arquivo";
import { MONEY, norm, number } from "@/lib/revisao-contabil/motor/base";
import { parseLedger, parsePages } from "@/lib/revisao-contabil/motor/leitura";
import { splitlines, strip } from "@/lib/revisao-contabil/motor/py";
import { lerPlanilhasExcel, ErroDeRelatorio } from "@/lib/contabil-core/planilha/excel";
import { linhasDoCsv } from "@/lib/contabil-core/planilha/csv";
import type { Celula } from "@/lib/contabil-core/planilha/celula";
import { parsearPlanilhaRazao, parsearXlsRazao, inteiroComoTexto, decimalDaCelula } from "@/lib/contabil-core/conciliacao/razaoPlanilha";
import type { RazaoPlanilha } from "@/lib/contabil-core/conciliacao/razaoTipos";
import { centavosDoBanco, type Dec } from "@/lib/contabil-core/motor/decimal";
import { competenciaBR, formatoDoArquivo, FORMATOS_ACEITOS, type ContaDoBalancete, type Ignorada, type TipoDaImportacao } from "./regras";

/** O arquivo não serve: a mensagem vai para a pessoa como está. */
export class ErroDaLeitura extends Error {
  constructor(mensagem: string) {
    super(mensagem);
    this.name = "ErroDaLeitura";
  }
}

/** O período escrito no arquivo, em "AAAA-MM-DD". */
export type Periodo = { inicio: string; fim: string };

export type BalanceteLido = { contas: ContaDoBalancete[]; ignoradas: Ignorada[]; avisos: string[]; periodo: Periodo | null };

export type ContaDoRazao = {
  codigo: string;
  classificacao: string | null;
  descricao: string;
  /** O saldo no começo da competência, com sinal; `null` quando o arquivo não diz. */
  saldoAnterior: number | null;
  totalDebito: number;
  totalCredito: number;
};

export type LancamentoDoRazao = {
  contaCodigo: string;
  /** "AAAA-MM-DD" */
  data: string;
  lote: string | null;
  historico: string;
  contrapartida: string | null;
  debito: number;
  credito: number;
  /** O saldo depois do lançamento, com sinal; `null` quando o arquivo não traz. */
  saldo: number | null;
};

export type RazaoLido = { contas: ContaDoRazao[]; lancamentos: LancamentoDoRazao[]; ignoradas: Ignorada[]; avisos: string[]; periodo: Periodo | null };

const LIMITES_DA_PLANILHA = { linhas: 50_000, celulas: 2_000_000 };

// ─── Entrada ────────────────────────────────────────────────────────────────

function conferirFormato(tipo: TipoDaImportacao, nome: string): string {
  const formato = formatoDoArquivo(nome);
  if (!FORMATOS_ACEITOS[tipo].includes(formato)) {
    throw new ErroDaLeitura(`Formato não aceito para o ${tipo === "razao" ? "razão" : "balancete"}: envie ${FORMATOS_ACEITOS[tipo].map((f) => f.toUpperCase()).join(", ")}.`);
  }
  return formato;
}

async function paginasDoArquivo(formato: string, bytes: Uint8Array): Promise<string[]> {
  if (formato === "pdf") {
    let paginas: string[];
    try {
      paginas = await paginasDoPdf(bytes);
    } catch (e) {
      throw new ErroDaLeitura(e instanceof Error && e.message.includes("PDF") ? e.message : "Não deu para abrir o PDF.");
    }
    if (paginas.join("").trim().length < 40) throw new ErroDaLeitura("O PDF não tem texto (é uma imagem). Exporte da Domínio em PDF com texto ou em planilha.");
    return paginas;
  }
  try {
    return [decodificarTexto(bytes)];
  } catch {
    throw new ErroDaLeitura("Não deu para ler o texto do arquivo.");
  }
}

function grades(formato: string, nome: string, bytes: Uint8Array): { nome: string; linhas: Celula[][] }[] {
  if (formato === "csv" || formato === "txt") return [{ nome: "", linhas: linhasDoCsv(bytes) }];
  try {
    return lerPlanilhasExcel(bytes, nome, LIMITES_DA_PLANILHA);
  } catch (e) {
    throw new ErroDaLeitura(e instanceof ErroDeRelatorio ? e.message : "Não deu para abrir a planilha. Salve de novo como .xlsx e envie.");
  }
}

// ─── Período ────────────────────────────────────────────────────────────────

const DATA_BR = /(\d{2})\/(\d{2})\/(\d{4})/g;

/** O período da linha que fala em "Período" e tem duas datas ("01/03/2026 a 31/03/2026"). */
export function periodoDoTexto(linhas: readonly string[]): Periodo | null {
  for (const linha of linhas) {
    if (!norm(linha).includes("PERIODO")) continue;
    const datas = [...linha.matchAll(DATA_BR)].map((m) => `${m[3]}-${m[2]}-${m[1]}`);
    if (datas.length >= 2) return { inicio: datas[0], fim: datas[1] };
  }
  return null;
}

const dataBR = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
export const periodoBR = (p: Periodo) => `${dataBR(p.inicio)} a ${dataBR(p.fim)}`;

/**
 * O arquivo é da competência escolhida: o fim do período escrito nele cai no mês. Um balancete
 * acumulado do ano (01/01 a 31/03) vale para março; o de fevereiro, não. Sem período no arquivo,
 * passa com um aviso.
 */
function conferirCompetencia(periodo: Periodo | null, competencia: string, avisos: string[]): void {
  if (!periodo) {
    avisos.push(`O arquivo não diz o período. Confira se ele é mesmo de ${competenciaBR(competencia)}.`);
    return;
  }
  if (periodo.fim.slice(0, 7) !== competencia) {
    throw new ErroDaLeitura(`O arquivo é do período ${periodoBR(periodo)}, e a competência escolhida é ${competenciaBR(competencia)}. Escolha a competência certa ou exporte de novo da Domínio.`);
  }
}

// ─── Balancete ──────────────────────────────────────────────────────────────

/** O balancete de um arquivo exportado da Domínio. */
export async function lerBalanceteDaDominio(nome: string, bytes: Uint8Array, competencia: string): Promise<BalanceteLido> {
  const formato = conferirFormato("balancete", nome);
  let lido: BalanceteLido | null = null;
  if (formato !== "pdf") {
    lido = balanceteDasGrades(grades(formato, nome, bytes));
    // O TXT pode ser a planilha separada por ";" ou o relatório em texto, como o PDF.
    if (!lido && formato === "txt") lido = balanceteDasPaginas(await paginasDoArquivo(formato, bytes));
    if (!lido) throw new ErroDaLeitura("Não achei o cabeçalho do balancete. A planilha precisa das colunas Classificação (ou Código), Descrição, Saldo anterior, Débito, Crédito e Saldo atual.");
  } else lido = balanceteDasPaginas(await paginasDoArquivo(formato, bytes));
  if (!lido) throw new ErroDaLeitura("Não achei o cabeçalho do balancete (Saldo anterior, Débito, Crédito e Saldo atual).");
  if (!lido.contas.length) {
    const motivo = lido.ignoradas[0] ? ` A primeira linha que ficou de fora: ${lido.ignoradas[0].onde}, ${lido.ignoradas[0].motivo}.` : "";
    throw new ErroDaLeitura("Nenhuma conta do balancete foi lida." + motivo);
  }
  conferirCompetencia(lido.periodo, competencia, lido.avisos);
  return lido;
}

const TAIL = new RegExp(String.raw`\s+(` + MONEY + String.raw`)\s+(` + MONEY + String.raw`)\s+(` + MONEY + String.raw`)\s+(` + MONEY + String.raw`)\s*$`);
const CABECALHO_DO_BALANCETE = ["SALDO ANTERIOR", "DEBITO", "CREDITO", "SALDO ATUAL"];

/**
 * O balancete do texto das páginas (PDF ou TXT do relatório), pelo leitor do motor da Revisão.
 * `null` quando o texto não tem o cabeçalho do balancete. As linhas com os quatro valores que não
 * viraram conta (totais, resumo do fim) entram como ignoradas.
 */
export function balanceteDasPaginas(paginas: readonly string[]): BalanceteLido | null {
  const fatos = parsePages([...paginas]);
  if (fatos.ledger) throw new ErroDaLeitura("Este arquivo é um razão. Importe-o em “Razão”.");
  if (!fatos.layout) return null;
  const lidas = new Set(fatos.accounts.map((a) => `${a.page}:${a.line}`));
  const contas: ContaDoBalancete[] = fatos.accounts.map((a) => ({
    codigo: a.id || null,
    classificacao: a.classified === false ? "" : a.code,
    descricao: a.name,
    saldoAnterior: a.opening,
    debito: a.debit,
    credito: a.credit,
    saldoAtual: a.closing,
  }));
  const ignoradas: Ignorada[] = [];
  const linhasDeTexto: string[] = [];
  paginas.forEach((pagina, pi) => {
    let depoisDoCabecalho = pi > 0;
    splitlines(pagina).forEach((linha, li) => {
      linhasDeTexto.push(linha);
      const limpa = norm(strip(linha));
      if (CABECALHO_DO_BALANCETE.every((x) => limpa.includes(x))) {
        depoisDoCabecalho = true;
        return;
      }
      if (!depoisDoCabecalho || !TAIL.test(linha) || lidas.has(`${pi + 1}:${li + 1}`)) return;
      ignoradas.push({ onde: `página ${pi + 1}, linha ${li + 1}`, motivo: `quatro valores sem código e classificação de conta (total ou resumo): “${strip(linha).slice(0, 80)}”` });
    });
  });
  const avisos = (fatos.parseWarnings ?? []).filter((w) => !w.includes("não foram estruturadas"));
  return { contas, ignoradas, avisos, periodo: periodoDoTexto(linhasDeTexto) };
}

type Coluna = "codigo" | "classificacao" | "descricao" | "saldoAnterior" | "debito" | "credito" | "saldoAtual";

const ROTULOS: Record<Coluna, readonly string[]> = {
  codigo: ["CODIGO", "COD", "CODIGO REDUZIDO", "COD REDUZIDO", "REDUZIDO", "CONTA REDUZIDA"],
  classificacao: ["CLASSIFICACAO", "CLASSIF", "CONTA CONTABIL", "CONTA"],
  descricao: ["DESCRICAO", "DESCRICAO DA CONTA", "NOME", "NOME DA CONTA"],
  saldoAnterior: ["SALDO ANTERIOR", "SALDO INICIAL"],
  debito: ["DEBITO", "DEBITOS"],
  credito: ["CREDITO", "CREDITOS"],
  saldoAtual: ["SALDO ATUAL", "SALDO FINAL"],
};
const VALORES: readonly Coluna[] = ["saldoAnterior", "debito", "credito", "saldoAtual"];
const ROTULO_DA_COLUNA: Record<Coluna, string> = {
  codigo: "Código",
  classificacao: "Classificação",
  descricao: "Descrição",
  saldoAnterior: "Saldo anterior",
  debito: "Débito",
  credito: "Crédito",
  saldoAtual: "Saldo atual",
};

/** O texto da célula, sem espaços nas pontas. */
function textoDaCelula(c: Celula): string {
  if (c === null) return "";
  if (typeof c === "string") return c.trim();
  if (c.tipo === "int") return c.valor.toString();
  if (c.tipo === "float") return String(c.valor);
  return String(c.valor);
}

/** O rótulo normalizado: sem acento, em maiúsculas, sem pontuação. */
const rotulo = (c: Celula) => norm(textoDaCelula(c)).replace(/[^A-Z0-9 ]/g, " ").replace(/\s+/g, " ").trim();

function colunasDoCabecalho(linha: readonly Celula[]): Partial<Record<Coluna, number>> | null {
  const achadas: Partial<Record<Coluna, number>> = {};
  linha.forEach((c, i) => {
    const r = rotulo(c);
    if (!r) return;
    for (const col of Object.keys(ROTULOS) as Coluna[]) {
      if (achadas[col] === undefined && ROTULOS[col].includes(r)) {
        achadas[col] = i;
        return;
      }
    }
  });
  const temValores = VALORES.every((v) => achadas[v] !== undefined);
  return temValores && (achadas.classificacao !== undefined || achadas.codigo !== undefined) ? achadas : null;
}

const NUMERO_DE_TEXTO = /^\(?\s*[-+]?\s*(R\$)?\s*[\d.,]+\s*\)?\s*[DC]?$/i;

/**
 * Os centavos da célula, com sinal (credor negativo). Vazia é `undefined` (a linha decide); texto que
 * não é número é `null`. A coluna "D/C" logo depois do saldo, sem rótulo, vira o sinal.
 */
function centavosDaCelula(c: Celula, lado: Celula): number | null | undefined {
  if (c === null || (typeof c === "string" && !c.trim())) return undefined;
  let v: number | null;
  if (typeof c === "string") {
    const t = c.trim().toUpperCase();
    if (!NUMERO_DE_TEXTO.test(t)) return null;
    const credor = t.endsWith("C") || t.startsWith("(") || t.startsWith("-");
    const sem = t.replace(/[DC()]$/g, "").replace(/[()]/g, "").replace("R$", "").trim();
    // A Domínio escreve "1.234,56"; o "1234.56" de planilha americana também passa pelo leitor do ConcilPro.
    v = sem.includes(",") ? number(sem) : Number(centavosDoBanco(decimalDaCelula(sem)));
    if (v === null) return null;
    v = Math.abs(v) * (credor ? -1 : 1);
  } else if (c.tipo === "float") v = Math.round(c.valor * 100);
  else if (c.tipo === "int") v = Number(c.valor) * 100;
  else return null;
  const l = typeof lado === "string" ? lado.trim().toUpperCase() : "";
  if (l === "C") return -Math.abs(v);
  if (l === "D") return Math.abs(v);
  return v;
}

/** O balancete da primeira folha (ou do CSV) que tem o cabeçalho; `null` se nenhuma tem. */
export function balanceteDasGrades(folhas: readonly { nome: string; linhas: Celula[][] }[]): BalanceteLido | null {
  for (const folha of folhas) {
    const inicio = folha.linhas.slice(0, 40).findIndex((l) => colunasDoCabecalho(l) !== null);
    if (inicio < 0) continue;
    const colunas = colunasDoCabecalho(folha.linhas[inicio])!;
    const mapeadas = new Set(Object.values(colunas));
    const contas: ContaDoBalancete[] = [];
    const ignoradas: Ignorada[] = [];
    const ondeDa = (i: number) => (folhas.length > 1 && folha.nome ? `aba ${folha.nome}, linha ${i + 1}` : `linha ${i + 1}`);
    const cel = (l: readonly Celula[], col: Coluna) => (colunas[col] === undefined ? null : (l[colunas[col]!] ?? null));
    for (let i = inicio + 1; i < folha.linhas.length; i++) {
      const l = folha.linhas[i];
      if (l.every((c) => !textoDaCelula(c))) continue;
      if (colunasDoCabecalho(l)) {
        ignoradas.push({ onde: ondeDa(i), motivo: "cabeçalho repetido (quebra de página)" });
        continue;
      }
      const codigo = colunas.codigo === undefined ? "" : inteiroComoTexto(cel(l, "codigo"));
      const classificacao = textoDaCelula(cel(l, "classificacao"));
      if (!codigo && !classificacao) {
        ignoradas.push({ onde: ondeDa(i), motivo: "sem código nem classificação de conta (título, total ou rodapé)" });
        continue;
      }
      const valores: Partial<Record<Coluna, number>> = {};
      let erro: string | null = null;
      let vazias = 0;
      for (const v of VALORES) {
        const idx = colunas[v]!;
        const ladoIdx = idx + 1;
        const lado = mapeadas.has(ladoIdx) ? null : (l[ladoIdx] ?? null);
        const c = centavosDaCelula(cel(l, v), lado);
        if (c === null) {
          erro = `valor que não é número em “${ROTULO_DA_COLUNA[v]}”: “${textoDaCelula(cel(l, v)).slice(0, 40)}”`;
          break;
        }
        if (c === undefined) vazias++;
        valores[v] = c ?? 0;
      }
      if (erro) {
        ignoradas.push({ onde: ondeDa(i), motivo: erro });
        continue;
      }
      if (vazias === VALORES.length) {
        ignoradas.push({ onde: ondeDa(i), motivo: "linha sem os valores do balancete (saldo anterior, débito, crédito e saldo atual)" });
        continue;
      }
      contas.push({
        codigo: codigo || null,
        classificacao,
        descricao: textoDaCelula(cel(l, "descricao")),
        saldoAnterior: valores.saldoAnterior!,
        debito: Math.abs(valores.debito!),
        credito: Math.abs(valores.credito!),
        saldoAtual: valores.saldoAtual!,
      });
    }
    const textoDoTopo = folha.linhas.slice(0, inicio).map((l) => l.map(textoDaCelula).filter(Boolean).join(" "));
    return { contas, ignoradas, avisos: [], periodo: periodoDoTexto(textoDoTopo) };
  }
  return null;
}

// ─── Razão ──────────────────────────────────────────────────────────────────

/** O razão de um arquivo exportado da Domínio, só com os lançamentos da competência. */
export async function lerRazaoDaDominio(nome: string, bytes: Uint8Array, competencia: string): Promise<RazaoLido> {
  const formato = conferirFormato("razao", nome);
  let lido: RazaoLido;
  if (formato === "xlsx" || formato === "xls") {
    let planilha: RazaoPlanilha;
    try {
      planilha = formato === "xlsx" ? parsearPlanilhaRazao(bytes) : parsearXlsRazao(bytes);
    } catch (e) {
      throw new ErroDaLeitura(e instanceof Error ? e.message : "Não deu para abrir a planilha do razão.");
    }
    lido = razaoDaPlanilhaDaDominio(planilha);
  } else lido = razaoDasPaginas(await paginasDoArquivo(formato, bytes));
  conferirCompetencia(lido.periodo, competencia, lido.avisos);
  const filtrado = soDaCompetencia(lido, competencia);
  if (!filtrado.lancamentos.length && !filtrado.contas.length) throw new ErroDaLeitura("Nenhuma conta do razão foi lida.");
  return filtrado;
}

const CONTA_DO_RAZAO = /^CONTA:\s*(\d+)\s*-\s*[1-9](?:\.\d+)*\s+.+$/;

/**
 * O razão do texto das páginas (PDF ou TXT), pelo `parseLedger` do motor da Revisão. A conta de cada
 * lançamento é a do último cabeçalho "Conta:" antes dele, na ordem de leitura.
 */
export function razaoDasPaginas(paginas: readonly string[]): RazaoLido {
  const lido = parseLedger([...paginas]);
  if (!lido) {
    const fatos = parsePages([...paginas]);
    if (fatos.layout) throw new ErroDaLeitura("Este arquivo é um balancete. Importe-o em “Balancete”.");
    throw new ErroDaLeitura("Não reconheci um razão da Domínio: falta o título “Razão” com as colunas Data, Lote, Histórico e Saldo.");
  }
  if (!lido.accounts.length) throw new ErroDaLeitura("Achei o cabeçalho do razão, mas nenhuma conta. Confira se o arquivo é o razão exportado da Domínio.");
  const cabecalhos: { pagina: number; linha: number; conta: string }[] = [];
  const linhasDeTexto: string[] = [];
  paginas.forEach((pagina, pi) =>
    splitlines(pagina).forEach((l, li) => {
      linhasDeTexto.push(l);
      const m = CONTA_DO_RAZAO.exec(norm(strip(l)));
      if (m) cabecalhos.push({ pagina: pi + 1, linha: li + 1, conta: m[1] });
    }),
  );
  const contaNo = (pagina: number, linha: number) => {
    let atual: string | null = null;
    for (const c of cabecalhos) {
      if (c.pagina > pagina || (c.pagina === pagina && c.linha > linha)) break;
      atual = c.conta;
    }
    return atual;
  };
  const ignoradas: Ignorada[] = [];
  const lancamentos: LancamentoDoRazao[] = [];
  for (const [pagina, linha, data, lote, contrapartida, valor, lado, saldo, , historico] of lido.entries) {
    const onde = `página ${pagina}, linha ${linha}`;
    const conta = contaNo(pagina, linha);
    if (!conta) {
      ignoradas.push({ onde, motivo: "lançamento antes de qualquer cabeçalho de conta" });
      continue;
    }
    if (!lado) {
      ignoradas.push({ onde, motivo: "débito ou crédito não determinado: o saldo da linha não fecha com o anterior" });
      continue;
    }
    lancamentos.push({
      contaCodigo: conta,
      data,
      lote: lote || null,
      historico: strip(historico),
      contrapartida: contrapartida || null,
      debito: lado === "D" ? valor : 0,
      credito: lado === "C" ? valor : 0,
      saldo,
    });
  }
  const contas: ContaDoRazao[] = lido.accounts.map((a) => ({
    codigo: a.id,
    classificacao: a.code || null,
    descricao: a.name,
    saldoAnterior: a.opening,
    totalDebito: a.totalDebit ?? a.debit,
    totalCredito: a.totalCredit ?? a.credit,
  }));
  const avisos = [...lido.warnings, ...lido.accounts.flatMap((a) => a.issues.map((i) => `Conta ${a.id} (${a.name}): ${i}`))];
  return { contas, lancamentos, ignoradas, avisos, periodo: periodoDoTexto(linhasDeTexto) };
}

const centavos = (d: Dec) => Number(centavosDoBanco(d));
const comSinal = (d: Dec, tipo: "C" | "D" | "") => (tipo === "C" ? -centavos(d) : centavos(d));

/** O razão lido pelo leitor de planilha do ConcilPro, um bloco "Conta:" por conta. */
export function razaoDaPlanilhaDaDominio(p: RazaoPlanilha): RazaoLido {
  const contas = new Map<string, ContaDoRazao>();
  const lancamentos: LancamentoDoRazao[] = [];
  const ignoradas: Ignorada[] = [];
  p.fornecedores.forEach((b, i) => {
    const codigo = b.codigoConta || b.contaContabil;
    if (!codigo) {
      ignoradas.push({ onde: `bloco ${i + 1} (“${b.nomeFornecedor}”)`, motivo: "conta sem código: os lançamentos dela ficaram de fora" });
      return;
    }
    const ja = contas.get(codigo);
    if (ja) {
      ja.totalDebito += centavos(b.totalDebito);
      ja.totalCredito += centavos(b.totalCredito);
    } else {
      contas.set(codigo, {
        codigo,
        classificacao: b.codigoConta && b.contaContabil && b.contaContabil !== b.codigoConta ? b.contaContabil : null,
        descricao: b.nomeFornecedor,
        saldoAnterior: comSinal(b.saldoAnterior, b.saldoAnteriorTipo),
        totalDebito: centavos(b.totalDebito),
        totalCredito: centavos(b.totalCredito),
      });
    }
    for (const l of b.lancamentos) {
      lancamentos.push({
        contaCodigo: codigo,
        data: l.dataLancamento.slice(0, 10),
        lote: l.lote || null,
        historico: l.historico,
        contrapartida: l.contaPartida,
        debito: centavos(l.valorDebito),
        credito: centavos(l.valorCredito),
        saldo: comSinal(l.saldoAposLancamento, l.saldoTipo),
      });
    }
  });
  const periodo = p.periodoInicio && p.periodoFim ? { inicio: p.periodoInicio.slice(0, 10), fim: p.periodoFim.slice(0, 10) } : null;
  return { contas: [...contas.values()], lancamentos, ignoradas, avisos: [], periodo };
}

/**
 * Só os lançamentos da competência. Os de antes (o razão do ano inteiro) não entram, mas acertam o
 * saldo anterior da conta: o saldo depois do último deles. Os de depois saem como ignorados.
 */
export function soDaCompetencia(lido: RazaoLido, competencia: string): RazaoLido {
  const ignoradas = [...lido.ignoradas];
  const ultimoSaldoAntes = new Map<string, number>();
  const comCorte = new Set<string>();
  const ficam: LancamentoDoRazao[] = [];
  let antes = 0;
  for (const l of lido.lancamentos) {
    const mes = l.data.slice(0, 7);
    if (mes < competencia) {
      antes++;
      comCorte.add(l.contaCodigo);
      if (l.saldo !== null) ultimoSaldoAntes.set(l.contaCodigo, l.saldo);
    } else if (mes > competencia) {
      comCorte.add(l.contaCodigo);
      ignoradas.push({ onde: `conta ${l.contaCodigo}, ${dataBR(l.data)}`, motivo: `lançamento depois de ${competenciaBR(competencia)}` });
    } else ficam.push(l);
  }
  const avisos = [...lido.avisos];
  if (antes) avisos.push(`${antes} lançamento${antes > 1 ? "s" : ""} de antes de ${competenciaBR(competencia)} não entr${antes > 1 ? "aram" : "ou"}; o saldo anterior das contas é o saldo depois deles.`);
  // Conta com lançamento cortado: os totais do arquivo não valem para o mês, e são refeitos.
  const contas = lido.contas.map((c) => {
    if (!comCorte.has(c.codigo)) return c;
    const doMes = ficam.filter((l) => l.contaCodigo === c.codigo);
    return {
      ...c,
      saldoAnterior: ultimoSaldoAntes.get(c.codigo) ?? c.saldoAnterior,
      totalDebito: doMes.reduce((s, l) => s + l.debito, 0),
      totalCredito: doMes.reduce((s, l) => s + l.credito, 0),
    };
  });
  return { ...lido, contas, lancamentos: ficam, ignoradas, avisos };
}
