// A leitura dos recibos de autônomo (RPA) em PDF (17/12/2026, FUN-1420), o
// modelo do Domínio com um ou dois recibos por página. Porte do fluxo
// "Validação Recibos" do n8n, que não usa IA: as mesmas expressões, sobre o
// mesmo texto (`textoComoN8n`).
//
// Cada recibo só vale com todos os campos e com a conta fechando (bruto menos
// descontos = líquido). Um recibo que não fecha deixa o arquivo inteiro para
// revisão, dizendo qual e o que falta: no fluxo, os bons iam para a planilha e o
// ruim se perdia na aba de erros.
//
// Puro: recebe o texto, devolve os recibos.

import { centavosEmReais, lerReais } from "./dinheiro";

export type ReciboLido = {
  empresa: string | null;
  cnpj: string | null;
  autonomo: string | null;
  cpf: string | null;
  /** "05/11/2026". */
  data: string | null;
  bruto: string | null;
  descontos: string | null;
  liquido: string | null;
};

const VALOR = String.raw`\d{1,3}(?:\.\d{3})*,\d{2}`;
const CPF = /\d{3}\.\d{3}\.\d{3}-\d{2}/g;
const umaLinha = (t: string) => t.replace(/\s+/g, " ").trim();
const achar = (texto: string, regra: RegExp) => texto.match(regra)?.[1] ?? null;

function ehRecibo(t: string): boolean {
  return t.length > 80 && /RECIBO/i.test(t) && /PRESTA[ÇC][ÃA]O\s*DE\s*SERVI[ÇC]OS/i.test(t) && /L[ií]quido\s*>>>/i.test(t);
}

/** Junta os rótulos que o PDF quebra em duas linhas. */
function arrumar(texto: string): string {
  return texto
    .replace(/\r/g, "")
    .replace(/(Empresa|Endere[cç]o|CNPJ\/CEI|Nome|CPF)\s*\n\s*:\s*/gi, "$1 : ")
    .replace(/L[ií]quido\s*>>>\s*/gi, "Líquido >>> ")
    .replace(/[^\S\n]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function nomeDaEmpresa(texto: string): string | null {
  const semCodigo = (t: string) => umaLinha(t.replace(/^\d+\s*-\s*/, ""));
  const noRotulo = achar(texto, /Empresa\s*:\s*(.+?)(?=\s+Data\s+do\s+servi[çc]o\s*:)/i);
  if (noRotulo && !/^Data\s+do\s+servi/i.test(noRotulo)) return semCodigo(noRotulo) || null;
  // O nome também vem sozinho, como "176 - EMPRESA", depois do endereço.
  const linha = texto.split("\n").find((l) => /^\d+\s*-\s*\D/.test(l.trim()));
  return linha ? semCodigo(linha.trim()) || null : null;
}

function limparNome(t: string): string {
  return umaLinha(
    t
      .replace(/Inscri[cç][aã]o\s+do\s+INSS.*$/i, "")
      .replace(/CPF\s*:.*$/i, "")
      .replace(CPF, " ")
      .replace(/\s+\.\s+\.\s+\./g, " ")
      .replace(/[.:_-]+$/g, " ")
  );
}

function nomeDoAutonomo(texto: string): string | null {
  const noRotulo = limparNome(achar(texto, /Nome\s*:\s*([^\n]+?)(?=\s*Inscri[cç][aã]o\s+do\s+INSS)/i) ?? "");
  if (noRotulo.length >= 5) return noRotulo;
  // "Nome :" em branco: o nome fica no rodapé, depois de "Cidade, 5 de novembro de 2026".
  const depoisDaData = texto.match(/[A-ZÀ-ÚÇ\s]+,\s*\d{1,2}\s+de\s+[A-Za-zÀ-ú]+\s+de\s+\d{4}\.?\s*([\s\S]+)/i)?.[1];
  if (!depoisDaData) return null;
  const rodape = umaLinha(
    depoisDaData
      .split(/Inscri[cç][aã]o\s+do\s+INSS\s*:?/i)[0]
      .replace(/Nome\s*:|CPF\s*:|Assinatura/gi, " ")
      .replace(CPF, " ")
      .replace(/\s+\.\s+\.\s+\./g, " ")
  );
  const nome = limparNome(achar(rodape, /([A-Za-zÀ-ú][A-Za-zÀ-ú\s]{5,}?)(?=\s+(?:\d[\d.]*|\.\s*\.\s*\.))/) ?? achar(rodape, /([A-Za-zÀ-ú][A-Za-zÀ-ú\s]{5,})/) ?? "");
  return nome.length >= 5 ? nome : null;
}

/** O bruto, os descontos e o líquido, quando a conta fecha. */
function valores(texto: string): Pick<ReciboLido, "bruto" | "descontos" | "liquido"> {
  const linhas = texto.split("\n").map((l) => l.trim()).filter(Boolean);
  const dinheiro = (l: string) => l.match(new RegExp(VALOR, "g")) ?? [];
  // O valor antes do rótulo só vale quando não há o de depois: senão o desconto, na linha de cima, passaria por líquido.
  const liquidos = [
    achar(texto, new RegExp(`Líquido\\s*>>>\\s*(${VALOR})`, "i")) ?? achar(texto, new RegExp(`(${VALOR})\\s*Líquido\\s*>>>`, "i")),
    achar(texto, new RegExp(`import[aâ]ncia\\s+de\\s+R\\$\\s*(${VALOR})`, "i")),
  ].filter((v): v is string => v !== null);

  // A linha dos totais fica logo acima do líquido: o maior é o bruto.
  const doLiquido = linhas.findIndex((l) => /Líquido\s*>>>/i.test(l));
  for (let i = Math.max(0, doLiquido - 4); i <= doLiquido; i++) {
    const [a, b] = dinheiro(linhas[i]).slice(-2);
    if (!a || !b) continue;
    const [bruto, descontos] = lerReais(a)! >= lerReais(b)! ? [a, b] : [b, a];
    const liquido = liquidos.find((l) => Math.abs(lerReais(bruto)! - lerReais(descontos)! - lerReais(l)!) <= 2);
    if (liquido) return { bruto, descontos, liquido };
  }
  // Sem a linha dos totais, o honorário é o bruto, e o desconto é a diferença.
  const honorario = dinheiro(linhas.find((l) => /Honor[aá]rio\s+Aut[oô]nomo/i.test(l)) ?? "").at(-1);
  const liquido = honorario ? liquidos.find((l) => lerReais(honorario)! >= lerReais(l)!) : undefined;
  if (honorario && liquido) return { bruto: honorario, descontos: centavosEmReais(lerReais(honorario)! - lerReais(liquido)!), liquido };
  return { bruto: null, descontos: null, liquido: liquidos[0] ?? null };
}

export function lerRecibos(textoDoPdf: string): ReciboLido[] {
  const texto = arrumar(textoDoPdf);
  return texto
    .split(/(?=Empresa\s*:\s*(?:Data\s+do\s+servi[çc]o\s*:|\d+\s*-\s*))/gi)
    .map((t) => t.trim())
    .filter(ehRecibo)
    .map((t) => ({
      empresa: nomeDaEmpresa(t),
      cnpj: achar(t, /(\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})/) ?? achar(t, /\b(\d{14})\b/),
      autonomo: nomeDoAutonomo(t),
      cpf: t.match(CPF)?.at(-1) ?? null,
      data: achar(t, /Data\s+do\s+servi[çc]o\s*:\s*(\d{2}\/\d{2}\/\d{4})/i),
      ...valores(t),
    }));
}

const CAMPOS: [keyof ReciboLido, string][] = [
  ["empresa", "a empresa"],
  ["cnpj", "o CNPJ da empresa"],
  ["autonomo", "o nome do autônomo"],
  ["cpf", "o CPF do autônomo"],
  ["data", "a data do serviço"],
  ["bruto", "o valor bruto e os descontos, que precisam fechar com o líquido"],
  ["liquido", "o líquido"],
];

/** O que impede de seguir, com o número do recibo; `null` quando todos fecham. */
export function problemaDosRecibos(recibos: readonly ReciboLido[]): string | null {
  if (recibos.length === 0) return "Não achei nenhum recibo no PDF. A regra lê o recibo de autônomo no modelo do Domínio.";
  for (const [i, r] of recibos.entries()) {
    const faltas = CAMPOS.filter(([campo]) => !r[campo]).map(([, nome]) => nome);
    if (faltas.length > 0) return `${recibos.length > 1 ? `No recibo ${i + 1} de ${recibos.length}, não` : "Não"} achei ${faltas.length > 1 ? `${faltas.slice(0, -1).join(", ")} e ${faltas.at(-1)}` : faltas[0]}.`;
  }
  return null;
}

const MESES = ["JANEIRO", "FEVEREIRO", "MARÇO", "ABRIL", "MAIO", "JUNHO", "JULHO", "AGOSTO", "SETEMBRO", "OUTUBRO", "NOVEMBRO", "DEZEMBRO"];

/** As partes do nome: "RPA", "NOVEMBRO", "4 Recibos". O mês é o do primeiro recibo. */
export function nomeDosRecibos(recibos: readonly ReciboLido[]): string[] {
  const mes = MESES[Number(recibos[0]?.data?.slice(3, 5)) - 1] ?? "SEM MES";
  return ["RPA", mes, recibos.length === 1 ? "1 Recibo" : `${recibos.length} Recibos`];
}
