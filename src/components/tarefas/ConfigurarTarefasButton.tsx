"use client";

import { useOptimistic, useRef, useState, useTransition } from "react";
import { Lock, LockOpen, RotateCcw, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { AjudaDoCampo, CadeadoDoCampo } from "@/components/ui/CampoForm";
import { FilterButtonSection } from "@/components/ui/FilterButton";
import { IconButton } from "@/components/ui/IconButton";
import { Popover } from "@/components/ui/Popover";
import { Select } from "@/components/ui/Select";
import { Switch } from "@/components/ui/Switch";
import { useToast } from "@/components/ui/Toast";
import { criarFilaDeGravacao } from "@/components/tarefas/filaDeGravacao";
import { TASK_WIDGETS, type TaskWidgetDef, type TaskWidgetKey } from "@/lib/taskWidgets";
import { aplicarModelo, modeloEmUso, modelosDisponiveis } from "@/lib/meuDia/modelos";
import type { ActionState } from "@/lib/actionState";

/**
 * De quem é o Meu dia que se configura (28/10/2026): o próprio, o de alguém da
 * equipe ou o padrão de um setor. `blocos` é o que essa pessoa ou esse setor vê
 * hoje; `proprio` diz se a pessoa já tem configuração dela (só aí o "Voltar ao
 * padrão" tem o que desfazer).
 *
 * 02/12/2026 (FUN-948): `disponiveis` são as chaves do catálogo que o alvo
 * alcança (os setores dele e os módulos ligados) — o painel só oferece essas.
 * `fixos`: na pessoa, os que o padrão dos setores dela fixou (travados); no
 * setor, os que ele fixa (o cadeado, que o coordenador abre e fecha).
 */
export type AlvoDoMeuDia =
  | {
      tipo: "pessoa";
      id: string;
      rotulo: string;
      eu: boolean;
      blocos: TaskWidgetKey[];
      proprio: boolean;
      disponiveis: TaskWidgetKey[];
      fixos: TaskWidgetKey[];
    }
  | { tipo: "setor"; code: string; rotulo: string; blocos: TaskWidgetKey[]; disponiveis: TaskWidgetKey[]; fixos: TaskWidgetKey[] };

type Props = {
  alvos: AlvoDoMeuDia[];
  salvarPessoa: (userId: string, keys: TaskWidgetKey[], conhecidas?: TaskWidgetKey[]) => Promise<ActionState>;
  restaurarPessoa: (userId: string) => Promise<ActionState>;
  salvarSetor: (sectorCode: string, keys: TaskWidgetKey[], fixos?: TaskWidgetKey[], conhecidas?: TaskWidgetKey[]) => Promise<ActionState>;
  restaurarSetor: (sectorCode: string) => Promise<ActionState>;
};

const chaveDo = (a: AlvoDoMeuDia) => (a.tipo === "pessoa" ? `p:${a.id}` : `s:${a.code}`);

/** O estado de um alvo: o que está ligado e o que está fixo. */
type Estado = { blocos: TaskWidgetKey[]; fixos: TaskWidgetKey[] };

/** A troca que ainda está indo para o servidor, por alvo (a chave é a do `chaveDo`). */
type Trocas = Record<string, Estado>;
const SEM_TROCA: Trocas = {};

// Configuração da tela /tarefas.
//
// Na própria tela desde 20/10/2026 (escolha 11A dos Ajustes de 15/10, a mesma
// do Início). Desde 28/10/2026 não é mais só do Super Admin, nem só por setor
// (decisão do Kauan): cada pessoa personaliza o seu, o coordenador configura o
// da equipe e Admin e Super Admin, o de qualquer um e o padrão de cada setor —
// o "Para quem" escolhe. Desde 10/11/2026 o coordenador também configura o
// padrão dos setores dele, e tudo o que a tela monta desliga: as origens das
// listas e os blocos ao lado. Sem ordem: a do catálogo.
//
// Desde 16/11/2026 (melhoria-714, alternativa A escolhida pelo Kauan) é um
// painel no próprio botão, no desenho do painel de Filtros, e não mais a faixa
// azul embaixo do título, que empurrava a página e juntava título, frase,
// três botões e os interruptores. Cada interruptor vale na hora: saíram o
// "Concluir" e o "Cancelar". É o `Popover`, e não o `Dropdown` do Filtros: no
// celular as ações do cabeçalho descem para a esquerda, e o `Dropdown`, preso
// ao botão, sairia da tela; o `Popover` se ajusta à tela e, no celular, abre
// como folha embaixo.
//
// 02/12/2026 (FUN-948, alternativa B + modelos da C): o catálogo dos setores
// do alvo, o cadeado no "Padrão do setor" e o seletor de modelo por função.
export function ConfigurarTarefasButton({ alvos, salvarPessoa, restaurarPessoa, salvarSetor, restaurarSetor }: Props) {
  const [chave, setChave] = useState(() => (alvos[0] ? chaveDo(alvos[0]) : ""));
  const alvo = alvos.find((a) => chaveDo(a) === chave) ?? alvos[0];
  // O interruptor muda na hora (otimista) e a gravação segue atrás. O que vale
  // é o que a página manda (`alvo.blocos`): terminada a gravação, a troca sai
  // daqui e fica o gravado — no erro, o interruptor volta sozinho.
  const [trocas, mostrar] = useOptimistic(SEM_TROCA, (atuais: Trocas, t: { chave: string; estado: Estado }) => ({
    ...atuais,
    [t.chave]: t.estado,
  }));
  const [restaurando, marcarRestaurando] = useOptimistic(false);
  const [, iniciar] = useTransition();
  // Uma fila por alvo: a action grava o conjunto inteiro, e duas gravações
  // cruzadas do mesmo alvo deixariam o conjunto errado (ver `filaDeGravacao`).
  const filas = useRef(new Map<string, ReturnType<typeof criarFilaDeGravacao>>());
  const toast = useToast();

  if (!alvo) return null;

  const chaveDoAlvo = chaveDo(alvo);
  const estado = trocas[chaveDoAlvo] ?? { blocos: alvo.blocos, fixos: alvo.fixos };

  const filaDo = (qual: string) => {
    let fila = filas.current.get(qual);
    if (!fila) {
      fila = criarFilaDeGravacao();
      filas.current.set(qual, fila);
    }
    return fila;
  };

  /** Grava o estado inteiro do alvo — as actions gravam o conjunto, não a troca. */
  const gravar = (proximo: Estado) => {
    const pedido =
      alvo.tipo === "setor"
        ? () => salvarSetor(alvo.code, proximo.blocos, proximo.fixos, alvo.disponiveis)
        : () => salvarPessoa(alvo.id, proximo.blocos, alvo.disponiveis);
    iniciar(async () => {
      mostrar({ chave: chaveDoAlvo, estado: proximo });
      const fim = await filaDo(chaveDoAlvo)(pedido);
      if (!fim.ok && fim.erro) toast.error(fim.erro);
    });
  };

  const naOrdem = (keys: Set<TaskWidgetKey>) => TASK_WIDGETS.filter((w) => keys.has(w.key)).map((w) => w.key);

  const trocar = (key: TaskWidgetKey, ligado: boolean) => {
    const blocos = new Set(estado.blocos);
    if (ligado) blocos.add(key);
    else blocos.delete(key);
    gravar({ blocos: naOrdem(blocos), fixos: estado.fixos });
  };

  // O cadeado só existe no padrão do setor: fixar liga o bloco; abrir deixa como está.
  const fixar = (key: TaskWidgetKey, fixo: boolean) => {
    const fixos = new Set(estado.fixos);
    const blocos = new Set(estado.blocos);
    if (fixo) {
      fixos.add(key);
      blocos.add(key);
    } else fixos.delete(key);
    gravar({ blocos: naOrdem(blocos), fixos: naOrdem(fixos) });
  };

  const usarModelo = (chaveDoModelo: string) => {
    const modelo = modelosDisponiveis(alvo.disponiveis).find((m) => m.chave === chaveDoModelo);
    if (!modelo) return;
    gravar({ blocos: aplicarModelo(estado.blocos, modelo, { disponiveis: alvo.disponiveis, fixos: estado.fixos }), fixos: estado.fixos });
  };

  const restaurar = () => {
    const pedido = alvo.tipo === "setor" ? () => restaurarSetor(alvo.code) : () => restaurarPessoa(alvo.id);
    const sucesso =
      alvo.tipo === "setor"
        ? `${alvo.rotulo} voltou ao padrão.`
        : alvo.eu
          ? "Seu Meu dia voltou ao padrão do setor."
          : `${alvo.rotulo} voltou ao padrão do setor.`;
    iniciar(async () => {
      // Trava os interruptores: a troca feita agora partiria do conjunto que
      // está sendo apagado.
      marcarRestaurando(true);
      const fim = await filaDo(chaveDoAlvo)(pedido);
      if (fim.ok) toast.success(sucesso);
      else if (fim.erro) toast.error(fim.erro);
    });
  };

  return (
    <Popover
      align="right"
      width={300}
      folhaNoCelular
      aria-label="Configurar o Meu dia"
      trigger={({ open, toggle }) => (
        // Contorno sem fundo em repouso e em `sm`, a altura do "Todas as
        // tarefas" ao lado (15/10/2026); com o painel aberto, fica marcado.
        <Button
          variant="secondary"
          size="sm"
          onClick={toggle}
          aria-expanded={open}
          aria-haspopup="dialog"
          title="Configurar o Meu dia"
          aria-label="Configurar o Meu dia"
          className="aria-expanded:bg-surface-hover"
        >
          <SlidersHorizontal size={14} />
          <span className="hidden sm:inline">Configurar</span>
        </Button>
      )}
    >
      {({ close }) => (
        <PainelDoMeuDia
          alvos={alvos}
          alvo={alvo}
          blocos={estado.blocos}
          fixos={estado.fixos}
          restaurando={restaurando}
          onEscolher={setChave}
          onTrocar={trocar}
          onFixar={fixar}
          onModelo={usarModelo}
          // Voltar ao padrão fecha o painel, como fechava a faixa: o botão
          // desabilita em seguida (não há mais o que desfazer) e o foco, que
          // estava nele, volta para o "Configurar".
          onRestaurar={() => {
            close();
            restaurar();
          }}
        />
      )}
    </Popover>
  );
}

const MODELO_PERSONALIZADO = "";

/**
 * O conteúdo do painel, de cima para baixo: para quem (só com mais de um
 * alvo), o modelo por função (quando os setores do alvo têm), as origens das
 * listas, os blocos e, no pé, a volta ao padrão. No desenho do painel de
 * Filtros: rótulo em caixa alta e um controle por linha.
 */
export function PainelDoMeuDia({
  alvos,
  alvo,
  blocos,
  fixos,
  restaurando,
  onEscolher,
  onTrocar,
  onFixar,
  onModelo,
  onRestaurar,
}: {
  alvos: AlvoDoMeuDia[];
  alvo: AlvoDoMeuDia;
  blocos: TaskWidgetKey[];
  fixos: TaskWidgetKey[];
  restaurando: boolean;
  onEscolher: (chave: string) => void;
  onTrocar: (key: TaskWidgetKey, ligado: boolean) => void;
  onFixar: (key: TaskWidgetKey, fixo: boolean) => void;
  onModelo: (chave: string) => void;
  onRestaurar: () => void;
}) {
  const eu = alvos.filter((a) => a.tipo === "pessoa" && a.eu);
  const equipe = alvos.filter((a) => a.tipo === "pessoa" && !a.eu);
  const setores = alvos.filter((a) => a.tipo === "setor");
  const temOQueRestaurar = alvo.tipo === "setor" || alvo.proprio;
  const doSetor = alvo.tipo === "setor";
  const daqui = TASK_WIDGETS.filter((w) => alvo.disponiveis.includes(w.key));
  const modelos = modelosDisponiveis(alvo.disponiveis);
  const emUso = modeloEmUso(blocos, modelos, { disponiveis: alvo.disponiveis, fixos }) ?? MODELO_PERSONALIZADO;

  const grupos: { titulo: string; dica?: string; defs: TaskWidgetDef[] }[] = [
    { titulo: "Nas listas", defs: daqui.filter((w) => w.grupo === "origem") },
    {
      titulo: "Blocos",
      dica: doSetor
        ? "O cadeado fixa o bloco para todo o setor: ele aparece para todos e ninguém desliga."
        : "Os blocos dos seus setores. O que tem cadeado o padrão do setor fixou.",
      defs: daqui.filter((w) => w.grupo === "bloco" && w.slot === "main"),
    },
    { titulo: "Ao lado", defs: daqui.filter((w) => w.grupo === "bloco" && w.slot === "side") },
  ];

  return (
    <div className="flex flex-col gap-3">
      {/* Em tela baixa quem rola é esta parte, e o pé fica à vista. A folga
          (`p-1 -m-1`) é do anel de foco, que a rolagem cortaria. */}
      <div className="scroll-y -m-1 flex max-h-[60dvh] flex-col gap-3 overflow-y-auto p-1">
        {alvos.length > 1 && (
          <FilterButtonSection label="Para quem">
            <Select compact value={chaveDo(alvo)} onChange={(e) => onEscolher(e.target.value)} aria-label="Para quem" className="w-full">
              {eu.map((a) => (
                <option key={chaveDo(a)} value={chaveDo(a)}>
                  Você
                </option>
              ))}
              {equipe.length > 0 && (
                <optgroup label="Equipe">
                  {equipe.map((a) => (
                    <option key={chaveDo(a)} value={chaveDo(a)}>
                      {a.rotulo}
                    </option>
                  ))}
                </optgroup>
              )}
              {setores.length > 0 && (
                <optgroup label="Padrão do setor">
                  {setores.map((a) => (
                    <option key={chaveDo(a)} value={chaveDo(a)}>
                      {a.rotulo}
                    </option>
                  ))}
                </optgroup>
              )}
            </Select>
          </FilterButtonSection>
        )}
        {/* Os modelos por função (02/12/2026): liga os blocos do modelo e
            desliga os outros, sem tirar os fixos nem mexer nas listas. */}
        {modelos.length > 0 && (
          <FilterButtonSection label="Modelo">
            <Select
              compact
              value={emUso}
              onChange={(e) => onModelo(e.target.value)}
              disabled={restaurando}
              aria-label="Modelo"
              className="w-full"
            >
              <option value={MODELO_PERSONALIZADO} disabled>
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
        {grupos
          .filter((g) => g.defs.length > 0)
          .map((g) => (
            <div key={g.titulo} role="group" aria-label={g.titulo} className="space-y-1.5">
              <div className="flex items-center gap-1.5 px-1">
                <p className="c41-rotulo">{g.titulo}</p>
                {g.dica && <AjudaDoCampo texto={g.dica} rotulo={g.titulo} />}
              </div>
              <div className="flex flex-col">
                {g.defs.map((def) => {
                  const fixo = fixos.includes(def.key);
                  return (
                    <div key={def.key} title={def.description} className="flex items-center gap-1">
                      {/* O nome à esquerda e o interruptor à direita; a linha
                          inteira alterna, e no toque ela é mais alta. O fixo
                          fica ligado e travado (02/12/2026). */}
                      <Switch
                        checked={fixo || blocos.includes(def.key)}
                        onCheckedChange={(ligado) => onTrocar(def.key, ligado)}
                        disabled={restaurando || fixo}
                        rotulo={def.label}
                        className="min-w-0 flex-1 flex-row-reverse justify-between px-1 py-1.5 [@media(pointer:coarse)]:py-2.5"
                      />
                      {def.grupo === "bloco" &&
                        (doSetor ? (
                          <IconButton
                            variant="ghost"
                            size="sm"
                            onClick={() => onFixar(def.key, !fixo)}
                            disabled={restaurando}
                            aria-pressed={fixo}
                            aria-label={`${fixo ? "Soltar" : "Fixar"} para todo o setor: ${def.label}`}
                            title={fixo ? "Fixo para todo o setor" : "Fixar para todo o setor"}
                            className={fixo ? "text-brand" : "text-fg-muted"}
                          >
                            {fixo ? <Lock size={14} /> : <LockOpen size={14} />}
                          </IconButton>
                        ) : (
                          fixo && <CadeadoDoCampo motivo="Fixo no padrão do setor" rotulo={def.label} />
                        ))}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
      </div>
      <div className="border-t border-border pt-2">
        <Button variant="ghost" size="sm" onClick={onRestaurar} disabled={!temOQueRestaurar || restaurando} className="-ml-2">
          <RotateCcw size={13} /> {alvo.tipo === "setor" ? "Restaurar padrão" : "Voltar ao padrão do setor"}
        </Button>
      </div>
    </div>
  );
}
