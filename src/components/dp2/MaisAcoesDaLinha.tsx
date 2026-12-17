"use client";

import { useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { CalendarClock, Download, FolderInput, ListChecks, RotateCcw, Trash2, Merge } from "lucide-react";
import { ItemDoMenu } from "@/components/ui/Popover";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToastSeHouver } from "@/components/ui/Toast";
import { baixarPelaApi } from "@/components/dp2/FormularioDeDownload";
import { chamarComSessao } from "@/lib/auth/sessaoNaAcao";
import type { AcaoDoDp2, EstadoDoDp2 } from "@/components/dp2/Formulario";

/** Os ícones do menu por nome: o servidor não passa componente para o cliente. */
const ICONES = { baixar: <Download />, guardar: <FolderInput />, conferir: <ListChecks />, data: <CalendarClock />, refazer: <RotateCcw />, unificar: <Merge />, excluir: <Trash2 /> } as const;

export type ItemDaLinha =
  /** Abre uma janela ou outra tela (o "Acertar a data do pagamento", o "Unificar com…"). */
  | { rotulo: string; href: string; icone?: keyof typeof ICONES }
  /** Baixa o PDF da rota na mesma tela; a recusa vai no aviso rápido (17/12/2026, FUN-1276). */
  | { rotulo: string; baixar: string; icone?: keyof typeof ICONES }
  /** Roda a ação com os campos dados; o resultado vai no aviso rápido. */
  | {
      rotulo: string;
      acao: AcaoDoDp2;
      campos: Record<string, string>;
      icone?: keyof typeof ICONES;
      /** O que apaga: vermelho e por último (X12). */
      perigo?: boolean;
      confirmar?: { titulo: string; texto: string; rotulo: string };
    };

/**
 * O "⋯" da linha das listas do DP (09/12/2026, MEL-1280, escolhas X12, FER3 e
 * RES3): a linha abre o registro, e as ações raras (Acertar a data, Refazer,
 * Unificar com…) e o Excluir, em vermelho e por último, ficam aqui. Era um
 * botão Excluir à vista em cada linha e um formulário "Acertar a data" solto
 * embaixo da lista, com um seletor de qual registro.
 *
 * Fica por cima do link que cobre a linha (`relative z-10`): abrir o menu não
 * abre o registro.
 */
export function MaisAcoesDaLinha({ itens, rotulo = "Mais ações" }: { itens: ItemDaLinha[]; rotulo?: string }) {
  const [perguntando, setPerguntando] = useState<number | null>(null);
  const [rodando, iniciar] = useTransition();
  const avisos = useToastSeHouver();
  if (itens.length === 0) return null;

  function rodar(i: number) {
    const item = itens[i];
    if (!("acao" in item)) return;
    const dados = new FormData();
    for (const [k, v] of Object.entries(item.campos)) dados.set(k, v);
    iniciar(async () => {
      const r: EstadoDoDp2 = await chamarComSessao(() => item.acao(null, dados), {
        renovar: () => fetch("/api/auth/refresh", { method: "POST" }).then((x) => x.ok),
        falha: (texto) => ({ ok: false, texto }),
        repassar: unstable_rethrow,
      });
      setPerguntando(null);
      if (!r) return;
      if (r.ok) avisos?.success(r.texto);
      else avisos?.error(r.texto);
    });
  }

  const aberto = perguntando !== null ? itens[perguntando] : null;
  const confirmar = aberto && "acao" in aberto ? aberto.confirmar : undefined;
  return (
    <span className="relative z-10 inline-flex">
      <MenuDeMaisAcoes rotulo={rotulo} align="right" width={220} sempreMenu>
        {({ close }) => (
          <>
            {itens.map((item, i) =>
              "href" in item ? (
                <ItemDoMenu key={item.rotulo} href={item.href} icone={item.icone ? ICONES[item.icone] : undefined} onClick={close}>
                  {item.rotulo}
                </ItemDoMenu>
              ) : "baixar" in item ? (
                <ItemDoMenu
                  key={item.rotulo}
                  icone={ICONES[item.icone ?? "baixar"]}
                  onClick={() => {
                    close();
                    void baixarPelaApi(item.baixar).then((erro) => {
                      if (erro) avisos?.error(erro);
                    });
                  }}
                >
                  {item.rotulo}
                </ItemDoMenu>
              ) : (
                <ItemDoMenu
                  key={item.rotulo}
                  danger={item.perigo}
                  disabled={rodando}
                  icone={item.icone ? ICONES[item.icone] : undefined}
                  onClick={() => {
                    close();
                    if (item.confirmar) setPerguntando(i);
                    else rodar(i);
                  }}
                >
                  {item.rotulo}
                </ItemDoMenu>
              ),
            )}
          </>
        )}
      </MenuDeMaisAcoes>
      {confirmar && perguntando !== null && (
        <ConfirmDialog
          open
          title={confirmar.titulo}
          description={confirmar.texto}
          confirmLabel={confirmar.rotulo}
          destructive={"perigo" in aberto! && aberto.perigo}
          pending={rodando}
          onConfirm={() => rodar(perguntando)}
          onCancel={() => setPerguntando(null)}
        />
      )}
    </span>
  );
}
