// O PDF e a planilha dos livros do razão próprio (18/12/2026, FUN-895). O PDF
// sai pelo `pdfDeBlocos` dos relatórios do DP (pdf-lib, páginas numeradas no
// rodapé); a planilha pelo ExcelJS, uma aba por livro. Sem banco.

import ExcelJS from "exceljs";
import { PDFDocument } from "pdf-lib";
import { pdfDeBlocos, type BlocoDoPdf, type LinhaDoPdf } from "@/lib/dp2/tabelaPdf";
import { rotuloDoSaldo, type LinhaDoRazao } from "./partidas";
import { cnpjFormatado, dataBr, termoDeAbertura, termoDeEncerramento, type Balancete, type DadosDoTermo, type LinhaDoDiario } from "./livros";

export type LivroDoRazao = "diario" | "razao" | "balancete";
export const NOME_DO_LIVRO: Record<LivroDoRazao, string> = { diario: "Livro Diário", razao: "Livro Razão", balancete: "Balancete de Verificação" };

export type RazaoDeUmaConta = { classificacao: string; descricao: string; saldoAnterior: number; linhas: LinhaDoRazao[]; debitos: number; creditos: number; saldoFinal: number };

export type ConteudoDoLivro =
  | { livro: "diario"; linhas: LinhaDoDiario[]; debitos: number; creditos: number }
  | { livro: "razao"; contas: RazaoDeUmaConta[] }
  | { livro: "balancete"; balancete: Balancete };

/** Os dados da capa: o termo leva o número de folhas, que só se sabe depois de montar o livro. */
export type CapaDoLivro = Omit<DadosDoTermo, "livro" | "folhas">;

const reais = (c: number) => c / 100;
const vazioSeZero = (c: number) => (c ? reais(c) : null);

function corpo(c: ConteudoDoLivro): BlocoDoPdf[] {
  if (c.livro === "diario") {
    const linhas: LinhaDoPdf[] = c.linhas.map((l) => ({ celulas: [dataBr(l.dataKey), String(l.lote), l.conta, l.historico, vazioSeZero(l.debito), vazioSeZero(l.credito)] }));
    linhas.push({ celulas: ["", "", "Totais", "", reais(c.debitos), reais(c.creditos)], negrito: true });
    return [{
      tipo: "tabela",
      colunas: [{ titulo: "Data", peso: 7 }, { titulo: "Lote", peso: 5 }, { titulo: "Conta", peso: 26 }, { titulo: "Histórico", peso: 34 }, { titulo: "Débito", peso: 11, direita: true }, { titulo: "Crédito", peso: 11, direita: true }],
      linhas,
    }];
  }
  if (c.livro === "razao") {
    const blocos: BlocoDoPdf[] = [];
    for (const conta of c.contas) {
      blocos.push({ tipo: "texto", texto: `${conta.classificacao} ${conta.descricao}`, negrito: true });
      const linhas: LinhaDoPdf[] = [{ celulas: ["", "", "Saldo anterior", "", null, null, rotuloDoSaldo(conta.saldoAnterior)] }];
      for (const l of conta.linhas) linhas.push({ celulas: [dataBr(l.dataKey), String(l.loteNumero), l.historico, l.contrapartida, l.natureza === "D" ? reais(l.centavos) : null, l.natureza === "C" ? reais(l.centavos) : null, rotuloDoSaldo(l.saldo)] });
      linhas.push({ celulas: ["", "", "Totais e saldo final", "", reais(conta.debitos), reais(conta.creditos), rotuloDoSaldo(conta.saldoFinal)], negrito: true });
      blocos.push({
        tipo: "tabela",
        colunas: [{ titulo: "Data", peso: 7 }, { titulo: "Lote", peso: 5 }, { titulo: "Histórico", peso: 36 }, { titulo: "Contrapartida", peso: 12 }, { titulo: "Débito", peso: 11, direita: true }, { titulo: "Crédito", peso: 11, direita: true }, { titulo: "Saldo", peso: 13, direita: true }],
        linhas,
      });
    }
    if (!blocos.length) blocos.push({ tipo: "texto", texto: "Nenhuma conta com saldo ou movimento no período.", cinza: true });
    return blocos;
  }
  const linhas: LinhaDoPdf[] = c.balancete.linhas.map((l) => ({
    celulas: [l.classificacao, `${"  ".repeat(Math.max(0, l.nivel - 1))}${l.descricao}`, rotuloDoSaldo(l.anterior), reais(l.debitos), reais(l.creditos), rotuloDoSaldo(l.final)],
    negrito: !l.analitica,
  }));
  linhas.push({ celulas: ["", "Totais do período", "", reais(c.balancete.totais.debitos), reais(c.balancete.totais.creditos), ""], negrito: true });
  return [{
    tipo: "tabela",
    colunas: [{ titulo: "Classificação", peso: 13 }, { titulo: "Conta", peso: 35 }, { titulo: "Saldo anterior", peso: 13, direita: true }, { titulo: "Débitos", peso: 13, direita: true }, { titulo: "Créditos", peso: 13, direita: true }, { titulo: "Saldo atual", peso: 13, direita: true }],
    linhas,
  }];
}

function cabecalho(capa: CapaDoLivro, livro: LivroDoRazao): BlocoDoPdf[] {
  return [
    { tipo: "titulo", texto: `${NOME_DO_LIVRO[livro]} nº ${capa.numero}` },
    { tipo: "pares", pares: [["Empresa", capa.nomeEmpresarial], ["CNPJ", cnpjFormatado(capa.cnpj)], ["Período", `${dataBr(capa.de)} a ${dataBr(capa.ate)}`]] },
    { tipo: "espaco" },
  ];
}

function termo(titulo: string, texto: string): BlocoDoPdf[] {
  return [
    { tipo: "titulo", texto: titulo },
    { tipo: "espaco" },
    { tipo: "texto", texto },
    { tipo: "espaco" }, { tipo: "espaco" }, { tipo: "espaco" },
    { tipo: "texto", texto: "______________________________________          ______________________________________" },
    { tipo: "texto", texto: "Responsável pela empresa                                                    Contador(a) - CRC", cinza: true },
  ];
}

/**
 * O livro em PDF. Diário e Razão levam os termos de abertura (1ª folha) e de
 * encerramento (última); o balancete, não. Monta duas vezes: a primeira para
 * contar as folhas que o termo cita.
 */
export async function pdfDoLivro(capa: CapaDoLivro, conteudo: ConteudoDoLivro): Promise<Uint8Array> {
  const comTermos = conteudo.livro !== "balancete";
  const montar = (folhas: number) => {
    const dados: DadosDoTermo = { ...capa, livro: NOME_DO_LIVRO[conteudo.livro], folhas };
    const blocos: BlocoDoPdf[] = [];
    if (comTermos) blocos.push(...termo("Termo de abertura", termoDeAbertura(dados)), { tipo: "quebra" });
    blocos.push(...cabecalho(capa, conteudo.livro), ...corpo(conteudo));
    if (comTermos) blocos.push({ tipo: "quebra" }, ...termo("Termo de encerramento", termoDeEncerramento(dados)));
    return pdfDeBlocos(blocos, { paisagem: conteudo.livro !== "balancete", rodape: `${NOME_DO_LIVRO[conteudo.livro]} nº ${capa.numero} - ${capa.nomeEmpresarial}` });
  };
  const rascunho = await montar(0);
  if (!comTermos) return rascunho;
  const folhas = (await PDFDocument.load(rascunho)).getPageCount();
  return montar(folhas);
}

/** O livro em planilha: o cabeçalho da empresa e a tabela, com os valores como número. */
export async function planilhaDoLivro(capa: CapaDoLivro, conteudo: ConteudoDoLivro): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  const aba = wb.addWorksheet(NOME_DO_LIVRO[conteudo.livro].slice(0, 31));
  aba.addRow([`${NOME_DO_LIVRO[conteudo.livro]} nº ${capa.numero}`]).font = { bold: true };
  aba.addRow([capa.nomeEmpresarial, `CNPJ ${cnpjFormatado(capa.cnpj)}`, `Período ${dataBr(capa.de)} a ${dataBr(capa.ate)}`]);
  aba.addRow([]);
  const titulo = (cols: string[]) => { aba.addRow(cols).font = { bold: true }; };
  if (conteudo.livro === "diario") {
    titulo(["Data", "Lote", "Conta", "Histórico", "Débito", "Crédito"]);
    for (const l of conteudo.linhas) aba.addRow([dataBr(l.dataKey), l.lote, l.conta, l.historico, vazioSeZero(l.debito), vazioSeZero(l.credito)]);
    aba.addRow(["", "", "Totais", "", reais(conteudo.debitos), reais(conteudo.creditos)]).font = { bold: true };
  } else if (conteudo.livro === "razao") {
    titulo(["Conta", "Data", "Lote", "Histórico", "Contrapartida", "Débito", "Crédito", "Saldo"]);
    for (const c of conteudo.contas) {
      const nome = `${c.classificacao} ${c.descricao}`;
      aba.addRow([nome, "", "", "Saldo anterior", "", null, null, rotuloDoSaldo(c.saldoAnterior)]);
      for (const l of c.linhas) aba.addRow([nome, dataBr(l.dataKey), l.loteNumero, l.historico, l.contrapartida, l.natureza === "D" ? reais(l.centavos) : null, l.natureza === "C" ? reais(l.centavos) : null, rotuloDoSaldo(l.saldo)]);
      aba.addRow([nome, "", "", "Totais e saldo final", "", reais(c.debitos), reais(c.creditos), rotuloDoSaldo(c.saldoFinal)]).font = { bold: true };
    }
  } else {
    titulo(["Classificação", "Conta", "Tipo", "Saldo anterior", "Débitos", "Créditos", "Saldo atual"]);
    for (const l of conteudo.balancete.linhas) {
      const r = aba.addRow([l.classificacao, l.descricao, l.analitica ? "A" : "S", rotuloDoSaldo(l.anterior), reais(l.debitos), reais(l.creditos), rotuloDoSaldo(l.final)]);
      if (!l.analitica) r.font = { bold: true };
    }
    aba.addRow(["", "Totais do período", "", "", reais(conteudo.balancete.totais.debitos), reais(conteudo.balancete.totais.creditos), ""]).font = { bold: true };
  }
  aba.columns.forEach((c, i) => { c.width = [14, 12, 40, 40, 14, 14, 14, 16][i] ?? 14; });
  return Buffer.from(await wb.xlsx.writeBuffer());
}
