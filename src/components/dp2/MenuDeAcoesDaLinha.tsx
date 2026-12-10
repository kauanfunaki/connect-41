"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ItemDoMenu } from "@/components/ui/Popover";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToastSeHouver } from "@/components/ui/Toast";
import { JanelaDeAcaoDoDp2 } from "@/components/dp2/JanelaDeAcaoDoDp2";
import type { AcaoDoDp2 } from "@/components/dp2/Formulario";

type Confirmacao = { titulo: string; texto: string; rotulo: string };

/** Um item do "⋯" da linha: um link (o PDF), uma ação de um clique (Aceita, Excluir) ou uma janela (Encerrar com a data). */
export type ItemDaLinha =
  | { tipo: "link"; rotulo: string; href: string; download?: boolean }
  | { tipo: "acao"; rotulo: string; acao: AcaoDoDp2; campos: Record<string, string>; confirmar?: Confirmacao; perigo?: boolean }
  | { tipo: "janela"; rotulo: string; titulo: string; acao: AcaoDoDp2; rotuloDoBotao: string; ocultos: Record<string, string>; campos: React.ReactNode; confirmar?: Confirmacao };

/**
 * O "⋯" de uma linha das listas do DP (09/12/2026, MEL-1280, escolha X12 da
 * página de opções do DP): as ações raras da linha, com o Excluir em vermelho
 * por último — quem monta a lista põe na ordem. Era um botão à vista por ação
 * (Documento, Aceita, Recusada, Encerrar, Excluir) em cada linha. O resultado
 * vai no aviso rápido do canto, e a tela recarrega.
 */
export function MenuDeAcoesDaLinha({ itens, rotulo = "Mais ações" }: { itens: ItemDaLinha[]; rotulo?: string }) {
  const router = useRouter();
  const avisos = useToastSeHouver();
  const [pendente, comecar] = useTransition();
  const [perguntando, setPerguntando] = useState<Extract<ItemDaLinha, { tipo: "acao" }> | null>(null);
  const [janela, setJanela] = useState<Extract<ItemDaLinha, { tipo: "janela" }> | null>(null);

  const rodar = (item: Extract<ItemDaLinha, { tipo: "acao" }>) =>
    comecar(async () => {
      const fd = new FormData();
      for (const [k, v] of Object.entries(item.campos)) fd.set(k, v);
      try {
        const r = await item.acao(null, fd);
        if (r?.ok) avisos?.success(r.texto);
        else if (r) avisos?.error(r.texto);
      } catch {
        avisos?.error("Não deu para concluir. Recarregue a página e confira antes de tentar de novo.");
      }
      setPerguntando(null);
      router.refresh();
    });

  if (itens.length === 0) return null;
  return (
    <>
      <MenuDeMaisAcoes align="right" width={220} sempreMenu rotulo={rotulo}>
        {({ close }) => (
          <>
            {itens.map((item) =>
              item.tipo === "link" ? (
                <ItemDoMenu key={item.rotulo} href={item.href} download={item.download} onClick={close}>
                  {item.rotulo}
                </ItemDoMenu>
              ) : (
                <ItemDoMenu
                  key={item.rotulo}
                  danger={item.tipo === "acao" && item.perigo}
                  disabled={pendente}
                  onClick={() => {
                    close();
                    if (item.tipo === "janela") setJanela(item);
                    else if (item.confirmar) setPerguntando(item);
                    else rodar(item);
                  }}
                >
                  {item.rotulo}
                </ItemDoMenu>
              )
            )}
          </>
        )}
      </MenuDeMaisAcoes>
      {perguntando?.confirmar && (
        <ConfirmDialog
          open
          title={perguntando.confirmar.titulo}
          description={perguntando.confirmar.texto}
          confirmLabel={perguntando.confirmar.rotulo}
          destructive={perguntando.perigo}
          pending={pendente}
          onConfirm={() => rodar(perguntando)}
          onCancel={() => setPerguntando(null)}
        />
      )}
      {janela && (
        <JanelaDeAcaoDoDp2 acao={janela.acao} titulo={janela.titulo} rotulo={janela.rotuloDoBotao} aberta aoFechar={() => setJanela(null)} ocultos={janela.ocultos} confirmar={janela.confirmar}>
          {janela.campos}
        </JanelaDeAcaoDoDp2>
      )}
    </>
  );
}
