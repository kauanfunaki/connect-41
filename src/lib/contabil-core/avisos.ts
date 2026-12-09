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
