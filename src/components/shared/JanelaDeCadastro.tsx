"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { SlideOver } from "@/components/ui/SlideOver";

/** O cadastro aberto pelo botão "+ Novo …" do cabeçalho, numa janela no centro. */
type PropsDoBotao = {
  /** O texto do botão, que é também o título da janela ("Novo feriado"). */
  rotulo: string;
  maxWidth?: string;
  /**
   * Abre a janela junto com a tela — o endereço antigo da página de cadastro
   * (`/kanban/novo`) leva à lista com `?novo=1` (15/10/2026). Ao fechar, o
   * `novo` sai do endereço, para a janela não voltar ao recarregar.
   */
  abertaDeInicio?: boolean;
  /** O botão fora do cabeçalho (no pé de uma coluna, por exemplo) pede outro peso. */
  botao?: { variant?: "primary" | "secondary" | "ghost"; size?: "xs" | "sm" | "md"; className?: string };
  /** O título da janela, quando difere do texto do botão. */
  titulo?: string;
  /** O formulário. Recebe `fechar`, para fechar a janela quando o cadastro der certo. */
  children: (fechar: () => void) => React.ReactNode;
  voltarPara?: never;
};

/** O desenho do botão que abre o cadastro (variante, tamanho, classe). */
export type BotaoDoCadastro = PropsDoBotao["botao"];

/**
 * O cadastro que mora no endereço (`?novo=1`, `?editar=<id>`): a página da
 * lista o desenha quando o endereço pede, sem botão, e fechar volta ao
 * endereço da lista.
 */
type PropsDoEndereco = {
  titulo: string;
  /** O endereço da lista, sem o cadastro aberto. */
  voltarPara: string;
  /**
   * `ao-lado` (padrão): o painel à direita (`SlideOver`), com a lista à vista
   * atrás. `centro`: a janela no centro (`Modal`), para o que não é um
   * formulário curto e tem tabela (as Integrações).
   */
  lugar?: "ao-lado" | "centro";
  /** Para o formulário que pede espaço: ao lado, `max-w-2xl`; no centro, `max-w-5xl`. */
  largo?: boolean;
  children: React.ReactNode;
};

function ehDoEndereco(props: PropsDoBotao | PropsDoEndereco): props is PropsDoEndereco {
  return typeof props.voltarPara === "string";
}

/**
 * O formulário de criar e editar, fora da lista e com a lista à vista — um
 * componente só para os dois jeitos de abrir (18/12/2026, MEL-1473, lote 3;
 * até então o do endereço era o `PainelDeCadastro`, em components/admin):
 *
 * - Pelo botão (escolha 5A do Kauan, 08/10/2026): o "+ Novo …" à direita do
 *   título abre o formulário numa janela. Em Feriados, Competências,
 *   Obrigações recorrentes, Planos e Acessos do portal o formulário morava
 *   aberto no topo da lista, e cada tela tinha o "criar" num lugar.
 * - Pelo endereço (escolha 2B dos Ajustes de 15/10, 20/10/2026), com
 *   `voltarPara`: criar e editar uma tag, um assunto ou uma categoria abre ao
 *   lado, à direita. Salvar já volta à lista (a action redireciona), então os
 *   formulários não mudam. `lugar="centro"` (07/12/2026, Notion 07/12, ponto
 *   36) põe no centro, no `Modal`, com o mesmo endereço e o mesmo fechar.
 */
export function JanelaDeCadastro(props: PropsDoBotao | PropsDoEndereco) {
  if (ehDoEndereco(props)) return <CadastroNoEndereco {...props} />;
  return <CadastroPeloBotao {...props} />;
}

function CadastroPeloBotao({ rotulo, maxWidth = "max-w-lg", abertaDeInicio = false, botao, titulo, children }: PropsDoBotao) {
  const [aberta, setAberta] = useState(abertaDeInicio);
  const fechar = () => {
    setAberta(false);
    if (abertaDeInicio) {
      const url = new URL(window.location.href);
      if (url.searchParams.has("novo")) {
        url.searchParams.delete("novo");
        window.history.replaceState(null, "", url);
      }
    }
  };

  return (
    <>
      <Button onClick={() => setAberta(true)} variant={botao?.variant} size={botao?.size} className={botao?.className}>
        <Plus size={14} /> {rotulo}
      </Button>
      <Modal open={aberta} onClose={fechar} title={titulo ?? rotulo} maxWidth={maxWidth}>
        {aberta && children(fechar)}
      </Modal>
    </>
  );
}

function CadastroNoEndereco({ titulo, voltarPara, lugar = "ao-lado", largo = false, children }: PropsDoEndereco) {
  const router = useRouter();
  const fechar = () => router.push(voltarPara, { scroll: false });
  if (lugar === "centro") {
    return (
      <Modal open onClose={fechar} title={titulo} maxWidth={largo ? "max-w-5xl" : "max-w-2xl"}>
        {children}
      </Modal>
    );
  }
  return (
    <SlideOver open onClose={fechar} title={titulo} width={largo ? "max-w-2xl" : "max-w-lg"} fundo="leve">
      {children}
    </SlideOver>
  );
}
