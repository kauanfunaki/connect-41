import { MetricCard } from "@/components/ui/MetricCard";
import { BotaoDaDica } from "@/components/ui/BotaoDaDica";
import { indiceDoDestaque, type ItemDeTotal } from "@/components/ui/FaixaDeTotais";
import { gradeDosTotais } from "@/components/ui/gradeDosTotais";

export type ItemComDica = ItemDeTotal & {
  /** A definição do termo, no "?" do canto do cartão (X7: a explicação na dica, sem texto embaixo). */
  dica?: string;
  tomDoCartao?: "critico" | "atencao" | "ok" | "neutro" | "marca";
};

/**
 * A faixa de totais com o "?" de cada termo (09/12/2026, MEL-1280, X7 e
 * D-IND-2): Headcount, Turnover, Encargos, Provisões… A `FaixaDeTotais` não tem
 * onde pôr a dica; esta é a mesma grade e o mesmo cartão (`MetricCard`), com o
 * `BotaoDaDica` no canto, como os números da DRE do cliente (`NumerosDaDre`).
 *
 * Desde 16/12/2026 (MEL-1380) a grade é a da `FaixaDeTotais`: o destaque vira
 * a faixa na largura toda e os outros cartões têm a largura do maior valor
 * (`gradeDosTotais`), sem cortar o valor com "…".
 */
export function FaixaComDicas({ itens, className = "mb-5", destaque = true }: { itens: ItemComDica[]; className?: string; destaque?: boolean }) {
  const principal = destaque ? indiceDoDestaque(itens) : null;
  const cartao = (i: ItemComDica, n: number) => (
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
      forma={n === principal ? "faixa" : "linha"}
      delay={n * 40}
      canto={i.dica ? <BotaoDaDica rotulo={i.rotulo} dica={i.dica} sobreAzul={n === principal} /> : undefined}
    />
  );
  const grade = gradeDosTotais(itens.filter((_, n) => n !== principal).map((i) => i.valor));
  return (
    <div className={`flex flex-col gap-2 sm:gap-4 ${className}`.trim()}>
      {principal !== null && cartao(itens[principal], principal)}
      <div className={grade.className} style={grade.style}>
        {itens.map((i, n) => (n === principal ? null : cartao(i, n)))}
      </div>
    </div>
  );
}
