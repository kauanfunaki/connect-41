"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CirclePause, CircleX, Hourglass, Play, Ban } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Modal } from "@/components/ui/Modal";
import { ItemDoMenu } from "@/components/ui/Popover";
import { Selo, type TomDoSelo } from "@/components/ui/Selo";
import { SeloComMenu } from "@/components/ui/SeloComMenu";
import { useToast } from "@/components/ui/Toast";
import { Textarea } from "@/components/ui/Textarea";
import { ROTULO_DA_ACAO, type AcaoDeSituacao, type StatusDoProcesso } from "@/lib/societario/processo";
import type { ProcessoState } from "@/app/(app)/processos/actions";
import { Aviso } from "@/components/ui/Aviso";
import { RodapeDaJanela } from "@/components/ui/RodapeDaJanela";

/** Pausam o processo: vêm antes no menu. */
type Pausa = "aguardar_cliente" | "suspender";
/** Encerram o processo sem conclusão: no fim do menu, em vermelho, com confirmação. */
type Encerramento = "indeferir" | "cancelar";

const MIN_MOTIVO = 3;

const PAUSA: Record<Pausa, { titulo: string; texto: string; exemplo: string }> = {
  aguardar_cliente: {
    titulo: "Esperar o cliente",
    texto: "O processo sai da frente da fila até alguém retomar. O cliente vê o motivo no portal.",
    exemplo: "Ex.: contrato social assinado pelos três sócios",
  },
  suspender: {
    titulo: "Suspender o processo",
    texto: "Parado sem previsão de volta. O cliente vê o motivo no portal.",
    exemplo: "Ex.: cliente pediu para esperar a venda do imóvel",
  },
};

const ENCERRAMENTO: Record<Encerramento, { titulo: string; texto: string; confirmar: string; exemplo: string }> = {
  indeferir: {
    titulo: "Indeferir o processo?",
    texto:
      "Use quando o órgão negou em definitivo. O processo é encerrado sem conclusão e o cliente vê o motivo no portal. Dá para retomar se foi engano.",
    confirmar: "Indeferir",
    exemplo: "Ex.: viabilidade negada — atividade não permitida no zoneamento",
  },
  cancelar: {
    titulo: "Cancelar o processo?",
    texto:
      "O processo é encerrado sem conclusão e o cliente vê o motivo no portal. Dá para retomar se foi engano.",
    confirmar: "Cancelar o processo",
    exemplo: "Ex.: cliente desistiu da abertura",
  },
};

const ICONE: Record<AcaoDeSituacao, React.ReactNode> = {
  aguardar_cliente: <Hourglass size={14} />,
  suspender: <CirclePause size={14} />,
  retomar: <Play size={14} />,
  indeferir: <Ban size={14} />,
  cancelar: <CircleX size={14} />,
};

/** As ações que fazem sentido a partir do status atual — as mesmas que `transicaoDeSituacao` aceita. */
function acoesPara(status: StatusDoProcesso): AcaoDeSituacao[] {
  if (status === "CONCLUIDO") return [];
  if (status === "CANCELADO" || status === "INDEFERIDO") return ["retomar"];
  const pausado = status === "AGUARDANDO_CLIENTE" || status === "SUSPENSO";
  return [
    ...(pausado ? (["retomar"] as const) : []),
    ...(status !== "AGUARDANDO_CLIENTE" ? (["aguardar_cliente"] as const) : []),
    ...(status !== "SUSPENSO" ? (["suspender"] as const) : []),
    "indeferir",
    "cancelar",
  ];
}

/** No menu, sem o resto da tela em volta, o verbo diz de quê. */
const ROTULO_NO_MENU: Partial<Record<AcaoDeSituacao, string>> = { indeferir: "Marcar como indeferido", cancelar: "Cancelar o processo" };

const ehEncerramento = (a: AcaoDeSituacao): a is Encerramento => a === "indeferir" || a === "cancelar";

/**
 * Pausar, encerrar sem conclusão ou retomar o processo. Toda ação menos
 * "retomar" pede motivo, que o cliente também lê no portal — por isso o
 * exemplo em cada janela é escrito para ele entender.
 *
 * A situação é o botão (17/12/2026, escolha do Kauan na página dos topos,
 * MEL-1416): o selo da linha de dados abre o menu com o que muda a situação —
 * era uma segunda fileira de botões abaixo do cabeçalho. As duas que encerram
 * ("Indeferir" e "Cancelar") vêm por último, em vermelho, e abrem a confirmação
 * destrutiva com o motivo dentro (08/10/2026 — 11A). Processo concluído não
 * muda: fica só o selo.
 */
export function SituacaoDoProcesso({
  processoId,
  status,
  rotulo,
  tom,
  mudar,
}: {
  processoId: string;
  status: StatusDoProcesso;
  /** A situação como a fila a mostra ("Em exigência" vem dos protocolos, não do status). */
  rotulo: string;
  tom: TomDoSelo;
  mudar: (processId: string, acao: AcaoDeSituacao, motivo: string) => Promise<ProcessoState>;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pausa, setPausa] = useState<Pausa | null>(null);
  const [encerramento, setEncerramento] = useState<Encerramento | null>(null);
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();
  const motivoDoEncerramento = useRef<HTMLTextAreaElement>(null);

  // A confirmação põe o foco no botão de confirmar (o Enter é a ação
  // esperada). Aqui o esperado é escrever o motivo, que é obrigatório: o efeito
  // do pai roda depois do da confirmação e devolve o foco ao campo.
  useEffect(() => {
    if (encerramento) motivoDoEncerramento.current?.focus();
  }, [encerramento]);

  const acoes = acoesPara(status);
  if (acoes.length === 0) return <Selo tom={tom}>{rotulo}</Selo>;

  function fechar() {
    setPausa(null);
    setEncerramento(null);
    setMotivo("");
    setErro(null);
  }

  function executar(a: AcaoDeSituacao, texto: string) {
    setErro(null);
    startTransition(async () => {
      const r = await mudar(processoId, a, texto);
      // "Retomar" não abre janela: o erro dele vai no aviso do canto.
      if (r?.error) {
        if (a === "retomar") toast.error(r.error);
        else setErro(r.error);
      } else {
        fechar();
        router.refresh();
      }
    });
  }

  return (
    <>
      <SeloComMenu rotulo={rotulo} tom={tom} disabled={pendente}>
        {({ close }) => (
          <div className="flex flex-col">
            {acoes.map((a, n) => (
              <div key={a} className={ehEncerramento(a) && n > 0 && !ehEncerramento(acoes[n - 1]) ? "mt-1 border-t border-border-soft pt-1" : undefined}>
                <ItemDoMenu
                  danger={ehEncerramento(a)}
                  icone={ICONE[a]}
                  disabled={pendente}
                  onClick={() => {
                    close();
                    setErro(null);
                    if (a === "retomar") executar(a, "");
                    else if (ehEncerramento(a)) setEncerramento(a);
                    else setPausa(a);
                  }}
                >
                  {ROTULO_NO_MENU[a] ?? ROTULO_DA_ACAO[a]}
                </ItemDoMenu>
              </div>
            ))}
          </div>
        )}
      </SeloComMenu>

      <Modal open={pausa !== null} onClose={() => !pendente && fechar()} title={pausa ? PAUSA[pausa].titulo : undefined}>
        {pausa && (
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              executar(pausa, motivo);
            }}
          >
            <p className="text-ui text-fg-secondary">{PAUSA[pausa].texto}</p>
            <CampoForm label="Motivo" htmlFor="motivo-da-situacao" required>
              <Textarea
                id="motivo-da-situacao"
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                maxLength={300}
                rows={3}
                placeholder={PAUSA[pausa].exemplo}
                autoFocus
              />
            </CampoForm>
            {erro && <Aviso>{erro}</Aviso>}
            {/* "Voltar", e não "Cancelar": o processo tem a ação "Cancelar". */}
            <RodapeDaJanela>
              <Button type="button" variant="secondary" disabled={pendente} onClick={fechar}>
                Voltar
              </Button>
              <Button type="submit" disabled={motivo.trim().length < MIN_MOTIVO} loading={pendente}>
                Confirmar
              </Button>
            </RodapeDaJanela>
          </form>
        )}
      </Modal>

      {/* A confirmação do sistema, destrutiva, com o motivo dentro. "Voltar"
          no lugar de "Cancelar" pelo mesmo motivo da janela de pausa. */}
      <ConfirmDialog
        open={encerramento !== null}
        title={encerramento ? ENCERRAMENTO[encerramento].titulo : ""}
        description={encerramento ? ENCERRAMENTO[encerramento].texto : undefined}
        confirmLabel={encerramento ? ENCERRAMENTO[encerramento].confirmar : undefined}
        cancelLabel="Voltar"
        pendingLabel="Encerrando…"
        destructive
        pending={pendente}
        error={erro}
        onCancel={fechar}
        onConfirm={() => {
          if (!encerramento) return;
          // O mesmo mínimo que desabilita o "Confirmar" da pausa; a confirmação
          // não tem botão desabilitado, então avisa e volta ao campo.
          if (motivo.trim().length < MIN_MOTIVO) {
            setErro("Diga o motivo.");
            motivoDoEncerramento.current?.focus();
            return;
          }
          executar(encerramento, motivo);
        }}
      >
        {encerramento && (
          <CampoForm label="Motivo" htmlFor="motivo-do-encerramento" required>
            <Textarea
              ref={motivoDoEncerramento}
              id="motivo-do-encerramento"
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              maxLength={300}
              rows={3}
              placeholder={ENCERRAMENTO[encerramento].exemplo}
            />
          </CampoForm>
        )}
      </ConfirmDialog>
    </>
  );
}

/** "Retomar", ao lado do motivo do processo parado: é o que se espera fazer ali. */
export function RetomarProcesso({
  processoId,
  mudar,
}: {
  processoId: string;
  mudar: (processId: string, acao: AcaoDeSituacao, motivo: string) => Promise<ProcessoState>;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pendente, startTransition] = useTransition();
  return (
    <Button
      size="sm"
      loading={pendente}
      loadingLabel="Retomando…"
      onClick={() =>
        startTransition(async () => {
          const r = await mudar(processoId, "retomar", "");
          if (r?.error) toast.error(r.error);
          else router.refresh();
        })
      }
    >
      {ICONE.retomar} {ROTULO_DA_ACAO.retomar}
    </Button>
  );
}
