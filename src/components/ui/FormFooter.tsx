"use client";

import { Button } from "@/components/ui/Button";
import { RESPIRO_DO_RODAPE } from "@/components/ui/RodapeDaJanela";
import { EmpresaDoRegistro } from "@/components/empresas/EmpresaDaTela";

type Props = {
  pending: boolean;
  submitLabel?: string;
  /** O rótulo enquanto envia — "Criando…", "Enviando…". Padrão: "Salvando…". */
  pendingLabel?: string;
  cancelLabel?: string;
  /** Cancelar que navega — formulário de página. */
  cancelHref?: string;
  /** Cancelar que fecha — modal, painel, edição na linha. Fica desabilitado
   *  enquanto envia, para não fechar com o pedido no meio do caminho. */
  onCancel?: () => void;
  /** Erro do envio, à esquerda dos botões. */
  erro?: React.ReactNode;
  /** Explicação curta à esquerda dos botões, quando não há erro. */
  nota?: React.ReactNode;
  /**
   * Um controle encostado à esquerda da barra (08/12/2026, Notion 07/12, ponto
   * 32, MEL-1209): o interruptor "Recebendo" do cadastro do Orquestrador. O
   * estado do registro que vale para o cadastro inteiro, longe dos campos e
   * perto do salvar. Com ele, o erro e a nota passam para junto dos botões.
   */
  esquerda?: React.ReactNode;
  /** Trava o envio além do `pending` (campo obrigatório vazio, por exemplo). */
  submitDisabled?: boolean;
  /** Sem a linha de cima: rodapé dentro de um bloco que já tem a sua. */
  semDivisoria?: boolean;
  /**
   * `sm` para barra compacta (edição na linha, painel pequeno); `lg` para o
   * envio que é a ação da página inteira (o Novo chamado, 03/12/2026).
   */
  size?: "sm" | "md" | "lg";
  /**
   * O botão de envio de uma ação destrutiva — Reprovar, Baixar por perda,
   * Cancelar lançamento (07/10/2026). Sem isto, esses modais escreviam o
   * rodapé à mão só para trocar a cor do botão. `success` (03/12/2026,
   * melhoria-977) para o envio que encerra bem — "Resolver o chamado".
   */
  submitVariant?: "primary" | "danger" | "dangerSolid" | "success";
  /**
   * Preso no pé da área que rola, como barra (02/12/2026, melhoria-943): o
   * botão fica à vista enquanto se escreve um texto longo. Encosta nas bordas
   * do recipiente — `true` ou `"pagina"` para o `PageContainer` (o `p-6`),
   * `"modal"`, `"lateral"` (SlideOver) e `"cartao"` (Card `p-4`). Antes cada
   * tela montava essa barra à mão, com uma margem negativa diferente
   * (melhoria-974: as cópias passaram a usar isto).
   */
  fixo?: boolean | OndeFica;
  /**
   * Envio por clique, fora de um `<form>` (02/12/2026, melhoria-974): o botão
   * principal vira `type="button"` e chama isto. Para os editores que salvam
   * por conta própria (fluxo, roteiro, integração do GitHub).
   */
  onSubmit?: () => void;
  /**
   * Uma ação a mais, entre o Cancelar e o principal (02/12/2026, melhoria-993,
   * pedido do Contábil Core): "Pular este", "Manter só como complementar",
   * "Salvar rascunho". Botão secundário; fica travado enquanto envia, como o
   * Cancelar. Só uma: rodapé com mais escolhas pede outra tela.
   */
  secundaria?: AcaoSecundaria;
};

/** A ação a mais do rodapé — ver `secundaria`. */
export type AcaoSecundaria = {
  rotulo: React.ReactNode;
  onClick: () => void;
  disabled?: boolean;
  /** `ghost` para a ação discreta; `danger` para a destrutiva (ex.: "Excluir rascunho"). Padrão: `secondary`. */
  variant?: "secondary" | "ghost" | "danger";
  /**
   * A ação que vale justamente enquanto o principal espera (03/12/2026,
   * melhoria-977): o "Abrir sem esperar" do Novo chamado, que aparece enquanto
   * a IA lê o pedido. Sem isto, ela trava com o envio, como o Cancelar.
   */
  noEnvio?: boolean;
};

/** O recipiente em que o rodapé fixo encosta — a margem negativa é o padding dele. */
export type OndeFica = "pagina" | "modal" | "lateral" | "cartao";

const MOLDURA_FIXA: Record<OndeFica, string> = {
  pagina: "-mx-6 -mb-6 px-6 bg-surface",
  modal: "-mx-5 -mb-5 px-5 bg-surface-elevated",
  lateral: "-mx-5 -mb-4 px-5 bg-surface-elevated",
  cartao: "-mx-4 -mb-4 px-4 rounded-b-lg bg-surface",
};

/**
 * A moldura do rodapé fixo (02/12/2026, melhoria-974): grudado no pé da área
 * que rola, com a linha de cima e o fundo do recipiente, de borda a borda.
 * Exportada para a barra que não é de formulário (o pé do painel dos
 * Honorários, com o ⋯ à esquerda) usar a mesma.
 */
export function molduraDoRodapeFixo(onde: OndeFica = "pagina") {
  return `sticky bottom-0 z-10 ${RESPIRO_DO_RODAPE} border-t border-border py-3 ${MOLDURA_FIXA[onde]}`;
}

// Rodapé padrão de formulário: [erro ou nota] … [Cancelar] [Salvar], à
// direita. Antes servia só à página com link; o mesmo rodapé era repetido à
// mão em ~30 modais, com erro em 12 ou 13px, "Salvando…" escrito à mão, o
// Cancelar às vezes travado no envio e às vezes não (02/10/2026).
//
// Nas telas de uma empresa por vez (`EmpresaDaTela`), a empresa em que o
// registro cai aparece colada nos botões (13/10/2026) — "Empresa: BLD". Fora
// delas, nada muda.
export function FormFooter({
  pending,
  submitLabel = "Salvar",
  pendingLabel,
  cancelLabel = "Cancelar",
  cancelHref,
  onCancel,
  erro,
  nota,
  esquerda,
  submitDisabled = false,
  semDivisoria = false,
  size = "md",
  submitVariant = "primary",
  fixo = false,
  onSubmit,
  secundaria,
}: Props) {
  const moldura = fixo
    ? molduraDoRodapeFixo(fixo === true ? "pagina" : fixo)
    : semDivisoria ? "" : `pt-4 ${RESPIRO_DO_RODAPE} border-t border-border`;
  // Na barra fixa os botões ganham os 44px de toque no celular: é a ação
  // principal da tela, sempre à mão (melhoria-974).
  const toque = fixo ? "max-md:h-11" : undefined;
  return (
    <div
      className={`flex flex-wrap items-center justify-end gap-3 ${moldura}`.trim()}
    >
      {esquerda && <div className="mr-auto flex min-w-0 items-center gap-3">{esquerda}</div>}
      {erro ? (
        <p className={`${esquerda ? "" : "mr-auto "}text-helper font-medium text-danger`} role="alert">
          {erro}
        </p>
      ) : nota ? (
        <p className={`${esquerda ? "" : "mr-auto "}text-helper text-fg-muted`}>{nota}</p>
      ) : null}
      <EmpresaDoRegistro />
      {cancelHref !== undefined ? (
        <Button href={cancelHref} variant="secondary" size={size} className={toque}>
          {cancelLabel}
        </Button>
      ) : onCancel ? (
        <Button type="button" variant="secondary" size={size} onClick={onCancel} disabled={pending} className={toque}>
          {cancelLabel}
        </Button>
      ) : null}
      {secundaria && (
        <Button
          type="button"
          variant={secundaria.variant ?? "secondary"}
          size={size}
          onClick={secundaria.onClick}
          disabled={(pending && !secundaria.noEnvio) || secundaria.disabled}
          className={toque}
        >
          {secundaria.rotulo}
        </Button>
      )}
      <Button
        type={onSubmit ? "button" : "submit"}
        onClick={onSubmit}
        variant={submitVariant}
        size={size}
        loading={pending}
        loadingLabel={pendingLabel}
        disabled={submitDisabled}
        className={toque}
      >
        {submitLabel}
      </Button>
    </div>
  );
}
