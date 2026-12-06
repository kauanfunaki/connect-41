import { X } from "lucide-react";

/**
 * O "×" que tira uma etiqueta (decisão D5 do Kauan, 06/12/2026, MEL-1083).
 *
 * Era um `<button>` cru de 16 a 20 px copiado em cinco telas, menor que o menor
 * `IconButton` (28 px). O desenho fica; o alvo do clique passa a 24 px por um
 * `::before` que sai da borda do botão, sem mudar o tamanho da etiqueta nem a
 * altura da barra.
 *
 * `tom`: `neutro` na etiqueta de filtro (letra apagada, fundo no hover);
 * `cinza` na etiqueta de fundo cinza (a tag e a pessoa do chamado), com o hover
 * um degrau acima do fundo dela; `herda` na etiqueta colorida
 * (`EtiquetaColorida`), que já pinta a letra com a cor da etiqueta.
 */
export function BotaoDeTirarEtiqueta({
  rotulo,
  onClick,
  disabled = false,
  pequeno = false,
  tom = "neutro",
}: {
  /** O nome para o leitor de tela: "Tirar o filtro de situação", "Tirar a tag fiscal". */
  rotulo: string;
  onClick: (evento: React.MouseEvent<HTMLButtonElement>) => void;
  disabled?: boolean;
  /** 16 px, para a tag (24 px de alvo do mesmo jeito). */
  pequeno?: boolean;
  tom?: "neutro" | "cinza" | "herda";
}) {
  const cor =
    tom === "herda"
      ? "opacity-70 hover:opacity-100"
      : tom === "cinza"
        ? "text-fg-muted hover:bg-border hover:text-fg"
        : "text-fg-muted hover:bg-surface-hover hover:text-fg";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={rotulo}
      className={`relative inline-flex ${pequeno ? "size-4 before:-inset-1" : "size-5 before:-inset-0.5"} shrink-0 items-center justify-center rounded-full transition-[color,background-color,opacity] before:absolute before:content-[''] disabled:cursor-not-allowed disabled:opacity-[var(--c41-disabled-op)] ${cor}`}
    >
      <X size={pequeno ? 11 : 12} aria-hidden />
    </button>
  );
}

type Props = {
  /** O valor (filtro) ou o nome da tag. */
  children: React.ReactNode;
  /**
   * `filtro` (padrão): a etiqueta da barra de filtros — o campo em letra apagada
   * ("Situação:"), o valor e, ligada, o fundo azul com o "×". `tag`: a etiqueta
   * cinza de uma palavra solta (as tags do chamado).
   */
  variante?: "filtro" | "tag";
  /** O nome do campo, na etiqueta de filtro ("Situação"). */
  rotulo?: string;
  /** Com ele, a etiqueta tem o "×" (e, a de filtro, o azul do filtro ligado). Sem, é o padrão à vista. */
  aoTirar?: (evento: React.MouseEvent<HTMLButtonElement>) => void;
  /** O nome do "×"; padrão: "Tirar o filtro de {rótulo}". */
  rotuloDoTirar?: string;
  disabled?: boolean;
  /** O texto inteiro na dica, quando o valor pode cortar. */
  titulo?: string;
};

/**
 * A etiqueta removível (decisão D5 do Kauan, 06/12/2026, MEL-1083): a do
 * filtro ligado no `FiltrosDaTela`, na Configuração da tabela dinâmica e nos
 * filtros do Contábil Core, e a tag do chamado. Cada tela montava a sua com o
 * mesmo desenho; agora é uma peça só. A tag colorida do candidato continua a
 * `EtiquetaColorida`, com o `BotaoDeTirarEtiqueta` dentro. Regra em
 * docs/DESIGN-SYSTEM-FILTROS-DA-LISTA.md.
 */
export function EtiquetaRemovivel({ children, variante = "filtro", rotulo, aoTirar, rotuloDoTirar, disabled, titulo }: Props) {
  const nomeDoTirar = rotuloDoTirar ?? `Tirar o filtro de ${(rotulo ?? "").toLowerCase()}`.trim();
  if (variante === "tag") {
    return (
      <span className="inline-flex h-6 max-w-full items-center gap-1 rounded-full bg-surface-hover pl-2.5 pr-1 text-fs-2 font-medium text-fg">
        <span className="truncate" title={titulo}>
          {children}
        </span>
        {aoTirar && <BotaoDeTirarEtiqueta rotulo={nomeDoTirar} onClick={aoTirar} disabled={disabled} pequeno tom="cinza" />}
      </span>
    );
  }
  return (
    <span
      className={`inline-flex h-7 min-w-0 items-center gap-1 rounded-full border pl-2.5 text-fs-2 text-fg ${
        aoTirar ? "border-brand/30 bg-brand-subtle pr-1" : "border-border bg-surface-2 pr-2.5"
      }`}
    >
      {rotulo && <span className="text-fg-muted">{rotulo}:</span>}
      <span className="max-w-55 truncate font-medium" title={titulo}>
        {children}
      </span>
      {aoTirar && <BotaoDeTirarEtiqueta rotulo={nomeDoTirar} onClick={aoTirar} disabled={disabled} />}
    </span>
  );
}
