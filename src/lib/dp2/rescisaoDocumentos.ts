// Documentos da rescisão em PDF (17/12/2026, FUN-1277): o TRCT com o termo de
// quitação, a carta do aviso prévio e os dados do seguro-desemprego.
//
// TRCT: o instrumento de rescisão com a natureza e o valor de cada parcela (CLT
// art. 477, § 2º), na numeração do modelo da Portaria MTE 1.057/2012. As
// portarias do modelo foram revogadas pela Portaria MTP 671/2021 (art. 400, LX
// e LXXVI) sem outro no lugar; os campos e a ordem seguem em uso (trct.ts).
// O termo de homologação não sai: a assistência na rescisão acabou com a
// revogação do § 1º do art. 477 (Lei 13.467/2017).
//
// Puro, sem banco (o PDF sai em memória, com o pdf-lib).

import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { novo } from "./documentosDoDp";
import { reaisPorExtenso } from "./extenso";
import { soWinAnsi } from "./tabelaPdf";
import { quadroDoTrct, type LinhaParaOTrct, type ParcelaDoTrct } from "./trct";
import type { MotivoCanonico } from "@/lib/rescisao/motivos";

const NUM = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const REAIS = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const br = (iso: string | null) => (iso ? iso.slice(0, 10).split("-").reverse().join("/") : "");
const DIA = 86_400_000;
const maisDias = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00.000Z`) + n * DIA).toISOString().slice(0, 10);

export type DadosDaRescisao = {
  empresa: {
    documento: string | null;
    nome: string;
    endereco: string | null;
    bairro: string | null;
    municipio: string | null;
    uf: string | null;
    cep: string | null;
    cnae: string | null;
  };
  trabalhador: {
    pis: string | null;
    nome: string;
    endereco: string | null;
    bairro: string | null;
    municipio: string | null;
    uf: string | null;
    cep: string | null;
    ctps: string | null;
    cpf: string | null;
    nascimento: string | null;
    cargo: string | null;
  };
  contrato: {
    /** O campo 21: prazo indeterminado ou determinado. */
    tipo: string;
    causa: string;
    /** O campo 27, na tabela do modelo; nulo no acordo do art. 484-A. */
    codigo: string | null;
    /** O motivo do desligamento no eSocial (Tabela 19). */
    motivoEsocial: string;
    motivo: MotivoCanonico;
    aviso: "INDENIZADO" | "TRABALHADO" | "DISPENSADO";
    /** Os dias de aviso devidos ao empregado: 30 mais 3 por ano (Lei 12.506/2011). */
    diasDeAviso: number;
    remuneracaoAnterior: number | null;
    admissao: string | null;
    dataAviso: string | null;
    desligamento: string;
    categoria: { codigo: string; nome: string };
    sindicato: string | null;
  };
  linhas: readonly LinhaParaOTrct[];
  liquido: number;
  dataPagamento: string | null;
};

/** O que falta no cadastro para os documentos da rescisão saírem completos. */
export function faltasDaRescisao(tipo: "TRCT" | "AVISO_PREVIO", d: DadosDaRescisao): string[] {
  const f: string[] = [];
  if (!d.trabalhador.cpf) f.push("CPF");
  if (!d.trabalhador.cargo) f.push("cargo");
  if (tipo === "TRCT") {
    if (!d.trabalhador.pis) f.push("PIS");
    if (!d.trabalhador.ctps) f.push("CTPS");
    if (!d.trabalhador.nascimento) f.push("data de nascimento");
    if (!d.trabalhador.endereco) f.push("endereço do colaborador");
    if (!d.empresa.cnae) f.push("CNAE da empresa");
    if (!d.contrato.sindicato) f.push("sindicato (convenção coletiva da empresa)");
    if (d.contrato.aviso !== "DISPENSADO" && motivoTemAviso(d.contrato.motivo) && !d.contrato.dataAviso) f.push("data do aviso prévio");
    const q = quadroDoTrct(d.linhas);
    if (Math.abs(q.liquido - d.liquido) >= 0.01) f.push(`conferência: as parcelas dão ${REAIS.format(q.liquido)}, e a rescisão gravada tem ${REAIS.format(d.liquido)}`);
  } else {
    if (!d.contrato.dataAviso) f.push("data do aviso prévio (sai em branco para preencher)");
    if (d.contrato.aviso === "TRABALHADO" && d.contrato.dataAviso) {
      const dados = diasEntre(d.contrato.dataAviso, d.contrato.desligamento);
      const devidos = d.contrato.motivo === "PEDIDO_DEMISSAO" ? 30 : d.contrato.diasDeAviso;
      if (dados < devidos) f.push(`prazo: do aviso ao último dia são ${dados} dias, e o aviso devido é de ${devidos}`);
    }
  }
  return f;
}

const diasEntre = (de: string, ate: string) => Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / DIA);
/** Os motivos em que uma das partes dá aviso prévio (CLT arts. 487 e 484-A). */
export const motivoTemAviso = (m: MotivoCanonico) => m === "DISPENSA_SEM_JUSTA_CAUSA" || m === "PEDIDO_DEMISSAO" || m === "ACORDO_MUTUO";

// ─── TRCT e termo de quitação ───────────────────────────────────────────────

const COR = rgb(0.08, 0.1, 0.16);
const CINZA = rgb(0.4, 0.42, 0.46);
const FUNDO = rgb(0.92, 0.93, 0.95);

class Formulario {
  page: PDFPage;
  y: number;
  readonly m = 36;
  constructor(
    private pdf: PDFDocument,
    readonly normal: PDFFont,
    readonly negrito: PDFFont
  ) {
    this.page = pdf.addPage([595.28, 841.89]);
    this.y = 841.89 - this.m;
  }
  get largura() {
    return 595.28 - 2 * this.m;
  }
  pagina() {
    this.page = this.pdf.addPage([595.28, 841.89]);
    this.y = 841.89 - this.m;
  }
  private cabe(h: number) {
    if (this.y - h < this.m) this.pagina();
  }
  private cortado(t: string, fonte: PDFFont, tam: number, max: number) {
    let s = soWinAnsi(t);
    if (fonte.widthOfTextAtSize(s, tam) <= max) return s;
    while (s.length > 1 && fonte.widthOfTextAtSize(`${s}...`, tam) > max) s = s.slice(0, -1);
    return `${s}...`;
  }
  titulo(t: string) {
    this.cabe(22);
    this.page.drawRectangle({ x: this.m, y: this.y - 18, width: this.largura, height: 18, color: FUNDO, borderColor: COR, borderWidth: 0.6 });
    const s = soWinAnsi(t);
    this.page.drawText(s, { x: this.m + (this.largura - this.negrito.widthOfTextAtSize(s, 11)) / 2, y: this.y - 13, size: 11, font: this.negrito, color: COR });
    this.y -= 18;
  }
  faixa(t: string) {
    this.cabe(13);
    this.page.drawRectangle({ x: this.m, y: this.y - 12, width: this.largura, height: 12, color: FUNDO, borderColor: COR, borderWidth: 0.6 });
    this.page.drawText(soWinAnsi(t), { x: this.m + 4, y: this.y - 9, size: 8, font: this.negrito, color: COR });
    this.y -= 12;
  }
  /** Uma linha de campos: o número e o nome em cima, o valor embaixo. `peso` divide a largura. */
  campos(campos: readonly { rotulo: string; valor: string | null; peso?: number }[], altura = 24) {
    this.cabe(altura);
    const total = campos.reduce((s, c) => s + (c.peso ?? 1), 0);
    let x = this.m;
    for (const c of campos) {
      const w = ((c.peso ?? 1) / total) * this.largura;
      this.page.drawRectangle({ x, y: this.y - altura, width: w, height: altura, borderColor: COR, borderWidth: 0.6 });
      this.page.drawText(this.cortado(c.rotulo, this.normal, 6.5, w - 6), { x: x + 3, y: this.y - 8, size: 6.5, font: this.normal, color: CINZA });
      this.page.drawText(this.cortado(c.valor ?? "", this.normal, 9, w - 6), { x: x + 3, y: this.y - altura + 5, size: 9, font: this.normal, color: COR });
      x += w;
    }
    this.y -= altura;
  }
  /** As parcelas em duas colunas, cada uma com a rubrica e o valor. */
  parcelas(lista: readonly ParcelaDoTrct[]) {
    const metade = this.largura / 2;
    const wValor = 74;
    const altura = 17;
    for (let i = 0; i < lista.length; i += 2) {
      this.cabe(altura);
      for (const lado of [0, 1]) {
        const p = lista[i + lado];
        const x = this.m + lado * metade;
        this.page.drawRectangle({ x, y: this.y - altura, width: metade - wValor, height: altura, borderColor: COR, borderWidth: 0.6 });
        this.page.drawRectangle({ x: x + metade - wValor, y: this.y - altura, width: wValor, height: altura, borderColor: COR, borderWidth: 0.6 });
        if (!p) continue;
        this.page.drawText(this.cortado(`${p.campo} ${p.rubrica}`, this.normal, 7.5, metade - wValor - 6), { x: x + 3, y: this.y - 11.5, size: 7.5, font: this.normal, color: COR });
        const v = NUM.format(p.valor);
        this.page.drawText(v, { x: x + metade - 4 - this.normal.widthOfTextAtSize(v, 8.5), y: this.y - 11.5, size: 8.5, font: this.normal, color: COR });
      }
      this.y -= altura;
    }
  }
  total(rotulo: string, valor: number) {
    this.cabe(17);
    this.page.drawRectangle({ x: this.m, y: this.y - 17, width: this.largura, height: 17, color: FUNDO, borderColor: COR, borderWidth: 0.6 });
    this.page.drawText(soWinAnsi(rotulo), { x: this.m + 4, y: this.y - 12, size: 9, font: this.negrito, color: COR });
    const v = REAIS.format(valor);
    const s = soWinAnsi(v);
    this.page.drawText(s, { x: this.m + this.largura - 4 - this.negrito.widthOfTextAtSize(s, 9), y: this.y - 12, size: 9, font: this.negrito, color: COR });
    this.y -= 17;
  }
  texto(t: string, tam = 9) {
    let linha = "";
    const sai = () => {
      this.cabe(tam + 5);
      this.y -= tam + 4;
      this.page.drawText(linha, { x: this.m, y: this.y, size: tam, font: this.normal, color: COR });
    };
    for (const w of soWinAnsi(t).split(/\s+/)) {
      const tenta = linha ? `${linha} ${w}` : w;
      if (linha && this.normal.widthOfTextAtSize(tenta, tam) > this.largura) {
        sai();
        linha = w;
      } else linha = tenta;
    }
    if (linha) sai();
  }
  assinaturas(rotulos: readonly string[]) {
    this.cabe(60);
    this.y -= 44;
    const w = (this.largura - 14 * (rotulos.length - 1)) / rotulos.length;
    rotulos.forEach((r, i) => {
      const x = this.m + i * (w + 14);
      this.page.drawLine({ start: { x, y: this.y }, end: { x: x + w, y: this.y }, thickness: 0.6, color: COR });
      this.page.drawText(this.cortado(r, this.normal, 7, w), { x, y: this.y - 9, size: 7, font: this.normal, color: COR });
    });
    this.y -= 14;
  }
}

function identificacao(f: Formulario, d: DadosDaRescisao, completa: boolean) {
  f.faixa("IDENTIFICAÇÃO DO EMPREGADOR");
  f.campos([
    { rotulo: "01 CNPJ/CPF", valor: d.empresa.documento },
    { rotulo: "02 Razão Social/Nome", valor: d.empresa.nome, peso: 2.4 },
  ]);
  if (completa) {
    f.campos([
      { rotulo: "03 Endereço (logradouro, nº, andar, apartamento)", valor: d.empresa.endereco, peso: 2 },
      { rotulo: "04 Bairro", valor: d.empresa.bairro },
    ]);
    f.campos([
      { rotulo: "05 Município", valor: d.empresa.municipio, peso: 1.6 },
      { rotulo: "06 UF", valor: d.empresa.uf, peso: 0.4 },
      { rotulo: "07 CEP", valor: d.empresa.cep, peso: 0.8 },
      { rotulo: "08 CNAE", valor: d.empresa.cnae, peso: 0.8 },
      { rotulo: "09 CNPJ/CEI Tomador/Obra", valor: null, peso: 1.2 },
    ]);
  }
  f.faixa("IDENTIFICAÇÃO DO TRABALHADOR");
  f.campos([
    { rotulo: "10 PIS/PASEP", valor: d.trabalhador.pis },
    { rotulo: "11 Nome", valor: d.trabalhador.nome, peso: 2.4 },
  ]);
  if (completa) {
    f.campos([
      { rotulo: "12 Endereço (logradouro, nº, andar, apartamento)", valor: d.trabalhador.endereco, peso: 2 },
      { rotulo: "13 Bairro", valor: d.trabalhador.bairro },
    ]);
    f.campos([
      { rotulo: "14 Município", valor: d.trabalhador.municipio, peso: 1.6 },
      { rotulo: "15 UF", valor: d.trabalhador.uf, peso: 0.4 },
      { rotulo: "16 CEP", valor: d.trabalhador.cep, peso: 0.8 },
      { rotulo: "17 CTPS (nº, série, UF)", valor: d.trabalhador.ctps, peso: 1.2 },
      { rotulo: "18 CPF", valor: d.trabalhador.cpf },
    ]);
    f.campos([
      { rotulo: "19 Data de Nascimento", valor: br(d.trabalhador.nascimento) },
      { rotulo: "20 Nome da Mãe (preencha à mão)", valor: null, peso: 2.4 },
    ]);
  } else {
    f.campos([
      { rotulo: "17 CTPS (nº, série, UF)", valor: d.trabalhador.ctps },
      { rotulo: "18 CPF", valor: d.trabalhador.cpf },
      { rotulo: "19 Data de Nascimento", valor: br(d.trabalhador.nascimento) },
      { rotulo: "20 Nome da Mãe (preencha à mão)", valor: null, peso: 1.6 },
    ]);
  }
}

function contrato(f: Formulario, d: DadosDaRescisao, completo: boolean) {
  f.faixa("DADOS DO CONTRATO");
  if (completo) f.campos([{ rotulo: "21 Tipo de Contrato", valor: d.contrato.tipo }]);
  f.campos([{ rotulo: "22 Causa do Afastamento", valor: `${d.contrato.causa} (eSocial, motivo ${d.contrato.motivoEsocial})` }]);
  f.campos([
    ...(completo ? [{ rotulo: "23 Remuneração Mês Ant.", valor: d.contrato.remuneracaoAnterior === null ? null : NUM.format(d.contrato.remuneracaoAnterior) }] : []),
    { rotulo: "24 Data de Admissão", valor: br(d.contrato.admissao) },
    { rotulo: "25 Data do Aviso Prévio", valor: br(d.contrato.dataAviso) },
    { rotulo: "26 Data de Afastamento", valor: br(d.contrato.desligamento) },
    { rotulo: "27 Cód. Afastamento", valor: d.contrato.codigo },
  ]);
  f.campos([
    { rotulo: "28 Pensão Alim. (%) (TRCT)", valor: null },
    { rotulo: "29 Pensão Alim. (%) (FGTS)", valor: null },
    { rotulo: "30 Categoria do Trabalhador", valor: `${d.contrato.categoria.codigo} ${d.contrato.categoria.nome}`, peso: 2 },
  ]);
  if (completo) {
    f.campos([
      { rotulo: "31 Código Sindical", valor: null },
      { rotulo: "32 CNPJ e Nome da Entidade Sindical Laboral", valor: d.contrato.sindicato, peso: 2.4 },
    ]);
  }
}

/** O TRCT e, na folha seguinte, o termo de quitação: um PDF só. */
export async function pdfDoTrct(d: DadosDaRescisao): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const f = new Formulario(pdf, await pdf.embedFont(StandardFonts.Helvetica), await pdf.embedFont(StandardFonts.HelveticaBold));
  const q = quadroDoTrct(d.linhas);
  f.titulo("TERMO DE RESCISÃO DO CONTRATO DE TRABALHO");
  identificacao(f, d, true);
  contrato(f, d, true);
  f.faixa("DISCRIMINAÇÃO DAS VERBAS RESCISÓRIAS");
  f.parcelas(q.verbas);
  f.total("TOTAL BRUTO", q.bruto);
  f.faixa("DEDUÇÕES");
  f.parcelas(q.deducoes);
  f.total("TOTAL DEDUÇÕES", q.totalDasDeducoes);
  f.total("VALOR LÍQUIDO", q.liquido);
  f.assinaturas(["150 Assinatura do Empregador ou Preposto", "151 Assinatura do Trabalhador", "152 Assinatura do Responsável Legal"]);

  f.pagina();
  f.titulo("TERMO DE QUITAÇÃO DE RESCISÃO DO CONTRATO DE TRABALHO");
  identificacao(f, d, false);
  contrato(f, d, false);
  f.y -= 6;
  f.texto("Foi realizada a rescisão do contrato de trabalho do trabalhador acima qualificado, nos termos do art. 477 da Consolidação das Leis do Trabalho (CLT).");
  f.texto(
    `No dia ${d.dataPagamento ? br(d.dataPagamento) : "____/____/________"} foi realizado o efetivo pagamento das verbas rescisórias especificadas no corpo do TRCT, no valor líquido de ${REAIS.format(q.liquido)} (${reaisPorExtenso(q.liquido)}), o qual, devidamente rubricado pelas partes, é parte integrante do presente Termo de Quitação.`
  );
  f.texto("A quitação vale exclusivamente para as parcelas discriminadas no TRCT (CLT art. 477, § 2º).");
  f.y -= 10;
  f.texto("____________________/____, ____ de ______________________ de ________.");
  f.assinaturas(["150 Assinatura do Empregador ou Preposto", "151 Assinatura do Trabalhador", "152 Assinatura do Responsável Legal"]);
  return pdf.save();
}

// ─── Carta do aviso prévio ──────────────────────────────────────────────────

/** Por que a carta não se aplica a esta rescisão, ou nulo. */
export function recusaDoAvisoPrevio(motivo: MotivoCanonico): string | null {
  if (motivo === "DISPENSA_SEM_JUSTA_CAUSA" || motivo === "PEDIDO_DEMISSAO") return null;
  if (motivo === "ACORDO_MUTUO") return "No acordo do art. 484-A o documento é o termo assinado pelas duas partes, e o Connect ainda não tem esse modelo.";
  return "Este motivo não tem aviso prévio: a carta sai na dispensa sem justa causa e no pedido de demissão.";
}

/** A carta do aviso prévio: do empregador, na dispensa; do empregado, no pedido de demissão. */
export async function pdfDoAvisoPrevio(d: DadosDaRescisao): Promise<Uint8Array> {
  const { pdf, e } = await novo();
  const c = d.contrato;
  const doEmpregado = c.motivo === "PEDIDO_DEMISSAO";
  const local = `${d.empresa.municipio ? `${d.empresa.municipio}, ` : ""}${c.dataAviso ? br(c.dataAviso) : "____/____/________"}.`;
  e.paragrafo(doEmpregado ? "PEDIDO DE DEMISSÃO E AVISO PRÉVIO DO EMPREGADO" : "AVISO PRÉVIO DO EMPREGADOR", 14, true);
  e.paragrafo(doEmpregado ? "(art. 487 da CLT)" : "(arts. 487 e 488 da CLT; Lei 12.506/2011)", 8);
  e.pular(6);
  e.campo("Empregador", d.empresa.nome);
  e.campo("CNPJ/CPF", d.empresa.documento);
  e.campo("Empregado(a)", d.trabalhador.nome);
  e.campo("CPF", d.trabalhador.cpf);
  e.campo("CTPS", d.trabalhador.ctps);
  e.campo("Cargo", d.trabalhador.cargo);
  e.campo("Admissão", br(c.admissao));
  e.pular(10);
  if (doEmpregado) {
    e.paragrafo("Comunico que, por minha livre vontade, estou me desligando do emprego que ocupo nesta empresa.");
    e.pular(4);
    if (c.aviso === "TRABALHADO") e.paragrafo(`Cumprirei o aviso prévio trabalhando, e o meu último dia de trabalho será ${br(c.desligamento)}.`);
    else if (c.aviso === "DISPENSADO") e.paragrafo(`Peço a dispensa do cumprimento do aviso prévio. O meu último dia de trabalho é ${br(c.desligamento)}.`);
    else e.paragrafo(`Não cumprirei o aviso prévio e estou ciente de que o empregador pode descontar os salários do prazo, de 30 dias (CLT art. 487, § 2º). O meu último dia de trabalho é ${br(c.desligamento)}.`);
    if (c.aviso === "DISPENSADO") {
      e.pular(4);
      e.paragrafo("Resposta do empregador: (   ) de acordo com a dispensa do aviso.   (   ) não concordo.");
    }
    e.pular(12);
    e.paragrafo(local);
    e.assinaturas([d.trabalhador.nome]);
    e.pular(34);
    e.paragrafo("Recebido pelo empregador em ____/____/________.");
    e.assinaturas(["Empregador"]);
    return pdf.save();
  }
  e.paragrafo("Comunicamos que, não sendo mais necessários os seus serviços, o seu contrato de trabalho será rescindido sem justa causa, por iniciativa do empregador.");
  e.pular(4);
  if (c.aviso === "TRABALHADO") {
    e.paragrafo(`O aviso prévio será cumprido trabalhando, e o último dia de trabalho será ${br(c.desligamento)}. O aviso proporcional ao seu tempo de serviço é de ${c.diasDeAviso} dias (Lei 12.506/2011).`);
    e.pular(6);
    e.paragrafo("Durante o aviso, sem prejuízo do salário integral, o(a) empregado(a) escolhe (CLT art. 488):");
    e.paragrafo("(   ) reduzir a jornada em 2 horas por dia;");
    e.paragrafo("(   ) trabalhar a jornada normal e faltar 7 dias corridos.");
  } else if (c.aviso === "INDENIZADO") {
    e.paragrafo(
      `O aviso prévio, de ${c.diasDeAviso} dias (Lei 12.506/2011), será indenizado: o último dia de trabalho é ${br(c.desligamento)}, e o prazo do aviso conta como tempo de serviço (CLT art. 487, § 1º), até ${br(maisDias(c.desligamento, c.diasDeAviso))}.`
    );
  } else {
    e.paragrafo(`As partes dispensam o cumprimento do aviso prévio, e o último dia de trabalho é ${br(c.desligamento)}.`);
  }
  e.pular(4);
  e.paragrafo("As verbas rescisórias serão pagas em até 10 dias do término do contrato (CLT art. 477, § 6º).");
  e.pular(12);
  e.paragrafo(local);
  e.assinaturas(["Empregador"]);
  e.pular(34);
  e.paragrafo("Ciente em ____/____/________.");
  e.assinaturas([d.trabalhador.nome]);
  return pdf.save();
}

// ─── Seguro-desemprego ──────────────────────────────────────────────────────

/**
 * Os dados que o empregador transmite no Empregador Web (Resolução Codefat
 * 957/2022, art. 40, § 2º, I a XXIX). O Connect não transmite: a folha serve
 * para digitar no portal, com certificado digital.
 */
export type DadosDoSeguro = {
  nome: string;
  pis: string | null;
  cpf: string | null;
  nascimento: string | null;
  sexo: string | null;
  grauDeInstrucao: string | null;
  logradouro: string | null;
  complemento: string | null;
  uf: string | null;
  cep: string | null;
  telefone: string | null;
  empregador: string;
  inscricaoDoEmpregador: string | null;
  tipoDeInscricao: "CNPJ" | "CPF";
  ctps: string | null;
  ctpsSerie: string | null;
  admissao: string;
  demissao: string;
  horasPorSemana: number | null;
  /** Os três meses anteriores à dispensa, do último ao antepenúltimo (art. 39): o mês e o salário de contribuição. */
  salarios: readonly { competencia: string; valor: number | null }[];
  cbo: string | null;
  mesesTrabalhados: number;
  /** Nulo quando o Connect não tem a folha dos seis meses. */
  recebeuSeisUltimos: boolean | null;
  avisoIndenizado: boolean;
};

/** Por que não há requerimento, ou nulo. Só a dispensa sem justa causa, inclusive a indireta (Lei 7.998/1990, arts. 2º e 3º). */
export function recusaDoSeguro(motivo: MotivoCanonico): string | null {
  if (motivo === "DISPENSA_SEM_JUSTA_CAUSA" || motivo === "RESCISAO_INDIRETA") return null;
  if (motivo === "ACORDO_MUTUO") return "A rescisão por acordo não dá direito ao seguro-desemprego (CLT art. 484-A, § 2º).";
  return "O seguro-desemprego é da dispensa sem justa causa (Lei 7.998/1990, art. 3º): este motivo não tem requerimento.";
}

/** Meses trabalhados: os completos e mais um quando a fração tem 15 dias ou mais (Lei 7.998/1990, art. 4º, § 3º). */
export function mesesTrabalhados(admissao: string, demissao: string): number {
  const fimExclusivo = maisDias(demissao, 1);
  const a = new Date(`${admissao}T00:00:00Z`);
  const f = new Date(`${fimExclusivo}T00:00:00Z`);
  let meses = (f.getUTCFullYear() - a.getUTCFullYear()) * 12 + f.getUTCMonth() - a.getUTCMonth();
  if (f.getUTCDate() < a.getUTCDate()) meses--;
  const base = new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth() + meses, 1));
  const ultimo = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + 1, 0)).getUTCDate();
  const aniversario = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), Math.min(a.getUTCDate(), ultimo)));
  const resto = Math.round((f.getTime() - aniversario.getTime()) / DIA);
  return Math.max(0, meses + (resto >= 15 ? 1 : 0));
}

const FALTA = "conferir";

/** As linhas do requerimento, na ordem da Resolução; o que o Connect não tem sai como "conferir". */
export function linhasDoSeguro(d: DadosDoSeguro): [string, string][] {
  const salario = (i: number) => {
    const s = d.salarios[i];
    if (!s) return FALTA;
    const mes = s.competencia.split("-").reverse().join("/");
    return s.valor === null ? `${mes}: ${FALTA}` : `${mes}: ${REAIS.format(s.valor)}`;
  };
  return [
    ["I. Nome do trabalhador", d.nome],
    ["II. Nome da mãe", FALTA],
    ["III. PIS", d.pis ?? FALTA],
    ["IV. CPF", d.cpf ?? FALTA],
    ["V. Data de nascimento", br(d.nascimento) || FALTA],
    ["VI. Sexo", d.sexo ?? FALTA],
    ["VII. Grau de instrução", d.grauDeInstrucao ?? FALTA],
    ["VIII. Logradouro", d.logradouro ?? FALTA],
    ["IX. Complemento", d.complemento ?? "sem complemento"],
    ["X. UF", d.uf ?? FALTA],
    ["XI. CEP", d.cep ?? FALTA],
    ["XII e XIII. Telefone com DDD", d.telefone ?? FALTA],
    ["XIV. Inscrição do empregador", `${d.tipoDeInscricao} ${d.inscricaoDoEmpregador ?? FALTA}`],
    ["XV. Número da CTPS", d.ctps ?? FALTA],
    ["XVI. Série da CTPS", d.ctpsSerie ?? FALTA],
    ["XVII. UF da CTPS", FALTA],
    ["XVIII. Data de admissão", br(d.admissao)],
    ["XIX. Data de demissão", br(d.demissao)],
    ["XX. Horas por semana", d.horasPorSemana === null ? FALTA : String(d.horasPorSemana).replace(".", ",")],
    ["XXI. Último salário", salario(0)],
    ["XXII. Penúltimo salário", salario(1)],
    ["XXIII. Antepenúltimo salário", salario(2)],
    ["XXIV. CBO", d.cbo ?? FALTA],
    ["XXV. Meses trabalhados", String(d.mesesTrabalhados)],
    ["XXVI. Recebeu os 6 últimos salários", d.recebeuSeisUltimos === null ? FALTA : d.recebeuSeisUltimos ? "Sim" : "Não"],
    ["XXVII. Aviso prévio indenizado", d.avisoIndenizado ? "Sim" : "Não"],
    ["XXVIII. Nacionalidade", FALTA],
    ["XXIX. País de origem", FALTA],
  ];
}

export async function pdfDoSeguroDesemprego(d: DadosDoSeguro): Promise<Uint8Array> {
  const { pdf, e } = await novo();
  e.paragrafo("SEGURO-DESEMPREGO: DADOS PARA O EMPREGADOR WEB", 13, true);
  e.paragrafo("Resolução Codefat 957/2022, art. 40, § 2º. Esta folha não é o requerimento: transmita os dados no portal Empregador Web, com certificado digital, e entregue ao trabalhador o formulário que ele gera.", 8);
  e.pular(6);
  e.campo("Empregador", d.empregador);
  e.pular(4);
  for (const [rotulo, valor] of linhasDoSeguro(d)) e.campo(rotulo, valor);
  e.pular(8);
  e.paragrafo(`"${FALTA}": o Connect não tem o dado. Os salários são os de contribuição dos três meses anteriores à dispensa (art. 39). O trabalhador pede o benefício do 7º ao 120º dia depois da dispensa (art. 41); o doméstico, do 7º ao 90º (art. 46).`, 8);
  return pdf.save();
}
