// Estagiário (categoria 901), 30/11/2026, funcionalidade-759.
//
// - Recesso (Lei 11.788/2008, art. 13): 30 dias a cada ano de estágio,
//   proporcionais quando o estágio tem menos de um ano (2,5 dias por mês
//   completo), gozados de preferência nas férias escolares e remunerados
//   quando há bolsa (a bolsa do mês continua a mesma).
// - Termo de compromisso (art. 3º, II, e art. 9º): o documento entre o
//   estagiário, a empresa e a instituição de ensino, com a vigência, a bolsa,
//   a área, o supervisor e o seguro contra acidentes pessoais.
//
// Puro, sem banco (o PDF sai em memória).

import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const dia = (iso: string) => new Date(`${iso}T00:00:00Z`);
const br = (d: string) => d.split("-").reverse().join("/");

/** Meses completos de estágio entre o início e a data (inclusive). */
export function mesesDeEstagio(inicio: string, ate: string): number {
  const a = dia(inicio);
  const b = dia(ate);
  let meses = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + (b.getUTCMonth() - a.getUTCMonth());
  // O mês só fecha no dia anterior ao do início (10/03 a 09/04 = 1 mês).
  if (b.getUTCDate() + 1 < a.getUTCDate()) meses--;
  return Math.max(0, meses);
}

export type RecessoDoEstagio = { adquiridos: number; gozados: number; saldo: number; meses: number; memoria: string };

/** O recesso adquirido até a data (2,5 dias por mês completo, 30 por ano), menos os dias já gozados. */
export function recessoDoEstagio(inicio: string, ate: string, gozos: readonly { dias: number }[]): RecessoDoEstagio {
  const meses = mesesDeEstagio(inicio, ate);
  const adquiridos = Math.floor((meses * 30) / 12);
  const gozados = gozos.reduce((s, g) => s + g.dias, 0);
  const saldo = Math.max(0, adquiridos - gozados);
  return { adquiridos, gozados, saldo, meses, memoria: `${meses} mês(es) de estágio × 2,5 = ${adquiridos} dia(s) de recesso; ${gozados} gozado(s); saldo de ${saldo}` };
}

export function lerRecesso(e: { data: string; dias: string }, saldo: number): { ok: true; recesso: { data: string; dias: number } } | { ok: false; erro: string } {
  if (!DATA.test(e.data)) return { ok: false, erro: "Informe o primeiro dia do recesso." }; // nosemgrep: ajinabraham.njsscan.dos.regex_dos.regex_dos — regex sem quantificador aninhado, sem retrocesso exponencial (MEL-1032)
  const dias = Number(e.dias);
  if (!Number.isInteger(dias) || dias < 1 || dias > 30) return { ok: false, erro: "O recesso vai de 1 a 30 dias." };
  if (dias > saldo) return { ok: false, erro: `O estagiário tem ${saldo} dia(s) de recesso adquiridos até o início: não dá para gozar ${dias}.` };
  return { ok: true, recesso: { data: e.data, dias } };
}

// ─── Termo de compromisso ───────────────────────────────────────────────────

export type DadosDoTermo = {
  empresa: string;
  documentoDaEmpresa: string | null;
  estagiario: string;
  cpf: string | null;
  inicio: string | null;
  previsaoTermino: string | null;
  bolsa: number;
  area: string | null;
  nivel: string | null;
  obrigatorio: boolean | null;
  cnpjInstituicao: string | null;
  cnpjAgente: string | null;
  cpfSupervisor: string | null;
  apolice: string | null;
  jornada: string | null;
};

const REAIS = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const limpo = (t: string) => t.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, "-").replace(/[^\x20-\x7E -ÿ]/g, "");

/** As cláusulas do termo, para a tela e para o PDF. */
export function clausulasDoTermo(d: DadosDoTermo): string[] {
  return [
    `As partes, ${d.empresa}${d.documentoDaEmpresa ? ` (${d.documentoDaEmpresa})` : ""}, como parte concedente, ${d.estagiario}${d.cpf ? ` (CPF ${d.cpf})` : ""}, como estagiário(a), e a instituição de ensino${d.cnpjInstituicao ? ` de CNPJ ${d.cnpjInstituicao}` : ""}${d.cnpjAgente ? `, com a interveniência do agente de integração de CNPJ ${d.cnpjAgente}` : ""}, celebram este termo de compromisso de estágio, nos termos da Lei 11.788/2008.`,
    `1. O estágio ${d.obrigatorio === null ? "" : d.obrigatorio ? "obrigatório " : "não obrigatório "}tem vigência de ${d.inicio ? br(d.inicio) : "____/____/______"} a ${d.previsaoTermino ? br(d.previsaoTermino) : "____/____/______"}, não podendo passar de dois anos na mesma concedente, exceto para pessoa com deficiência (art. 11).`,
    `2. As atividades serão na área de ${d.area || "______________________"}${d.nivel ? `, compatíveis com o nível ${d.nivel} do curso` : ""}, com o plano de atividades anexo a este termo (art. 7º, parágrafo único).`,
    `3. A jornada é de ${d.jornada || "____ horas diárias e ____ horas semanais"}, compatível com as atividades escolares, até 6 horas diárias e 30 semanais (art. 10).`,
    `4. O estagiário recebe bolsa de ${REAIS.format(d.bolsa)} por mês e auxílio-transporte, quando o estágio não for obrigatório (art. 12). A bolsa não gera vínculo de emprego.`,
    `5. O estagiário tem recesso de 30 dias a cada ano de estágio, proporcional quando o estágio tiver menos de um ano, remunerado quando houver bolsa e gozado de preferência nas férias escolares (art. 13).`,
    `6. A concedente contrata seguro contra acidentes pessoais em favor do estagiário${d.apolice ? `, apólice nº ${d.apolice}` : ", apólice nº ________________"} (art. 9º, IV).`,
    `7. A concedente indica como supervisor(a) um funcionário com formação ou experiência na área${d.cpfSupervisor ? `, CPF ${d.cpfSupervisor}` : ""}, que acompanha até 10 estagiários (art. 9º, III).`,
    "8. O termo pode ser rescindido a qualquer tempo por qualquer das partes, e se encerra com a conclusão ou o abandono do curso ou a interrupção da matrícula.",
  ];
}

export async function pdfDoTermoDeEstagio(d: DadosDoTermo): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const negrito = await pdf.embedFont(StandardFonts.HelveticaBold);
  const cor = rgb(0.08, 0.1, 0.16);
  const largura = 595.28;
  const altura = 841.89;
  const m = 50;
  let page = pdf.addPage([largura, altura]);
  let y = altura - m;
  const linha = (t: string, tamanho = 10, fonte = normal) => {
    if (y < m + 20) {
      page = pdf.addPage([largura, altura]);
      y = altura - m;
    }
    page.drawText(limpo(t), { x: m, y, size: tamanho, font: fonte, color: cor });
    y -= tamanho + 4;
  };
  const paragrafo = (t: string) => {
    let atual = "";
    for (const palavra of limpo(t).split(/\s+/)) {
      const tenta = atual ? `${atual} ${palavra}` : palavra;
      if (normal.widthOfTextAtSize(tenta, 10) > largura - 2 * m && atual) {
        linha(atual);
        atual = palavra;
      } else atual = tenta;
    }
    if (atual) linha(atual);
    y -= 6;
  };
  linha("TERMO DE COMPROMISSO DE ESTAGIO", 14, negrito);
  y -= 10;
  for (const c of clausulasDoTermo(d)) paragrafo(c);
  y -= 30;
  for (const quem of ["Parte concedente", "Estagiario(a)", "Instituicao de ensino"]) {
    if (y < m + 50) {
      page = pdf.addPage([largura, altura]);
      y = altura - m;
    }
    page.drawLine({ start: { x: m, y }, end: { x: m + 260, y }, thickness: 0.6, color: cor });
    y -= 12;
    linha(quem, 9);
    y -= 26;
  }
  return pdf.save();
}
