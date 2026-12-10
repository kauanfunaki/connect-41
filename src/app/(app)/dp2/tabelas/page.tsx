import { redirect } from "next/navigation";

/**
 * Tabelas oficiais do DP (11/11/2026): as da lei, que vêm no código, e as que
 * o escritório grava quando a lei muda antes do código.
 *
 * Desde 09/12/2026 (MEL-1280, escolhas X2 e CA1 da página de opções do DP) as
 * tabelas moram numa tela só, a aba Tabelas dos Cálculos: eram duas
 * implementações do mesmo dado. O item "Tabelas oficiais" saiu do menu, e este
 * endereço leva para a aba (que confere o acesso dela).
 */
export default function TabelasOficiaisDoDp2() {
  redirect("/dp2/calculos?aba=tabelas");
}
