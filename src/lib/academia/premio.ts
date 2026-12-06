// O prêmio do mês da Academia, a regra pura (06/12/2026, MEL-1143, escolha B
// do Kauan): cada prêmio (o do pódio e o da maior evolução) tem o texto e um
// interruptor. Desligado, o texto fica guardado e não aparece em lugar nenhum
// (Ranking, Início, topo, Hall e a faixa da administração).

/** A linha gravada em `academia_premios`, com o que a regra usa. */
export type PremioGravado = { texto: string; textoEvolucao: string | null; podioLigado: boolean; evolucaoLigada: boolean };

/** O que aparece para quem olha: só o prêmio ligado e com texto; o resto vira nulo. */
export function premiosQueAparecem(p: PremioGravado | null | undefined): { podio: string | null; evolucao: string | null } {
  return {
    podio: p?.podioLigado && p.texto ? p.texto : null,
    evolucao: p?.evolucaoLigada && p.textoEvolucao ? p.textoEvolucao : null,
  };
}

/** O pedido da tela, já sem espaços nas pontas. */
export type PedidoDoPremio = { texto: string; textoEvolucao: string; podioLigado: boolean; evolucaoLigada: boolean };

/** Prêmio ligado precisa de texto; desligar é o jeito de ficar sem ele. */
export function erroDoPremio(p: PedidoDoPremio): string | null {
  if (p.podioLigado && !p.texto) return "Escreva o prêmio do pódio ou desligue-o.";
  if (p.evolucaoLigada && !p.textoEvolucao) return "Escreva o prêmio da maior evolução ou desligue-o.";
  return null;
}

/** Sem texto nenhum guardado, a linha do mês sai: não há o que religar. */
export const premioSemNada = (p: PedidoDoPremio) => !p.texto && !p.textoEvolucao;
