"use client";

import { useId, useState, useTransition } from "react";
import { PencilLine } from "lucide-react";
import type { HandoffPriority } from "@/generated/prisma/enums";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { CampoForm } from "@/components/ui/CampoForm";
import { CampoData } from "@/components/ui/CampoData";
import { erroDoPrazo } from "@/lib/handoffPrazo";
import { hojeIso } from "@/lib/datas/calendario";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { MentionTextarea, type MentionUser } from "@/components/transferencias/MentionTextarea";
import { editarTransferencia } from "@/app/(app)/transferencias/actions";
import { ASSUNTO_MAXIMO, HANDOFF_PRIORITY_OPTIONS } from "@/lib/handoffs";
import { NIVEL_DAS_TRANSFERENCIAS } from "@/lib/prioridade";
import { BandeiraDaPrioridade } from "@/components/ui/Prioridade";
import { RodapeDaJanela } from "@/components/ui/RodapeDaJanela";

/** `prazo` é "AAAA-MM-DD", ou "" sem prazo. */
type Dados = { subject: string; description: string; priority: HandoffPriority; prazo: string };

type Props = {
  handoffId: string;
  inicial: Dados;
  pessoas: MentionUser[];
  /**
   * O campo do prazo (02/12/2026, melhoria-959), com o rótulo do modelo: só
   * quando a transferência tem prazo ou o modelo dela pede data-limite.
   */
  prazo: { rotulo: string } | null;
};

/**
 * "Editar" no cabeçalho da transferência aberta (10/11/2026, pedido do
 * Kauan): assunto, descrição e prioridade, numa janela — e o prazo, desde
 * 02/12/2026 (melhoria-959), quando a transferência tem um. Fica com quem pediu, a
 * coordenação do setor de origem e o administrador (quem decide aparece na
 * página). A mudança vira um item da Atividade. Fechar com algo alterado
 * pergunta antes, como no "Editar dados" dos Chamados.
 */
export function EditarTransferencia({ handoffId, inicial, pessoas, prazo }: Props) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <Button type="button" variant="secondary" className="max-sm:h-11" onClick={() => setAberto(true)}>
        <PencilLine size={14} aria-hidden />
        Editar
      </Button>
      {/* Monta só quando abre: cada abertura parte dos dados atuais. */}
      {aberto && <JanelaDeEdicao handoffId={handoffId} inicial={inicial} pessoas={pessoas} prazo={prazo} onFechar={() => setAberto(false)} />}
    </>
  );
}

function JanelaDeEdicao({ handoffId, inicial, pessoas, prazo, onFechar }: Props & { onFechar: () => void }) {
  const toast = useToast();
  const idDoAssunto = useId();
  const idDaDescricao = useId();
  const idDoPrazo = useId();
  const [dados, setDados] = useState<Dados>(inicial);
  const [erro, setErro] = useState<string | null>(null);
  const [descartar, setDescartar] = useState(false);
  const [pendente, iniciar] = useTransition();
  const mudou =
    dados.subject.trim() !== inicial.subject.trim() ||
    dados.description.trim() !== inicial.description.trim() ||
    dados.priority !== inicial.priority ||
    dados.prazo !== inicial.prazo;

  function pedirParaFechar() {
    if (pendente) return;
    if (mudou) setDescartar(true);
    else onFechar();
  }

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!mudou) return;
    if (!dados.subject.trim()) {
      setErro("Escreva o assunto.");
      return;
    }
    // O prazo novo não pode ser de um dia que já passou; o que já estava gravado vale.
    const erroPrazo = prazo && dados.prazo !== inicial.prazo ? erroDoPrazo(dados.prazo, hojeIso()) : null;
    if (erroPrazo) {
      setErro(erroPrazo);
      return;
    }
    setErro(null);
    iniciar(async () => {
      const r = await editarTransferencia(handoffId, {
        subject: dados.subject,
        description: dados.description,
        priority: dados.priority,
        ...(prazo ? { prazo: dados.prazo } : {}),
      });
      if (r.ok) {
        toast.success("Transferência atualizada.");
        onFechar();
      } else setErro(r.erro);
    });
  }

  return (
    <>
      <Modal open onClose={pedirParaFechar} title="Editar a transferência" maxWidth="max-w-2xl">
        <form onSubmit={salvar} className="space-y-5">
          <p className="text-ui text-fg-secondary">A mudança vale para todos os setores desta transferência e fica na Atividade.</p>
          <fieldset disabled={pendente} className="space-y-5">
            <CampoForm label="Assunto" htmlFor={idDoAssunto} required>
              <Input
                id={idDoAssunto}
                value={dados.subject}
                maxLength={ASSUNTO_MAXIMO}
                onChange={(e) => setDados({ ...dados, subject: e.target.value })}
              />
            </CampoForm>
            <div className="flex flex-col gap-1.5">
              <span className="text-label font-medium leading-5 text-fg">Prioridade</span>
              <SegmentedControl
                label="Prioridade"
                tocavel
                active={dados.priority}
                onChange={(priority) => setDados({ ...dados, priority })}
                className="self-start"
                // A bandeira do nível em cada segmento (05/12/2026, MEL-1067), no
                // lugar da cor de cada prioridade; o escolhido acende no azul de valor gravado.
                tone="brand"
                items={HANDOFF_PRIORITY_OPTIONS.map((o) => ({ key: o.value, label: o.label, icon: <BandeiraDaPrioridade nivel={NIVEL_DAS_TRANSFERENCIAS[o.value]} /> }))}
              />
            </div>
            {prazo && (
              <CampoForm label={prazo.rotulo} htmlFor={idDoPrazo} helper="Deixe em branco para ficar sem prazo." className="sm:max-w-xs">
                <CampoData id={idDoPrazo} value={dados.prazo} onChange={(v) => setDados({ ...dados, prazo: v })} />
              </CampoForm>
            )}
            <div className="flex flex-col gap-1.5">
              <label htmlFor={idDaDescricao} className="text-label font-medium leading-5 text-fg">
                Descrição
              </label>
              <MentionTextarea
                id={idDaDescricao}
                rows={6}
                crescer
                value={dados.description}
                onChange={(description) => setDados({ ...dados, description })}
                users={pessoas}
                placeholder="O que os setores precisam saber. Use @ para mencionar alguém."
              />
            </div>
          </fieldset>
          {erro && (
            <p role="alert" className="rounded-md bg-danger/8 p-3 text-ui text-danger-fg">
              {erro}
            </p>
          )}
          <RodapeDaJanela>
            {!mudou && <span className="mr-auto text-helper text-fg-muted">Nada alterado ainda.</span>}
            <Button type="button" variant="secondary" disabled={pendente} onClick={pedirParaFechar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={!mudou} loading={pendente} loadingLabel="Salvando…">
              Salvar
            </Button>
          </RodapeDaJanela>
        </form>
      </Modal>
      <ConfirmDialog
        open={descartar}
        title="Descartar as alterações?"
        description="O que você mudou na transferência ainda não foi salvo."
        confirmLabel="Descartar alterações"
        cancelLabel="Continuar editando"
        destructive
        onConfirm={() => {
          setDescartar(false);
          onFechar();
        }}
        onCancel={() => setDescartar(false)}
      />
    </>
  );
}
