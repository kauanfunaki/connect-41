// Quem mexe na folha pelas telas do DP — regra pura, sem banco (08/12/2026,
// BUG-1273, decisão do Kauan no item 15 da varredura do DP único).
//
// A etapa 2 do DP único copiou o "Também em…" do antigo Quadro de pessoal para
// DP › Colaboradores: o Recrutamento, que via a lista, passou a poder lançar
// atestado e falta (que descontam na folha), registrar advertência, ativar e
// inativar em massa. A decisão: as ações que mexem na folha — o que grava
// lançamento na competência ou no eSocial, ou muda quem entra no cálculo —
// são do setor dono da tela (o DP) e de quem tem acesso total (Administrador,
// Super Admin; a Diretoria só lê). Quem entra só pelo "Também em…" continua
// vendo: o botão fica desabilitado com o motivo (`TEXTO_DA_FOLHA_SO_DO_DONO`),
// e a ação recusa com o mesmo texto.
//
// O "só pelo Também em…" é o mesmo do salário restrito (`entraSoPeloTambemEm`,
// em salarioRestrito.ts): não é do setor dono (o primeiro dos setores da tela,
// que é o DP ou o setor para onde a tela foi transferida) e não vê todos os
// setores. A admissão digital pela ficha da pessoa (gerar e concluir o link)
// fica de fora: é o trabalho do Recrutamento, e não lança na competência.

import type { AuthContext } from "@/lib/auth/context";
import { entraSoPeloTambemEm } from "./salarioRestrito";

/** A frase do botão desabilitado e da recusa da ação. */
export const TEXTO_DA_FOLHA_SO_DO_DONO =
  "Lançar, registrar ocorrência, ativar ou inativar e o que mais mexe na folha ou no eSocial é do setor dono desta tela (o DP): o seu setor a usa pelo “Também em…”, para consultar.";

/** Se quem abre a tela com estes setores (o dono primeiro) pode mexer na folha por ela. */
export function mexeNaFolha(ctx: Pick<AuthContext, "role" | "sectors">, setoresDaTela: readonly string[]): boolean {
  return !entraSoPeloTambemEm(ctx, setoresDaTela);
}
