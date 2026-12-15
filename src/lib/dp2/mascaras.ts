// Máscaras dos campos numéricos do DP (15/12/2026, MEL-1349, item 13): o campo
// que só recebe dígitos (e a vírgula, no número com casas) só aceita eles, e
// põe os pontos, traços e barras enquanto se digita. Puro, sem React: o
// `CampoComMascara` (components/dp2) usa estas funções a cada tecla.
//
// O texto mascarado é o que vai no formulário. As ações já aceitam esse
// formato: os documentos e códigos são lidos com `.replace(/\D/g, "")`, e os
// números com `lerNumero` (lib/dp2/entrada), que entende "1.234,56".

/** Documentos e códigos com desenho fixo: o "0" é o lugar de um dígito. */
export const MOLDES = {
  cpf: "000.000.000-00",
  cnpj: "00.000.000/0000-00",
  cep: "00000-000",
  pis: "000.00000.00-0",
  cbo: "0000-00",
} as const;

export type TipoDeMolde = keyof typeof MOLDES;
export type TipoDeNumero = "inteiro" | "decimal" | "dinheiro" | "percentual";
/**
 * `digitos`: código numérico sem desenho fixo (agência, conta, código de
 * terceiros, CA do EPI, CRM). Só dígitos, e o zero à esquerda fica ("0115").
 * `cpfOuCnpj`: o campo que aceita os dois — o desenho do CPF até 11 dígitos,
 * o do CNPJ do 12º em diante.
 */
export type TipoDeMascara = TipoDeMolde | TipoDeNumero | "digitos" | "cpfOuCnpj";

export type OpcoesDaMascara = {
  /** Casas depois da vírgula. Padrão: 2 no dinheiro e no percentual, 4 no decimal, 0 no inteiro. */
  casas?: number;
  /** Teto de dígitos antes da vírgula (no inteiro e nos dígitos, de dígitos no todo). Sem teto quando ausente. */
  maxDigitos?: number;
};

export const ehMolde = (tipo: TipoDeMascara): tipo is TipoDeMolde => tipo in MOLDES;

export const soDigitos = (texto: string): string => texto.replace(/\D/g, "");

/** Quantos dígitos cabem no molde (11 no CPF, 14 no CNPJ…). */
export const digitosDoMolde = (tipo: TipoDeMolde): number => soDigitos(MOLDES[tipo].replace(/0/g, "1")).length;

/**
 * Encaixa os dígitos no molde. O separador só entra quando vem um dígito
 * depois dele: "1234" no CPF fica "123.4", e não "123.4" com o ponto seguinte
 * pendurado. O que passa do molde é cortado.
 */
export function aplicarMolde(texto: string, molde: string): string {
  const digitos = soDigitos(texto);
  let saida = "";
  let i = 0;
  for (const ch of molde) {
    if (i >= digitos.length) break;
    if (ch === "0") {
      saida += digitos[i];
      i += 1;
    } else {
      saida += ch;
    }
  }
  return saida;
}

const CASAS_PADRAO: Record<TipoDeNumero, number> = { inteiro: 0, decimal: 4, dinheiro: 2, percentual: 2 };

export const casasDoTipo = (tipo: TipoDeNumero, opcoes: OpcoesDaMascara = {}): number => opcoes.casas ?? CASAS_PADRAO[tipo];

/** O milhar com ponto ("1.234.567"). */
const comMilhar = (inteiro: string) => inteiro.replace(/\B(?=(\d{3})+(?!\d))/g, ".");

/**
 * O número enquanto se digita: só dígitos e uma vírgula, com o teto de casas.
 * No dinheiro, os pontos de milhar entram sozinhos (e o ponto digitado é
 * descartado, porque o ponto ali é do milhar); no decimal e no percentual, o
 * ponto digitado vira a vírgula ("7.5" → "7,5"). Zero à esquerda sai ("007" →
 * "7"), menos o "0," do número menor que um.
 */
export function mascararNumero(texto: string, tipo: TipoDeNumero, opcoes: OpcoesDaMascara = {}): string {
  const casas = casasDoTipo(tipo, opcoes);
  const milhar = tipo === "dinheiro";
  let s = texto;
  s = milhar ? s.replace(/\./g, "") : s.replace(/\./g, ",");
  s = s.replace(/[^\d,]/g, "");
  if (casas === 0) s = s.replace(/,/g, "");
  const virgula = s.indexOf(",");
  let inteiro = virgula === -1 ? s : s.slice(0, virgula);
  const fracao = virgula === -1 ? null : s.slice(virgula + 1).replace(/,/g, "").slice(0, casas);
  inteiro = inteiro.replace(/^0+(?=\d)/, "");
  if (opcoes.maxDigitos !== undefined) inteiro = inteiro.slice(0, opcoes.maxDigitos);
  if (fracao !== null && inteiro === "") inteiro = "0";
  if (milhar) inteiro = comMilhar(inteiro);
  return fracao === null ? inteiro : `${inteiro},${fracao}`;
}

/** CPF até 11 dígitos, CNPJ do 12º em diante. */
export const cpfOuCnpj = (texto: string): string => aplicarMolde(texto, soDigitos(texto).length > 11 ? MOLDES.cnpj : MOLDES.cpf);

/** A máscara de qualquer tipo, para o texto inteiro do campo depois da tecla. */
export function mascarar(tipo: TipoDeMascara, texto: string, opcoes: OpcoesDaMascara = {}): string {
  if (ehMolde(tipo)) return aplicarMolde(texto, MOLDES[tipo]);
  if (tipo === "cpfOuCnpj") return cpfOuCnpj(texto);
  if (tipo === "digitos") return soDigitos(texto).slice(0, opcoes.maxDigitos);
  return mascararNumero(texto, tipo, opcoes);
}

/**
 * Ao sair do dinheiro, as duas casas ficam completas: "1.234" → "1.234,00",
 * "1.234,5" → "1.234,50". Vazio continua vazio (campo opcional).
 */
export function completarCasas(texto: string, casas = 2): string {
  if (!texto || casas <= 0) return texto;
  const [inteiro, fracao = ""] = texto.split(",");
  return `${inteiro || "0"},${fracao.padEnd(casas, "0").slice(0, casas)}`;
}

/**
 * O valor que chega ao campo (do banco, de um `toString()` ou já escrito em
 * português) mascarado. No número, um ponto sozinho sem vírgula é o decimal
 * do JavaScript ("1234.5", do Decimal do Prisma) e vira a vírgula antes da
 * máscara; com vírgula, o texto já está em português.
 */
export function valorDeInicio(tipo: TipoDeMascara, valor: string | number | null | undefined, opcoes: OpcoesDaMascara = {}): string {
  if (valor === null || valor === undefined) return "";
  const texto = String(valor).trim();
  if (!texto) return "";
  if (ehMolde(tipo)) return aplicarMolde(texto, MOLDES[tipo]);
  if (tipo === "cpfOuCnpj") return cpfOuCnpj(texto);
  if (tipo === "digitos") return soDigitos(texto).slice(0, opcoes.maxDigitos);
  const doJs = !texto.includes(",") && /^-?\d+\.\d+$/.test(texto);
  const emPortugues = doJs ? texto.replace(".", ",") : texto;
  const mascarado = mascararNumero(emPortugues, tipo, opcoes);
  return tipo === "dinheiro" ? completarCasas(mascarado, casasDoTipo(tipo, opcoes)) : mascarado;
}

/**
 * O `pattern` do molde completo, para a validação dos formulários apontar o
 * campo pela metade ("123.456" no CPF). Vazio passa: o `required` é quem diz
 * se o campo é obrigatório.
 */
export function padraoDoMolde(tipo: TipoDeMolde): string {
  // Só a barra invertida, o ponto e a barra levam escape: o navegador lê o
  // `pattern` com a flag "v", em que o hífen escapado fora de colchetes é erro
  // (e o padrão inteiro seria ignorado). A barra invertida vem primeiro na
  // classe para nunca sobrar sem escape (CodeQL, PR #1068).
  return MOLDES[tipo].replace(/[\\./]/g, "\\$&").replace(/0/g, "\\d");
}

/** O `pattern` do CPF ou do CNPJ completos. */
export const PADRAO_DO_CPF_OU_CNPJ = `${padraoDoMolde("cpf")}|${padraoDoMolde("cnpj")}`;

/** O exemplo do formato, para o placeholder e a dica do balão. */
export const EXEMPLO_DO_MOLDE: Record<TipoDeMolde, string> = {
  cpf: "000.000.000-00",
  cnpj: "00.000.000/0000-00",
  cep: "00000-000",
  pis: "000.00000.00-0",
  cbo: "0000-00",
};

export const NOME_DO_MOLDE: Record<TipoDeMolde, string> = {
  cpf: "o CPF",
  cnpj: "o CNPJ",
  cep: "o CEP",
  pis: "o PIS/NIS",
  cbo: "o CBO",
};
