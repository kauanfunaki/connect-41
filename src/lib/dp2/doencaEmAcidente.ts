// Conversão de doença em acidente do trabalho (01/12/2026, funcionalidade-864).
//
// Como na Domínio (Processos › Outros › Conversão de Doença em Acidente de
// Trabalho): o INSS reconhece depois que o afastamento por doença (motivo 03
// da Tabela 18) era acidente ou doença do trabalho (motivo 01). A conversão:
// - retifica o S-2230 com o motivo 01 (ou troca o motivo no que ainda não foi
//   enviado);
// - faz o FGTS voltar a ser depositado sobre a remuneração dos dias pagos pelo
//   INSS (Lei 8.036/1990, art. 15, § 5º): a folha dos meses do afastamento
//   lança a base na rubrica informativa do papel BASE_FGTS_ACIDENTE;
// - dá estabilidade de 12 meses depois da cessação do auxílio por incapacidade
//   acidentário (Lei 8.213/1991, art. 118), que só vem com mais de 15 dias de
//   afastamento; a rescisão avisa.
//
// Puro, sem banco.

import type { AfastamentoDaPessoa } from "./afastamentos";

export const DOENCA = "03";
export const ACIDENTE = "01";

const DIA = 86_400_000;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const utc = (data: string) => new Date(`${data}T00:00:00Z`);
export const dataBr = (data: string) => data.split("-").reverse().join("/");

/** Dias corridos do afastamento (o fim é o último dia afastado). */
export function diasDoAfastamento(a: Pick<AfastamentoDaPessoa, "inicio" | "fim">): number | null {
  if (!a.fim) return null;
  return Math.round((utc(a.fim).getTime() - utc(a.inicio).getTime()) / DIA) + 1;
}

/**
 * A estabilidade do acidentado: 12 meses a partir do retorno (o dia seguinte
 * ao fim do afastamento), só quando o afastamento passou de 15 dias (houve o
 * benefício acidentário). `fim` nulo: ainda afastado, a estabilidade começa no
 * retorno.
 */
export function estabilidadeDoAcidente(a: AfastamentoDaPessoa): { retorno: string; ate: string } | { aindaAfastado: true } | null {
  if (a.motivo !== ACIDENTE) return null;
  if (!a.fim) return { aindaAfastado: true };
  const dias = diasDoAfastamento(a) ?? 0;
  if (dias <= 15) return null;
  const retorno = new Date(utc(a.fim).getTime() + DIA);
  const ate = new Date(Date.UTC(retorno.getUTCFullYear() + 1, retorno.getUTCMonth(), retorno.getUTCDate()));
  ate.setUTCDate(ate.getUTCDate() - 1);
  return { retorno: iso(retorno), ate: iso(ate) };
}

/** O aviso da rescisão quando o desligamento cai na estabilidade (ou com a pessoa afastada por acidente). */
export function avisoDeEstabilidade(afastamentos: readonly AfastamentoDaPessoa[], desligamento: string): string | null {
  for (const a of afastamentos) {
    const e = estabilidadeDoAcidente(a);
    if (!e) continue;
    if ("aindaAfastado" in e) {
      if (a.inicio <= desligamento) {
        return `Afastado por acidente do trabalho desde ${dataBr(a.inicio)}: o contrato está suspenso, e no retorno vêm 12 meses de estabilidade (Lei 8.213, art. 118). Dispensa sem justa causa só depois disso, ou com a indenização do período.`;
      }
      continue;
    }
    if (desligamento >= e.retorno && desligamento <= e.ate) {
      return `Estabilidade de acidente do trabalho até ${dataBr(e.ate)} (12 meses do retorno em ${dataBr(e.retorno)}, Lei 8.213, art. 118): a dispensa sem justa causa nesse período pede a reintegração ou a indenização dos meses que faltam.`;
    }
  }
  return null;
}

/**
 * Os meses (ano e mês) em que o INSS paga o afastamento, do 16º dia ao fim (ou
 * até `hoje` quando ainda não tem fim). São os que ganham a base do FGTS (091)
 * na conversão: os 15 primeiros dias a empresa paga, e o FGTS deles já saiu na
 * folha (08/12/2026: a lista pedia reabrir a folha fechada do mês do início
 * mesmo sem dia pago pelo INSS).
 */
export function mesesDoAfastamento(a: Pick<AfastamentoDaPessoa, "inicio" | "fim">, hoje: string): { ano: number; mes: number }[] {
  const fim = a.fim ?? hoje;
  const doInss = new Date(`${a.inicio}T00:00:00Z`);
  doInss.setUTCDate(doInss.getUTCDate() + 15);
  const inicio = doInss.toISOString().slice(0, 10);
  if (inicio > fim) return [];
  const saida: { ano: number; mes: number }[] = [];
  let ano = Number(inicio.slice(0, 4));
  let mes = Number(inicio.slice(5, 7));
  const anoFim = Number(fim.slice(0, 4));
  const mesFim = Number(fim.slice(5, 7));
  while (ano < anoFim || (ano === anoFim && mes <= mesFim)) {
    saida.push({ ano, mes });
    mes++;
    if (mes > 12) {
      mes = 1;
      ano++;
    }
    if (saida.length > 240) break;
  }
  return saida;
}

/** A observação do S-2230 retificado (até 255 caracteres). */
export function observacaoDaConversao(motivo: string, cat: string | null): string {
  const partes = ["Convertido de doença (03) em acidente do trabalho (01)"];
  if (cat) partes.push(`CAT ${cat}`);
  if (motivo) partes.push(motivo);
  return partes.join(". ").slice(0, 255);
}

/** Lê o pedido de conversão: o motivo é obrigatório; o número da CAT, opcional. */
export function lerConversao(e: { motivo: string; cat: string }): { ok: true; motivo: string; cat: string | null } | { ok: false; erro: string } {
  const motivo = e.motivo.trim().slice(0, 200);
  if (motivo.length < 5) return { ok: false, erro: "Diga por que converter (ex.: o INSS reconheceu o nexo e concedeu o B91)." };
  const cat = e.cat.replace(/\s+/g, "").slice(0, 40) || null;
  return { ok: true, motivo, cat };
}

/**
 * A base do FGTS no mês do afastamento por acidente: a remuneração dos dias
 * pagos pelo INSS (salário e adicionais fixos ÷ 30 × dias).
 */
export function baseDoFgtsNoAcidente(remuneracaoMensal: number, diasPeloInss: number): number {
  if (diasPeloInss <= 0 || remuneracaoMensal <= 0) return 0;
  return Math.round(((remuneracaoMensal * Math.min(30, diasPeloInss)) / 30) * 100) / 100;
}
