import { Selo, type TomDoSelo } from "@/components/ui/Selo";
import { ROTULO_DA_RARIDADE, type Raridade } from "@/lib/academia/conquistas";

/**
 * A raridade das conquistas (Ajustes Gerais 7C, FUN-972): Comum em neutro (as
 * 12 de antes, desde a resposta do Kauan de 02/12/2026), Rara em verde, Épica
 * na cor da área (marca) e Lendária no âmbar das medalhas. A Rara saiu do
 * neutro para não se confundir com a Comum.
 */
const TOM: Record<Raridade, TomDoSelo> = { comum: "neutro", rara: "sucesso", epica: "marca", lendaria: "atencao" };

export function SeloDaRaridade({ raridade }: { raridade: Raridade }) {
  return <Selo tom={TOM[raridade]}>{ROTULO_DA_RARIDADE[raridade]}</Selo>;
}
