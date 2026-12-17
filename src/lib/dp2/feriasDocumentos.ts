// Aviso e recibo de férias em PDF (17/12/2026, FUN-1276).
//
// - Aviso: por escrito, com 30 dias de antecedência no mínimo, e o empregado dá
//   recibo (CLT art. 135, caput). Com a CTPS digital, a anotação na carteira é a
//   do eSocial (art. 135, § 3º).
// - Recibo: a quitação do pagamento, com o início e o término das férias (CLT
//   art. 145, parágrafo único), pago até 2 dias antes do início (caput). Cada
//   parcela aparece com o nome e o valor.
//
// Não há modelo oficial de nenhum dos dois: o texto traz o que a lei pede.
//
// Puro, sem banco (o PDF sai em memória, com o pdf-lib).

import { novo, type Escritor } from "./documentosDoDp";
import { reaisPorExtenso } from "./extenso";
import type { LinhaDoRecibo } from "./ferias";

const REAIS = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const br = (iso: string) => iso.slice(0, 10).split("-").reverse().join("/");
const DIA = 86_400_000;
const maisDias = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00.000Z`) + n * DIA).toISOString().slice(0, 10);

/** A antecedência do aviso de férias, em dias (CLT art. 135). */
export const ANTECEDENCIA_DO_AVISO = 30;

export type DadosDasFerias = {
  empresa: string;
  documentoDaEmpresa: string | null;
  enderecoDaEmpresa: string | null;
  cidade: string | null;
  colaborador: string;
  cpf: string | null;
  ctps: string | null;
  matricula: string | null;
  cargo: string | null;
  admissao: string | null;
  aquisitivoInicio: string;
  aquisitivoFim: string;
  inicio: string;
  dias: number;
  abono: number;
  coletiva: boolean;
  /** A data do aviso; nula quando as férias foram gravadas sem ela. */
  dataAviso: string | null;
  dataPagamento: string;
  remuneracao: number;
  linhas: readonly LinhaDoRecibo[];
  liquido: number;
};

export const fimDasFerias = (d: Pick<DadosDasFerias, "inicio" | "dias">) => maisDias(d.inicio, d.dias - 1);
export const voltaDasFerias = (d: Pick<DadosDasFerias, "inicio" | "dias">) => maisDias(d.inicio, d.dias);
/** O último dia para avisar com 30 dias de antecedência. */
export const limiteDoAviso = (inicio: string) => maisDias(inicio, -ANTECEDENCIA_DO_AVISO);

/** O que falta ou não confere no documento, para a tela avisar. */
export function faltasDasFerias(tipo: "AVISO" | "RECIBO", d: DadosDasFerias): string[] {
  const f: string[] = [];
  if (!d.cpf) f.push("CPF");
  if (!d.cargo) f.push("cargo");
  if (tipo === "AVISO") {
    if (!d.dataAviso) f.push("data do aviso (as férias foram gravadas sem ela; sai em branco para preencher)");
    else if (d.dataAviso > limiteDoAviso(d.inicio)) f.push(`antecedência: o aviso é de ${br(d.dataAviso)}, e os 30 dias do art. 135 da CLT pediam até ${br(limiteDoAviso(d.inicio))}`);
  } else if (d.linhas.length === 0) f.push("as linhas do recibo, que estas férias não guardaram");
  return f;
}

function partes(e: Escritor, d: DadosDasFerias) {
  e.paragrafo("Empregador", 10, true);
  e.campo("Razão social", d.empresa);
  e.campo("CNPJ/CPF", d.documentoDaEmpresa);
  e.campo("Endereço", d.enderecoDaEmpresa);
  e.pular(6);
  e.paragrafo("Empregado(a)", 10, true);
  e.campo("Nome", d.colaborador);
  e.campo("CPF", d.cpf);
  e.campo("CTPS", d.ctps);
  e.campo("Matrícula", d.matricula);
  e.campo("Cargo", d.cargo);
  e.campo("Admissão", d.admissao ? br(d.admissao) : null);
  e.pular(6);
}

function periodo(e: Escritor, d: DadosDasFerias) {
  e.campo("Período aquisitivo", `${br(d.aquisitivoInicio)} a ${br(d.aquisitivoFim)}`);
  e.campo("Início das férias", br(d.inicio));
  e.campo("Término das férias", br(fimDasFerias(d)));
  e.campo("Dias de gozo", `${d.dias} dias corridos`);
  if (d.abono > 0) e.campo("Abono pecuniário", `${d.abono} dias (CLT art. 143)`);
  e.campo("Volta a partir de", br(voltaDasFerias(d)));
}

/** O aviso de férias, com o recibo do empregado (CLT art. 135). */
export async function pdfDoAvisoDeFerias(d: DadosDasFerias): Promise<Uint8Array> {
  const { pdf, e } = await novo();
  e.paragrafo(d.coletiva ? "AVISO DE FÉRIAS COLETIVAS" : "AVISO DE FÉRIAS", 14, true);
  e.paragrafo(d.coletiva ? "(arts. 135 e 139 da CLT)" : "(art. 135 da CLT)", 8);
  e.pular(6);
  partes(e, d);
  e.paragrafo(`Comunicamos que as suas férias${d.coletiva ? " coletivas" : ""}, relativas ao período aquisitivo abaixo, serão concedidas nas datas indicadas.`);
  e.pular(4);
  e.paragrafo("Férias", 10, true);
  periodo(e, d);
  e.pular(6);
  e.paragrafo(`O pagamento das férias${d.abono > 0 ? " e do abono" : ""} será feito até 2 (dois) dias antes do início do gozo (CLT art. 145).`);
  e.pular(8);
  e.paragrafo(`${d.cidade ? `${d.cidade}, ` : ""}${d.dataAviso ? br(d.dataAviso) : "____/____/________"}.`);
  e.assinaturas(["Empregador"]);
  e.pular(40);
  e.paragrafo("Recibo do empregado", 10, true);
  e.paragrafo("Declaro que recebi este aviso e estou ciente das datas das minhas férias.");
  e.paragrafo("Recebido em ____/____/________.");
  e.assinaturas([d.colaborador]);
  return pdf.save();
}

/** O recibo de férias, com a quitação do pagamento (CLT art. 145, parágrafo único). */
export async function pdfDoReciboDeFerias(d: DadosDasFerias): Promise<Uint8Array> {
  const { pdf, e } = await novo();
  e.paragrafo("RECIBO DE FÉRIAS", 14, true);
  e.paragrafo("(art. 145 da CLT)", 8);
  e.pular(6);
  partes(e, d);
  e.paragrafo("Férias", 10, true);
  periodo(e, d);
  e.campo("Remuneração base", REAIS.format(d.remuneracao));
  e.pular(6);
  const soma = (tipo: LinhaDoRecibo["tipo"]) => Math.round(d.linhas.filter((l) => l.tipo === tipo).reduce((s, l) => s + l.valor, 0) * 100) / 100;
  for (const [titulo, tipo] of [["Proventos", "PROVENTO"], ["Descontos", "DESCONTO"]] as const) {
    const linhas = d.linhas.filter((l) => l.tipo === tipo);
    if (linhas.length === 0) continue;
    e.paragrafo(titulo, 10, true);
    for (const l of linhas) e.valor(l.referencia ? `${l.nome} (${l.referencia})` : l.nome, REAIS.format(l.valor));
    e.valor(`Total de ${titulo.toLowerCase()}`, REAIS.format(soma(tipo)), true);
    e.pular(4);
  }
  e.valor("Líquido a receber", REAIS.format(d.liquido), true);
  e.pular(10);
  e.paragrafo(
    `Recebi de ${d.empresa} a importância líquida de ${REAIS.format(d.liquido)} (${reaisPorExtenso(d.liquido)}), referente às parcelas discriminadas acima, pela qual dou quitação. As férias começam em ${br(d.inicio)} e terminam em ${br(fimDasFerias(d))}.`
  );
  e.pular(4);
  e.paragrafo(`${d.cidade ? `${d.cidade}, ` : ""}${br(d.dataPagamento)}.`);
  e.assinaturas([d.colaborador, "Empregador"]);
  return pdf.save();
}
