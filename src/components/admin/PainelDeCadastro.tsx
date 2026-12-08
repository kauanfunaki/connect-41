"use client";

import { useRouter } from "next/navigation";
import { SlideOver } from "@/components/ui/SlideOver";
import { Modal } from "@/components/ui/Modal";

/**
 * O painel ao lado dos cadastros simples (escolha 2B dos Ajustes de 15/10,
 * 20/10/2026): criar e editar uma tag, um assunto ou uma categoria abre aqui,
 * à direita, com a lista à vista atrás. Era uma página só para o formulário,
 * num cartão de 720px encostado à esquerda, e a lista sumia.
 *
 * O painel mora no endereço (`?novo=1`, `?editar=<id>`): a página da lista
 * o desenha quando o endereço pede, e fechar volta ao endereço da lista.
 * Salvar já fazia isso — a action redireciona para a lista —, então os
 * formulários não mudam. Os endereços antigos (/novo e /[id]/editar)
 * redirecionam para cá.
 *
 * `janela` (07/12/2026, Notion 07/12, ponto 36): no centro da tela, no `Modal`
 * do sistema, com o mesmo endereço e o mesmo fechar. Para o que não é um
 * formulário curto e tem tabela — as Integrações (o Omie com as contas por
 * empresa, o GitHub com os repositórios), que no painel de 512px apertavam.
 */
export function PainelDeCadastro({
  titulo,
  voltarPara,
  largo = false,
  janela = false,
  children,
}: {
  titulo: string;
  /** O endereço da lista, sem o painel. */
  voltarPara: string;
  /** Para o formulário que pede espaço: o usuário, com os setores em pílulas (3A). */
  largo?: boolean;
  /** No centro, em janela (`Modal`), e não à direita. Com `largo`, a janela larga (`max-w-5xl`). */
  janela?: boolean;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const fechar = () => router.push(voltarPara, { scroll: false });
  if (janela) {
    return (
      <Modal open onClose={fechar} title={titulo} maxWidth={largo ? "max-w-5xl" : "max-w-2xl"}>
        {children}
      </Modal>
    );
  }
  return (
    <SlideOver
      open
      onClose={fechar}
      title={titulo}
      width={largo ? "max-w-2xl" : "max-w-lg"}
      fundo="leve"
    >
      {children}
    </SlideOver>
  );
}
