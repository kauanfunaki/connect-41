"use client";

import { useOptimistic, useState, useTransition, type ComponentProps, type ReactNode } from "react";
import { useToast } from "@/components/ui/Toast";
import Link from "next/link";
import { formatCalendarDate } from "@/lib/format";
import { etiquetasDoCartao, letrasParaEtiquetas } from "@/lib/kanban/etiquetasDoCartao";
import { ColunaDoQuadro } from "./ColunaDoQuadro";
import { BotaoModeloDaColuna, BotaoNovaTarefaNaColuna, type BotaoNovaTarefa } from "./NovaTarefaModal";
import { NovoEstagioNoQuadro } from "./NovoEstagioNoQuadro";
import { AvatarImage } from "@/components/shared/AvatarImage";
import { EtiquetaColorida } from "@/components/ui/EtiquetaColorida";
import { NovaTarefaEmLinha, useNovaTarefaDoTopo } from "./NovaTarefaEmLinha";
import { segmentoDaTarefa } from "@/lib/enderecoCurto";
import { capaDoCartao } from "@/lib/kanban/capa";
import { FaixaDaCapa } from "./CapaDoCartao";
import { SeloAutomatico } from "./SeloAutomatico";
import { Prioridade } from "@/components/ui/Prioridade";
import { nivelDaTarefa } from "@/lib/prioridade";
import { Clock } from "lucide-react";
import { BarraDeProgresso } from "@/components/ui/BarraDeProgresso";
import { diasParado, textoDoParado } from "@/lib/kanban/cartaoParado";

type Stage = { id: string; name: string; color: string | null; isTerminal?: boolean };
type Tag = { id: string; name: string; color: string };
type Assignee = { id: string; name: string; photoUrl?: string | null };
type Item = {
  id: string;
  /** O número: o card abre pelo endereço curto, tarefa-77 (10/11/2026). */
  number?: number;
  stageId: string;
  entityName: string;
  priority: number;
  dueDate: string | null;
  tags?: Tag[];
  assignees?: Assignee[];
  daysInStage?: number;
  lastActivity?: string | null;
  subtaskTotal?: number;
  subtaskDone?: number;
  /** A capa escolhida no cartão — a chave da paleta (27/11/2026, funcionalidade-845). */
  coverColor?: string | null;
  /**
   * O processo societário que o cartão acompanha (27/11/2026, funcionalidade-844):
   * o número vai no selo, e a cor do tipo vira a capa quando o cartão não tem uma.
   */
  processo?: { numero: number; corDoTipo: string | null } | null;
};

type Props = {
  pipelineId: string;
  stages: Stage[];
  items: Item[];
  moveAction: (itemId: string, newStageId: string) => Promise<{ error: string } | void>;
  /** Base do link do card — default `/kanban/{pipelineId}`. Setores com módulo
   * dedicado passariam a própria base aqui — hoje não há nenhum. */
  basePath?: string;
  /** Quem cria tarefa ganha o "+ Adicionar atividade" em linha no pé de cada coluna (05/11/2026). */
  criarTarefa?: (stageId: string, title: string) => Promise<void>;
  /** O pé da coluna depois dos cartões — o "Ver mais concluídas" (10/11/2026). */
  rodapeDaColuna?: (stageId: string) => ReactNode;
  /**
   * O que a Nova tarefa precisa: com ele, o "Modelo" no pé fixo de cada coluna
   * (04/12/2026) e o "+ Adicionar atividade" abrindo a janela da Nova tarefa
   * na coluna (07/12/2026), no lugar do campo em linha.
   */
  novaTarefa?: ComponentProps<typeof BotaoNovaTarefa> | null;
  /** Com ele, a coluna "Adicionar estágio" depois da última (04/12/2026). */
  novoEstagio?: ComponentProps<typeof NovoEstagioNoQuadro> | null;
};

/** A criação em linha do pé da coluna; a primeira coluna atende ao "+ Nova tarefa" do topo. */
function NovaNaColuna({ stage, base, criar, primeira }: { stage: Stage; base: string; criar: NonNullable<Props["criarTarefa"]>; primeira: boolean }) {
  const sinal = useNovaTarefaDoTopo(primeira);
  return (
    <NovaTarefaEmLinha
      stageId={stage.id}
      nomeDaColuna={stage.name}
      criar={criar}
      hrefDoFormulario={`${base}/novo-item?estagio=${encodeURIComponent(stage.id)}`}
      sinalParaAbrir={sinal}
      className="flex-1"
    />
  );
}

// Cor de Gestão pelo token (era o hex cru, repetido em 15 lugares). Só vai
// para `style` (bolinha e borda do cartão), então a variável CSS serve.
const FALLBACK_COLOR = "var(--c41-sector-gestao)";

function isOverdue(dueDate: string | null, isTerminal?: boolean): boolean {
  if (!dueDate || isTerminal) return false;
  return new Date(dueDate).getTime() < Date.now();
}

export function KanbanBoard({ pipelineId, stages, items: initialItems, moveAction, basePath, criarTarefa, rodapeDaColuna, novaTarefa, novoEstagio }: Props) {
  const base = basePath ?? `/kanban/${pipelineId}`;
  // Os cartões vêm da prop e o arraste fica por cima, otimista (auditoria de UX,
  // 30/10/2026). Antes era `useState(initialItems)`, lido só na montagem: a
  // busca e os filtros do `BoardView` não mudavam o quadro, e a tarefa que outra
  // pessoa criou ou mexeu só aparecia ao remontar. Quando o servidor recusa ou
  // falha, o otimista acaba junto com a transição e o cartão volta sozinho para
  // a coluna gravada; o aviso diz por quê.
  const [items, moverOtimista] = useOptimistic(initialItems, (atual, { itemId, stageId }: { itemId: string; stageId: string }) =>
    atual.map((i) => (i.id === itemId ? { ...i, stageId } : i))
  );
  const [dragOverStage, setDragOverStage] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const toast = useToast();

  function handleDrop(stageId: string, itemId: string) {
    setDragOverStage(null);
    setDraggingId(null);
    startTransition(async () => {
      moverOtimista({ itemId, stageId });
      try {
        const r = await moveAction(itemId, stageId);
        if (r && "error" in r) toast.error(r.error);
      } catch {
        toast.error("Não deu para falar com o servidor. O cartão voltou para a coluna de antes.");
      }
    });
  }

  return (
    <div className="scroll-x bg-surface border border-border rounded-lg shadow-[var(--c41-shadow-xs)] p-4 h-full overflow-x-auto flex gap-3">
      {stages.map((stage, indice) => {
        const color = stage.color ?? FALLBACK_COLOR;
        const stageItems = items.filter((i) => i.stageId === stage.id);
        const isDragOver = dragOverStage === stage.id;
        const rodape = rodapeDaColuna?.(stage.id);

        return (
          <ColunaDoQuadro
            key={stage.id}
            titulo={stage.name}
            cor={color}
            contagem={stageItems.length}
            vazio={isDragOver ? "Soltar aqui" : "Nenhuma atividade"}
            destacada={isDragOver}
            onDragOver={(e) => {
              e.preventDefault();
              setDragOverStage(stage.id);
            }}
            onDragLeave={() => setDragOverStage((s) => (s === stage.id ? null : s))}
            onDrop={(e) => {
              e.preventDefault();
              const itemId = e.dataTransfer.getData("text/plain");
              if (itemId) handleDrop(stage.id, itemId);
            }}
            // 240px (04/12/2026, MEL-1048): o cartão compacto cabe numa coluna
            // mais estreita, e o quadro mostra uma coluna a mais sem rolar.
            className="flex-1 min-w-[240px] max-w-[320px]"
            rodape={
              // "+ Adicionar atividade" à esquerda, abrindo a janela da Nova
              // tarefa já nesta coluna (07/12/2026, Notion 07/12, ponto 1); o
              // "Modelo" fica na ponta direita. Sem o contexto da Nova tarefa,
              // o campo em linha de antes.
              criarTarefa ? (
                novaTarefa ? (
                  <>
                    <BotaoNovaTarefaNaColuna {...novaTarefa} stageId={stage.id} nomeDaColuna={stage.name} />
                    <span className="ml-auto">
                      <BotaoModeloDaColuna {...novaTarefa} stageId={stage.id} nomeDaColuna={stage.name} />
                    </span>
                  </>
                ) : (
                  <NovaNaColuna stage={stage} base={base} criar={criarTarefa} primeira={indice === 0} />
                )
              ) : undefined
            }
          >
            {stageItems.map((item, i) => {
              const overdue = isOverdue(item.dueDate, stage.isTerminal);
              // A capa do cartão vence; sem ela, a cor do tipo do processo (funcionalidade-844).
              const capa = capaDoCartao({ coverColor: item.coverColor, corDoTipo: item.processo?.corDoTipo });
              const temSubatividades = item.subtaskTotal !== undefined && item.subtaskTotal > 0;
              // Os dias na coluna só quando pedem atenção (06/12/2026, MEL-1134).
              const parado = diasParado(item.daysInStage, stage.isTerminal);
              // As subatividades saíram da linha (viraram a barra do pé), e a
              // linha deixa o espaço delas para as etiquetas.
              const etiquetas = etiquetasDoCartao(
                item.tags ?? [],
                letrasParaEtiquetas({ prazo: !!item.dueDate, prazoAtrasado: overdue, prioridade: item.priority > 0, subatividades: false }),
              );
              return (
                <Link
                  key={item.id}
                  href={`${base}/itens/${segmentoDaTarefa(item)}`}
                  draggable
                  onMouseDown={() => setSelectedId(item.id)}
                  onDragStart={(e) => {
                    e.dataTransfer.setData("text/plain", item.id);
                    setDraggingId(item.id);
                  }}
                  onDragEnd={() => setDraggingId(null)}
                  // Com capa, a cor da coluna sai da lateral (02/12/2026,
                  // melhoria-952): duas cores no mesmo cartão disputavam o olho,
                  // e a capa é a marca que a equipe escolheu. Sem capa, fica.
                  style={{
                    borderLeftColor: capa ? undefined : color,
                    animationDelay: `${Math.min(i, 8) * 25}ms`,
                  }}
                  className={`kanban-card-enter group block overflow-hidden bg-surface border ${capa ? "" : "border-l-[3px]"} rounded-lg px-3 py-2.5 cursor-grab active:cursor-grabbing transition-[border-color,box-shadow,opacity,background-color] duration-150 hover:bg-surface-hover hover:shadow-[var(--c41-shadow-sm)] ${
                    selectedId === item.id
                      ? "border-brand shadow-[0_0_0_3px_var(--c41-brand-subtle)]"
                      : "border-border hover:border-border-strong"
                  } ${draggingId === item.id ? "opacity-90 shadow-[var(--c41-shadow-lg)] rotate-[-1.5deg]" : ""}`}
                >
                  {/* A capa, como no Trello (27/11/2026, funcionalidade-845):
                      encosta nas bordas do cartão, que corta os cantos de cima. */}
                  {capa && <FaixaDaCapa cor={capa.cor} className="-mx-3 -mt-2.5 mb-2" />}
                  {/* Cartão em duas partes (04/12/2026, MEL-1048, alternativa A
                      do quadro compacto): o título em até duas linhas e uma
                      linha com o resto. Saiu a última atividade embaixo, que
                      continua no detalhe da tarefa. */}
                  <p className="text-kanban-title font-semibold text-fg leading-snug line-clamp-2 break-words">
                    {item.entityName}
                  </p>

                  {/* O cartão que o processo abriu: a coluna segue a situação dele,
                      e arrastar é recusado com o caminho (27/11/2026). */}
                  {/* Os detalhes do cartão numa letra só (07/12/2026, Notion
                      07/12, ponto 31): prazo, prioridade, etiquetas, "+N" e os
                      selos em 12px e peso médio (`tamanho="cartao"`); eram
                      11, 12 e 13px, em três pesos. */}
                  {item.processo && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-1">
                      <SeloAutomatico processo={item.processo.numero} tamanho="cartao" />
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-2 mt-1.5">
                    <div className="flex items-center gap-1.5 min-w-0 overflow-hidden">
                      {item.dueDate && (
                        <span className={`text-kanban-meta font-medium tnum whitespace-nowrap ${overdue ? "text-danger" : "text-fg-muted"}`}>
                          {overdue && "⚠ "}
                          {/* "19/10", e não "19 de out." (05/12/2026, MEL-1121). */}
                          {formatCalendarDate(new Date(item.dueDate), { day: "2-digit", month: "2-digit" })}
                        </span>
                      )}
                      {/* A prioridade pelo `ui/Prioridade` (05/12/2026, MEL-1067): era um
                          Selo âmbar na Alta e na Urgente; agora a bandeira, Urgente em
                          vermelho. Sem prioridade, nada. */}
                      {item.priority > 0 && <Prioridade nivel={nivelDaTarefa(item.priority)} tamanho="cartao" />}
                      {etiquetas.visiveis.map((t) => (
                        <EtiquetaColorida key={t.id} cor={t.color} tamanho="cartao" className="flex-shrink-0">
                          {t.name}
                        </EtiquetaColorida>
                      ))}
                      {etiquetas.mostraMais && (
                        <span
                          className="flex-shrink-0 inline-flex"
                          aria-label={`Mais etiquetas: ${etiquetas.escondidas.map((t) => t.name).join(", ")}`}
                          data-dica={etiquetas.escondidas.map((t) => t.name).join(", ")}
                        >
                          <EtiquetaColorida cor="var(--c41-fg-muted)" tamanho="cartao" className="tnum">+{etiquetas.escondidas.length}</EtiquetaColorida>
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      {item.assignees && item.assignees.length > 0 && (
                        <span className="flex items-center -space-x-1.5">
                          {item.assignees.slice(0, 2).map((a) => (
                            <span key={a.id} title={a.name} className="rounded-full ring-2 ring-surface">
                              <AvatarImage src={a.photoUrl ?? null} name={a.name} size={20} fontSize={11} />
                            </span>
                          ))}
                          {item.assignees.length > 2 && (
                            <span className="w-5 h-5 rounded-full bg-surface-hover border border-border text-micro font-medium text-fg-muted flex items-center justify-center ring-2 ring-surface">
                              +{item.assignees.length - 2}
                            </span>
                          )}
                        </span>
                      )}
                    </div>
                  </div>

                  {/* O tempo parado em texto, sem fundo, na última linha do
                      cartão e na cor de atenção (07/12/2026, Notion 07/12,
                      ponto 31, tema 10A, MEL-1208): o alerta é o relógio e o
                      texto, e a etiqueta é a pílula com a cor dela. Como selo
                      (âmbar e depois cinza) ele disputava com as etiquetas —
                      uma etiqueta mostarda ficava igual ao selo. */}
                  {parado !== null && (
                    <p className="mt-1.5 flex items-center gap-1 text-kanban-meta font-medium text-warning-fg" data-dica={`${parado} ${parado === 1 ? "dia" : "dias"} nesta coluna`}>
                      <Clock size={12} aria-hidden className="shrink-0" />
                      {textoDoParado(parado)}
                    </p>
                  )}

                  {/* As subatividades numa barrinha no pé do cartão (06/12/2026,
                      MEL-1134, alternativa B): era o "1/2" sem rótulo na linha. */}
                  {temSubatividades && (
                    <BarraDeProgresso
                      valor={item.subtaskDone ?? 0}
                      total={item.subtaskTotal ?? 0}
                      rotulo="Subatividades concluídas"
                      espessura="fina"
                      dica={`${item.subtaskDone ?? 0} de ${item.subtaskTotal} subatividades concluídas`}
                      className="mt-2"
                    />
                  )}
                </Link>
              );
            })}
            {rodape && <div className="px-1 pt-0.5">{rodape}</div>}
          </ColunaDoQuadro>
        );
      })}
      {novoEstagio && <NovoEstagioNoQuadro {...novoEstagio} />}
    </div>
  );
}
