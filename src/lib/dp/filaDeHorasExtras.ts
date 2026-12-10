// A fila de Horas extras em abas (09/12/2026, MEL-1280, escolhas H1 e H2 da
// página de opções do DP). As aprovadas que ficaram fora da folha eram um aviso
// com teto de 10 linhas no alto da tela; viraram uma aba, ao lado das
// pendentes, das que já estão na folha e das reprovadas.
//
// Sem banco.

import type { PercentuaisDaConvencao } from "./horasExtras";

export type AbaDaFila = "pendentes" | "fora" | "folha" | "reprovadas";

type Situacao = "LANCADO" | "PENDENTE_APROVACAO" | "APROVADO" | "REPROVADO" | "ENVIADO_FOLHA";

export const ABAS_DA_FILA: readonly { chave: AbaDaFila; rotulo: string; situacoes: readonly Situacao[]; dica: string }[] = [
  { chave: "pendentes", rotulo: "Pendentes", situacoes: ["LANCADO", "PENDENTE_APROVACAO"], dica: "Lançadas, esperando a aprovação." },
  {
    chave: "fora",
    rotulo: "Aprovadas fora da folha",
    situacoes: ["APROVADO"],
    dica: "Aprovadas que ainda não entraram na competência: sem convenção, sem competência aberta ou sem contrato. Entram sozinhas quando o motivo some.",
  },
  { chave: "folha", rotulo: "Na folha", situacoes: ["ENVIADO_FOLHA"], dica: "Lançadas na competência do mês, pela rubrica de hora extra." },
  { chave: "reprovadas", rotulo: "Reprovadas", situacoes: ["REPROVADO"], dica: "Reprovadas: não vão para a folha." },
];

/** A aba pedida na URL; o padrão são as pendentes. */
export function abaDaFila(valor: string | null | undefined): AbaDaFila {
  return ABAS_DA_FILA.some((a) => a.chave === valor) ? (valor as AbaDaFila) : "pendentes";
}

/** A aba em que a situação mora. */
export function abaDaSituacao(situacao: Situacao): AbaDaFila {
  return ABAS_DA_FILA.find((a) => a.situacoes.includes(situacao))?.chave ?? "pendentes";
}

const pct = (n: number) => `${String(n).replace(".", ",")}%`;

/** O texto do percentual quando a empresa ainda não é conhecida (o colaborador não foi escolhido). */
export const PERCENTUAL_PADRAO = "Percentual da convenção: 50% em dia útil, 100% em domingo e feriado.";

/** A empresa sem convenção no DP: a hora extra aprovada espera por ela. */
export const SEM_CONVENCAO =
  "A empresa não tem convenção coletiva no DP, e o percentual vem do sindicato: a hora extra aprovada só entra na folha depois que a convenção for escolhida em DP › Configuração da empresa.";

/**
 * "Percentual da convenção Comércio 2026: 50% em dia útil, 100% em domingo e
 * feriado." — o que a folha vai pagar, pela mesma regra de
 * `partesDaHoraExtra` (sábado, feriado e o excedente só quando a convenção diz).
 */
export function textoDoPercentual(c: PercentuaisDaConvencao, nome?: string | null): string {
  const partes = [`${pct(c.he50)} em dia útil`];
  if (c.heSabado !== null && c.heSabado !== c.he50) partes.push(`${pct(c.heSabado)} no sábado`);
  const feriado = c.heFeriado ?? c.he100;
  if (feriado === c.he100) partes.push(`${pct(c.he100)} em domingo e feriado`);
  else partes.push(`${pct(c.he100)} em domingo`, `${pct(feriado)} em feriado`);
  let texto = `Percentual da convenção${nome ? ` ${nome}` : ""}: ${partes.join(", ")}`;
  if (c.heExcedente !== null && c.heExcedenteHoras !== null && c.heExcedenteHoras > 0 && c.heExcedente !== c.he50) {
    texto += `; ${pct(c.heExcedente)} acima de ${String(c.heExcedenteHoras).replace(".", ",")} h no dia útil`;
  }
  return `${texto}.`;
}
