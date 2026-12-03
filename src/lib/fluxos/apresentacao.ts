import { nomeCurtoDaEtapa, numerosDasEtapas, type Etapa } from "./etapas";

/**
 * Os passos do fluxo no Modo Apresentação (03/12/2026, funcionalidade-1016,
 * alternativa A): o 1º é a visão geral (o desenho inteiro); depois, cada etapa
 * e decisão na ordem da lista — a do Anterior/Próxima do `PainelDaEtapa`.
 * Início e Fim não viram passo: não têm campos além do desenho.
 */
export function passosDoFluxo(etapas: readonly Etapa[]): { numeros: Map<string, number>; etapas: Etapa[]; rotulos: string[] } {
  const numeros = numerosDasEtapas(etapas);
  const doPasso = etapas.filter((e) => numeros.has(e.id));
  return { numeros, etapas: doPasso, rotulos: ["Visão geral", ...doPasso.map((e) => `${nomeCurtoDaEtapa(e, numeros)} de ${numeros.size}`)] };
}
