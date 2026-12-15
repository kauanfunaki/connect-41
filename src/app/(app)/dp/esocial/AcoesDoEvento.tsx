"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Ban, Download, Eye, FileCheck2, Trash2 } from "lucide-react";
import { ItemDoMenu } from "@/components/ui/Popover";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { Modal } from "@/components/ui/Modal";
import { FormFooter } from "@/components/ui/FormFooter";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { CampoForm } from "@/components/ui/CampoForm";
import { Input } from "@/components/ui/Input";
import { useToastSeHouver } from "@/components/ui/Toast";
import type { EstadoDoDp2 } from "@/components/dp2/Formulario";
import { descartarEventoEsocialAction, excluirNoEsocialAction, registrarReciboEsocialAction } from "@/app/(app)/dp/actions";

/**
 * O "⋯" da linha da fila do eSocial (09/12/2026, MEL-1280, escolha E4): Ver e
 * Baixar o XML, "Registrar recibo manualmente" (janela pequena; com o
 * Assinador o recibo volta sozinho, então é raro) e "Excluir no eSocial
 * (S-3000)", em vermelho e por último, com confirmação. O que ainda não foi
 * enviado tem, no lugar, "Descartar evento" (BUG-1365). Antes o campo do recibo
 * ficava dentro da célula, e o XML eram dois links soltos.
 */
export function AcoesDoEvento({
  eventoId,
  tipo,
  registrarRecibo,
  descartar,
  excluir,
}: {
  eventoId: string;
  tipo: string;
  /** Pronto ou enviado, e quem abre pode agir. */
  registrarRecibo: boolean;
  /** O texto da confirmação do descarte; nulo quando o evento já foi enviado ou quem abre não pode agir. */
  descartar: string | null;
  /** Aceito, de tipo que o S-3000 exclui, e quem abre pode agir. */
  excluir: boolean;
}) {
  const router = useRouter();
  const avisos = useToastSeHouver();
  const [recibo, setRecibo] = useState(false);
  const [perguntando, setPerguntando] = useState<"descartar" | "excluir" | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erroDaAcao, setErroDaAcao] = useState<string | null>(null);
  const xml = `/api/dp2/esocial/${eventoId}`;

  const confirmar = async (acao: typeof excluirNoEsocialAction, falha: string) => {
    setOcupado(true);
    setErroDaAcao(null);
    try {
      const dados = new FormData();
      dados.set("eventoId", eventoId);
      const r = await acao(null, dados);
      if (r?.ok) {
        setPerguntando(null);
        avisos?.success(r.texto);
        router.refresh();
      } else setErroDaAcao(r?.texto ?? falha);
    } catch {
      setErroDaAcao(`${falha} Tente de novo.`);
    } finally {
      setOcupado(false);
    }
  };

  return (
    <>
      <MenuDeMaisAcoes rotulo={`Ações do ${tipo}`} width={240} sempreMenu>
        {({ close }) => (
          <>
            <ItemDoMenu
              icone={<Eye />}
              onClick={() => {
                close();
                window.open(xml, "_blank", "noopener");
              }}
            >
              Ver XML
            </ItemDoMenu>
            <ItemDoMenu icone={<Download />} href={`${xml}?baixar=1`} download onClick={close}>
              Baixar XML
            </ItemDoMenu>
            {registrarRecibo && (
              <ItemDoMenu
                icone={<FileCheck2 />}
                onClick={() => {
                  close();
                  setRecibo(true);
                }}
              >
                Registrar recibo manualmente
              </ItemDoMenu>
            )}
            {descartar && (
              <ItemDoMenu
                icone={<Ban />}
                danger
                onClick={() => {
                  close();
                  setPerguntando("descartar");
                }}
              >
                Descartar evento
              </ItemDoMenu>
            )}
            {excluir && (
              <ItemDoMenu
                icone={<Trash2 />}
                danger
                onClick={() => {
                  close();
                  setPerguntando("excluir");
                }}
              >
                Excluir no eSocial (S-3000)
              </ItemDoMenu>
            )}
          </>
        )}
      </MenuDeMaisAcoes>
      {recibo && <JanelaDoRecibo eventoId={eventoId} tipo={tipo} fechar={() => setRecibo(false)} />}
      <ConfirmDialog
        open={perguntando === "descartar"}
        title={`Descartar este ${tipo}?`}
        description={descartar ?? undefined}
        confirmLabel="Descartar evento"
        pendingLabel="Descartando…"
        destructive
        pending={ocupado}
        error={erroDaAcao}
        onConfirm={() => void confirmar(descartarEventoEsocialAction, "Não deu para descartar o evento.")}
        onCancel={() => {
          setPerguntando(null);
          setErroDaAcao(null);
        }}
      />
      <ConfirmDialog
        open={perguntando === "excluir"}
        title={`Excluir este ${tipo} no eSocial?`}
        description={`Gera o S-3000 com o recibo deste evento, para assinar e enviar. Quando o S-3000 for aceito, este evento fica como excluído${tipo === "S-2399" ? ", e a saída que ele gravou sai da ficha" : ""}.`}
        confirmLabel="Gerar o S-3000"
        pendingLabel="Gerando…"
        destructive
        pending={ocupado}
        error={erroDaAcao}
        onConfirm={() => void confirmar(excluirNoEsocialAction, "Não deu para gerar o S-3000.")}
        onCancel={() => {
          setPerguntando(null);
          setErroDaAcao(null);
        }}
      />
    </>
  );
}

function JanelaDoRecibo({ eventoId, tipo, fechar }: { eventoId: string; tipo: string; fechar: () => void }) {
  const router = useRouter();
  const avisos = useToastSeHouver();
  const [estado, enviar, enviando] = useActionState<EstadoDoDp2, FormData>(registrarReciboEsocialAction, null);
  const visto = useRef<EstadoDoDp2>(null);
  useEffect(() => {
    if (!estado?.ok || visto.current === estado) return;
    visto.current = estado;
    avisos?.success(estado.texto);
    fechar();
    router.refresh();
  }, [estado, avisos, fechar, router]);
  return (
    <Modal open onClose={fechar} title="Registrar recibo manualmente" maxWidth="max-w-md">
      <p className="text-helper text-fg-muted -mt-1 mb-3">Para o {tipo} transmitido fora do Assinador: o recibo que o eSocial deu marca o evento como aceito.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const dados = new FormData(e.currentTarget);
          startTransition(() => enviar(dados));
        }}
      >
        <input type="hidden" name="eventoId" value={eventoId} />
        <CampoForm label="Recibo" htmlFor={`recibo-${eventoId}`}>
          <Input id={`recibo-${eventoId}`} name="recibo" placeholder="1.2.0000000000000000000" required autoFocus />
        </CampoForm>
        <FormFooter fixo="modal" pending={enviando} submitLabel="Registrar o recibo" pendingLabel="Registrando…" onCancel={fechar} erro={estado && !estado.ok ? estado.texto : undefined} />
      </form>
    </Modal>
  );
}
