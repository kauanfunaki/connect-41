"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, ChevronRight, Link2, RotateCcw, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { ItemDoMenu } from "@/components/ui/Popover";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { useConfirm } from "@/components/ui/useConfirm";
import { useToast } from "@/components/ui/Toast";
import { SeletorDeCapa } from "@/components/kanban/SeletorDeCapa";
import { useConcluirComSubatividades } from "@/components/kanban/useConcluirComSubatividades";
import { oQueVaiJunto } from "@/components/kanban/RowActionsMenu";
import type { CorDaCapa } from "@/lib/kanban/capa";

type Props = {
  /** O id curto da tarefa (TAR-142). */
  numero: string;
  /** Onde a tarefa mora: pasta › lista. */
  trilha: string[];
  /** O nome da tarefa, para as perguntas de concluir e excluir. */
  nome: string;
  /** A capa, para quem edita. Sem isto, o botão não aparece. */
  capa?: { valor: string | null; onEscolher: (cor: CorDaCapa | null) => Promise<{ error: string } | void | null> } | null;
  /** Concluir e reabrir, para quem edita (o cartão do processo não conclui por aqui). */
  conclusao?: {
    concluida: boolean;
    subatividadesAbertas: number;
    concluir: (comSubatividades?: boolean) => Promise<{ error: string } | void>;
    reabrir: () => Promise<{ error: string } | void>;
  } | null;
  /** Excluir, só para o administrador; vai no ⋯. */
  excluir?: { subatividades: number; acao: () => Promise<void> } | null;
  /** No modal sobre o quadro: o X fecha e volta ao quadro. */
  noModal: boolean;
};

/**
 * A barra no topo da tarefa aberta (02/12/2026, melhoria-952, escolha P3-A: A).
 * Número e trilha à esquerda; Concluir, Capa, ⋯ (com Excluir) e o X à direita,
 * no mesmo lugar com ou sem capa — o padrão das janelas do Connect, com as
 * ações ao lado do fechar. Antes, "Capa" ficava colada no número, "Marcar como
 * concluída" na linha da Situação e "Excluir tarefa" solto no canto.
 */
export function BarraDaTarefa({ numero, trilha, nome, capa, conclusao, excluir, noModal }: Props) {
  const router = useRouter();
  const toast = useToast();
  const { dialog: perguntaDeExcluir, requestConfirm } = useConfirm();
  const { dialog: perguntaDeConcluir, concluir, pendente: concluindoPelaPergunta } = useConcluirComSubatividades();
  const [reabrindo, startTransition] = useTransition();

  function reabrir() {
    if (!conclusao) return;
    startTransition(async () => {
      try {
        const r = await conclusao.reabrir();
        if (r && "error" in r) toast.error(r.error);
      } catch {
        toast.error("Não deu para falar com o servidor. A atividade não foi reaberta.");
      }
    });
  }

  async function copiarLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success("Link da tarefa copiado.");
    } catch {
      toast.error("O navegador não deixou copiar. Copie o endereço na barra.");
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <span className="inline-flex h-6 flex-shrink-0 items-center rounded-sm border border-border bg-surface-hover px-2 text-fs-2 font-semibold tracking-[0.02em] text-fg-secondary tnum">
          {numero}
        </span>
        {trilha.length > 0 && (
          <span className="flex min-w-0 items-center gap-1 text-fs-3 text-fg-muted">
            {trilha.map((parte, i) => (
              <span key={i} className="flex min-w-0 items-center gap-1">
                {i > 0 && <ChevronRight size={12} aria-hidden className="flex-shrink-0" />}
                <span className="truncate">{parte}</span>
              </span>
            ))}
          </span>
        )}
      </div>

      <div className="flex flex-shrink-0 items-center gap-2">
        {conclusao &&
          (conclusao.concluida ? (
            <Button type="button" variant="secondary" size="sm" disabled={reabrindo} onClick={reabrir}>
              <RotateCcw size={13} aria-hidden /> Reabrir
            </Button>
          ) : (
            <Button
              type="button"
              variant="success"
              size="sm"
              disabled={concluindoPelaPergunta}
              onClick={() => concluir({ nome, abertas: conclusao.subatividadesAbertas, concluir: (junto) => conclusao.concluir(junto) })}
            >
              <CheckCircle2 size={13} aria-hidden /> Concluir
            </Button>
          ))}
        {capa && (
          <SeletorDeCapa
            valor={capa.valor}
            onEscolher={capa.onEscolher}
            rotulo="Capa"
            textoSemCor="Sem capa"
            aria-label="Capa do cartão no Kanban"
            ajuda="A capa aparece no topo do cartão, no Kanban, e no topo da tarefa aberta."
            compacto
          />
        )}
        <MenuDeMaisAcoes rotulo={`Mais ações da tarefa ${numero}`} size="md" width={200} sempreMenu>
          {({ close }) => (
            <>
              <ItemDoMenu
                icone={<Link2 />}
                onClick={() => {
                  close();
                  void copiarLink();
                }}
              >
                Copiar link
              </ItemDoMenu>
              {excluir && (
                <ItemDoMenu
                  icone={<Trash2 />}
                  danger
                  onClick={() => {
                    close();
                    requestConfirm(
                      { title: `Excluir "${nome}"?`, description: oQueVaiJunto(excluir.subatividades), destructive: true, confirmLabel: "Excluir" },
                      excluir.acao,
                    );
                  }}
                >
                  Excluir tarefa
                </ItemDoMenu>
              )}
            </>
          )}
        </MenuDeMaisAcoes>
        {noModal && (
          <IconButton onClick={() => router.back()} aria-label="Fechar">
            <X size={16} />
          </IconButton>
        )}
      </div>
      {perguntaDeConcluir}
      {perguntaDeExcluir}
    </div>
  );
}
