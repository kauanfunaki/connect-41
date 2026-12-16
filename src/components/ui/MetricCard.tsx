import Link from "next/link";
import { LinkSemRecarregar } from "@/components/shared/NavegacaoSemRecarregar";
import { CircleCheck, OctagonAlert, TriangleAlert } from "lucide-react";

/**
 * A situação que o número carrega, nos nomes dos gráficos (`shared/Graficos`):
 * crítico (vencido, estourado), atenção (vence logo), ok (em dia) e neutro
 * (sem situação — o zero, o que não se compara). `marca` é o número em azul que
 * chama sem ser alerta ("novas", "respondidas") — veio da `FaixaDeTotais`, que
 * pintava o valor com `text-brand` (08/10/2026).
 */
export type TomDaMetrica = "critico" | "atencao" | "ok" | "neutro" | "marca";

type Props = {
  label: string;
  /** Número sai em pt-BR (1.234); texto (dinheiro, horas) sai como veio. */
  value: number | string;
  /** Torna o card clicável. Sem href, vira um bloco estático. */
  href?: string;
  /**
   * O cartão é um filtro da lista abaixo (os da `FaixaDeTotais` com `ativo`).
   * De 09/10 a 09/11/2026 era um `<a>` simples, que recarregava a página
   * inteira; agora navega sem recarregar e sem rolar a tela, como o
   * `FiltrosDaTela` (`NavegacaoSemRecarregar`).
   */
  filtro?: boolean;
  /** Ícone à esquerda do label, no quadradinho tingido — herda a cor do tom. */
  icon?: React.ReactNode;
  /**
   * A cor do quadradinho do ícone quando ela é a do que o cartão conta, e não
   * a do número de agora (ícones tingidos, Notion 07/12, MEL-1202): os cartões
   * do topo do Início. Sem ela, o ícone segue o `tom`.
   */
  corDoIcone?: TomDaMetrica;
  /** Texto de apoio ao lado do valor, ex: "+3 este mês", "2 vencidos". */
  sub?: string;
  /** Linha de apoio embaixo do valor (o `detalhe` da `FaixaDeTotais`). */
  detalhe?: string;
  /** Algo pequeno ao lado do valor — o selo de tendência. */
  comparacao?: React.ReactNode;
  /**
   * Pinta valor e ícone pela situação (07/10/2026). Sem ícone próprio, os tons
   * crítico, atenção e ok ganham o deles (octógono, triângulo, visto), para a
   * situação não depender só da cor. Sem `tom`, o cartão é o de sempre: ícone
   * azul e valor no texto normal.
   */
  tom?: TomDaMetrica;
  /**
   * `false` tira o ícone automático do tom: a `FaixaDeTotais` mostra só o
   * ícone que a tela deu, para os cartões de uma mesma faixa não saírem uns
   * com ícone e outros sem conforme a contagem.
   */
  iconeDoTom?: boolean;
  /** O `tom="atencao"` de antes, sem o ícone automático. Prefira `tom`. */
  highlight?: boolean;
  /**
   * O recorte que a lista abaixo está mostrando (07/10/2026, da `FaixaDeTotais`).
   * Ganha a borda e o fundo da marca e `aria-current`: antes só a frase
   * "mostrando agora" no detalhe dizia qual era.
   */
  ativo?: boolean;
  /**
   * O número principal da tela, num cartão cheio de azul com letra branca
   * (paleta B "Mais azul", 13/10/2026). Um por tela: quem decide é a
   * `FaixaDeTotais` (`indiceDoDestaque`). O tom não pinta o valor aqui.
   */
  destaque?: boolean;
  /**
   * O rótulo sempre inteiro: quebra linha em qualquer largura e nunca corta
   * com "…" (14/10/2026, "Desligamentos em setembro" nos Colaboradores de
   * clientes). O rótulo reserva sempre a altura de duas linhas (`2lh`, do
   * próprio leading), quebre ou não: assim o valor começa na mesma altura em
   * todos os cartões da faixa — no computador e no celular, no cartão azul
   * também. Sem ele, o rótulo quebra em até duas linhas sem reservar a
   * segunda (decisão D2 do Kauan, 06/12/2026, MEL-1083).
   */
  rotuloInteiro?: boolean;
  /**
   * O que vai embaixo de tudo, na largura do cartão — a linha da tendência dos
   * cartões do topo do Início (10/11/2026).
   */
  rodape?: React.ReactNode;
  /**
   * Uma ação no canto de cima, fora do link do cartão (botão dentro de link
   * não é HTML válido) — o lápis dos cartões do Início (10/11/2026). O rótulo
   * reserva o espaço dela. O cartão ganha o grupo `group/cartao`, para a ação
   * aparecer ao passar o mouse.
   */
  canto?: React.ReactNode;
  /**
   * O cartão menor (melhoria-822, 25/11/2026): menos respiro e o valor um
   * degrau abaixo, para quando a faixa de totais é apoio e o gráfico logo
   * abaixo é o principal da tela (Resumo do Controle interno).
   */
  compacto?: boolean;
  /**
   * O desenho do cartão numa faixa de totais sem corte (16/12/2026, MEL-1380):
   * - `faixa`: o destaque na largura toda — rótulo e detalhe à esquerda, o
   *   valor à direita, do `sm` em diante; no celular, o cartão de sempre;
   * - `linha`: no celular, rótulo à esquerda e valor à direita; do `sm` em
   *   diante, o cartão de sempre, na grade de `gradeDosTotais`.
   * Com `forma`, o valor nunca corta com "…" nem quebra linha: quem monta a
   * fileira garante a largura (`gradeDosTotais`).
   */
  forma?: "faixa" | "linha";
  /** Atraso do stagger de entrada, em ms. */
  delay?: number;
};

// Verde e âmbar no tom de letra (`-fg`, escolha 1A do Kauan, 08/10/2026).
const COR_DO_TOM: Record<TomDaMetrica, { selo: string; valor: string }> = {
  critico: { selo: "bg-danger/10 text-danger-fg", valor: "text-danger-fg" },
  atencao: { selo: "bg-warning/10 text-warning-fg", valor: "text-warning-fg" },
  ok: { selo: "bg-success/10 text-success-fg", valor: "text-success-fg" },
  neutro: { selo: "bg-surface-2 text-fg-muted", valor: "text-fg-muted" },
  marca: { selo: "bg-brand-subtle text-brand", valor: "text-brand" },
};
const PADRAO = { selo: "bg-brand-subtle text-brand", valor: "text-fg" };
const DESTAQUE = { selo: "bg-on-brand/15 text-on-brand", valor: "text-on-brand" };

function iconeDoTom(tom: TomDaMetrica | undefined): React.ReactNode {
  if (tom === "critico") return <OctagonAlert size={15} aria-hidden />;
  if (tom === "atencao") return <TriangleAlert size={15} aria-hidden />;
  if (tom === "ok") return <CircleCheck size={15} aria-hidden />;
  return null;
}

const NUMERO = new Intl.NumberFormat("pt-BR");

/**
 * Onde cada parte vai quando o cartão vira duas colunas (`forma`): rótulo em
 * cima à esquerda, detalhe embaixo dele, valor à direita ocupando as duas
 * linhas. Classes por extenso, uma tabela por prefixo, para o Tailwind
 * enxergar.
 */
/** O valor no celular: de 17 a 20px, pela largura da tela. */
const TAMANHO_NO_CELULAR = "text-[clamp(1.0625rem,4.6vw,1.25rem)]";

const PARTES_DA_FORMA = {
  faixa: {
    cartao: "sm:grid sm:grid-cols-[var(--colunas-do-cartao-em-linha)] sm:items-center sm:gap-x-6 sm:gap-y-1 sm:px-5 sm:py-4",
    rotulo: "sm:col-start-1 sm:row-start-1",
    valor: "sm:col-start-2 sm:row-start-1 sm:row-span-2 sm:justify-end",
    detalhe: "sm:col-start-1 sm:row-start-2 sm:mt-0",
    // Sozinha na linha, a faixa não tem valor vizinho para alinhar.
    reserva: "",
    comCanto: "sm:pr-12",
    tamanho: `${TAMANHO_NO_CELULAR} sm:text-metric`,
  },
  linha: {
    cartao: "max-sm:grid max-sm:grid-cols-[var(--colunas-do-cartao-em-linha)] max-sm:items-center max-sm:gap-x-3 max-sm:gap-y-0.5",
    rotulo: "max-sm:col-start-1 max-sm:row-start-1",
    valor: "max-sm:col-start-2 max-sm:row-start-1 max-sm:row-span-2 max-sm:justify-end",
    detalhe: "max-sm:col-start-1 max-sm:row-start-2 max-sm:mt-0",
    reserva: "sm:min-h-[var(--altura-de-duas-linhas)]",
    comCanto: "max-sm:pr-12",
    tamanho: `${TAMANHO_NO_CELULAR} sm:text-title 2xl:text-metric`,
  },
} as const;

/**
 * O cartão de número — o único desenho de total do Connect.
 *
 * Nasceu como `StatCard` dentro de home/page.tsx e evoluiu lá (ganhou ícone e
 * sublinha) enquanto o MetricCard original da biblioteca ficava sem consumidor
 * nenhum; os dois viraram este. Desde 08/10/2026 (escolha 6B do Kauan na
 * página de decisões: um cartão por número) é também o cartão que a
 * `FaixaDeTotais` desenha em cada item — antes ela tinha o desenho próprio,
 * com o ícone do outro lado do rótulo. Do desenho dela vieram o `detalhe`, o
 * `ativo` e o ajuste do celular abaixo.
 *
 * No celular (02/10/2026), dois cartões por linha deixam ~130px de texto: o
 * ícone sai e o valor diminui um pouco — era "Aguardan…" e "R$ 33.82…" no
 * portal.
 *
 * O rótulo quebra em até duas linhas em qualquer largura (decisão D2 do Kauan,
 * 06/12/2026, MEL-1083). Do `sm` em diante ele ficava numa linha e cortava com
 * "…": "Tarefas atrasadas e de h…" no Início em 1366 px. O número é o que
 * importa, mas o rótulo diz o que ele conta. Para os valores de uma fileira
 * ficarem na mesma altura, quem monta a fileira passa `rotuloInteiro` (a
 * `FaixaDeTotais` faz isso sozinha quando algum rótulo é comprido).
 */
export function MetricCard({
  label,
  value,
  href,
  icon,
  corDoIcone,
  sub,
  detalhe,
  comparacao,
  tom,
  iconeDoTom: comIconeDoTom = true,
  highlight = false,
  ativo = false,
  destaque = false,
  filtro = false,
  rotuloInteiro = false,
  rodape,
  canto,
  compacto = false,
  forma,
  delay = 0,
}: Props) {
  const partes = forma ? PARTES_DA_FORMA[forma] : null;
  const tomEfetivo: TomDaMetrica | undefined = tom ?? (highlight ? "atencao" : undefined);
  const cores = destaque ? DESTAQUE : tomEfetivo ? COR_DO_TOM[tomEfetivo] : PADRAO;
  // Branco a 90% no rótulo e no detalhe: 4,7:1 no começo do degradê (brand-600).
  const corDoRotulo = destaque ? "text-on-brand/90" : "text-fg-secondary";
  const corDoApoio = destaque ? "text-on-brand/90" : "text-fg-muted";
  const iconeFinal = icon ?? (tom && comIconeDoTom ? iconeDoTom(tom) : null);
  const seloDoIcone = !destaque && corDoIcone ? COR_DO_TOM[corDoIcone].selo : cores.selo;
  const content = (
    <>
      <div className={`flex items-center gap-2 min-w-0 ${partes?.rotulo ?? ""}`}>
        {/* O quadradinho tingido (Notion 07/12, MEL-1202, opção B): raio `md`,
            e não mais o `lg`, que a 28 px fazia dele um círculo. */}
        {iconeFinal && (
          <span
            className={`hidden sm:inline-flex w-7 h-7 rounded-md items-center justify-center flex-shrink-0 [&>svg]:w-4 [&>svg]:h-4 ${seloDoIcone}`}
          >
            {iconeFinal}
          </span>
        )}
        <p
          className={`min-w-0 text-helper leading-snug ${corDoRotulo} ${canto ? "pr-8" : ""} ${
            rotuloInteiro ? `${partes?.reserva ?? "min-h-[2lh]"} whitespace-normal break-words` : "line-clamp-2 break-words"
          }`}
        >
          {label}
        </p>
      </div>
      {/* `min-w-0` + `truncate`: um valor em reais passava da borda do cartão
          numa grade de quatro colunas (visto em Indicadores de RH, 30/09). O
          valor encolhe de 30 para 22px até `2xl`, e no celular para 17-20px;
          o que ainda cortar ganha a dica. Com `forma` (16/12/2026, MEL-1380),
          o valor não corta nem quebra: a grade dá a largura dele. */}
      <div className={`flex items-baseline gap-2 ${partes ? partes.valor : "min-w-0"}`}>
        <p
          className={`font-display ${compacto ? "text-card-title" : (partes?.tamanho ?? `${TAMANHO_NO_CELULAR} sm:text-title 2xl:text-metric`)} font-semibold tnum leading-none ${partes ? "whitespace-nowrap" : "min-w-0 truncate c41-cortavel"} ${cores.valor}`}
        >
          {typeof value === "number" ? NUMERO.format(value) : value}
        </p>
        {comparacao}
        {sub && <span className={`text-micro ${corDoApoio} truncate`}>{sub}</span>}
      </div>
      {/* Até duas linhas (09/11/2026): numa linha só, o detalhe comprido era
          cortado com "…" — no "Gasto no mês" das Certidões sumia o "mínimo de
          R$ 100,00 no mês", e a dica só aparecia passando o mouse. Na grade
          da faixa os cartões esticam juntos, então o valor de todos continua
          na mesma altura. */}
      {detalhe && <p className={`-mt-0.5 text-micro ${corDoApoio} line-clamp-2 break-words ${partes?.detalhe ?? ""}`}>{detalhe}</p>}
      {rodape}
    </>
  );

  // Destaque que também é o recorte ativo: o anel solto do cartão, porque o
  // fundo já é azul.
  const fundo = destaque
    ? `bg-[linear-gradient(135deg,var(--c41-destaque-numero-de),var(--c41-destaque-numero-ate))] border-transparent ${
        ativo ? "ring-2 ring-brand ring-offset-2 ring-offset-canvas" : ""
      }`
    : ativo
      ? "bg-brand-subtle border-brand ring-2 ring-brand"
      : "bg-surface border-border";
  // Com ação no canto, o cartão mora dentro de uma caixa que é o item da grade:
  // ele estica até a altura dela, para os cartões da faixa ficarem iguais.
  const cls = `reveal-in min-w-0 border rounded-lg ${compacto ? "px-3.5 py-2.5 gap-1" : "px-4 py-3.5 gap-2"} flex flex-col shadow-xs transition-[border-color,box-shadow,transform] duration-150 ${canto ? "h-full" : ""} ${partes?.cartao ?? ""} ${partes && canto ? partes.comCanto : ""} ${fundo}`;
  const atual = ativo ? ("true" as const) : undefined;

  // Sem anel de foco próprio: o `:focus-visible` global já desenha o dele.
  let cartao: React.ReactNode;
  if (href) {
    const Destino = filtro ? LinkSemRecarregar : Link;
    cartao = (
      <Destino
        href={href}
        aria-current={atual}
        style={{ animationDelay: `${delay}ms` }}
        className={`${cls} ${destaque ? "" : "hover:border-brand/40"} hover:-translate-y-0.5 hover:shadow-md`}
      >
        {content}
      </Destino>
    );
  } else {
    cartao = (
      <div aria-current={atual} style={{ animationDelay: `${delay}ms` }} className={cls}>
        {content}
      </div>
    );
  }
  if (!canto) return cartao;
  return (
    <div className="group/cartao relative min-w-0">
      {cartao}
      <div className="absolute top-2 right-2">{canto}</div>
    </div>
  );
}
