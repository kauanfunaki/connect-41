import { hojeIso, MESES } from "@/lib/datas/calendario";

export type GrupoDoMes<T> = {
  /** "AAAA-MM", no fuso do escritório. */
  chave: string;
  /** "Dezembro de 2026". */
  rotulo: string;
  itens: T[];
};

/**
 * Agrupa uma lista já em ordem (a mais nova primeiro) pelo mês de cada item,
 * no fuso de São Paulo — o instante das 23h do dia 30 em UTC-3 já é do mês
 * seguinte em UTC. A ordem dos itens e dos grupos é a da lista. Regra pura:
 * serve à linha do tempo do Histórico da ficha (Notion 07/12/2026, ponto 28).
 */
export function agruparPorMes<T>(itens: readonly T[], quando: (item: T) => Date): GrupoDoMes<T>[] {
  const grupos: GrupoDoMes<T>[] = [];
  for (const item of itens) {
    const chave = hojeIso(quando(item)).slice(0, 7);
    let grupo = grupos.find((g) => g.chave === chave);
    if (!grupo) {
      const mes = MESES[Number(chave.slice(5, 7)) - 1] ?? "";
      grupo = { chave, rotulo: `${mes.charAt(0).toUpperCase()}${mes.slice(1)} de ${chave.slice(0, 4)}`, itens: [] };
      grupos.push(grupo);
    }
    grupo.itens.push(item);
  }
  return grupos;
}
