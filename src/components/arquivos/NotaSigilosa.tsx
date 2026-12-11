"use client";

// A nota sigilosa de um arquivo (11/12/2026, MIG-1120 passo C): o nome original
// que trazia uma senha, cifrado no banco. Só a Controladoria vê — para os
// outros setores este componente nem é montado.
//
// A nota só vem do servidor no clique em "Ver nota sigilosa" (ou em "Editar",
// que precisa do texto atual): é esse pedido que a Auditoria registra. Ao
// fechar a janela, o texto some da memória da tela.

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { KeyRound } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Aviso } from "@/components/ui/Aviso";
import { CampoForm } from "@/components/ui/CampoForm";
import { FormFooter } from "@/components/ui/FormFooter";
import { Textarea } from "@/components/ui/Textarea";
import { useToast } from "@/components/ui/Toast";
import { useConfirm } from "@/components/ui/useConfirm";
import { formatInstantDateTime } from "@/lib/format";
import { TAMANHO_MAXIMO_DA_NOTA } from "@/lib/drive/notaSigilosa";
import { salvarNotaSigilosa, verNotaSigilosa } from "@/app/(app)/arquivos/actions";

type Props = {
  arquivo: { id: string; nome: string; temNotaSigilosa?: boolean };
  /** "ver" mostra a nota; "editar" abre o campo (com o texto atual, quando há). */
  modo: "ver" | "editar";
  podeEditar: boolean;
  onClose: () => void;
};

type Carga = { estado: "carregando" } | { estado: "pronta"; texto: string | null; gravadaEm: string | null } | { estado: "erro"; erro: string };

const QUANDO: Intl.DateTimeFormatOptions = { dateStyle: "short", timeStyle: "short" };

export function DialogoDaNotaSigilosa({ arquivo, modo: modoInicial, podeEditar, onClose }: Props) {
  const router = useRouter();
  const toast = useToast();
  const { dialog: confirmacao, requestConfirm } = useConfirm();
  const [modo, setModo] = useState(modoInicial);
  // Sem nota, não há o que buscar: "Adicionar" abre o campo vazio, sem ir ao servidor.
  const precisaBuscar = !!arquivo.temNotaSigilosa;
  const [carga, setCarga] = useState<Carga>(precisaBuscar ? { estado: "carregando" } : { estado: "pronta", texto: null, gravadaEm: null });
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();

  useEffect(() => {
    if (!precisaBuscar) return;
    let vivo = true;
    verNotaSigilosa(arquivo.id).then((r) => {
      if (!vivo) return;
      if ("error" in r) {
        setCarga({ estado: "erro", erro: r.error });
        return;
      }
      setCarga({ estado: "pronta", texto: r.texto, gravadaEm: r.gravadaEm });
      setTexto(r.texto ?? "");
    });
    return () => {
      vivo = false;
    };
  }, [arquivo.id, precisaBuscar]);

  function salvar(novo: string, aviso: string) {
    setErro(null);
    startTransition(async () => {
      const r = await salvarNotaSigilosa(arquivo.id, novo);
      if ("error" in r) {
        setErro(r.error);
        return;
      }
      toast.success(aviso);
      onClose();
      router.refresh();
    });
  }

  const temNota = carga.estado === "pronta" && carga.texto !== null;
  const titulo = modo === "ver" ? "Nota sigilosa" : temNota ? "Editar nota sigilosa" : "Adicionar nota sigilosa";

  return (
    <Modal open onClose={() => !pendente && onClose()} title={titulo} maxWidth="max-w-lg">
      <div className="flex flex-col gap-4">
        <p className="text-ui text-fg-secondary truncate" data-dica={arquivo.nome}>
          {arquivo.nome}
        </p>
        <Aviso tom="neutro" icone={<KeyRound size={14} aria-hidden />}>
          Só a Controladoria vê esta nota. Cada abertura fica na Auditoria, sem o texto.
        </Aviso>

        {carga.estado === "carregando" && <p className="text-ui text-fg-muted">Abrindo a nota…</p>}
        {carga.estado === "erro" && <Aviso>{carga.erro}</Aviso>}

        {carga.estado === "pronta" && modo === "ver" && (
          <>
            <CampoForm
              label="Nota"
              htmlFor="nota-sigilosa-texto"
              helper={carga.gravadaEm ? `Gravada em ${formatInstantDateTime(new Date(carga.gravadaEm), QUANDO)}.` : undefined}
            >
              <Textarea id="nota-sigilosa-texto" value={carga.texto ?? ""} readOnly crescer rows={2} />
            </CampoForm>
            {/* Quem só vê (a Diretoria da Controladoria) fica com o "Fechar" como botão único. */}
            {podeEditar ? (
              <FormFooter pending={false} cancelLabel="Fechar" onCancel={onClose} submitLabel="Editar" onSubmit={() => setModo("editar")} />
            ) : (
              <FormFooter pending={false} submitLabel="Fechar" submitVariant="primary" onSubmit={onClose} />
            )}
          </>
        )}

        {carga.estado === "pronta" && modo === "editar" && (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              salvar(texto, texto.trim() ? "Nota sigilosa salva." : "Nota sigilosa apagada.");
            }}
          >
            <CampoForm
              label="Nota"
              htmlFor="nota-sigilosa-campo"
              helper={`Até ${TAMANHO_MAXIMO_DA_NOTA} caracteres. Deixe em branco para apagar a nota.`}
            >
              <Textarea
                id="nota-sigilosa-campo"
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                maxLength={TAMANHO_MAXIMO_DA_NOTA}
                rows={3}
                crescer
                autoFocus
                autoComplete="off"
                spellCheck={false}
              />
            </CampoForm>
            <FormFooter
              pending={pendente}
              onCancel={onClose}
              erro={erro}
              submitDisabled={!temNota && !texto.trim()}
              secundaria={
                temNota
                  ? {
                      rotulo: "Apagar a nota",
                      variant: "danger",
                      onClick: () =>
                        requestConfirm(
                          {
                            title: "Apagar a nota sigilosa?",
                            description: "O arquivo continua. A nota não volta depois de apagada.",
                            confirmLabel: "Apagar a nota",
                            destructive: true,
                          },
                          async () => salvar("", "Nota sigilosa apagada.")
                        ),
                    }
                  : undefined
              }
            />
          </form>
        )}
      </div>
      {confirmacao}
    </Modal>
  );
}
