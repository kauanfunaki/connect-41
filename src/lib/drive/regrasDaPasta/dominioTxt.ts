// A regra "Planilha de lançamentos em TXT do Domínio" (17/12/2026, FUN-1420).
// Porte do conversor do Victor (dominio_xls_to_txt), registro a registro:
//
// - 10: empregado, AAAAMM, rubrica, tipo de cálculo, valor (duas casas sem
//   vírgula) e empresa, 43 posições;
// - 20: o CNPJ da operadora do plano; 25: titular (T) ou dependente (D) e o valor
//   de cada um. A soma dos 25 tem de dar o valor do 10.
//
// A planilha é um dos dois modelos do Domínio, com e sem plano de saúde. Qualquer
// dúvida recusa a planilha inteira, com a linha e o motivo: nunca sai TXT parcial.
//
// Puro: recebe os bytes, devolve o texto do TXT.

import { strFromU8, unzipSync } from "fflate";
import { lerXls, xldateComoTupla } from "@/lib/contabil-core/planilha/xls";
import { lerXlsx } from "@/lib/contabil-core/planilha/xlsx";
import type { Celula as CelulaDaPlanilha } from "@/lib/contabil-core/planilha/celula";

/** Planilha recusada, com a frase que a tela mostra. */
export class PlanilhaRecusada extends Error {}

export type CelulaDoTxt = string | number | { mes: string } | null;
export type AbaDoTxt = { nome: string; linhas: CelulaDoTxt[][] };
export type TxtDoDominio = { conteudo: string; empresa: number; mes: string; modelo: "Com plano" | "Sem plano"; lancamentos: number };

const MAX_LINHAS = 20_000;
const MAX_COLUNAS = 250;
const TIPOS_DE_CALCULO = [11, 41, 42, 51, 52];

const semAcento = (v: CelulaDoTxt) => (typeof v === "string" || typeof v === "number" ? String(v) : "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
const vazia = (v: CelulaDoTxt | undefined) => v === null || v === undefined || v === "";
const semCodigo = (v: CelulaDoTxt) => vazia(v) || v === 0 || v === "0";
const ehTotal = (v: CelulaDoTxt) => ["total", "totais"].includes(semAcento(v));

// ─── Planilha → abas ─────────────────────────────────────────────────────────

const mesDe = (ano: number, mes: number) => `${ano}${String(mes).padStart(2, "0")}`;

function celulaDoXlsx(c: CelulaDaPlanilha): CelulaDoTxt {
  if (c === null || typeof c === "string") return c;
  if (c.tipo === "int" || c.tipo === "float") return Number(c.valor);
  if (c.tipo === "datahora") return { mes: c.valor.slice(0, 4) + c.valor.slice(5, 7) };
  return String(c.valor);
}

/** A fórmula vale o que o Excel salvou, e nem sempre há o que: em vez de um valor perdido, a planilha é recusada. */
function recusarFormulas(bytes: Uint8Array, linhaDoTotal: number) {
  const folhas = unzipSync(bytes, { filter: (f) => /^xl\/worksheets\/[^/]+\.xml$/i.test(f.name) });
  for (const xml of Object.values(folhas)) {
    for (const linha of strFromU8(xml).matchAll(/<row\b[^>]*?\br="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)) {
      if (Number(linha[1]) <= linhaDoTotal && /<f\b/.test(linha[2])) {
        throw new PlanilhaRecusada(`A linha ${linha[1]} tem fórmula. Troque as fórmulas por valores (copiar e colar valores) e envie de novo.`);
      }
    }
  }
}

export function abasDaPlanilha(bytes: Uint8Array): AbaDoTxt[] {
  const ehZip = bytes[0] === 0x50 && bytes[1] === 0x4b;
  let abas: AbaDoTxt[];
  try {
    if (ehZip) {
      abas = lerXlsx(bytes, { folhas: "todas" }).map((f) => ({ nome: f.nome, linhas: f.linhas.map((l) => l.map(celulaDoXlsx)) }));
    } else {
      const { datemode, folhas } = lerXls(bytes);
      abas = folhas.map((f) => ({
        nome: f.nome,
        linhas: f.linhas.map((l, i) =>
          l.map((c): CelulaDoTxt => {
            if (c.tipo === "erro") throw new PlanilhaRecusada(`A aba ${f.nome}, linha ${i + 1}, tem uma célula com erro do Excel.`);
            if (c.tipo === "vazio" || c.tipo === "branco") return null;
            if (c.tipo === "data") {
              const [ano, mes] = xldateComoTupla(Number(c.valor), datemode);
              return { mes: mesDe(ano, mes) };
            }
            return c.valor;
          })
        ),
      }));
    }
  } catch (e) {
    if (e instanceof PlanilhaRecusada) throw e;
    throw new PlanilhaRecusada("Não deu para abrir a planilha. Salve de novo no Excel, em .xls ou .xlsx, e envie.");
  }
  for (const a of abas) {
    if (a.linhas.length > MAX_LINHAS || a.linhas.some((l) => l.length > MAX_COLUNAS)) throw new PlanilhaRecusada("A planilha passa de 20.000 linhas ou de 250 colunas.");
  }
  if (ehZip) {
    const preenchida = abas.find((a) => a.linhas.some((l) => l.some((c) => !vazia(c))));
    const total = preenchida?.linhas.findIndex((l) => ehTotal(l[0] ?? null)) ?? -1;
    recusarFormulas(bytes, total >= 0 ? total : Number.MAX_SAFE_INTEGER);
  }
  return abas;
}

// ─── Campos ──────────────────────────────────────────────────────────────────

function codigo(valor: CelulaDoTxt, casas: number, onde: string): number {
  const texto = typeof valor === "number" || typeof valor === "string" ? String(valor).trim() : "";
  if (!texto) throw new PlanilhaRecusada(`${onde}: falta o código.`);
  if (!/^\d+$/.test(texto) || Number(texto) <= 0 || Number(texto) >= 10 ** casas) throw new PlanilhaRecusada(`${onde}: o código “${texto}” não vale. Use um número de até ${casas} dígitos.`);
  return Number(texto);
}

/** O valor em centavos: número com até duas casas, ou o texto no formato brasileiro. */
export function valorEmCentavos(valor: CelulaDoTxt, onde: string): number {
  if (vazia(valor)) return 0;
  const erro = () => new PlanilhaRecusada(`${onde}: o valor não vale. Use um número positivo com até duas casas decimais, sem R$.`);
  if (typeof valor === "object") throw erro();
  let texto = String(valor).trim();
  if (!texto) return 0;
  if (typeof valor === "string") {
    if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(texto)) texto = texto.replace(/\./g, "").replace(",", ".");
    else if (/^\d+(,\d{1,2})?$/.test(texto)) texto = texto.replace(",", ".");
  }
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(texto);
  if (!m) throw erro();
  const centavos = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
  if (centavos > 999_999_999) throw new PlanilhaRecusada(`${onde}: o valor não cabe nas nove posições do TXT.`);
  return centavos;
}

function competencia(valor: CelulaDoTxt): string {
  if (typeof valor === "object" && valor !== null) return valor.mes;
  const m = /^(0[1-9]|1[0-2])\/(\d{4})$/.exec(String(valor ?? "").trim());
  if (!m || Number(m[2]) < 1900) throw new PlanilhaRecusada("Competência: escreva o mês e o ano, como 10/2026.");
  return m[2] + m[1];
}

const zeros = (n: number, casas: number) => String(n).padStart(casas, "0");

// ─── Abas → TXT ──────────────────────────────────────────────────────────────

type Grupo = { operadora: string; total: number; partes: Map<string, { tipo: "T" | "D"; codigo: number; valor: number }> };

export function txtDasAbas(abas: readonly AbaDoTxt[]): TxtDoDominio {
  const preenchidas = abas.filter((a) => a.linhas.some((l) => l.some((c) => !vazia(c))));
  if (preenchidas.length !== 1) throw new PlanilhaRecusada("A planilha precisa ter uma aba preenchida só, no modelo do Domínio.");
  const { linhas } = preenchidas[0];
  const cel = (r: number, c: number): CelulaDoTxt => linhas[r]?.[c] ?? null;

  const comPlano = semAcento(cel(8, 2)) === "codigo dependente";
  const [primeiraRubrica, primeiraLinha, colunaDoCabecalho] = comPlano ? [4, 12, 3] : [3, 10, 2];
  if (semAcento(cel(2, 0)) !== "codigo empresa:" || semAcento(cel(5, 0)) !== "competencia:") {
    throw new PlanilhaRecusada("Não é o modelo do Domínio: “Código Empresa” fica na linha 3 e “Competência” na linha 6.");
  }
  if (!semAcento(cel(8, 0)).startsWith("tipo de") || !semAcento(cel(8, 1)).includes("codigo") || !semAcento(cel(8, primeiraRubrica - 1)).includes("nome")) {
    throw new PlanilhaRecusada("As colunas do modelo do Domínio mudaram. Use o modelo original, com as linhas 9 e 10 como vieram.");
  }
  const empresa = codigo(cel(2, colunaDoCabecalho), 10, "Código Empresa");
  const mes = competencia(cel(5, colunaDoCabecalho));
  const largura = Math.max(0, ...linhas.map((l) => l.length));

  const registro10 = (empregado: number, rubrica: number, tipo: number, valor: number) => {
    if (valor > 999_999_999) throw new PlanilhaRecusada(`Rubrica ${rubrica}: a soma do plano não cabe nas nove posições do TXT.`);
    return `10${zeros(empregado, 10)}${mes}${zeros(rubrica, 4)}${zeros(tipo, 2)}${zeros(valor, 9)}${zeros(empresa, 10)}`;
  };

  const saida: string[] = [];
  const comuns = new Set<string>();
  const grupos = new Map<string, Grupo>();
  let empregado: number | null = null;
  let tipo = 0;

  for (let r = primeiraLinha; r < linhas.length; r++) {
    if (ehTotal(cel(r, 0))) break;
    const linha = `Linha ${r + 1}`;
    const valores: [number, number][] = [];
    for (let c = primeiraRubrica; c < largura; c++) {
      const v = valorEmCentavos(cel(r, c), `${linha}, coluna ${c + 1}`);
      if (v) valores.push([c, v]);
    }
    const dependente = comPlano ? cel(r, 2) : null;
    const temEmpregado = !semCodigo(cel(r, 1));
    const temDependente = !semCodigo(dependente);
    if (temEmpregado) {
      empregado = codigo(cel(r, 1), 10, `${linha}, código do empregado`);
      tipo = codigo(cel(r, 0), 2, `${linha}, tipo de cálculo`);
      if (!TIPOS_DE_CALCULO.includes(tipo)) throw new PlanilhaRecusada(`${linha}: o tipo de cálculo ${tipo} não vale. Use 11, 41, 42, 51 ou 52.`);
    }
    if (valores.length === 0) continue;
    if (empregado === null || (!temEmpregado && !temDependente)) throw new PlanilhaRecusada(`${linha}: há valor sem o código do empregado.`);
    if (temDependente && !temEmpregado && !semCodigo(cel(r, 0)) && codigo(cel(r, 0), 2, `${linha}, tipo de cálculo`) !== tipo) {
      throw new PlanilhaRecusada(`${linha}: o dependente precisa do mesmo tipo de cálculo do titular acima.`);
    }
    for (const [c, valor] of valores) {
      const rubrica = codigo(cel(9, c), 4, `Linha 10, coluna ${c + 1}, código da rubrica`);
      let plano = false;
      if (comPlano) {
        const resposta = semAcento(cel(10, c));
        if (resposta !== "sim" && resposta !== "nao") throw new PlanilhaRecusada(`Linha 11, coluna ${c + 1}: escreva Sim ou Não.`);
        plano = resposta === "sim";
      }
      const chave = `${tipo}|${empregado}|${rubrica}`;
      if (!plano) {
        if (!temEmpregado || temDependente) throw new PlanilhaRecusada(`${linha}: a rubrica ${rubrica} é do empregado. Ponha o valor na linha dele, sem dependente.`);
        if (comuns.has(chave)) throw new PlanilhaRecusada(`${linha}: a rubrica ${rubrica} está repetida para o mesmo empregado.`);
        comuns.add(chave);
        saida.push(registro10(empregado, rubrica, tipo, valor));
        continue;
      }
      if (temEmpregado && temDependente) {
        throw new PlanilhaRecusada(`${linha}: separe o titular e o dependente em duas linhas. Na do dependente, deixe o código do empregado vazio.`);
      }
      const operadora = semAcento(cel(11, c)).replace(/[./\-\s]/g, "");
      if (!/^\d{14}$/.test(operadora)) throw new PlanilhaRecusada(`Linha 12, coluna ${c + 1}: escreva o CNPJ da operadora com os 14 dígitos, como texto.`);
      const grupo: Grupo = grupos.get(chave) ?? { operadora, total: 0, partes: new Map() };
      if (grupo.operadora !== operadora) throw new PlanilhaRecusada(`Rubrica ${rubrica}: há duas operadoras para o mesmo empregado. Separe em duas rubricas.`);
      const pessoa = temDependente ? { tipo: "D" as const, codigo: codigo(dependente, 10, `${linha}, código do dependente`) } : { tipo: "T" as const, codigo: empregado };
      const quem = `${pessoa.tipo}${pessoa.codigo}`;
      if (grupo.partes.has(quem)) throw new PlanilhaRecusada(`${linha}: a mesma pessoa aparece duas vezes na rubrica ${rubrica}.`);
      grupo.partes.set(quem, { ...pessoa, valor });
      grupo.total += valor;
      grupos.set(chave, grupo);
    }
  }

  for (const [chave, grupo] of grupos) {
    if (comuns.has(chave)) throw new PlanilhaRecusada("A mesma rubrica está como plano e como evento comum para o mesmo empregado.");
    const [tipoDoGrupo, doEmpregado, rubrica] = chave.split("|").map(Number);
    saida.push(registro10(doEmpregado, rubrica, tipoDoGrupo, grupo.total), `20${grupo.operadora}`);
    for (const p of grupo.partes.values()) saida.push(`25${p.tipo}${zeros(p.codigo, 10)}${zeros(p.valor, 9)}`);
  }
  if (saida.length === 0) throw new PlanilhaRecusada("Não há lançamento com valor na planilha.");
  return {
    conteudo: saida.map((l) => `${l}\r\n`).join(""),
    empresa,
    mes: `${mes.slice(0, 4)}-${mes.slice(4)}`,
    modelo: comPlano ? "Com plano" : "Sem plano",
    lancamentos: comuns.size + grupos.size,
  };
}

export const txtDoDominio = (bytes: Uint8Array) => txtDasAbas(abasDaPlanilha(bytes));
