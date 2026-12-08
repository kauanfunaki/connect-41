import { redirect } from "next/navigation";

/**
 * O histórico do Hub era uma tela à parte (17/11/2026): os chamados de lá como
 * casos para a triagem aprender, com a revisão da categoria. Desde 07/12/2026
 * (MIG-1189, Notion 07/12 ponto 9) os chamados do Hub são chamados do Connect,
 * trazidos por scripts/chamados/migrar-do-hub.ts, e moram na lista normal com
 * a marca "Hub". O endereço antigo leva para lá, já com o filtro da origem.
 * Esta pasta sai com a integração (docs/CHAMADOS-MIGRACAO-DO-HUB.md).
 */
export default function HistoricoDosChamadosPage() {
  redirect("/chamados?aba=historico&origem=hub");
}
