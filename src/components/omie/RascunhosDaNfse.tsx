"use client";

import { createContext, useContext, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FilePen, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { ItemDoMenu } from "@/components/ui/Popover";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { useToast } from "@/components/ui/Toast";
import { ListaComTitulo } from "@/components/shared/ListaComTitulo";
import { formatarReaisDeCentavos, formatInstantDateTime } from "@/lib/format";
import type { RascunhoDaNfse } from "@/lib/integracoes/omie/rascunhoDaNfse";
import { excluirRascunhoAction } from "@/app/(app)/emitir-nfse/actions";

// Os rascunhos da Nova NFS-e na tela (09/12/2026, MEL-1292). A lista mora no
// corpo da página e a janela da Nova NFS-e no botão do cabeçalho: o
// "Continuar" de uma linha chega à janela por este contexto, que a janela
// registra ao montar.

type AbrirRascunho = (r: RascunhoDaNfse) => void;
type Contexto = { registrar: (f: AbrirRascunho | null) => void; abrir: AbrirRascunho };

const ContextoDosRascunhos = createContext<Contexto | null>(null);

export function ProvedorDosRascunhos({ children }: { children: React.ReactNode }) {
  const abrirRef = useRef<AbrirRascunho | null>(null);
  const valor = useMemo<Contexto>(
    () => ({
      registrar: (f) => {
        abrirRef.current = f;
      },
      abrir: (r) => abrirRef.current?.(r),
    }),
    []
  );
  return <ContextoDosRascunhos.Provider value={valor}>{children}</ContextoDosRascunhos.Provider>;
}

export function useRascunhos(): Contexto | null {
  return useContext(ContextoDosRascunhos);
}

function quando(d: Date): string {
  return formatInstantDateTime(new Date(d), { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

/**
 * A lista "Rascunhos" acima das emissões: um por linha, com o tomador, o
 * serviço, o valor e quem salvou por último; "Continuar" abre a Nova NFS-e
 * preenchida, e "Excluir rascunho" fica no "⋯" (o que apaga não fica à vista).
 * Sem rascunho, a lista não aparece.
 */
export function RascunhosDaNfse({ rascunhos }: { rascunhos: RascunhoDaNfse[] }) {
  const ctx = useRascunhos();
  const router = useRouter();
  const toast = useToast();
  const [excluindo, setExcluindo] = useState<RascunhoDaNfse | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();

  if (rascunhos.length === 0) return null;

  function confirmarExclusao() {
    if (!excluindo) return;
    const alvo = excluindo;
    setErro(null);
    startTransition(async () => {
      const r = await excluirRascunhoAction(alvo.id);
      if (!r.ok) {
        setErro(r.erro);
        return;
      }
      setExcluindo(null);
      toast.success("Rascunho excluído.");
      router.refresh();
    });
  }

  return (
    <>
      <ListaComTitulo
        titulo="Rascunhos"
        contagem={rascunhos.length}
        rotuloDaContagem={rascunhos.length === 1 ? "1 rascunho" : `${rascunhos.length} rascunhos`}
        className="mb-4"
      >
        <ul className="divide-y divide-border">
          {rascunhos.map((r) => {
            const nome = r.tomadorNome ?? "Sem tomador";
            return (
              <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="break-words text-ui font-medium text-fg">{nome}</div>
                  <div className="break-words text-helper text-fg-muted">
                    {[r.servicoDescricao ?? "Sem serviço", r.valorCentavos !== null ? formatarReaisDeCentavos(r.valorCentavos) : null].filter(Boolean).join(" · ")}
                  </div>
                  <div className="text-helper text-fg-muted">
                    salvo em {quando(r.atualizadoEm)} por {r.atualizadoPor}
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <Button variant="secondary" size="sm" onClick={() => ctx?.abrir(r)} disabled={!ctx}>
                    <FilePen size={14} aria-hidden /> Continuar
                  </Button>
                  <MenuDeMaisAcoes rotulo={`Mais ações do rascunho de ${nome}`} align="right" width={200}>
                    {({ close }) => (
                      <ItemDoMenu
                        icone={<Trash2 />}
                        danger
                        onClick={() => {
                          close();
                          setErro(null);
                          setExcluindo(r);
                        }}
                      >
                        Excluir rascunho
                      </ItemDoMenu>
                    )}
                  </MenuDeMaisAcoes>
                </div>
              </li>
            );
          })}
        </ul>
      </ListaComTitulo>
      <ConfirmDialog
        open={excluindo !== null}
        title="Excluir o rascunho?"
        description={
          excluindo
            ? `O rascunho de ${excluindo.tomadorNome ?? "sem tomador"}, salvo em ${quando(excluindo.atualizadoEm)} por ${excluindo.atualizadoPor}, sai da lista de todos do setor. Nada foi enviado ao Omie, e não há como recuperar o preenchimento.`
            : undefined
        }
        confirmLabel="Excluir rascunho"
        pendingLabel="Excluindo…"
        destructive
        pending={pendente}
        error={erro}
        onConfirm={confirmarExclusao}
        onCancel={() => setExcluindo(null)}
      />
    </>
  );
}
