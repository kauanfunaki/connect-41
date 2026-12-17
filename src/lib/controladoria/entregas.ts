// As entregas no prazo por setor (17/12/2026, FUN-1430). Arquivo puro.
//
// O mês é o do PRAZO, e não o da conclusão: assim a conta inclui o que venceu e
// ninguém entregou. Cada entrega cai numa de quatro situações.

export type TipoDeEntrega = "obrigacao" | "tarefa" | "processo" | "transferencia";
export const ROTULO_DA_ENTREGA: Record<TipoDeEntrega, string> = {
  obrigacao: "Obrigação",
  tarefa: "Tarefa do quadro",
  processo: "Processo",
  transferencia: "Transferência",
};

export type Entrega = {
  id: string;
  tipo: TipoDeEntrega;
  setor: string;
  /** "AAAA-MM-DD": na obrigação, o prazo legal; nas outras, o prazo dela. */
  prazo: string;
  /** O dia em que terminou; nulo = aberta. */
  concluida: string | null;
  titulo: string;
  href: string;
};

export type SituacaoDaEntrega = "no_prazo" | "com_atraso" | "vencida" | "a_vencer";

export function situacaoDaEntrega(e: Pick<Entrega, "prazo" | "concluida">, hoje: string): SituacaoDaEntrega {
  if (e.concluida) return e.concluida <= e.prazo ? "no_prazo" : "com_atraso";
  return e.prazo < hoje ? "vencida" : "a_vencer";
}

export type ContaDasEntregas = Record<SituacaoDaEntrega, number> & {
  total: number;
  /** No prazo, sobre o que já venceu ou terminou. Nulo sem base. */
  pct: number | null;
};

export function contarEntregas(lista: readonly Pick<Entrega, "prazo" | "concluida">[], hoje: string): ContaDasEntregas {
  const n: Record<SituacaoDaEntrega, number> = { no_prazo: 0, com_atraso: 0, vencida: 0, a_vencer: 0 };
  for (const e of lista) n[situacaoDaEntrega(e, hoje)]++;
  const base = n.no_prazo + n.com_atraso + n.vencida;
  return { ...n, total: lista.length, pct: base > 0 ? Math.round((n.no_prazo / base) * 100) : null };
}

export type LinhaDoSetor = { setor: string; obrigacoes: ContaDasEntregas; outras: ContaDasEntregas; todas: ContaDasEntregas };

/** Uma linha por setor com entrega no mês: pior primeiro, para o olho ir onde há problema. */
export function entregasPorSetor(lista: readonly Entrega[], hoje: string): LinhaDoSetor[] {
  const grupos = new Map<string, Entrega[]>();
  for (const e of lista) grupos.set(e.setor, [...(grupos.get(e.setor) ?? []), e]);
  return [...grupos.entries()]
    .map(([setor, l]) => ({
      setor,
      obrigacoes: contarEntregas(l.filter((e) => e.tipo === "obrigacao"), hoje),
      outras: contarEntregas(l.filter((e) => e.tipo !== "obrigacao"), hoje),
      todas: contarEntregas(l, hoje),
    }))
    .sort((a, b) => (a.todas.pct ?? 101) - (b.todas.pct ?? 101) || b.todas.total - a.todas.total);
}
