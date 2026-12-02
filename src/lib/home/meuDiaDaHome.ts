// O "Meu dia" do Início (02/12/2026, MEL-946, decisões 62 e 63): a mesma fonte
// da tela Meu dia (os itens da Gestão em que a pessoa responde), só os dela,
// e as fichas do cabeçalho contadas sobre ela. Aqui só regra, sem banco — a
// leitura está em `meuDiaDaHomeServidor.ts`.

import { addDaysToKey, saoPauloParts } from "@/lib/agenda";
import { diaDoPrazo, ehDiaDoCalendario, type Estado, type ItemLeve, type Origem } from "@/lib/gestao/regras";

// O dia do prazo mora na Gestão desde 02/12/2026 (BUG-985): `classificar` usa
// a mesma régua. Reexportado para quem já o importava daqui.
export { diaDoPrazo };

export type FaixaDoPrazo = "atrasada" | "hoje" | "amanha" | "adiante";

/**
 * A faixa do prazo pelo dia de São Paulo (02/12/2026). A mesma régua de
 * `classificar` desde o BUG-985. O instante que já passou hoje é atrasado.
 */
export function faixaDoPrazo(prazo: Date | null, agora: Date): FaixaDoPrazo | null {
  if (!prazo) return null;
  const hoje = saoPauloParts(agora).dateKey;
  const dia = diaDoPrazo(prazo);
  if (dia < hoje || (!ehDiaDoCalendario(prazo) && prazo < agora)) return "atrasada";
  if (dia === hoje) return "hoje";
  if (dia === addDaysToKey(hoje, 1)) return "amanha";
  return "adiante";
}

/** As fichas de prazo do cabeçalho: atrasadas e de hoje, entre os em aberto da pessoa. */
export function contarPrazos(itens: readonly Pick<ItemLeve, "prazo">[], agora: Date): { atrasadas: number; hoje: number } {
  let atrasadas = 0;
  let hoje = 0;
  for (const i of itens) {
    const f = faixaDoPrazo(i.prazo, agora);
    if (f === "atrasada") atrasadas++;
    else if (f === "hoje") hoje++;
  }
  return { atrasadas, hoje };
}

const ETAPA_DO_ESTADO: Record<Exclude<Estado, "CONCLUIDO">, string> = {
  NAO_INICIADO: "Não iniciado",
  ANDAMENTO: "Em andamento",
  ESPERANDO_ORGAO: "Esperando órgão",
  ESPERANDO_CLIENTE: "Esperando cliente",
  PAUSADO: "Pausado",
};

// A transferência fala a língua dela (Nova, Resolvendo, Devolvida).
const ETAPA_DA_TRANSFERENCIA: Partial<Record<Estado, string>> = { NAO_INICIADO: "Nova", ANDAMENTO: "Resolvendo", PAUSADO: "Devolvida" };

/**
 * A "Etapa" da linha que não é card (02/12/2026): processo, pendência,
 * solicitação e transferência não têm coluna de quadro; vale o estado que a
 * Gestão já leu. O card mostra a coluna dele.
 */
export function etapaPeloEstado(origem: Origem, estado: Estado): string {
  if (estado === "CONCLUIDO") return "Concluído";
  return (origem === "TRANSFERENCIA" ? ETAPA_DA_TRANSFERENCIA[estado] : undefined) ?? ETAPA_DO_ESTADO[estado];
}
