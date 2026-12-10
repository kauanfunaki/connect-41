import { MetricCard } from "@/components/ui/MetricCard";
import { BotaoDaDica } from "@/components/ui/BotaoDaDica";
import { indiceDoDestaque, type ItemDeTotal } from "@/components/ui/FaixaDeTotais";

export type ItemComDica = ItemDeTotal & {
  /** A definição do termo, no "?" do canto do cartão (X7: a explicação na dica, sem texto embaixo). */
  dica?: string;
  tomDoCartao?: "critico" | "atencao" | "ok" | "neutro" | "marca";
};

/** Classes por extenso, para o Tailwind enxergar (as mesmas da `FaixaDeTotais`). */
const COLUNAS: Record<number, string> = {
  2: "xl:grid-cols-2",
  3: "md:grid-cols-3",
  4: "xl:grid-cols-4",
  5: "md:grid-cols-3 xl:grid-cols-5",
  6: "md:grid-cols-3 xl:grid-cols-6",
};

/**
 * A faixa de totais com o "?" de cada termo (09/12/2026, MEL-1280, X7 e
 * D-IND-2): Headcount, Turnover, Encargos, Provisões… A `FaixaDeTotais` não tem
 * onde pôr a dica; esta é a mesma grade e o mesmo cartão (`MetricCard`), com o
 * `BotaoDaDica` no canto, como os números da DRE do cliente (`NumerosDaDre`).
 */
export function FaixaComDicas({ itens, className = "mb-5", destaque = true }: { itens: ItemComDica[]; className?: string; destaque?: boolean }) {
  const principal = destaque ? indiceDoDestaque(itens) : null;
  return (
    <div className={`grid grid-cols-2 ${COLUNAS[itens.length] ?? "xl:grid-cols-4"} gap-3 sm:gap-4 ${className}`.trim()}>
      {itens.map((i, n) => (
        <MetricCard
          key={i.rotulo}
          label={i.rotulo}
          value={i.valor}
          href={i.href}
          icon={i.icone}
          detalhe={i.detalhe}
          tom={i.tomDoCartao}
          iconeDoTom={false}
          destaque={n === principal}
          rotuloInteiro
          delay={n * 40}
          canto={i.dica ? <BotaoDaDica rotulo={i.rotulo} dica={i.dica} sobreAzul={n === principal} /> : undefined}
        />
      ))}
    </div>
  );
}
