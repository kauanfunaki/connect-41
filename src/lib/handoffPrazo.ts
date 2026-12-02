// O prazo de verdade da transferência (02/12/2026, melhoria-959, decisão 39 do
// Kauan). Quatro modelos pediam uma data-limite em texto ("Prazo", "Prazo para
// atualizar", "Previsão de conclusão", "Último dia da prestação") e nenhuma
// disparava alerta. Agora a data vai para `handoffs.prazo` (DATE): aparece no
// detalhe e na lista, com o selo de atenção quando está perto de vencer e o de
// perigo quando venceu, e conta como prazo na Gestão e no Meu dia.
//
// Puro, sem banco: a régua é a da Gestão (`LIMITES_PADRAO.diasAvisoPrazo`,
// em src/lib/gestao/regras.ts), contada pelo dia do calendário de São Paulo —
// o prazo só com data vence no fim do dia dele.

import { LIMITES_PADRAO } from "@/lib/gestao/regras";
import { dataBR, hojeIso, lerIso } from "@/lib/datas/calendario";
import type { TomDoSelo } from "@/components/ui/Selo";

const DIA = 24 * 60 * 60 * 1000;

/** "AAAA-MM-DD" do prazo gravado: a coluna DATE chega à meia-noite UTC. */
export function isoDoPrazo(prazo: Date): string {
  return prazo.toISOString().slice(0, 10);
}

/** O prazo em DD/MM/AAAA, para a tela. */
export function prazoBR(prazo: Date): string {
  return dataBR(isoDoPrazo(prazo));
}

/**
 * O erro do prazo escolhido, ou null quando está certo. Em branco é certo (o
 * prazo é opcional). Data que não existe é erro, e data antes de hoje também:
 * ninguém abre uma transferência já vencida. `hoje` é "AAAA-MM-DD".
 */
export function erroDoPrazo(valor: string | null | undefined, hoje: string): string | null {
  const texto = (valor ?? "").trim();
  if (!texto) return null;
  if (!lerIso(texto)) return "Data inválida. Use DD/MM/AAAA.";
  if (texto < hoje) return "Esta data já passou. Escolha hoje ou uma data adiante.";
  return null;
}

/**
 * O prazo para gravar: a data à meia-noite UTC (o que a coluna DATE guarda),
 * null em branco, ou o erro. `aceitaPrazo` é falso quando o modelo não tem
 * prazo — a data que chegar mesmo assim (envio montado à mão) é ignorada.
 */
export function prazoParaGravar(
  valor: string | null | undefined,
  hoje: string,
  aceitaPrazo = true
): { ok: true; prazo: Date | null } | { ok: false; erro: string } {
  const texto = (valor ?? "").trim();
  if (!aceitaPrazo || !texto) return { ok: true, prazo: null };
  const erro = erroDoPrazo(texto, hoje);
  if (erro) return { ok: false, erro };
  return { ok: true, prazo: new Date(`${texto}T00:00:00.000Z`) };
}

export type SituacaoDoPrazo = { situacao: "VENCIDO" | "VENCENDO" | "NO_PRAZO"; dias: number };

/**
 * Onde o prazo está hoje: vencido (o dia passou), vencendo (faltam até
 * `diasAviso` dias, hoje incluído) ou no prazo. `dias` é quantos dias passaram
 * do prazo (vencido) ou faltam para ele.
 */
export function situacaoDoPrazo(prazo: Date, agora: Date, diasAviso: number = LIMITES_PADRAO.diasAvisoPrazo): SituacaoDoPrazo {
  const dias = Math.round((Date.parse(`${isoDoPrazo(prazo)}T00:00:00Z`) - Date.parse(`${hojeIso(agora)}T00:00:00Z`)) / DIA);
  if (dias < 0) return { situacao: "VENCIDO", dias: -dias };
  if (dias <= diasAviso) return { situacao: "VENCENDO", dias };
  return { situacao: "NO_PRAZO", dias };
}

/**
 * O selo do prazo — só quando pede atenção: "Vence hoje", "Vence amanhã",
 * "Vence em 3 dias" (atenção) e "Venceu ontem", "Venceu há 4 dias" (perigo).
 * Transferência finalizada não avisa: o prazo dela não pede mais nada.
 */
export function seloDoPrazo(
  prazo: Date | null | undefined,
  agora: Date,
  finalizada = false
): { rotulo: string; tom: TomDoSelo; situacao: "VENCIDO" | "VENCENDO" } | null {
  if (!prazo || finalizada) return null;
  const s = situacaoDoPrazo(prazo, agora);
  if (s.situacao === "VENCIDO") return { rotulo: s.dias === 1 ? "Venceu ontem" : `Venceu há ${s.dias} dias`, tom: "perigo", situacao: "VENCIDO" };
  if (s.situacao === "VENCENDO") {
    const rotulo = s.dias === 0 ? "Vence hoje" : s.dias === 1 ? "Vence amanhã" : `Vence em ${s.dias} dias`;
    return { rotulo, tom: "atencao", situacao: "VENCENDO" };
  }
  return null;
}
