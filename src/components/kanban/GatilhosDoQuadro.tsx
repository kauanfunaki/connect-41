"use client";

import { useState, useTransition } from "react";
import { BriefcaseBusiness, FileWarning, Inbox, Landmark, MessageSquareReply, MessageSquareText, Plus, Trash2, UserPlus, Users, Wallet, Zap } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Dropdown } from "@/components/ui/Dropdown";
import { FilterButtonSection } from "@/components/ui/FilterButton";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { ItemDoMenu } from "@/components/ui/Popover";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { useConfirm } from "@/components/ui/useConfirm";
import { useToast } from "@/components/ui/Toast";
import { EVENTOS_DOS_GATILHOS, resumoDoGatilho } from "@/lib/kanban/gatilhos";
import type { GatilhoNaTela } from "@/lib/kanban/gatilhosServidor";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

type Resultado = { ok: true } | { error: string };

type Props = {
  gatilhos: GatilhoNaTela[];
  colunas: { id: string; name: string }[];
  pessoas: { id: string; name: string }[];
  coordena: boolean;
  criar: (entrada: unknown) => Promise<Resultado>;
  alternar: (id: string, ativo: boolean) => Promise<Resultado>;
  excluir: (id: string) => Promise<Resultado>;
};

const ICONE: Record<string, typeof Inbox> = { Chamados: Inbox, Societário: Landmark, Solicitações: MessageSquareText, DP: Users, Recrutamento: BriefcaseBusiness, Fiscal: FileWarning, Pendências: MessageSquareReply, BPO: Wallet, Comercial: UserPlus };

/**
 * Os gatilhos de um quadro (02/12/2026, funcionalidade-955, escolha P3-B: B):
 * cada um com o liga/desliga e o ⋯ (Excluir); "+ Adicionar gatilho" abre o
 * painel no modelo do Filtros — evento, coluna e responsável.
 */
export function GatilhosDoQuadro({ gatilhos, colunas, pessoas, coordena, criar, alternar, excluir }: Props) {
  const toast = useToast();
  const { dialog, requestConfirm } = useConfirm();
  const [pendente, startTransition] = useTransition();
  const [evento, setEvento] = useState<string>(EVENTOS_DOS_GATILHOS[0].codigo);
  const [stageId, setStageId] = useState("");
  const [responsavelId, setResponsavelId] = useState("");
  const modulos = [...new Set(EVENTOS_DOS_GATILHOS.map((e) => e.modulo))];

  function rodar(acao: () => Promise<Resultado>, sucesso: string, depois?: () => void) {
    startTransition(async () => {
      try {
        const r = await acao();
        if ("error" in r) toast.error(r.error);
        else {
          toast.success(sucesso);
          depois?.();
        }
      } catch {
        toast.error("Não deu para falar com o servidor. Nada mudou.");
      }
    });
  }

  return (
    <div className="flex flex-col gap-2">
      {gatilhos.length === 0 && <VazioDeSecao>Nenhum gatilho neste quadro ainda.</VazioDeSecao>}
      {gatilhos.map((g) => {
        const Icone = ICONE[g.modulo] ?? Zap;
        return (
          <div key={g.id} className="flex items-center gap-3 rounded-md border border-border bg-surface px-3.5 py-3">
            <span aria-hidden className="grid size-8 flex-shrink-0 place-items-center rounded-md bg-brand-subtle text-brand">
              <Icone size={16} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-fs-3 font-semibold text-fg">
                {g.modulo} · {g.rotulo}
              </p>
              <p className="truncate text-fs-2 text-fg-muted">
                {resumoDoGatilho(g.coluna, g.responsavel)} · {g.disparos === 1 ? "1 tarefa aberta" : `${g.disparos} tarefas abertas`}
              </p>
            </div>
            <Switch
              checked={g.ativo}
              disabled={!coordena || pendente}
              aria-label={`${g.rotulo}: ${g.ativo ? "ligado" : "desligado"}`}
              onCheckedChange={(ligado) => rodar(() => alternar(g.id, ligado), ligado ? "Gatilho ligado: vale a partir de agora." : "Gatilho desligado. As tarefas já abertas ficam.")}
            />
            {coordena && (
              <MenuDeMaisAcoes rotulo={`Mais ações do gatilho ${g.rotulo}`}>
                {({ close }) => (
                  <ItemDoMenu
                    icone={<Trash2 />}
                    danger
                    onClick={() => {
                      close();
                      requestConfirm(
                        {
                          title: `Excluir o gatilho "${g.rotulo}"?`,
                          description: "Ele para de abrir tarefas. As que já abriu ficam no quadro.",
                          destructive: true,
                          confirmLabel: "Excluir",
                        },
                        async () => rodar(() => excluir(g.id), "Gatilho excluído."),
                      );
                    }}
                  >
                    Excluir
                  </ItemDoMenu>
                )}
              </MenuDeMaisAcoes>
            )}
          </div>
        );
      })}

      {coordena && (
        <div>
          <Dropdown
            width={300}
            trigger={({ open, toggle }) => (
              <Button type="button" variant="secondary" size="sm" onClick={toggle} aria-expanded={open}>
                <Plus size={14} aria-hidden /> Adicionar gatilho
              </Button>
            )}
          >
            {({ close }) => (
              <div className="space-y-3">
                <FilterButtonSection label="Evento">
                  <Select compact aria-label="Evento" value={evento} onChange={(e) => setEvento(e.target.value)}>
                    {modulos.map((m) => (
                      <optgroup key={m} label={m}>
                        {EVENTOS_DOS_GATILHOS.filter((e) => e.modulo === m).map((e) => (
                          <option key={e.codigo} value={e.codigo}>
                            {e.rotulo}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </Select>
                  <p className="px-1 text-fs-1 text-fg-muted">{EVENTOS_DOS_GATILHOS.find((e) => e.codigo === evento)?.exemplo}</p>
                </FilterButtonSection>
                <FilterButtonSection label="Coluna">
                  <Select compact aria-label="Coluna" value={stageId} onChange={(e) => setStageId(e.target.value)}>
                    <option value="">A primeira ({colunas[0]?.name ?? "—"})</option>
                    {colunas.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </FilterButtonSection>
                <FilterButtonSection label="Responsável">
                  <Select compact aria-label="Responsável" value={responsavelId} onChange={(e) => setResponsavelId(e.target.value)}>
                    <option value="">Sem responsável</option>
                    {pessoas.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </Select>
                </FilterButtonSection>
                <p className="px-1 text-fs-1 text-fg-muted">Vale para o que acontecer a partir de agora, uma tarefa por evento.</p>
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="secondary" size="xs" onClick={close}>
                    Cancelar
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    size="xs"
                    disabled={pendente}
                    onClick={() =>
                      rodar(() => criar({ evento, stageId: stageId || null, responsavelId: responsavelId || null }), "Gatilho adicionado.", () => {
                        setStageId("");
                        setResponsavelId("");
                        close();
                      })
                    }
                  >
                    Adicionar
                  </Button>
                </div>
              </div>
            )}
          </Dropdown>
        </div>
      )}
      {dialog}
    </div>
  );
}
