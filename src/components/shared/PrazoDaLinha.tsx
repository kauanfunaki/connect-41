import { Selo } from "@/components/ui/Selo";

/**
 * O prazo numa linha de tabela (decisão D4 do Kauan, 06/12/2026, MEL-1083):
 * selo só no que pede ação. Vencido em vermelho; perto de vencer em âmbar, com
 * os dias; o resto em texto apagado. Antes, em Férias, só o vencido tinha selo
 * e o "A vencer" das outras linhas parecia um selo faltando. Regra em
 * `docs/DESIGN-SYSTEM-TABELAS.md`.
 */
export type SituacaoDoPrazo = { tipo: "vencido" } | { tipo: "perto"; dias: number } | { tipo: "longe" };

const DIA = 24 * 60 * 60 * 1000;

/** `null` quando não há data de fim. `perto`: vence em até `diasDeAtencao` dias (o dia de hoje conta como 0). */
export function situacaoDoPrazo(fim: Date | null | undefined, agora: Date, diasDeAtencao: number): SituacaoDoPrazo | null {
  if (!fim) return null;
  if (fim.getTime() < agora.getTime()) return { tipo: "vencido" };
  const dias = Math.max(0, Math.ceil((fim.getTime() - agora.getTime()) / DIA));
  return dias <= diasDeAtencao ? { tipo: "perto", dias } : { tipo: "longe" };
}

/** "Vence hoje", "Vence em 1 dia", "Vence em 41 dias". */
export function textoDoPerto(dias: number): string {
  if (dias === 0) return "Vence hoje";
  return `Vence em ${dias} ${dias === 1 ? "dia" : "dias"}`;
}

type Rotulos = { vencido: string; longe: string; semData?: string };

/** O texto do prazo para o funil da coluna: o "perto" agrupado, sem os dias. */
export function textoDoPrazoParaFiltro(s: SituacaoDoPrazo | null, rotulos: Rotulos, diasDeAtencao: number): string {
  if (!s) return rotulos.semData ?? rotulos.longe;
  if (s.tipo === "vencido") return rotulos.vencido;
  if (s.tipo === "perto") return `Vence em até ${diasDeAtencao} dias`;
  return rotulos.longe;
}

export function PrazoDaLinha({
  situacao,
  rotulos,
}: {
  situacao: SituacaoDoPrazo | null;
  /** O nome de cada ponta na tela ("Vencida"/"A vencer" nas férias). */
  rotulos: Rotulos;
}) {
  if (!situacao) return <span className="text-fg-muted">{rotulos.semData ?? rotulos.longe}</span>;
  if (situacao.tipo === "vencido") return <Selo tom="perigo">{rotulos.vencido}</Selo>;
  if (situacao.tipo === "perto") return <Selo tom="atencao">{textoDoPerto(situacao.dias)}</Selo>;
  return <span className="text-fg-muted">{rotulos.longe}</span>;
}
