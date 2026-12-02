import { Selo, type TomDoSelo } from "@/components/ui/Selo";
import { ROTULO_DA_RARIDADE, type Raridade } from "@/lib/academia/conquistas";

/**
 * A raridade das conquistas novas (Ajustes Gerais 7C, FUN-972): Rara em
 * neutro, Épica na cor da área (marca) e Lendária no âmbar das medalhas.
 */
const TOM: Record<Raridade, TomDoSelo> = { rara: "neutro", epica: "marca", lendaria: "atencao" };

export function SeloDaRaridade({ raridade }: { raridade: Raridade }) {
  return <Selo tom={TOM[raridade]}>{ROTULO_DA_RARIDADE[raridade]}</Selo>;
}
