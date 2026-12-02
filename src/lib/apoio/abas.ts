import { pelaOrdem, type OrdemDoMenu } from "@/lib/menuDoSetor";

// O Apoio numa tela só (02/12/2026, melhoria-949, escolha P2-C: A): Senhas,
// Fluxos e Manuais viram abas de /apoio, uma rota por aba. As chaves são as
// mesmas do grupo "apoio" do organizador do menu (`ordemDoMenu.dentro.apoio` e
// `ocultasDentro.apoio`), então a ordem e o olho que o setor escolheu para as
// telas do grupo passam a valer para as abas. Puro: o servidor diz quais
// módulos estão ligados e qual ordem o setor gravou.
//
// Os endereços antigos (/senhas, /fluxos, /manuais) redirecionam para a aba —
// e continuam sendo a rota do módulo no catálogo, que guarda os links das
// etapas dos fluxos e a busca do topo.

export type ChaveDaAba = "senhas" | "fluxos" | "manuais";

export type AbaDoApoio = { chave: ChaveDaAba; modulo: string; rotulo: string; caminho: string };

/** Na ordem padrão (a do critério de aceite): Senhas, Fluxos, Manuais. */
export const ABAS_DO_APOIO: readonly AbaDoApoio[] = [
  { chave: "senhas", modulo: "bpo_senhas", rotulo: "Senhas", caminho: "/apoio/senhas" },
  { chave: "fluxos", modulo: "bpo_fluxos", rotulo: "Fluxos", caminho: "/apoio/fluxos" },
  { chave: "manuais", modulo: "bpo_manual", rotulo: "Manuais", caminho: "/apoio/manuais" },
];

/**
 * As abas que a pessoa vê, na ordem do setor: só as de módulo ligado, sem as
 * escondidas pelo olho do organizador. A aba aberta fica mesmo escondida — o
 * olho tira do menu, não fecha o endereço (a regra das telas do setor).
 */
export function abasDoApoio(ligado: (modulo: string) => boolean, ordem?: OrdemDoMenu | null, aberta?: ChaveDaAba): AbaDoApoio[] {
  const ocultas = ordem?.ocultasDentro?.apoio ?? [];
  const ligadas = ABAS_DO_APOIO.filter((a) => ligado(a.modulo));
  return pelaOrdem(ligadas, (a) => a.chave, ordem?.dentro?.apoio ?? []).filter((a) => a.chave === aberta || !ocultas.includes(a.chave));
}

/** O endereço da aba, com o setor escolhido em "Todos os setores" quando há escolha. */
export function enderecoDaAba(aba: Pick<AbaDoApoio, "caminho">, setor?: string | null): string {
  return setor ? `${aba.caminho}?setor=${encodeURIComponent(setor)}` : aba.caminho;
}

/** O endereço novo de um antigo (/senhas?setor=dp → /apoio/senhas?setor=dp), com a mesma busca. */
export function enderecoComABusca(caminho: string, busca: Record<string, string | string[] | undefined>): string {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(busca)) {
    if (Array.isArray(v)) v.forEach((x) => q.append(k, x));
    else if (v !== undefined) q.set(k, v);
  }
  const s = q.toString();
  return s ? `${caminho}?${s}` : caminho;
}
