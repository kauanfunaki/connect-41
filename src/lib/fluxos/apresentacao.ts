import { nomeCurtoDaEtapa, numerosDasEtapas, type Etapa } from "./etapas";
import type { PassoDaApresentacao } from "@/lib/apresentacao";

/**
 * Os passos do fluxo no Modo Apresentação (03/12/2026, funcionalidade-1016,
 * alternativa A): o 1º é a visão geral (o desenho inteiro); depois, cada etapa
 * e decisão na ordem da lista — a do Anterior/Próxima do `PainelDaEtapa`.
 * Início e Fim não viram passo: não têm campos além do desenho.
 *
 * Cada passo leva a contagem ("Etapa 2 de 6") e o nome da etapa (04/12/2026,
 * MEL-1072): o topo e o rodapé do modo Expandir leem os mesmos passos e dizem
 * o mesmo. A visão geral não entra na contagem das etapas.
 */
export function passosDoFluxo(etapas: readonly Etapa[]): { numeros: Map<string, number>; etapas: Etapa[]; passos: PassoDaApresentacao[] } {
  const numeros = numerosDasEtapas(etapas);
  const doPasso = etapas.filter((e) => numeros.has(e.id));
  return {
    numeros,
    etapas: doPasso,
    passos: [{ rotulo: "Visão geral" }, ...doPasso.map((e) => ({ rotulo: `${nomeCurtoDaEtapa(e, numeros)} de ${numeros.size}`, nome: e.titulo?.trim() || "Sem nome" }))],
  };
}
