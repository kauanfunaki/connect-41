"use client";

import { Fragment, useState, useTransition } from "react";
import { CalendarDays, Check, EyeOff, Plus, Settings2, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { AjudaDoCampo } from "@/components/ui/CampoForm";
import { EmptyState } from "@/components/ui/EmptyState";
import { FilterButtonSection } from "@/components/ui/FilterButton";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { PageHeader } from "@/components/ui/PageHeader";
import { ItemDoMenu, Popover } from "@/components/ui/Popover";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { useToast } from "@/components/ui/Toast";
import { IconButton } from "@/components/ui/IconButton";
import { BlocoArrumavel, FaixaDaArrumacao, moverNaLista } from "@/components/shared/ArrumacaoDeBlocos";
import { aplicarModelo, modeloEmUso, type ModeloDoMeuDia } from "@/lib/meuDia/modelos";
import type { TaskWidgetKey, TaskWidgetSlot } from "@/lib/taskWidgets";
import type { ActionState } from "@/lib/actionState";

/** Um bloco que a pessoa alcança: o que a galeria oferece e o modo de edição arruma. */
export type BlocoDoMeuDia = {
  key: TaskWidgetKey;
  rotulo: string;
  descricao: string;
  coluna: TaskWidgetSlot;
  /** Tem a engrenagem das fontes (as listas). */
  comFontes: boolean;
};

/** Uma origem das listas — o que a engrenagem liga e desliga. */
export type FonteDoMeuDia = { key: TaskWidgetKey; rotulo: string; descricao: string };

export type ColunasDoMeuDia = Record<TaskWidgetSlot, TaskWidgetKey[]>;

const COLUNAS: TaskWidgetSlot[] = ["main", "side"];

/**
 * O Meu dia com o "Personalizar" na própria tela (07/12/2026, Notion 07/12,
 * ponto 5 · A, MEL-1185): o mesmo modo de edição do Início, com as mesmas
 * peças (`shared/ArrumacaoDeBlocos`). "Personalizar" liga a faixa "Editando o
 * Meu dia"; os blocos ganham o contorno tracejado, a alça para arrastar (ou
 * mover pelas setas), o olho para esconder e, nas listas, a engrenagem com as
 * fontes. "+ Adicionar bloco", no fim da coluna, abre a galeria com o leque
 * inteiro — os blocos de sempre, os dos setores e os novos. Grava só no
 * Concluir, e só o Meu dia de quem abre. Desde 09/12/2026 (MEL-1282) é a única
 * configuração do Meu dia: saiu o "Configurar" da equipe e do padrão do setor,
 * e o "Personalizar" ficou no lugar dele. Desde 17/12/2026 (MEL-1416) ele e a
 * Agenda ficam no "⋯", depois da troca Meu dia/Meu time.
 *
 * A coluna é do bloco, como no Início: a arrumação ordena dentro dela. Os
 * blocos chegam prontos do servidor, só os visíveis; o que volta pela galeria
 * aparece ao concluir, quando a tela recarrega. A página remonta este
 * componente quando o que está gravado muda (`key`).
 */
export function MeuDiaEditavel({
  titulo,
  subtitulo,
  antes,
  topo,
  colunas,
  fontesLigadas,
  blocos,
  fontes,
  nos,
  modelos,
  salvar,
  restaurar,
}: {
  titulo: string;
  subtitulo: React.ReactNode;
  /** O que vem antes do "⋯" no cabeçalho (a troca Meu dia/Meu time). */
  antes?: React.ReactNode;
  /** A faixa de totais, fora da arrumação. */
  topo: React.ReactNode;
  /** Os blocos visíveis de cada coluna, na ordem gravada. */
  colunas: ColunasDoMeuDia;
  /** As origens das listas ligadas agora. */
  fontesLigadas: TaskWidgetKey[];
  /** Os blocos que a pessoa alcança, na ordem do catálogo. */
  blocos: BlocoDoMeuDia[];
  /** As origens das listas que a pessoa alcança. */
  fontes: FonteDoMeuDia[];
  nos: Partial<Record<TaskWidgetKey, React.ReactNode>>;
  /** Os modelos por função dos setores dela. */
  modelos: ModeloDoMeuDia[];
  salvar: (keys: TaskWidgetKey[], ordem: TaskWidgetKey[], conhecidas: TaskWidgetKey[]) => Promise<ActionState>;
  restaurar: () => Promise<ActionState>;
}) {
  const [editando, setEditando] = useState(false);
  const [rascunho, setRascunho] = useState(colunas);
  const [ligadas, setLigadas] = useState(fontesLigadas);
  const [arrastando, setArrastando] = useState<{ key: TaskWidgetKey; coluna: TaskWidgetSlot } | null>(null);
  const [aviso, setAviso] = useState("");
  const [pendente, startTransition] = useTransition();
  const toast = useToast();

  const defDe = (key: TaskWidgetKey) => blocos.find((b) => b.key === key);
  const rotuloDe = (key: TaskWidgetKey) => defDe(key)?.rotulo ?? key;
  const exibido = editando ? rascunho : colunas;
  const visiveis = new Set(COLUNAS.flatMap((c) => exibido[c]));
  const disponiveis = [...blocos.map((b) => b.key), ...fontes.map((f) => f.key)];

  function comecar() {
    setRascunho(colunas);
    setLigadas(fontesLigadas);
    setEditando(true);
  }

  function moverNaColuna(coluna: TaskWidgetSlot, de: number, para: number) {
    setRascunho((r) => ({ ...r, [coluna]: moverNaLista(r[coluna], de, para) }));
  }

  function esconder(key: TaskWidgetKey) {
    setRascunho((r) => ({ main: r.main.filter((k) => k !== key), side: r.side.filter((k) => k !== key) }));
    setAviso(`${rotuloDe(key)} escondido. Volta pela galeria, em “Adicionar bloco”.`);
  }

  function adicionar(key: TaskWidgetKey) {
    const coluna = defDe(key)?.coluna ?? "main";
    setRascunho((r) => (r[coluna].includes(key) ? r : { ...r, [coluna]: [...r[coluna], key] }));
    setAviso(`${rotuloDe(key)} adicionado no fim da coluna. Aparece ao concluir.`);
  }

  function usarModelo(chave: string) {
    const modelo = modelos.find((m) => m.chave === chave);
    if (!modelo) return;
    const ficam = new Set(aplicarModelo([...rascunho.main, ...rascunho.side, ...ligadas], modelo, { disponiveis, fixos: [] }));
    // O que já estava fica onde estava; o que o modelo traz entra no fim da coluna dele.
    setRascunho((r) => {
      const nova: ColunasDoMeuDia = { main: r.main.filter((k) => ficam.has(k)), side: r.side.filter((k) => ficam.has(k)) };
      for (const b of blocos) if (ficam.has(b.key) && !nova[b.coluna].includes(b.key)) nova[b.coluna].push(b.key);
      return nova;
    });
    setAviso(`Modelo ${modelo.rotulo} aplicado.`);
  }

  function trocarFonte(key: TaskWidgetKey, ligada: boolean) {
    setLigadas((l) => (ligada ? [...l.filter((k) => k !== key), key] : l.filter((k) => k !== key)));
  }

  function concluir() {
    const ordem = [...rascunho.main, ...rascunho.side];
    startTransition(async () => {
      const r = await salvar([...ordem, ...ligadas], ordem, disponiveis);
      if (r?.error) {
        toast.error(r.error);
        return;
      }
      setEditando(false);
      toast.success("Meu dia salvo.");
    });
  }

  function voltarAoPadrao() {
    startTransition(async () => {
      const r = await restaurar();
      if (r?.error) {
        toast.error(r.error);
        return;
      }
      setEditando(false);
      toast.success("Meu dia voltou ao padrão.");
    });
  }

  function bloco(key: TaskWidgetKey, coluna: TaskWidgetSlot) {
    if (!editando) return <Fragment key={key}>{nos[key]}</Fragment>;
    const lista = rascunho[coluna];
    const i = lista.indexOf(key);
    const def = defDe(key);
    return (
      <BlocoArrumavel
        key={key}
        rotulo={rotuloDe(key)}
        arrastando={arrastando?.key === key}
        aceitaArraste={!!arrastando && arrastando.coluna === coluna}
        onArrastar={() => setArrastando({ key, coluna })}
        onPassarPorCima={() => {
          if (!arrastando || arrastando.key === key) return;
          moverNaColuna(coluna, rascunho[coluna].indexOf(arrastando.key), i);
        }}
        onSoltar={() => setArrastando(null)}
        onMover={(passo) => {
          const para = i + passo;
          if (para < 0 || para >= lista.length) return;
          moverNaColuna(coluna, i, para);
          setAviso(`${rotuloDe(key)}: posição ${para + 1} de ${lista.length}.`);
        }}
        onEsconder={() => esconder(key)}
        ajuste={def?.comFontes && fontes.length > 0 ? <FontesDasListas fontes={fontes} ligadas={ligadas} onTrocar={trocarFonte} /> : undefined}
        vazio={key in nos ? "Sem nada para mostrar agora." : "Aparece ao concluir."}
      >
        {nos[key]}
      </BlocoArrumavel>
    );
  }

  const principal = exibido.main;
  const lateral = exibido.side;
  const vazio = principal.length === 0 && lateral.length === 0;

  return (
    <>
      <PageHeader
        title={titulo}
        subtitle={subtitulo}
        action={
          <div className="flex flex-wrap items-center gap-2">
            {antes}
            {/* Arrumando a tela, o que se quer é sair: o botão fica à vista só então. */}
            {editando && (
              <Button variant="secondary" size="sm" onClick={() => setEditando(false)}>
                Sair da edição
              </Button>
            )}
            {!editando && (
              <MenuDeMaisAcoes rotulo="Mais ações do Meu dia" size="md" width={200} sempreMenu>
                {({ close }) => (
                  <>
                    <ItemDoMenu
                      icone={<SlidersHorizontal />}
                      onClick={() => {
                        close();
                        comecar();
                      }}
                    >
                      Personalizar
                    </ItemDoMenu>
                    <ItemDoMenu href="/agenda" icone={<CalendarDays />}>
                      Agenda
                    </ItemDoMenu>
                  </>
                )}
              </MenuDeMaisAcoes>
            )}
          </div>
        }
      />

      {editando && (
        <FaixaDaArrumacao
          titulo="Editando o Meu dia"
          texto="Arraste para trocar a ordem, use o olho para esconder e a engrenagem para escolher o que entra nas listas. “Adicionar bloco” traz os outros. Vale só para você."
          pendente={pendente}
          aviso={aviso}
          onRestaurar={voltarAoPadrao}
          onCancelar={() => setEditando(false)}
          onConcluir={concluir}
        />
      )}

      {topo}

      {(!vazio || editando) && (
        <div className={`grid gap-4 items-start ${lateral.length > 0 || editando ? "grid-cols-1 lg:grid-cols-[var(--c41-colunas-do-dia)]" : "grid-cols-1"}`}>
          <div className="flex flex-col gap-4 min-w-0">
            {principal.map((k) => bloco(k, "main"))}
            {editando && (
              <GaleriaDeBlocos
                blocos={blocos}
                visiveis={visiveis}
                modelos={modelos}
                emUso={modeloEmUso([...visiveis], modelos, { disponiveis, fixos: [] })}
                onAdicionar={adicionar}
                onModelo={usarModelo}
              />
            )}
          </div>
          {/* A coluna da direita acompanha a rolagem no computador (05/12/2026,
              BUG-1076), menos na edição, em que se arrasta dentro dela. */}
          {(lateral.length > 0 || editando) && (
            <div className={`flex flex-col gap-4 min-w-0 ${editando ? "" : "lg:sticky lg:top-6"}`}>{lateral.map((k) => bloco(k, "side"))}</div>
          )}
        </div>
      )}

      {vazio && !editando && (
        <Card>
          <EmptyState
            icon={<EyeOff />}
            title="Todos os blocos estão ocultos"
            description="Use “⋯ › Personalizar”, no alto, para trazer algum de volta."
          />
        </Card>
      )}
    </>
  );
}

/**
 * A engrenagem das listas: as fontes que entram nelas, uma chave por origem,
 * no desenho do painel de filtros (rótulo em caixa alta e um controle por
 * linha). Vale para todas as listas — é uma escolha só.
 */
function FontesDasListas({
  fontes,
  ligadas,
  onTrocar,
}: {
  fontes: FonteDoMeuDia[];
  ligadas: TaskWidgetKey[];
  onTrocar: (key: TaskWidgetKey, ligada: boolean) => void;
}) {
  return (
    <Popover
      align="right"
      width={280}
      folhaNoCelular
      aria-label="O que entra nas listas"
      trigger={({ open, toggle }) => (
        <IconButton
          variant="ghost"
          size="sm"
          onClick={toggle}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-label="Ajustar o que entra nas listas"
          title="Ajustar"
          className="text-fg-muted"
        >
          <Settings2 size={15} />
        </IconButton>
      )}
    >
      <div role="group" aria-label="Nas listas" className="space-y-1.5">
        <div className="flex items-center gap-1.5 px-1">
          <p className="c41-rotulo">Nas listas</p>
          <AjudaDoCampo texto="Vale para todas as listas do Meu dia: Pede você agora, Em andamento, Para começar e Feitos na semana." rotulo="Nas listas" />
        </div>
        <div className="flex flex-col">
          {fontes.map((f) => (
            <div key={f.key} title={f.descricao}>
              <Switch
                checked={ligadas.includes(f.key)}
                onCheckedChange={(ligada) => onTrocar(f.key, ligada)}
                rotulo={f.rotulo}
                className="min-w-0 w-full flex-row-reverse justify-between px-1 py-1.5 [@media(pointer:coarse)]:py-2.5"
              />
            </div>
          ))}
        </div>
      </div>
    </Popover>
  );
}

/**
 * "+ Adicionar bloco" e a galeria: o leque inteiro do Meu dia, no desenho do
 * painel de filtros. Em cima, o modelo por função (quando os setores da
 * pessoa têm); depois os blocos que ainda não estão na tela, com o que cada um
 * mostra, e os que já estão, marcados.
 */
function GaleriaDeBlocos({
  blocos,
  visiveis,
  modelos,
  emUso,
  onAdicionar,
  onModelo,
}: {
  blocos: BlocoDoMeuDia[];
  visiveis: ReadonlySet<TaskWidgetKey>;
  modelos: ModeloDoMeuDia[];
  emUso: string | null;
  onAdicionar: (key: TaskWidgetKey) => void;
  onModelo: (chave: string) => void;
}) {
  const fora = blocos.filter((b) => !visiveis.has(b.key));
  const dentro = blocos.filter((b) => visiveis.has(b.key));
  return (
    <Popover
      width={340}
      folhaNoCelular
      aria-label="Galeria de blocos"
      trigger={({ open, toggle }) => (
        <Button variant="adicionar" onClick={toggle} aria-expanded={open} aria-haspopup="dialog" className="self-start">
          <Plus size={14} /> Adicionar bloco
        </Button>
      )}
    >
      {({ close }) => (
        // A folga (`p-1 -m-1`) é do anel de foco, que a rolagem cortaria.
        <div className="scroll-y -m-1 flex max-h-[var(--c41-teto-do-painel)] flex-col gap-3 overflow-y-auto p-1">
          {modelos.length > 0 && (
            <FilterButtonSection label="Modelo">
              <Select
                compact
                value={emUso ?? ""}
                onChange={(e) => {
                  onModelo(e.target.value);
                  close();
                }}
                aria-label="Modelo"
                className="w-full"
              >
                <option value="" disabled>
                  Personalizado
                </option>
                {modelos.map((m) => (
                  <option key={m.chave} value={m.chave}>
                    {m.rotulo}
                  </option>
                ))}
              </Select>
            </FilterButtonSection>
          )}
          <FilterButtonSection label="Para adicionar">
            {fora.length === 0 ? (
              <p className="px-1 text-helper text-fg-muted">Todos os blocos já estão no seu Meu dia.</p>
            ) : (
              <ul className="flex flex-col">
                {fora.map((b) => (
                  <li key={b.key} className="flex items-start gap-2 px-1 py-1.5">
                    <span className="min-w-0 flex-1">
                      <span className="block text-ui font-medium text-fg">{b.rotulo}</span>
                      <span className="block text-helper text-fg-muted">{b.descricao}</span>
                    </span>
                    <Button variant="secondary" size="xs" onClick={() => onAdicionar(b.key)} className="flex-shrink-0">
                      <Plus size={12} /> Adicionar<span className="sr-only"> {b.rotulo}</span>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </FilterButtonSection>
          {dentro.length > 0 && (
            <FilterButtonSection label="No seu Meu dia">
              <ul className="flex flex-col">
                {dentro.map((b) => (
                  <li key={b.key} className="flex items-center gap-2 px-1 py-1.5 text-ui text-fg-secondary">
                    <Check size={14} className="flex-shrink-0 text-success-fg" aria-hidden />
                    <span className="min-w-0 truncate">{b.rotulo}</span>
                  </li>
                ))}
              </ul>
            </FilterButtonSection>
          )}
        </div>
      )}
    </Popover>
  );
}
