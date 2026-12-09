// Porte de `extrato/bancos/btg.py` (Contábil Core `e6e6a43`, 27/11/2026): extrato de conta corrente
// PJ do BTG Pactual, lido por coordenada.
//
//     Data lançamento  Descrição do lançamento   Entradas / Saídas (R$)  Saldo (R$)
//     31/08/2026       Saldo de fechamento                               510,57
//     31/08/2026       Crédito na Conta Corrente  75.058,00              510,57
//                      Pix recebido de FULANO LTDA
//     31/08/2026       Banco 301 | CNPJ … | Msg   510,00                 510,57
//     …
//     01/08/2026       Saldo de abertura                                 -
//
// 1. A lista é decrescente até dentro do dia: lido de baixo para cima a partir da abertura, o saldo
//    caminha sem quebra até o fechamento. Por isso a inversão é da lista INTEIRA, não por data.
// 2. A descrição envolve a data: descrição longa ocupa duas a quatro linhas, com a data, o valor e o
//    saldo no centro vertical da célula. Cada palavra pertence à data mais próxima na vertical
//    (~13,5 pt entre linhas da mesma célula contra ~24 pt entre células).
// 3. "Saldo de fechamento" (no topo) e "Saldo de abertura" (no fim) são linhas da tabela, com saldo e
//    sem valor. A abertura de uma conta zerada vem como "-", o zero no formato contábil.

import { dec, ehZero, type Dec } from "../../motor/decimal";
import { agruparLinhas, bloco, gerarFitid, parseData, parseValor, type Bloco, type Palavra, type Transacao } from "../comum";
import { corta, re, strip } from "../py";
import type { Leitor } from "./tipos";

const DATA = re("^\\d{2}/\\d{2}/\\d{4}$");
const VALOR = re("^-?\\d{1,3}(?:\\.\\d{3})*,\\d{2}$");
// Folga para a borda esquerda das colunas: o texto começa alinhado ao rótulo.
const FOLGA = 8.0;
const ASSINATURA = /DATA LANCAMENTO\s+DESCRICAO DO LANCAMENTO\s+ENTRADAS\s*\/\s*SAIDAS\s*\(R\$\)\s+SALDO/;
const FIM_DA_TABELA = /FALE COM NOSSA CENTRAL/;

function normalizar(texto: string): string {
  let sem = "";
  for (const c of texto.normalize("NFKD")) if (!/\p{M}/u.test(c)) sem += c;
  return sem.toUpperCase().split(/\s+/).filter(Boolean).join(" ");
}

type Colunas = { descricao: number; valor: number; saldo: number };
type Celula = [Palavra, Palavra[]];

function lerCabecalho(linha: readonly Palavra[]): Colunas | null {
  if (!ASSINATURA.test(normalizar(linha.map((p) => p.text).join(" ")))) return null;
  const bordas: Partial<Colunas> = {};
  for (const palavra of linha) {
    const rotulo = normalizar(palavra.text);
    for (const [nome, prefixo] of [["descricao", "DESCRI"], ["valor", "ENTRADAS"], ["saldo", "SALDO"]] as const) {
      if (rotulo.startsWith(prefixo) && bordas[nome] === undefined) bordas[nome] = Number(palavra.x0);
    }
  }
  if (bordas.descricao === undefined || bordas.valor === undefined || bordas.saldo === undefined) return null;
  return { descricao: bordas.descricao, valor: bordas.valor, saldo: bordas.saldo };
}

/** As colunas (as desta página ou as que vieram de antes) e as células da tabela, cada uma presa a uma data. */
function celulasDaPagina(palavras: readonly Palavra[], anteriores: Colunas | null): [Colunas | null, Celula[]] {
  const linhas = agruparLinhas(palavras);
  let colunas = anteriores;
  let inicio: number | null = null;
  for (let i = 0; i < linhas.length; i++) {
    const lidas = lerCabecalho(linhas[i]);
    if (lidas !== null) {
      colunas = lidas;
      inicio = i + 1;
      break;
    }
  }
  if (colunas === null || inicio === null) return [colunas, []];

  const corpo: Palavra[] = [];
  for (const linha of linhas.slice(inicio)) {
    if (FIM_DA_TABELA.test(normalizar(linha.map((p) => p.text).join(" ")))) break;
    corpo.push(...linha);
  }

  const ancoras = corpo.filter((p) => DATA.match(p.text) && Number(p.x0) < colunas.descricao - FOLGA);
  if (!ancoras.length) return [colunas, []];
  const celulas: Celula[] = ancoras.map((a) => [a, []]);
  for (const palavra of corpo) {
    if (ancoras.includes(palavra)) continue;
    const topo = Number(palavra.top);
    // O `min` do Python devolve o primeiro empate.
    let maisPerto = 0;
    for (let i = 1; i < ancoras.length; i++) {
      if (Math.abs(Number(ancoras[i].top) - topo) < Math.abs(Number(ancoras[maisPerto].top) - topo)) maisPerto = i;
    }
    celulas[maisPerto][1].push(palavra);
  }
  return [colunas, celulas];
}

export const btg: Leitor = {
  nome: "btg",
  siglas: new Set(["BTG", "BTG PACTUAL", "BTGPACTUAL", "208"]),

  reconhece(linhas) {
    return linhas.some((l) => ASSINATURA.test(normalizar(l)));
  },

  extrairDePalavras(paginas, referenciaAno): Bloco[] {
    let colunas: Colunas | null = null;
    // Na ordem do arquivo, que é do mais recente para o mais antigo.
    const lidas: [string, string, Dec, Dec | null][] = [];
    let saldoAnterior: Dec | null = null;
    let saldoFinal: Dec | null = null;

    for (const palavras of paginas) {
      let celulas: Celula[];
      [colunas, celulas] = celulasDaPagina(palavras, colunas);
      if (colunas === null) continue;
      for (const [ancora, conteudo] of celulas) {
        const dataLida = parseData(ancora.text, referenciaAno);
        const descricao: Palavra[] = [];
        let valor: Dec | null = null;
        let saldo: Dec | null = null;
        let saldoTraco = false;
        for (const palavra of conteudo) {
          const x0 = Number(palavra.x0);
          const texto = palavra.text;
          if (x0 >= colunas.saldo - FOLGA) {
            if (VALOR.match(texto)) saldo = parseValor(texto);
            else if (texto === "-") saldoTraco = true;
          } else if (x0 >= colunas.valor - FOLGA) {
            if (VALOR.match(texto)) valor = parseValor(texto);
          } else if (x0 >= colunas.descricao - FOLGA) {
            descricao.push(palavra);
          }
        }

        descricao.sort((a, b) => Number(a.top) - Number(b.top) || Number(a.x0) - Number(b.x0));
        const historico = strip(descricao.map((p) => p.text).join(" "));
        const rotulo = normalizar(historico);

        if (valor === null) {
          if (rotulo.startsWith("SALDO DE FECHAMENTO") && saldo !== null) saldoFinal = saldo;
          else if (rotulo.startsWith("SALDO DE ABERTURA")) saldoAnterior = saldoTraco ? dec("0") : saldo;
          continue;
        }
        if (dataLida === null || ehZero(valor)) continue;
        lidas.push([dataLida, historico, valor, saldo]);
      }
    }

    const transacoes: Transacao[] = [...lidas].reverse().map(([dataLida, bruto, valor, saldo], idx) => {
      const historico = corta(bruto.replace(/\s+/g, " "), 200) || "SEM DESCRIÇÃO";
      return {
        fitid: gerarFitid(dataLida, historico, valor, idx),
        data: dataLida,
        valor,
        historico,
        tipoOfx: !valor.negativo && !ehZero(valor) ? "CREDIT" : "DEBIT",
        saldoApos: saldo,
        ordem: idx,
      };
    });

    if (!transacoes.length) return [];
    return [bloco(transacoes, saldoAnterior, saldoFinal)];
  },
};
