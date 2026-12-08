import { MODULE_ROUTES } from "@/lib/module-catalog";

/**
 * As telas que são item próprio no menu. Uma que mora debaixo de outra
 * (`/processos/painel` debaixo de `/processos`) acende só ela: o print do
 * Kauan de 04/11/2026 mostrava Processos e Painel acesos juntos.
 */
const ROTAS_DO_MENU = [...new Set(Object.values(MODULE_ROUTES).map((r) => r.split("?")[0]))];

/**
 * Telas que acendem o item de outra (lote 9, 28/10/2026). As Admissões do DP
 * atual, com as abas de Desligamentos e Férias, saíram em 07/12/2026
 * (MIG-1173, etapa 5 do DP único): não sobrou nenhuma.
 */
export const ACENDEM_JUNTO: Readonly<Record<string, readonly string[]>> = {};

/** O painel fiscal é uma página própria, não o item pai de todas as áreas. */
export function caminhoDoMenuAtivo(pathname: string, href: string): boolean {
  const base = href.split("?")[0];
  if (base === "/sped-fiscal/motor") return pathname === base;
  const dentro = (prefixo: string) => pathname === prefixo || pathname.startsWith(`${prefixo}/`);
  if (dentro(base) && ROTAS_DO_MENU.some((r) => r !== base && r.startsWith(`${base}/`) && dentro(r))) return false;
  return dentro(base) || (ACENDEM_JUNTO[base] ?? []).some(dentro);
}

/**
 * O item "Quadro de tarefas" (`/setor/{code}`; "Quadros" até 25/11/2026,
 * melhoria-842) acende na tela dele — a raiz, os espaços, as pastas e as
 * listas, que abrem em `/kanban` — e não em qualquer `/setor/{code}/…`
 * (Ajustes 15/10, G6): as telas do setor (`/grupo`, `/telas`, os módulos sem
 * rota própria) moram debaixo do mesmo endereço e acendiam o item junto.
 */
export function quadrosAtivo(pathname: string, code: string): boolean {
  const base = `/setor/${code}`;
  const dentro = (prefixo: string) => pathname === prefixo || pathname.startsWith(`${prefixo}/`);
  return pathname === base || dentro(`${base}/espacos`) || dentro(`${base}/pastas`) || dentro("/kanban");
}
