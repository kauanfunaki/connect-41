"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ItemDoMenu } from "@/components/ui/Popover";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToastSeHouver } from "@/components/ui/Toast";
import type { AcaoDoDp2 } from "@/components/dp2/Formulario";

/** Um item do "⋯" da linha: um link, um arquivo para baixar ou uma ação do DP com os campos dela. */
export type ItemDaLinha = {
  rotulo: string;
  href?: string;
  download?: boolean;
  acao?: AcaoDoDp2;
  campos?: Record<string, string>;
  /** O que apaga ou desfaz: em vermelho, por último. */
  perigo?: boolean;
  confirmar?: { titulo: string; texto: string; rotulo: string };
};

/**
 * O "⋯" de uma linha da folha (09/12/2026, MEL-1280, escolha X12): Retirar,
 * Excluir, "No contrato", o PDF da remessa. Era o botão "Retirar" à vista em
 * toda linha. A ação roda daqui mesmo, com o resultado no aviso rápido.
 */
export function MenuDaLinha({ itens, rotulo = "Ações da linha" }: { itens: ItemDaLinha[]; rotulo?: string }) {
  const router = useRouter();
  const avisos = useToastSeHouver();
  const [, iniciar] = useTransition();
  const [perguntando, setPerguntando] = useState<ItemDaLinha | null>(null);

  function rodar(item: ItemDaLinha) {
    if (!item.acao) return;
    const dados = new FormData();
    for (const [k, v] of Object.entries(item.campos ?? {})) dados.set(k, v);
    const acao = item.acao;
    iniciar(async () => {
      const r = await acao(null, dados);
      if (r?.ok) avisos?.success(r.texto);
      else if (r) avisos?.error(r.texto);
      router.refresh();
    });
  }

  const ordem = [...itens.filter((i) => !i.perigo), ...itens.filter((i) => i.perigo)];
  return (
    <span className="relative z-10 inline-flex">
      <MenuDeMaisAcoes rotulo={rotulo} sempreMenu width={200}>
        {({ close }) =>
          ordem.map((i) =>
            i.href ? (
              <ItemDoMenu key={i.rotulo} href={i.href} download={i.download} danger={i.perigo}>
                {i.rotulo}
              </ItemDoMenu>
            ) : (
              <ItemDoMenu
                key={i.rotulo}
                danger={i.perigo}
                onClick={() => {
                  close();
                  if (i.confirmar) setPerguntando(i);
                  else rodar(i);
                }}
              >
                {i.rotulo}
              </ItemDoMenu>
            )
          )
        }
      </MenuDeMaisAcoes>
      {perguntando?.confirmar && (
        <ConfirmDialog
          open
          title={perguntando.confirmar.titulo}
          description={perguntando.confirmar.texto}
          confirmLabel={perguntando.confirmar.rotulo}
          onConfirm={() => {
            const i = perguntando;
            setPerguntando(null);
            rodar(i);
          }}
          onCancel={() => setPerguntando(null)}
        />
      )}
    </span>
  );
}
