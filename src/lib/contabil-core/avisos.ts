// Os avisos do Contábil Core que pedem confirmação em vez de recusar (09/12/2026, decisão do Angelo:
// "avisar, mas deixar"). A ação devolve `{ aviso }` na primeira tentativa; a tela mostra a frase e só
// grava quando a pessoa envia de novo com `confirmarAviso`. O que é recusa de verdade continua `error`.

/** O retorno de uma ação que pode pedir confirmação. */
export type ComAviso = { aviso: string };

/** O campo do formulário que confirma o aviso já mostrado. */
export const CONFIRMAR_AVISO = "confirmarAviso";

/** Se o pedido já confirmou o aviso (o formulário manda "on"; o NEO, `true`). */
export function avisoConfirmado(dados: Record<string, unknown>): boolean {
  const v = dados[CONFIRMAR_AVISO];
  return v === true || v === "on" || v === "1";
}

/** Abaixo disto o texto da regra casa com históricos demais (a regra casa por trecho). */
export const MINIMO_DO_TEXTO_DA_REGRA = 4;

/**
 * Regra curta demais (09/12/2026): a regra casa por TRECHO do histórico, então "TA" pega CARTAO,
 * TARIFA e "ferramenTAria" — foi o caso da regra "TAR" da BLD LOGÍSTICA, que classificou como tarifa
 * um pagamento a um fornecedor. Conta letras e dígitos, sem espaço nem pontuação.
 */
export function avisoDeRegraCurta(historico: string): string | null {
  const texto = historico.trim();
  const sinais = [...texto.normalize("NFKD")].filter((c) => /[\p{L}\p{N}]/u.test(c)).length;
  if (!texto || sinais >= MINIMO_DO_TEXTO_DA_REGRA) return null;
  return (
    `O texto da regra "${texto}" é curto: a regra vale para qualquer histórico que tenha "${texto}" no meio ` +
    `(por exemplo CARTAO, TARIFA ou FERRAMENTARIA), e pode classificar lançamentos que não são deste tipo. ` +
    `Use um trecho maior, com pelo menos ${MINIMO_DO_TEXTO_DA_REGRA} letras, ou confirme se é isso mesmo.`
  );
}

/** Dígito verificador do módulo 11 com os pesos dados: o do CPF e o do CNPJ. */
function digitoVerificador(base: string, pesos: readonly number[], cpf: boolean): number {
  const soma = [...base].reduce((s, c, i) => s + Number(c) * pesos[i], 0);
  if (cpf) {
    const r = (soma * 10) % 11;
    return r === 10 ? 0 : r;
  }
  const r = soma % 11;
  return r < 2 ? 0 : 11 - r;
}

const PESOS_CNPJ_1 = [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
const PESOS_CNPJ_2 = [6, ...PESOS_CNPJ_1];
const PESOS_CPF_1 = [10, 9, 8, 7, 6, 5, 4, 3, 2];
const PESOS_CPF_2 = [11, ...PESOS_CPF_1];

/** CPF (11 dígitos) ou CNPJ (14) com os verificadores certos. Outro tamanho não é conferido aqui. */
export function documentoConfere(digitos: string): boolean {
  if (digitos.length === 11) {
    if (/^(\d)\1{10}$/.test(digitos)) return false;
    return digitoVerificador(digitos.slice(0, 9), PESOS_CPF_1, true) === Number(digitos[9]) && digitoVerificador(digitos.slice(0, 10), PESOS_CPF_2, true) === Number(digitos[10]);
  }
  if (digitos.length === 14) {
    if (/^(\d)\1{13}$/.test(digitos)) return false;
    return digitoVerificador(digitos.slice(0, 12), PESOS_CNPJ_1, false) === Number(digitos[12]) && digitoVerificador(digitos.slice(0, 13), PESOS_CNPJ_2, false) === Number(digitos[13]);
  }
  return true;
}

/**
 * CPF ou CNPJ da contraparte com dígito verificador errado (09/12/2026, decisão do Angelo: avisar). O NEO acha
 * a contraparte pelo documento que aparece no histórico do banco: um número digitado errado nunca casa. O
 * original aceitava qualquer número com 11 ou 14 dígitos.
 */
export function avisoDeDocumento(documento: string | null | undefined): string | null {
  const d = (documento ?? "").replace(/\D/g, "");
  if (!d || documentoConfere(d)) return null;
  const qual = d.length === 11 ? "CPF" : "CNPJ";
  return `O ${qual} ${documento} não confere: os dígitos verificadores (os dois últimos) estão errados. O NEO acha a contraparte pelo documento que aparece no extrato, e um número errado nunca casa. Confira o número.`;
}
