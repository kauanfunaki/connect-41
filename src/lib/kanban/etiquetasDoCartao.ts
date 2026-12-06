// As etiquetas que cabem no cartão compacto do quadro (04/12/2026, MEL-1048).
//
// O cartão tem uma linha só para prazo, prioridade, subatividades, etiquetas,
// idade e fotos. No desenho da alternativa A, etiquetas a mais ficavam cortadas
// no meio da palavra ou quebravam o cartão em três linhas. O teto: no máximo
// duas etiquetas inteiras, dentro do espaço que sobra na linha; as outras viram
// "+N", com os nomes na dica. Etiqueta nunca é cortada: se a primeira não cabe
// inteira, só o "+N" aparece; e se nem o "+N" cabe, ele também sai (o nome das
// etiquetas segue no detalhe da tarefa).
//
// 05/12/2026 (BUG-1122): o "+N" aparecia cortado entre a prioridade e a data.
// A conta não descontava a bandeira da prioridade, o "⚠" do prazo vencido nem
// o respiro entre as peças, e a linha passava do espaço real; o que passava era
// cortado pela borda do grupo, e o último da fila é o "+N".

/** Quantas etiquetas inteiras o cartão mostra, no máximo. */
export const MAXIMO_DE_ETIQUETAS_NO_CARTAO = 2;

/**
 * O espaço da linha, em letras de etiqueta, numa coluna de 240px com idade e
 * duas fotos à direita. Cada peça que divide a linha desconta o dela, já com o
 * respiro (gap) que a separa da próxima.
 */
const LETRAS_DA_LINHA = 22;
const LETRAS_DO_PRAZO = 6; // "19/10" e o respiro
const LETRAS_DO_AVISO_DE_ATRASO = 2; // "⚠ " antes do prazo vencido
const LETRAS_DA_PRIORIDADE = 11; // a bandeira, "Urgente" e o respiro
const LETRAS_DAS_SUBATIVIDADES = 5; // "1/3" e o respiro
/** A borda, o respiro de dentro e o de fora de cada etiqueta, em letras. */
const LETRAS_DA_MOLDURA = 4;
/** O "+N" das que ficaram de fora, com a moldura. */
export const LETRAS_DO_MAIS = 5;

export type OutrasPecasDaLinha = { prazo: boolean; prazoAtrasado?: boolean; prioridade: boolean; subatividades: boolean };

/** Quantas letras de etiqueta sobram na linha do cartão. */
export function letrasParaEtiquetas(outras: OutrasPecasDaLinha): number {
  const usadas =
    (outras.prazo ? LETRAS_DO_PRAZO + (outras.prazoAtrasado ? LETRAS_DO_AVISO_DE_ATRASO : 0) : 0) +
    (outras.prioridade ? LETRAS_DA_PRIORIDADE : 0) +
    (outras.subatividades ? LETRAS_DAS_SUBATIVIDADES : 0);
  return Math.max(0, LETRAS_DA_LINHA - usadas);
}

/**
 * As etiquetas inteiras que cabem em `letras`, as que ficam no "+N", na ordem
 * em que vieram, e se o "+N" cabe na linha (`mostraMais`).
 */
export function etiquetasDoCartao<T extends { name: string }>(
  etiquetas: readonly T[],
  letras: number,
): { visiveis: T[]; escondidas: T[]; mostraMais: boolean } {
  const visiveis: T[] = [];
  let usadas = 0;
  for (const e of etiquetas) {
    if (visiveis.length >= MAXIMO_DE_ETIQUETAS_NO_CARTAO) break;
    const custo = e.name.trim().length + LETRAS_DA_MOLDURA;
    if (usadas + custo > letras) break;
    visiveis.push(e);
    usadas += custo;
  }
  // O "+N" também ocupa a linha: sem lugar para ele, a última inteira sai.
  if (visiveis.length < etiquetas.length && visiveis.length > 0 && usadas + LETRAS_DO_MAIS > letras) {
    usadas -= visiveis.pop()!.name.trim().length + LETRAS_DA_MOLDURA;
  }
  const escondidas = etiquetas.slice(visiveis.length);
  return { visiveis, escondidas, mostraMais: escondidas.length > 0 && usadas + LETRAS_DO_MAIS <= letras };
}
