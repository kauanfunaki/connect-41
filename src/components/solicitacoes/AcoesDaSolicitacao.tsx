"use client";

import { useState, useTransition } from "react";
import { CheckCircle2, Forward, Hand, RotateCcw, XCircle } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ItemDoMenu } from "@/components/ui/Popover";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { Modal } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import { Textarea } from "@/components/ui/Textarea";
import { CampoForm } from "@/components/ui/CampoForm";
import { Aviso } from "@/components/ui/Aviso";
import { useConfirm } from "@/components/ui/useConfirm";
import {
  assumirSolicitacao,
  cancelarSolicitacao,
  concluirSolicitacao,
  encaminharSolicitacao,
  reabrirSolicitacao,
  type Resultado,
} from "@/app/(app)/solicitacoes/actions";
import { emAberto, type StatusDaSolicitacao } from "@/lib/solicitacoes/regras";
import { RodapeDaJanela } from "@/components/ui/RodapeDaJanela";

/** As ações que o status permite: assumir, encaminhar, concluir, cancelar (no "⋯") — ou reabrir. */
export function AcoesDaSolicitacao({
  id,
  status,
  souResponsavel,
  setorAtual,
  setores,
  noPainel = false,
}: {
  id: string;
  status: StatusDaSolicitacao;
  souResponsavel: boolean;
  setorAtual: string;
  setores: { code: string; label: string }[];
  /** No painel ao lado da conversa (06/12/2026, MEL-1138): alinhadas à esquerda, como o resto da ficha. */
  noPainel?: boolean;
}) {
  const { dialog, requestConfirm } = useConfirm();
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [encaminhando, setEncaminhando] = useState(false);
  const [pendente, startTransition] = useTransition();

  function executar(acao: (id: string) => Promise<Resultado>) {
    return async () => {
      const r = await acao(id);
      // O useConfirm mostra o erro lançado dentro do próprio diálogo.
      if ("error" in r) {
        setErro(r.error);
        throw new Error(r.error);
      }
      setErro(null);
      setAviso(r.aviso ?? null);
    };
  }

  const outros = setores.filter((s) => s.code !== setorAtual);

  return (
    <div className={`flex flex-col gap-1.5 ${noPainel ? "items-stretch" : "items-end"}`}>
      <div className={`flex flex-wrap items-center gap-2 ${noPainel ? "justify-start" : "justify-end"}`}>
        {emAberto(status) ? (
          <>
            {!souResponsavel && (
              <Button
                size="sm"
                variant="secondary"
                disabled={pendente}
                onClick={() =>
                  startTransition(async () => {
                    const r = await assumirSolicitacao(id);
                    setErro("error" in r ? r.error : null);
                  })
                }
              >
                <Hand size={13} /> Assumir
              </Button>
            )}
            {outros.length > 0 && (
              <Button size="sm" variant="secondary" onClick={() => setEncaminhando(true)}>
                <Forward size={13} /> Encaminhar
              </Button>
            )}
            <Button
              size="sm"
              variant="success"
              onClick={() =>
                requestConfirm(
                  {
                    title: "Concluir a solicitação?",
                    description: "O cliente é avisado por e-mail. Se ainda faltar algo, ele responde e a solicitação volta para a fila.",
                    confirmLabel: "Concluir",
                  },
                  executar(concluirSolicitacao)
                )
              }
            >
              <CheckCircle2 size={13} /> Concluir
            </Button>
            {/* Cancelar encerra: vai no "⋯", em vermelho (11A, 15/10/2026) — era
                um botão vermelho à vista ao lado de Assumir/Encaminhar/Concluir. */}
            <MenuDeMaisAcoes rotulo="Mais ações da solicitação" size="md" align="right" width={210}>
              {({ close }) => (
                <ItemDoMenu
                  icone={<XCircle />}
                  danger
                  onClick={() => {
                    close();
                    requestConfirm(
                      {
                        title: "Cancelar a solicitação?",
                        description: "Use para pedido repetido ou aberto por engano. O cliente vê como cancelada — explique o motivo numa resposta antes.",
                        confirmLabel: "Cancelar solicitação",
                        destructive: true,
                      },
                      executar(cancelarSolicitacao)
                    );
                  }}
                >
                  Cancelar solicitação
                </ItemDoMenu>
              )}
            </MenuDeMaisAcoes>
          </>
        ) : (
          <Button
            size="sm"
            variant="secondary"
            onClick={() =>
              requestConfirm(
                { title: "Reabrir a solicitação?", description: "Volta para a fila, em andamento.", confirmLabel: "Reabrir" },
                executar(reabrirSolicitacao)
              )
            }
          >
            <RotateCcw size={13} /> Reabrir
          </Button>
        )}
      </div>
      {/* No `Aviso` (15/10/2026), como o retorno do envio de documentos: eram
          textos coloridos soltos embaixo dos botões. */}
      {erro && <Aviso>{erro}</Aviso>}
      {aviso && <Aviso tom="atencao">{aviso}</Aviso>}
      {dialog}

      <Modal open={encaminhando} onClose={() => !pendente && setEncaminhando(false)} title="Encaminhar para outro setor">
        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const dados = new FormData(e.currentTarget);
            startTransition(async () => {
              const r = await encaminharSolicitacao(id, String(dados.get("setor") ?? ""), String(dados.get("motivo") ?? ""));
              if ("error" in r) {
                setErro(r.error);
                return;
              }
              setErro(null);
              setEncaminhando(false);
            });
          }}
        >
          <CampoForm label="Setor" htmlFor={`encaminhar-${id}`} required>
            <Select id={`encaminhar-${id}`} name="setor" required defaultValue="">
              <option value="" disabled>
                Escolha o setor
              </option>
              {outros.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.label}
                </option>
              ))}
            </Select>
          </CampoForm>
          <CampoForm label="Motivo" htmlFor={`encaminhar-motivo-${id}`} dica="Fica numa nota interna. O cliente não vê.">
            <Textarea id={`encaminhar-motivo-${id}`} name="motivo" rows={3} maxLength={500} />
          </CampoForm>
          <RodapeDaJanela>
            <Button type="button" variant="secondary" onClick={() => setEncaminhando(false)} disabled={pendente}>
              Cancelar
            </Button>
            <Button type="submit" disabled={pendente}>
              <Forward size={14} /> {pendente ? "Encaminhando…" : "Encaminhar"}
            </Button>
          </RodapeDaJanela>
        </form>
      </Modal>
    </div>
  );
}
