import { MetricCard, type TomDaMetrica } from "./MetricCard";
import { gradeDosTotais } from "./gradeDosTotais";

export type ItemDeTotal = {
  rotulo: string;
  valor: string;
  /**
   * A cor do valor, pelo nome da classe que as telas já passam (`text-danger`,
   * `text-warning-fg`, `text-success-fg`, `text-brand`, `text-fg-muted`). Vira o
   * `tom` do `MetricCard` — vale o nome da cor, então `text-warning` e
   * `text-warning-fg` dão no mesmo. Pinta o ícone junto.
   */
  tom?: string;
  icone?: React.ReactNode;
  /** Linha de apoio embaixo do valor. */
  detalhe?: string;
  /** Torna o cartão um atalho — em /pagar, "Vencido" abre o recorte de vencidas. */
  href?: string;
  /**
   * O recorte que a lista abaixo está mostrando (07/10/2026). Ganha a borda e o
   * fundo da marca e `aria-current`: antes só a frase "mostrando agora" no
   * detalhe dizia qual era, e o cartão parecia igual aos outros.
   */
  ativo?: boolean;
};

/** A classe de cor que a tela passou, lida como o tom do cartão. */
function tomDaClasse(tom?: string): TomDaMetrica | undefined {
  if (!tom) return undefined;
  if (tom.includes("danger")) return "critico";
  if (tom.includes("warning")) return "atencao";
  if (tom.includes("success")) return "ok";
  if (tom.includes("muted")) return "neutro";
  if (tom.includes("brand")) return "marca";
  return undefined;
}

/**
 * Os números do topo das telas — "Em aberto", "Vencidas", "Pago".
 *
 * Um cartão por número (escolha 6B do Kauan na página de decisões, 08/10/2026,
 * contra a faixa única recomendada): cada item é um `MetricCard`, o mesmo
 * cartão da Home e dos indicadores — não há mais dois desenhos de cartão de
 * número. A faixa só arruma a grade e traduz o `tom` de classe para o tom do
 * cartão (vermelho para vencido, âmbar para o que vence, verde para o pago).
 *
 * Histórico: eram quatro células coladas numa grade de 1px (30/09), viraram
 * cartões com o ícone à direita do rótulo, e em 08/10 passaram ao desenho do
 * `MetricCard` (ícone à esquerda), mais espaçados. Mora em `ui/` desde
 * 07/10/2026; o endereço antigo (`financeiro/FiltroDePeriodo`) segue
 * reexportando. A API das telas (as ~35 que usam) não mudou.
 *
 * O ícone automático do tom fica desligado aqui: a faixa mostra só o ícone que
 * a tela deu, para os cartões não ganharem e perderem ícone conforme a contagem.
 */
//
// A grade: até 16/12/2026 eram colunas fixas por quantidade de itens (dois por
// linha no celular, três no `md`, quatro a seis no `xl`), e o valor que não
// cabia cortava com "…" ("R$ 48.561,…" nos Indicadores do DP). Desde então
// (MEL-1380) a coluna tem a largura mínima do maior valor (`gradeDosTotais`):
// cabem quantos couberem, o valor nunca corta, e no celular cada cartão é uma
// linha. O destaque sai da grade e vira a faixa na largura toda.

/**
 * Qual cartão vira o número principal da tela — cheio de azul, com letra
 * branca (paleta B "Mais azul", escolha do Kauan em 13/10/2026). É o primeiro,
 * que nas telas é o total ("A pagar", "Em aberto"), e só um por faixa. Fica de
 * fora:
 * - faixa de filtro (algum item com `ativo` definido): ali o azul cheio se
 *   confundiria com o recorte escolhido, que já é marcado em azul;
 * - primeiro número com situação (vencido, vence logo, pago, sem situação): a
 *   cor da situação vem antes da ênfase;
 * - faixa de um número só, que não tem o que destacar.
 */
export function indiceDoDestaque(itens: ItemDeTotal[]): number | null {
  if (itens.length < 2) return null;
  if (itens.some((i) => i.ativo !== undefined)) return null;
  const tom = tomDaClasse(itens[0].tom);
  if (tom && tom !== "marca") return null;
  return 0;
}

/**
 * `className` troca o respiro de baixo (padrão `mb-5`): em coluna com `gap`, passe "".
 * `destaque={false}` tira o cartão azul da tela que não quiser (ver `indiceDoDestaque`).
 * `rotulosInteiros` faz os rótulos quebrarem linha em vez de cortar com "…",
 * cada um reservando duas linhas para os valores ficarem na mesma altura (ver
 * `rotuloInteiro` no `MetricCard`) — para rótulo comprido que não pode perder
 * o fim, como o mês em "Desligamentos em setembro". Desde 06/12/2026 (D2,
 * MEL-1083) a faixa liga isso sozinha quando algum rótulo passa de
 * `ROTULO_COMPRIDO` letras: o rótulo quebra em até duas linhas em todo cartão
 * de número, e a reserva mantém os valores da fileira na mesma altura.
 * `compacta` (melhoria-822, 25/11/2026) desenha os cartões menores (desde MEL-1380 a grade é a de `gradeDosTotais`, com o valor menor), antes quatro numa
 * linha já no `md`, para a faixa ser apoio de um gráfico logo abaixo.
 */
/** A partir daqui o rótulo pode quebrar num cartão de 4 por linha em 1366 px. */
export const ROTULO_COMPRIDO = 20;

export function FaixaDeTotais({
  itens,
  className = "mb-5",
  destaque = true,
  rotulosInteiros = false,
  compacta = false,
}: {
  itens: ItemDeTotal[];
  className?: string;
  destaque?: boolean;
  rotulosInteiros?: boolean;
  compacta?: boolean;
}) {
  const principal = destaque ? indiceDoDestaque(itens) : null;
  const reservarDuasLinhas = rotulosInteiros || itens.some((i) => i.rotulo.length > ROTULO_COMPRIDO);
  const cartao = (i: ItemDeTotal, n: number) => (
    <MetricCard
      key={i.rotulo}
      label={i.rotulo}
      value={i.valor}
      href={i.href}
      filtro={i.ativo !== undefined}
      icon={i.icone}
      detalhe={i.detalhe}
      tom={tomDaClasse(i.tom)}
      iconeDoTom={false}
      ativo={i.ativo}
      destaque={n === principal}
      rotuloInteiro={reservarDuasLinhas}
      compacto={compacta}
      forma={n === principal ? "faixa" : "linha"}
      delay={n * 40}
    />
  );
  const resto = itens.filter((_, n) => n !== principal);
  const grade = gradeDosTotais(
    resto.map((i) => i.valor),
    compacta
  );
  // O destaque sai da grade e vira a faixa na largura toda (MEL-1380).
  return (
    <div className={`flex flex-col ${compacta ? "gap-2 sm:gap-3" : "gap-2 sm:gap-4"} ${className}`.trim()}>
      {principal !== null && cartao(itens[principal], principal)}
      <div className={grade.className} style={grade.style}>
        {itens.map((i, n) => (n === principal ? null : cartao(i, n)))}
      </div>
    </div>
  );
}
