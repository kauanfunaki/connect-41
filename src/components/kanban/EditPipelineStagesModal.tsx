"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Pencil, GripVertical, Trash2, Plus } from "lucide-react";
import { IconButton } from "@/components/ui/IconButton";
import { Modal } from "@/components/ui/Modal";
import { Input } from "@/components/ui/Input";
import { Switch } from "@/components/ui/Switch";
import { SeletorDeCor } from "@/components/ui/SeletorDeCor";
import type { StageDotType } from "@/components/kanban/StageDot";
import { isUsableAccent, normalizeAccentColor } from "@/lib/color";
import type { EditStagesState, StageInput } from "@/app/(app)/kanban/actions";
import { Aviso } from "@/components/ui/Aviso";
import { FormFooter } from "@/components/ui/FormFooter";

const DEFAULT_COLORS = ["#586577", "#2E6FB8", "#C8860D", "#1E8E5A", "#C5374B"];

/** A cor do estágio novo, pela posição — a mesma no modal e no "Adicionar estágio" do quadro. */
export function corDoEstagioNovo(posicao: number): string {
  return DEFAULT_COLORS[posicao % DEFAULT_COLORS.length];
}

type Row = { id?: string; name: string; color: string; type: StageDotType };

type Props = {
  initialStages: { id: string; name: string; color: string; type: StageDotType }[];
  action: (stages: StageInput[]) => Promise<EditStagesState>;
  /** Tirar coluna que já existe é só do administrador (13/10/2026). A linha
   *  nova, ainda não salva, qualquer um que edita a lista tira. */
  podeExcluirColuna: boolean;
  /**
   * Aberta por fora, sem o botão (04/12/2026, MEL-1048): o item "Editar
   * estágios" do Configurar do quadro monta a janela já aberta.
   */
  aberto?: boolean;
  aoFechar?: () => void;
};

// Botão "Editar estágios" — CRUD completo de estágios (nome, cor, se conclui
// as atividades, ordem, exclusão) num modal só, reconciliado de uma vez pela
// action atualizarEstagios ao salvar. O botão dizia "Editar lista" e a janela,
// "Editar tarefa" (16/11/2026, bug-708): os dois dizem o que a janela edita.
export function EditPipelineStagesModal({ initialStages, action, podeExcluirColuna, aberto, aoFechar }: Props) {
  const controlado = aberto !== undefined;
  const [openLocal, setOpenLocal] = useState(false);
  const open = controlado ? aberto : openLocal;
  const fechar = () => (controlado ? aoFechar?.() : setOpenLocal(false));
  const [rows, setRows] = useState<Row[]>(initialStages);
  const [error, setError] = useState<string | null>(null);
  const [colorAdjusted, setColorAdjusted] = useState(false);
  const [isPending, startTransition] = useTransition();

  function openModal() {
    setRows(initialStages);
    setError(null);
    setColorAdjusted(false);
    setOpenLocal(true);
  }

  function update(i: number, patch: Partial<Row>) {
    setRows((prev) => prev.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  }

  // A bolinha do estágio é desenhada direto sobre a superfície da lista, sem
  // pílula por trás — cor quase preta some no tema escuro, quase branca some no
  // claro. Em vez de recusar (o usuário está arrastando o cursor no seletor,
  // um erro no meio do arrasto só atrapalha), puxa pro tom legível mais
  // próximo e avisa o que aconteceu.
  function updateColor(i: number, picked: string) {
    const safe = normalizeAccentColor(picked);
    if (!isUsableAccent(picked)) setColorAdjusted(true);
    update(i, { color: safe });
  }

  function addRow() {
    setRows((prev) => [...prev, { name: "", color: corDoEstagioNovo(prev.length), type: "NOT_STARTED" }]);
  }

  function removeRow(i: number) {
    setRows((prev) => prev.filter((_, idx) => idx !== i));
  }

  const mostraLixeira = (row: Row) => rows.length > 1 && (podeExcluirColuna || !row.id);
  const algumaLixeira = rows.some(mostraLixeira);

  function move(i: number, direction: "up" | "down") {
    setRows((prev) => {
      const j = direction === "up" ? i - 1 : i + 1;
      if (j < 0 || j >= prev.length) return prev;
      const next = [...prev];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  }

  function save() {
    setError(null);
    const stages: StageInput[] = rows.map((r) => ({ id: r.id, name: r.name, color: r.color, type: r.type }));
    startTransition(async () => {
      const res = await action(stages);
      if (res?.error) setError(res.error);
      else fechar();
    });
  }

  return (
    <>
      {!controlado && (
        <Button type="button" variant="secondary" onClick={openModal}>
          <Pencil size={14} /> Editar estágios
        </Button>
      )}

      <Modal open={open} onClose={fechar} title="Editar estágios" maxWidth="max-w-lg">
        <div className="space-y-3">
          {/* Cabeçalho das colunas. "Conclui atividades" aparece só aqui
              (16/11/2026, escolha do Kauan): antes se repetia ao lado do
              interruptor de cada linha, com a bolinha de estado, que repetia
              a cor que a linha já mostra. */}
          {/* Os espaçadores têm a largura exata de cada peça da linha (o botão
              de arrastar e o de excluir são IconButton `sm`, 28px): com 13px e
              27px, o título da coluna ficava 15px à esquerda do campo.
              Título da coluna e campo no mesmo tamanho, 13px (02/12/2026,
              melhoria-977): o título tinha 11px sobre um campo de 14px. */}
          <div className="flex items-center gap-2 px-0.5">
            <span className="w-7 flex-shrink-0" />
            <span className="w-9 flex-shrink-0" />
            <span className="flex-1 min-w-0 text-ui font-medium text-fg-secondary">Estágio</span>
            <span className="w-[130px] flex-shrink-0 text-center text-ui font-medium text-fg-secondary">Conclui atividades</span>
            {algumaLixeira && <span className="w-7 flex-shrink-0" />}
          </div>
          <div className="space-y-2 max-h-[50vh] overflow-y-auto pr-1">
            {rows.map((row, i) => (
              <div key={row.id ?? `new-${i}`} className="flex items-center gap-2">
                <div className="flex flex-col flex-shrink-0">
                  <IconButton type="button" size="sm" disabled={i === 0} onClick={() => move(i, "up")} aria-label="Mover estágio para cima">
                    <GripVertical size={13} />
                  </IconButton>
                </div>
                <SeletorDeCor
                  modo="botao"
                  valor={row.color}
                  onChange={(cor) => updateColor(i, cor)}
                  aria-label={`Cor do estágio ${i + 1}`}
                />
                <Input
                  compact
                  aria-label={`Título do estágio ${i + 1}`}
                  value={row.name}
                  onChange={(e) => update(i, { name: e.target.value })}
                  placeholder={`Estágio ${i + 1}`}
                  className="flex-1 min-w-0"
                />
                <div className="flex w-[130px] flex-shrink-0 justify-center">
                  <Switch checked={row.type === "DONE"} onCheckedChange={(checked) => update(i, { type: checked ? "DONE" : "NOT_STARTED" })} aria-label={`Conclui atividades no estágio ${row.name.trim() || i + 1}`} size="sm" />
                </div>
                {mostraLixeira(row) ? (
                  <IconButton
                    type="button"
                    size="sm"
                    onClick={() => removeRow(i)}
                    className="flex-shrink-0"
                    aria-label="Excluir estágio"
                  >
                    <Trash2 size={14} />
                  </IconButton>
                ) : (
                  algumaLixeira && <span className="w-7 flex-shrink-0" aria-hidden="true" />
                )}
              </div>
            ))}
          </div>

          {/* Era link azul (30/09): ação é botão. */}
          <Button variant="secondary" size="xs" type="button" onClick={addRow} className="self-start">
            <Plus size={12} /> Adicionar estágio
          </Button>

          {colorAdjusted && (
            <Aviso tom="neutro">
              A cor escolhida foi ajustada para o tom legível mais próximo — cores
              quase pretas somem no tema escuro e quase brancas somem no claro.
            </Aviso>
          )}

          {/* Rodapé de modal no padrão: o `FormFooter` (02/12/2026,
              melhoria-977), com o erro ao lado dos botões e o "Salvando…" do
              componente. Era montado à mão. */}
          <FormFooter pending={isPending} onSubmit={save} onCancel={fechar} erro={error ?? undefined} />
        </div>
      </Modal>
    </>
  );
}
