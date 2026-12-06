"use client";

import Link from "next/link";
import { Contador } from "@/components/ui/Contador";

// Genérico em `K` para que a união de chaves do call-site chegue inteira no
// `onChange`: com `key: string`, o `setView` do quadro exigia um `as` de volta
// para "board" | "list" — cast é exatamente o que um componente de biblioteca
// não deveria obrigar quem o usa a escrever.
export type SegmentItem<K extends string = string> = {
  key: K;
  label: string;
  icon?: React.ReactNode;
  /** Texto de apoio no hover — o que a opção significa, quando o rótulo não basta. */
  title?: string;
  /** Só no modo botão. O segmento ativo já vem desabilitado sozinho. */
  disabled?: boolean;
  /**
   * Vira um `Contador` ao lado do rótulo — em vez de "Não lidas (3)" no texto
   * (15/10/2026, como a `contagem` das `AbasDeLink`).
   */
  contagem?: number;
  /**
   * Cor deste segmento quando ele é o ativo, sobrepondo o `tone` do grupo.
   *
   * Existe para o caso em que cada opção é um estado com cor própria — o
   * destino de um documento fiscal, que a listagem já pinta com
   * `DESTINO_VARIANTE`. Sem isto, a mesma informação apareceria colorida na
   * lista e azul uniforme no detalhe.
   */
  tone?: Tom;
};

type Tom = "neutral" | "brand" | "success" | "warning" | "danger" | "info";

type Comum<K extends string> = {
  /** `key` do segmento ativo. */
  active: K;
  /** Do que é o grupo ("Visão da agenda") — vira o rótulo dele no leitor de tela. */
  label: string;
  /**
   * Como o segmento ativo se pinta.
   *
   * `neutral` (padrão) é o troca-visão: Listas/Kanban, Dia/Semana/Mês. A opção
   * escolhida é uma preferência de quem olha, some ao recarregar, e um destaque
   * colorido só competiria com o conteúdo.
   *
   * `brand` é o grava-valor: o segmento ativo **é um dado do registro**, e
   * precisa ser legível de relance na ficha inteira. É o destino de um
   * documento fiscal, não a aba em que você estava.
   */
  tone?: Tom;
  className?: string;
  /**
   * 44px de altura no celular, para o dedo; 32px do `sm` para cima
   * (10/11/2026, a prioridade da nova transferência). Fora de formulário, numa
   * barra de ferramentas, fica o padrão.
   */
  tocavel?: boolean;
  /**
   * Ocupa a largura do formulário, com as opções em partes iguais (04/12/2026,
   * FUN-1038): a escolha de um campo de formulário ("Algo deu errado" /
   * "Tenho uma sugestão"), e não a troca de visão de uma barra. Ver
   * docs/DESIGN-SYSTEM-CAMPOS.md, seção 3.
   */
  larguraCheia?: boolean;
  /**
   * Com `larguraCheia`, cada opção na largura do próprio rótulo, numa linha só
   * (06/12/2026, decisão D7 do Kauan, MEL-1083): com muitas opções, as partes
   * iguais quebravam o rótulo mais comprido ("Não informada") em duas linhas,
   * grande demais perto dos outros. As opções crescem juntas para ocupar a
   * largura; se nem assim couberem (o celular estreito), a fileira quebra.
   */
  rotulosNumaLinha?: boolean;
};

type PorEstado<K extends string> = Comum<K> & {
  items: SegmentItem<K>[];
  onChange: (key: K) => void;
};

type PorUrl<K extends string> = Comum<K> & {
  /** Com `href`, o segmento vira <Link>: mesmo desenho, estado na URL. */
  items: (SegmentItem<K> & { href: string })[];
  onChange?: undefined;
  /**
   * Avisa quem usa que a pessoa escolheu outro segmento, sem tirar a
   * navegação do <Link> (10/11/2026): a Agenda guarda a última visão escolhida
   * para abrir nela da próxima vez.
   */
  onNavigate?: (key: K) => void;
};

// Caixa e segmento vieram medidos dos dois call-sites, que tinham a MESMA
// string de classe palavra por palavra. O divisor vira `first:border-l-0` (a
// versão da agenda) e não "border-l só no segundo" (a do quadro): a primeira
// escala para três segmentos, a segunda não.
//
// Raio e recorte (07/10/2026): a caixa era `rounded-lg` (16px, raio de cartão)
// num controle de 32px — virava pílula — e `overflow-hidden`, que cortava a
// ponta do anel do segmento ativo e o anel de foco inteiro. Agora `rounded-md`
// (10px, o de controle) e sem recorte: o primeiro e o último segmento levam o
// raio de dentro da caixa (10px menos a borda), e o segmento com foco sobe
// uma camada para o anel não ficar embaixo do vizinho.
const CAIXA = "inline-flex rounded-md border border-border flex-shrink-0";
const SEGMENTO =
  "px-3 flex items-center gap-1.5 text-fs-2 font-medium border-l border-border first:border-l-0 first:rounded-l-[calc(var(--radius-md)-1px)] last:rounded-r-[calc(var(--radius-md)-1px)] focus-visible:relative focus-visible:z-10 transition-colors";
// A borda por dentro não é enfeite: no controle original o ativo tinha
// `border-brand` junto do fundo, e é ela que fazia o trabalho de mostrar qual
// está selecionado — `--c41-brand-subtle` é 8% de opacidade, fraco demais para
// carregar isso sozinho. Vira sombra interna, e não borda, porque uma borda de
// verdade empurraria o layout.
//
// Os quatro semânticos usam os mesmos pares de token do `Badge`, para o mesmo
// estado ler igual na lista e no detalhe.
const ATIVO: Record<Tom, string> = {
  neutral: "bg-surface-hover text-fg",
  brand: "bg-brand-subtle text-brand shadow-[inset_0_0_0_1px_var(--c41-brand)]",
  success: "bg-success-bg text-success-fg shadow-[inset_0_0_0_1px_var(--c41-success)]",
  warning: "bg-warning-bg text-warning-fg shadow-[inset_0_0_0_1px_var(--c41-warning)]",
  danger: "bg-danger-bg text-danger-fg shadow-[inset_0_0_0_1px_var(--c41-danger)]",
  info: "bg-info-bg text-info shadow-[inset_0_0_0_1px_var(--c41-info)]",
};
// Sem fundo no hover de propósito: no tom neutro o ativo JÁ é
// `bg-surface-hover`, e um inativo sob o mouse ficaria idêntico a ele.
const INATIVO = "text-fg-muted hover:text-fg";
// Só no modo botão, e só em segmento inativo: o ativo nunca desbota — ele é a
// resposta à pergunta "onde eu estou", e apagá-lo esconderia justamente isso.
const DESABILITADO = "disabled:opacity-[var(--c41-disabled-op)] disabled:cursor-default";

/**
 * Grupo de segmentos: duas ou três opções mutuamente exclusivas, numa caixa só.
 *
 * ─── Por que não é uma variante do `Tabs` ────────────────────────────────────
 *
 * O `Tabs` é `h-10`, com indicador de sublinhado e `border-b` de largura cheia:
 * é a barra de navegação no topo de uma página. Este aqui é `h-8` e vive DENTRO
 * de uma barra de ferramentas, ao lado de um `Input compact`. A diferença é de
 * estrutura, não de tamanho — enfiar os dois no mesmo componente pediria uma
 * prop que troca o desenho inteiro.
 *
 * ─── Os dois modos, e a acessibilidade de cada um ────────────────────────────
 *
 * Item com `href` vira `<Link>` (mesma convenção do `Button`), e aí o estado
 * mora na URL: o certo é `aria-current="page"`. Sem `href` é `<button>` com
 * `onChange`, estado no cliente, e aí é `aria-pressed`.
 *
 * **Nenhum dos dois é `role="tab"`.** A agenda usava `role="tablist"` para
 * links que navegam para URLs diferentes, sem `tabpanel` nenhum do outro lado —
 * um leitor de tela anuncia "aba 1 de 3" e o Home/End do padrão ARIA não faz
 * nada. Links de navegação se marcam com `aria-current`, e é isso que este
 * componente faz.
 *
 * Sem anel próprio: vale o `:focus-visible` global, como no resto do app. A
 * caixa já não recorta nada (ver `CAIXA`), então o anel aparece inteiro.
 */
export function SegmentedControl<K extends string>({
  items,
  active,
  label,
  tone = "neutral",
  onChange,
  onNavigate,
  className = "",
  tocavel = false,
  larguraCheia = false,
  rotulosNumaLinha = false,
}: (PorEstado<K> & { onNavigate?: undefined }) | PorUrl<K>) {
  const caixa = larguraCheia ? CAIXA.replace("inline-flex", `flex w-full${rotulosNumaLinha ? " flex-wrap" : ""}`) : CAIXA;
  const larguraDoSegmento = !larguraCheia ? "" : rotulosNumaLinha ? " flex-auto justify-center whitespace-nowrap px-2!" : " flex-1 min-w-0 justify-center";
  return (
    <div role="group" aria-label={label} className={`${caixa} ${className}`.trim()}>
      {items.map((item) => {
        const ativo = item.key === active;
        // O tom do item ganha do tom do grupo: o grupo diz a linguagem
        // padrão, o item diz a cor daquele estado específico.
        const classe = `${SEGMENTO}${larguraDoSegmento} ${tocavel ? "h-11 sm:h-8" : "h-8"} ${ativo ? ATIVO[item.tone ?? tone] : INATIVO}`;
        const conteudo = (
          <>
            {item.icon}
            {item.label}
            {item.contagem !== undefined && (
              <Contador valor={item.contagem} tom={ativo ? "marca" : "neutro"} pequeno teto={Number.MAX_SAFE_INTEGER} />
            )}
          </>
        );

        return "href" in item ? (
          <Link
            key={item.key}
            href={item.href}
            title={item.title}
            aria-current={ativo ? "page" : undefined}
            onClick={ativo || !onNavigate ? undefined : () => onNavigate(item.key)}
            className={classe}
          >
            {conteudo}
          </Link>
        ) : (
          <button
            key={item.key}
            type="button"
            // O ativo NÃO é desabilitado: `disabled` o tiraria da ordem de
            // tabulação, e quem navega por teclado perderia justamente o
            // segmento que responde "onde eu estou". O clique repetido é
            // barrado aqui, sem custo de acessibilidade.
            disabled={item.disabled}
            onClick={() => {
              if (!ativo) onChange?.(item.key);
            }}
            title={item.title}
            aria-pressed={ativo}
            className={`${classe} ${ativo ? "cursor-default" : DESABILITADO}`}
          >
            {conteudo}
          </button>
        );
      })}
    </div>
  );
}
