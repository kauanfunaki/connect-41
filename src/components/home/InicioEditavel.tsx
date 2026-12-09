"use client";

import { Fragment, useState, useTransition } from "react";
import { Eye, EyeOff, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageHeader } from "@/components/ui/PageHeader";
import { useToast } from "@/components/ui/Toast";
import { BlocoArrumavel, FaixaDaArrumacao, moverNaLista } from "@/components/shared/ArrumacaoDeBlocos";
import type { HomeWidgetKey, HomeWidgetSlot } from "@/lib/homeWidgets";
import type { ActionState } from "@/lib/actionState";

// A ordem da tela, de cima para baixo, depois dos cartões do topo. A faixa
// entre os painéis e as colunas (a dos Indicadores, 08/10) saiu com eles em
// 10/11/2026.
const FAIXAS: HomeWidgetSlot[] = ["top", "paineis", "main", "side"];

export type LayoutDoInicio = Record<HomeWidgetSlot, HomeWidgetKey[]>;

/**
 * O Início com o "Personalizar" na própria tela (escolha 11A dos Ajustes de
 * 15/10, 20/10/2026). O botão liga um modo de edição: os blocos ganham uma
 * alça para arrastar (ou mover pelas setas, com o foco nela) e um olho para
 * esconder, e uma faixa no topo diz o que fazer, com Concluir. Os escondidos
 * ficam listados embaixo, para trazer de volta. Era uma janela com caixas de
 * marcar e setas ↑↓.
 *
 * A ordem vale dentro de cada faixa da tela (topo, painéis, abaixo dos
 * painéis, coluna principal, coluna lateral), como antes: o lugar é do
 * layout, e a preferência só ordena e esconde. Grava o mesmo que a janela
 * gravava (`salvarWidgetsHome`), e só no Concluir.
 *
 * Os blocos chegam prontos do servidor, só os visíveis — o escondido nem é
 * montado. Trazido de volta, ele aparece ao concluir, quando a tela recarrega.
 * A página remonta este componente quando o layout salvo muda (`key`).
 *
 * Os quatro cartões do topo (10/11/2026) ficam fora da arrumação: sempre logo
 * abaixo do cabeçalho, e cada um se troca pelo lápis dele. Na edição eles
 * continuam clicáveis, com o lápis sempre à vista (`data-editando`).
 */
export function InicioEditavel({
  titulo,
  subtitulo,
  fichas,
  data,
  criar,
  cartaoDoDia,
  cartoes,
  layout,
  nos,
  disponiveis,
  salvar,
  restaurar,
}: {
  titulo: React.ReactNode;
  subtitulo: React.ReactNode;
  /** As fichas de pendências, embaixo do título (02/12/2026). */
  fichas?: React.ReactNode;
  /** A data de hoje, em caixa alta acima do "Olá" (02/12/2026: era cinza, ao lado dos botões). */
  data: string;
  /** O "Criar" do cabeçalho. */
  criar: React.ReactNode;
  /** O cartão do dia (04/12/2026, FUN-1066), logo abaixo do "Olá" — fora da arrumação. */
  cartaoDoDia?: React.ReactNode;
  /** Os cartões coringa do topo, já montados no servidor. */
  cartoes: React.ReactNode;
  /** Os visíveis de cada faixa, na ordem salva. */
  layout: LayoutDoInicio;
  /** Os blocos visíveis, já montados no servidor. */
  nos: Partial<Record<HomeWidgetKey, React.ReactNode>>;
  /** Os blocos que esta pessoa pode ligar, com o nome e a faixa de cada um. */
  disponiveis: { key: HomeWidgetKey; rotulo: string; faixa: HomeWidgetSlot }[];
  salvar: (keys: HomeWidgetKey[], ocultos: HomeWidgetKey[]) => Promise<ActionState>;
  restaurar: () => Promise<ActionState>;
}) {
  const visiveisNoLayout = new Set(FAIXAS.flatMap((f) => layout[f]));
  const ocultosIniciais = disponiveis.filter((d) => !visiveisNoLayout.has(d.key)).map((d) => d.key);

  const [atual, setAtual] = useState(layout);
  const [editando, setEditando] = useState(false);
  const [rascunho, setRascunho] = useState(layout);
  const [escondidos, setEscondidos] = useState(ocultosIniciais);
  const [arrastando, setArrastando] = useState<{ key: HomeWidgetKey; faixa: HomeWidgetSlot } | null>(null);
  const [aviso, setAviso] = useState("");
  const [pendente, startTransition] = useTransition();
  const toast = useToast();

  const rotuloDe = (key: HomeWidgetKey) => disponiveis.find((d) => d.key === key)?.rotulo ?? key;
  const faixaDe = (key: HomeWidgetKey) => disponiveis.find((d) => d.key === key)?.faixa ?? "main";
  const exibido = editando ? rascunho : atual;
  const chaves = (faixa: HomeWidgetSlot) => exibido[faixa];

  function comecar() {
    setRascunho(atual);
    setEscondidos(disponiveis.filter((d) => !FAIXAS.some((f) => atual[f].includes(d.key))).map((d) => d.key));
    setEditando(true);
  }

  function moverNaFaixa(faixa: HomeWidgetSlot, de: number, para: number) {
    setRascunho((r) => ({ ...r, [faixa]: moverNaLista(r[faixa], de, para) }));
  }

  function esconder(key: HomeWidgetKey) {
    const faixa = faixaDe(key);
    setRascunho((r) => ({ ...r, [faixa]: r[faixa].filter((k) => k !== key) }));
    setEscondidos((e) => [...e, key]);
    setAviso(`${rotuloDe(key)} escondido.`);
  }

  function mostrar(key: HomeWidgetKey) {
    const faixa = faixaDe(key);
    setEscondidos((e) => e.filter((k) => k !== key));
    setRascunho((r) => ({ ...r, [faixa]: [...r[faixa], key] }));
    setAviso(`${rotuloDe(key)} de volta, no fim da faixa dele.`);
  }

  function concluir() {
    const keys = FAIXAS.flatMap((f) => rascunho[f]);
    startTransition(async () => {
      const r = await salvar(keys, escondidos);
      if (r?.error) {
        toast.error(r.error);
        return;
      }
      setAtual(rascunho);
      setEditando(false);
      toast.success("Início salvo.");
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
      toast.success("Início restaurado ao padrão.");
    });
  }

  function bloco(key: HomeWidgetKey, faixa: HomeWidgetSlot) {
    if (!editando) return <Fragment key={key}>{nos[key]}</Fragment>;
    const lista = rascunho[faixa];
    const i = lista.indexOf(key);
    // As peças do modo de edição são as de `shared/ArrumacaoDeBlocos` (07/12/2026),
    // as mesmas do Meu dia.
    return (
      <BlocoArrumavel
        key={key}
        rotulo={rotuloDe(key)}
        arrastando={arrastando?.key === key}
        aceitaArraste={!!arrastando && arrastando.faixa === faixa}
        onArrastar={() => setArrastando({ key, faixa })}
        onPassarPorCima={() => {
          if (!arrastando || arrastando.key === key) return;
          moverNaFaixa(faixa, rascunho[faixa].indexOf(arrastando.key), i);
        }}
        onSoltar={() => setArrastando(null)}
        onMover={(passo) => {
          const para = i + passo;
          if (para < 0 || para >= lista.length) return;
          moverNaFaixa(faixa, i, para);
          setAviso(`${rotuloDe(key)}: posição ${para + 1} de ${lista.length}.`);
        }}
        onEsconder={() => esconder(key)}
        vazio={key in nos ? "Sem nada para mostrar agora." : "Aparece ao concluir."}
      >
        {nos[key]}
      </BlocoArrumavel>
    );
  }

  const vazio = FAIXAS.every((f) => chaves(f).length === 0);
  const duasColunas = chaves("main").length > 0 && chaves("side").length > 0;

  return (
    <>
      <PageHeader
        title={titulo}
        subtitle={subtitulo}
        sobretitulo={<time className="tnum">{data}</time>}
        meta={fichas}
        action={
          <div className="flex items-center gap-3">
            {/* O contorno do Connect, na altura do "Criar" ao lado (15/10/2026). */}
            <Button
              variant="secondary"
              size="md"
              onClick={editando ? () => setEditando(false) : comecar}
              aria-pressed={editando}
              title="Personalizar o Início"
            >
              <SlidersHorizontal size={14} />
              <span className="hidden sm:inline">{editando ? "Sair da edição" : "Personalizar"}</span>
            </Button>
            {criar}
          </div>
        }
      />

      {cartaoDoDia}

      {/* A faixa da edição (Notion 07/12, ponto 21): `z-10`, abaixo dos menus
          (o "+ Criar" do cabeçalho abre em `z-20` e ficava por baixo dela, que
          vinha depois no DOM com o mesmo `z-20`), e fundo opaco — o
          `brand-subtle` é 10% de azul, e ao rolar os blocos (o primeiro é
          "Atividades por prazo") apareciam através dela. A faixa é a
          superfície, e a tinta vai no miolo, por cima dela. */}
      {editando && (
        <FaixaDaArrumacao
          titulo="Editando o Início"
          texto="Arraste os blocos para trocar a ordem e use o olho para esconder. Nos cartões do topo, o lápis troca o número. Vale só para você."
          pendente={pendente}
          aviso={aviso}
          onRestaurar={voltarAoPadrao}
          onCancelar={() => setEditando(false)}
          onConcluir={concluir}
        />
      )}

      {/* Os cartões coringa (10/11/2026): a primeira coisa embaixo do
          cabeçalho, fora da arrumação e nunca `inert`. */}
      <div className="group/inicio" data-editando={editando ? "true" : undefined}>
        {cartoes}
      </div>

      {/* A faixa do topo ("Próxima reunião") numa coluna com o mesmo respiro
          da grade (09/12/2026, BUG-1285): o bloco não traz mais o `mb-4`
          dele, que na edição ficava dentro do contorno. Sem bloco com o que
          mostrar, nem a coluna entra (e não sobra o espaço). */}
      {chaves("top").some((k) => editando || nos[k]) && (
        <div className="mb-4 flex flex-col gap-4">{chaves("top").map((k) => bloco(k, "top"))}</div>
      )}

      {/* Painéis: a grade de gráficos (30/09). Duas colunas até telas bem
          largas — com a sidebar, três painéis a 1440px apertam as barras.
          Com os números em cima (a faixa de destaques em 06/10, os cartões do
          topo desde 10/11/2026), os gráficos ficam mais baixos. */}
      {chaves("paineis").length > 0 && (
        <div
          data-compacto="true"
          className="group/grade grid grid-cols-1 lg:grid-cols-2 min-[1760px]:grid-cols-3 gap-4 mb-4 items-stretch"
        >
          {chaves("paineis").map((k) => bloco(k, "paineis"))}
        </div>
      )}

      {/* Corpo: coluna principal (meu trabalho) + coluna lateral */}
      {(chaves("main").length > 0 || chaves("side").length > 0) && (
        <div className={`grid gap-4 ${duasColunas ? "grid-cols-1 lg:grid-cols-[1.7fr_1fr]" : "grid-cols-1"}`}>
          {chaves("main").length > 0 && <div className="flex flex-col gap-4 min-w-0">{chaves("main").map((k) => bloco(k, "main"))}</div>}
          {chaves("side").length > 0 && <div className="flex flex-col gap-4 min-w-0">{chaves("side").map((k) => bloco(k, "side"))}</div>}
        </div>
      )}

      {editando && escondidos.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-border-strong px-4 py-3">
          <span className="text-fs-2 text-fg-muted">Escondidos:</span>
          {escondidos.map((k) => (
            <Button key={k} variant="secondary" size="xs" onClick={() => mostrar(k)}>
              <Eye size={12} /> {rotuloDe(k)}
            </Button>
          ))}
        </div>
      )}

      {vazio && !editando && (
        // No `EmptyState` (15/10/2026): era texto solto.
        <Card>
          <EmptyState
            icon={<EyeOff />}
            title="Todos os blocos estão ocultos"
            description="Use “Personalizar”, no topo, para trazer algum de volta."
          />
        </Card>
      )}
    </>
  );
}
