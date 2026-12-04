"use client";

import { useState, useTransition } from "react";
import { ArrowDown, ArrowRightLeft, ArrowUp, BookOpen, CalendarDays, ChevronRight, ContactRound, Eye, EyeOff, FolderKanban, Headset, LayoutGrid } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Aviso } from "@/components/ui/Aviso";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { Selo } from "@/components/ui/Selo";
import { useToast } from "@/components/ui/Toast";
import { Icone, ModuleIcon } from "@/components/shared/ModuleIcon";
import { ICONE_DO_GRUPO } from "@/lib/module-catalog";
import { montarMenuDoSetor, pelaOrdem, telasDoBloco, telasVisiveis, type BlocoDoMenu, type EntradaDoMenu, type OrdemDoMenu, type TelaDoMenu } from "@/lib/menuDoSetor";
import { abasNoMenu, alternarOculta, type ItemDoOlho } from "@/lib/organizarMenu";
import type { ActionState } from "@/lib/actionState";

type Props = {
  /** O nome do setor, para o texto. */
  setor: string;
  /** O código do setor: a ordem padrão do menu dele (`ORDEM_DO_MENU_DO_SETOR`). */
  codigoDoSetor?: string;
  /** As telas do menu do setor, na ordem do catálogo. */
  telas: TelaDoMenu[];
  /** Os itens do Geral do setor, com as telas de dentro dos grupos — para o olho (`itensDoGeralNoOlho`). */
  geral?: ItemDoOlho[];
  ordemInicial: OrdemDoMenu;
  personalizada: boolean;
  /** O banco respondeu — sem a tabela (deploy antes da migration), não dá para salvar. */
  disponivel: boolean;
  salvar: (json: string) => Promise<ActionState>;
  restaurar: () => Promise<ActionState>;
};

/** Troca dois itens de lugar numa lista (cópia). */
function trocar<T>(lista: readonly T[], i: number, j: number): T[] {
  const nova = [...lista];
  [nova[i], nova[j]] = [nova[j]!, nova[i]!];
  return nova;
}

/** "A", "A e B", "A, B e C". */
function emFrase(nomes: readonly string[]): string {
  return nomes.length <= 1 ? (nomes[0] ?? "") : `${nomes.slice(0, -1).join(", ")} e ${nomes[nomes.length - 1]}`;
}

/** O ícone de cada item do Geral na prévia — os mesmos do menu (`listaDoGeral`, no AppShell). */
const ICONE_DO_GERAL: Record<string, React.ReactNode> = {
  cadastros: <ContactRound />,
  quadros: <FolderKanban />,
  transferencias: <ArrowRightLeft />,
  chamados: <ModuleIcon code="helpdesk" />,
  agenda: <CalendarDays />,
  clientes: <Headset />,
  apoio: <BookOpen />,
};

/** A chave da última mudança na prévia: o grupo do bloco do setor, ou `geral:<chave>`. */
type Marca = string | null;

// As duas colunas fixas de toda linha (MEL-1037): "Posição" cabe as duas setas
// pequenas (2 × 28px); "No menu", o olho.
const COLUNA_DA_POSICAO = "flex w-15 shrink-0 items-center justify-center gap-0.5";
const COLUNA_DO_OLHO = "flex w-12 shrink-0 items-center justify-center";
/** O recuo de cada nível: a linha de cima, a tela do grupo (ou a filha da solta) e a filha da tela do grupo. */
const RECUO = ["pl-4", "pl-10", "pl-16"] as const;

/**
 * Organizar menu (05/11/2026, pedido do Kauan): o super admin sobe e desce os
 * grupos e as telas do menu de um setor. Cada clique grava na hora, como os
 * interruptores do menu Geral; se a gravação falha, a lista volta. A lista é a
 * mesma regra do menu (`montarMenuDoSetor`), então o que se vê aqui é o menu.
 *
 * Setas, e não arrastar: dá para fazer só com o teclado e o leitor de tela diz
 * o que mudou.
 *
 * 02/12/2026 (melhoria-944): o olho do organizador da lateral veio para cá,
 * que virou o único lugar de organizar o menu. Esconde e mostra as telas do
 * setor, os itens do Geral e o que fica dentro de um menu (abas e telas dos
 * grupos do Geral), sem tirar do lugar: o item escondido fica na lista, com o
 * olho fechado e o nome apagado, e um clique o devolve ao menu.
 *
 * 04/12/2026 (MEL-1037, alternativa B "Lista arrumada + prévia do menu"): duas
 * colunas fixas com cabeçalho — "Posição" (as setas) e "No menu" (o olho) —,
 * no mesmo lugar em toda linha; o Geral numa caixa própria, só com o olho; as
 * telas do setor sem o ícone de cada uma; o grupo sobe e desce pela própria
 * linha (sumiu a linha de pé "Grupo X no menu"); a escondida ganha o selo
 * "Escondida". Ao lado, "Como fica o menu de {setor}": o desenho do menu como
 * vai ficar, com a última mudança em azul e o que está fora do menu embaixo.
 */
export function OrganizarMenu({ setor, codigoDoSetor, telas, geral = [], ordemInicial, personalizada, disponivel, salvar, restaurar }: Props) {
  const toast = useToast();
  const [isPending, startTransition] = useTransition();
  const [ordem, setOrdem] = useState<OrdemDoMenu>(ordemInicial);
  const [mexeu, setMexeu] = useState(personalizada);
  const [aviso, setAviso] = useState("");
  const [ultima, setUltima] = useState<Marca>(null);
  const blocos = montarMenuDoSetor(telas, ordem, codigoDoSetor);
  const todasAsTelas = (bs: BlocoDoMenu[]) => bs.flatMap(telasDoBloco).map((t) => t.code);
  const itensDoGeral = pelaOrdem(geral, (g) => g.chave, ordem.geral ?? []);
  /** O grupo do bloco onde está a tela (a marca da prévia). */
  const blocoDaTela = (code: string): Marca => blocos.find((b) => telasDoBloco(b).some((t) => t.code === code))?.grupo ?? null;

  function aplicar(nova: OrdemDoMenu, frase: string, marca: Marca) {
    const anterior = ordem;
    const marcaAnterior = ultima;
    setOrdem(nova);
    setAviso(frase);
    setUltima(marca);
    startTransition(async () => {
      const r = await salvar(JSON.stringify(nova));
      if (r?.error) {
        setOrdem(anterior);
        setUltima(marcaAnterior);
        setAviso("");
        toast.error(r.error);
        return;
      }
      setMexeu(true);
    });
  }

  function moverBloco(i: number, passo: -1 | 1) {
    const nome = nomeDoBloco(blocos[i]!);
    aplicar(
      { ...ordem, grupos: trocar(blocos.map((b) => b.grupo), i, i + passo), telas: todasAsTelas(blocos) },
      `${nome} ${passo < 0 ? "subiu" : "desceu"} no menu de ${setor}.`,
      blocos[i]!.grupo,
    );
  }

  /** Troca duas telas de lugar (irmãs: do mesmo grupo, ou filhas da mesma mãe). */
  function moverTela(a: TelaDoMenu, b: TelaDoMenu, passo: -1 | 1) {
    const lista = todasAsTelas(blocos);
    aplicar(
      { ...ordem, grupos: blocos.map((x) => x.grupo), telas: trocar(lista, lista.indexOf(a.code), lista.indexOf(b.code)) },
      `${a.label} ${passo < 0 ? "subiu" : "desceu"} no menu de ${setor}.`,
      blocoDaTela(a.code),
    );
  }

  /** O olho de uma tela do setor (`ocultas`). */
  function alternarTela(t: TelaDoMenu) {
    const sai = !(ordem.ocultas ?? []).includes(t.code);
    aplicar({ ...ordem, ocultas: alternarOculta(ordem.ocultas ?? [], t.code) }, `${t.label} ${sai ? "saiu do" : "voltou ao"} menu de ${setor}.`, blocoDaTela(t.code));
  }

  /** O olho de um item do Geral (`mae` ausente) ou de dentro de um menu (`ocultasDentro[mae]`). */
  function alternarItem(item: ItemDoOlho, mae?: string) {
    const atual = mae ? ordem.ocultasDentro?.[mae] ?? [] : ordem.ocultasGeral ?? [];
    const sai = !atual.includes(item.chave);
    const novo = alternarOculta(atual, item.chave);
    const marca = !mae ? `geral:${item.chave}` : itensDoGeral.some((g) => g.chave === mae) ? `geral:${mae}` : blocoDaTela(mae);
    aplicar(
      mae ? { ...ordem, ocultasDentro: { ...ordem.ocultasDentro, [mae]: novo } } : { ...ordem, ocultasGeral: novo },
      `${item.label} ${sai ? "saiu do" : "voltou ao"} menu de ${setor}.`,
      marca,
    );
  }
  const escondido = (chave: string, mae?: string) => (mae ? ordem.ocultasDentro?.[mae] ?? [] : ordem.ocultasGeral ?? []).includes(chave);
  const quantasEscondidas =
    (ordem.ocultas?.length ?? 0) + (ordem.ocultasGeral?.length ?? 0) + Object.values(ordem.ocultasDentro ?? {}).reduce((n, l) => n + l.length, 0);

  function voltarAoPadrao() {
    startTransition(async () => {
      const r = await restaurar();
      if (r?.error) {
        toast.error(r.error);
        return;
      }
      setOrdem({ grupos: [], telas: [] });
      setMexeu(false);
      setUltima(null);
      setAviso(`O menu de ${setor} voltou à ordem padrão.`);
    });
  }

  const travado = !disponivel || isPending;
  /** A coluna "Posição": as setas, sem moldura; vazia quando não há com quem trocar. */
  const posicao = (rotulo: string, i: number, total: number, mover: (passo: -1 | 1) => void) => (
    <span className={COLUNA_DA_POSICAO}>
      {total > 1 && (
        <>
          <IconButton size="sm" title={`Subir ${rotulo}`} disabled={travado || i === 0} onClick={() => mover(-1)}>
            <ArrowUp size={14} aria-hidden />
          </IconButton>
          <IconButton size="sm" title={`Descer ${rotulo}`} disabled={travado || i === total - 1} onClick={() => mover(1)}>
            <ArrowDown size={14} aria-hidden />
          </IconButton>
        </>
      )}
    </span>
  );
  /** A coluna "No menu": o olho. */
  const olho = (label: string, oculto: boolean, alternar: () => void) => (
    <span className={COLUNA_DO_OLHO}>
      <IconButton size="sm" title={oculto ? `Mostrar ${label} no menu` : `Esconder ${label} do menu`} disabled={travado} onClick={alternar}>
        {oculto ? <EyeOff size={14} aria-hidden /> : <Eye size={14} aria-hidden />}
      </IconButton>
    </span>
  );
  /**
   * O nome da linha. Escondida pelo olho: apagada e com o selo "Escondida".
   * Escondida junto com a de cima: só apagada (o selo fica na de cima).
   */
  const nome = (label: string, oculto: boolean, apagadaPelaMae: boolean, nivel: number) => (
    <span className="flex min-w-0 flex-1 items-center gap-2">
      {nivel > 0 && <span aria-hidden className="-ml-3.5 h-px w-2.5 shrink-0 bg-border-strong" />}
      <span className={`min-w-0 truncate text-ui ${oculto || apagadaPelaMae ? "text-fg-muted" : "text-fg"}`}>
        {label}
        {apagadaPelaMae && !oculto && <span className="sr-only"> (fora do menu com a tela de cima)</span>}
      </span>
      {oculto && <Selo tom="neutro" className="shrink-0">Escondida</Selo>}
    </span>
  );
  const LINHA = "flex min-h-10 items-center gap-3 py-1 pr-3";

  const linhaDaTela = (t: TelaDoMenu, nivel: number, posicaoDaLinha: React.ReactNode, apagadaPelaMae = false) => {
    const oculta = (ordem.ocultas ?? []).includes(t.code);
    return (
      <li key={t.code} className={`${LINHA} ${RECUO[nivel]}`}>
        {nome(t.label, oculta, apagadaPelaMae, nivel)}
        {posicaoDaLinha}
        {olho(t.label, oculta, () => alternarTela(t))}
      </li>
    );
  };
  /** Uma linha que não é tela do catálogo: um item do Geral, ou uma aba com entrada no menu. */
  const linhaDoItem = (item: ItemDoOlho, nivel: number, mae?: string, apagadaPelaMae = false) => {
    const oculto = escondido(item.chave, mae);
    return (
      <li key={item.chave} className={`${LINHA} ${RECUO[nivel]}`}>
        {nome(item.label, oculto, apagadaPelaMae, nivel)}
        <span aria-hidden className={COLUNA_DA_POSICAO} />
        {olho(item.label, oculto, () => alternarItem(item, mae))}
      </li>
    );
  };
  /** As filhas e as abas de uma tela, um nível abaixo dela. */
  const deDentro = (e: EntradaDoMenu, nivel: number) => {
    const maeOculta = (ordem.ocultas ?? []).includes(e.tela.code);
    const abas = abasNoMenu(e.tela.code);
    if (e.filhas.length === 0 && abas.length === 0) return null;
    return (
      <li>
        <ul aria-label={`Telas dentro de ${e.tela.label}`}>
          {e.filhas.map((f, j) => linhaDaTela(f, nivel, posicao(f.label, j, e.filhas.length, (passo) => moverTela(f, e.filhas[j + passo]!, passo)), maeOculta))}
          {abas.map((a) => linhaDoItem(a, nivel, e.tela.code, maeOculta))}
        </ul>
      </li>
    );
  };

  /** O cabeçalho de uma caixa: o título e as duas colunas. */
  const cabecalho = (titulo: string, comPosicao: boolean) => (
    <div className="flex items-center gap-3 border-b border-border py-2 pl-4 pr-3">
      <span className="c41-rotulo min-w-0 flex-1 truncate">{titulo}</span>
      <span aria-hidden className={`c41-rotulo ${COLUNA_DA_POSICAO}`}>
        {comPosicao ? "Posição" : ""}
      </span>
      <span aria-hidden className={`c41-rotulo ${COLUNA_DO_OLHO}`}>
        No menu
      </span>
    </div>
  );

  return (
    <section aria-label="Ordem no menu">
      {/* As regras da ordem foram para o artigo de ajuda (17/11/2026, melhoria-707).
          02/12/2026 (melhoria-944): recolhida ao abrir o setor — o foco da tela
          são os Módulos —, com "Padrão" ou "Personalizada" na linha. */}
      <BlocoRecolhivel
        titulo={<span className="text-card-title">Ordem no menu</span>}
        resumo={`${mexeu ? "Personalizada" : "Padrão"}${quantasEscondidas > 0 ? ` · ${quantasEscondidas} ${quantasEscondidas === 1 ? "escondida" : "escondidas"}` : ""}`}
        className="bg-surface shadow-xs"
        classeDoConteudo="space-y-4 px-4 pb-4"
      >
        {!disponivel && <Aviso tom="atencao">Falta atualizar o banco (migration): por ora vale a ordem padrão.</Aviso>}

        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_14.5rem]">
          <div className="min-w-0 space-y-4">
            {itensDoGeral.length > 0 && (
              <div className="overflow-hidden rounded-lg border border-border bg-surface">
                {cabecalho("Geral · só mostrar ou esconder", false)}
                <ul aria-label="Geral" className="divide-y divide-border">
                  {itensDoGeral.map((g) => (
                    <li key={g.chave}>
                      <ul>
                        {linhaDoItem(g, 0)}
                        {g.filhos && g.filhos.length > 0 && (
                          <li>
                            <ul aria-label={`Telas dentro de ${g.label}`}>
                              {pelaOrdem(g.filhos, (x) => x.chave, ordem.dentro?.[g.chave] ?? []).map((x) => linhaDoItem(x, 1, g.chave, escondido(g.chave)))}
                            </ul>
                          </li>
                        )}
                      </ul>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {telas.length === 0 ? (
              <p className="text-body text-fg-muted">O menu de {setor} não tem telas do setor.</p>
            ) : (
              <div className="overflow-hidden rounded-lg border border-border bg-surface">
                {cabecalho(`Telas de ${setor}`, true)}
                <ul aria-label={`Menu de ${setor}`} className="divide-y divide-border">
                  {blocos.map((b, i) => {
                    const doBloco = posicao(b.tipo === "grupo" ? `o grupo ${b.grupo}` : b.entrada.tela.label, i, blocos.length, (passo) => moverBloco(i, passo));
                    return (
                      <li key={b.grupo}>
                        {b.tipo === "solta" ? (
                          <ul>
                            {linhaDaTela(b.entrada.tela, 0, doBloco)}
                            {deDentro(b.entrada, 1)}
                          </ul>
                        ) : (
                          <>
                            {/* O grupo sobe e desce pela própria linha. */}
                            <div className={`${LINHA} bg-surface-2 pl-4`}>
                              <span className="flex min-w-0 flex-1 items-baseline gap-2">
                                <span className="c41-rotulo min-w-0 truncate text-fg-secondary">{b.grupo}</span>
                                <span className="shrink-0 text-micro tabular-nums text-fg-muted">
                                  {b.telas} {b.telas === 1 ? "tela" : "telas"}
                                </span>
                              </span>
                              {doBloco}
                              <span aria-hidden className={COLUNA_DO_OLHO} />
                            </div>
                            <ul aria-label={`Grupo ${b.grupo}`}>
                              {b.entradas.map((e, j) => (
                                <li key={e.tela.code}>
                                  <ul>
                                    {linhaDaTela(e.tela, 1, posicao(e.tela.label, j, b.entradas.length, (passo) => moverTela(e.tela, b.entradas[j + passo]!.tela, passo)))}
                                    {deDentro(e, 2)}
                                  </ul>
                                </li>
                              ))}
                            </ul>
                          </>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>

          <PreviaDoMenu setor={setor} codigoDoSetor={codigoDoSetor} telas={telas} geral={itensDoGeral} ordem={ordem} ultima={ultima} />
        </div>

        <p role="status" aria-live="polite" className="sr-only">
          {aviso}
        </p>

        {disponivel && mexeu && (
          <Button variant="ghost" size="sm" onClick={voltarAoPadrao} disabled={isPending}>
            Voltar à ordem padrão
          </Button>
        )}
      </BlocoRecolhivel>
    </section>
  );
}

function nomeDoBloco(b: BlocoDoMenu): string {
  return b.tipo === "grupo" ? `O grupo ${b.grupo}` : b.entrada.tela.label;
}

/**
 * "Como fica o menu de {setor}" (MEL-1037): o desenho do menu do setor como
 * vai ficar — o Geral e as telas do setor, com ícone, nome e, onde há telas
 * dentro, o número delas e o "›" —, a última mudança em azul e, embaixo, o que
 * está fora do menu. Sai dos mesmos dados da lista (`montarMenuDoSetor` sobre
 * as telas que aparecem), sem consulta nova.
 *
 * Decorativa para o leitor de tela (`aria-hidden`): a lista ao lado diz tudo
 * — posição, o que está escondido (o selo) — e o aviso de cada clique é lido.
 */
function PreviaDoMenu({
  setor,
  codigoDoSetor,
  telas,
  geral,
  ordem,
  ultima,
}: {
  setor: string;
  codigoDoSetor?: string;
  telas: TelaDoMenu[];
  geral: ItemDoOlho[];
  ordem: OrdemDoMenu;
  ultima: Marca;
}) {
  const ocultasGeral = ordem.ocultasGeral ?? [];
  const ocultasDentro = (mae: string) => ordem.ocultasDentro?.[mae] ?? [];
  const abasVisiveis = (code: string) => abasNoMenu(code).filter((a) => !ocultasDentro(code).includes(a.chave));
  const blocos = montarMenuDoSetor(telasVisiveis(telas, ordem), ordem, codigoDoSetor);
  /** As telas da janela de uma entrada, fora ela mesma: as filhas e as abas com entrada no menu. */
  const dentroDa = (e: EntradaDoMenu) => e.filhas.length + abasVisiveis(e.tela.code).length;

  const doGeral = geral.flatMap((g) => {
    if (ocultasGeral.includes(g.chave)) return [];
    if (!g.filhos?.length) return [{ chave: g.chave, label: g.label, n: 0 }];
    const n = g.filhos.filter((f) => !ocultasDentro(g.chave).includes(f.chave)).length;
    // Grupo com todas as telas escondidas não aparece no menu.
    return n > 0 ? [{ chave: g.chave, label: g.label, n }] : [];
  });

  // Fora do menu: o que o olho escondeu, na ordem da lista.
  const nomeDaTela = new Map(telas.map((t) => [t.code, t.label]));
  const fora = [
    ...geral.flatMap((g) => [
      ...(ocultasGeral.includes(g.chave) ? [g.label] : []),
      ...(g.filhos ?? []).filter((f) => ocultasDentro(g.chave).includes(f.chave)).map((f) => f.label),
    ]),
    ...telas.flatMap((t) => [
      ...((ordem.ocultas ?? []).includes(t.code) ? [t.label] : []),
      ...abasNoMenu(t.code).filter((a) => ocultasDentro(t.code).includes(a.chave)).map((a) => `${a.label} (${nomeDaTela.get(t.code)})`),
    ]),
  ];

  const item = (chave: string, icone: React.ReactNode, label: string, n: number) => (
    <div
      key={chave}
      className={`flex h-8 items-center gap-2 rounded-md px-2.5 text-ui [&>svg]:size-4 [&>svg]:shrink-0 ${
        chave === ultima ?"bg-brand-subtle font-semibold text-brand ring-1 ring-inset ring-brand" : "text-fg-secondary"
      }`}
    >
      {icone}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {n > 0 && (
        <span className="inline-flex shrink-0 items-center gap-0.5 text-micro tabular-nums text-fg-muted">
          {n}
          <ChevronRight size={13} />
        </span>
      )}
    </div>
  );

  return (
    <div aria-hidden className="min-w-0 space-y-2">
      <p className="c41-rotulo">Como fica o menu de {setor}</p>
      <div className="flex flex-col gap-0.5 rounded-lg border border-border bg-sidebar-bg px-2 py-2.5">
        {doGeral.length > 0 && (
          <>
            <p className="c41-rotulo px-2.5 pt-1 pb-1">Geral</p>
            {doGeral.map((g) => item(`geral:${g.chave}`, ICONE_DO_GERAL[g.chave] ?? <LayoutGrid />, g.label, g.n))}
          </>
        )}
        <p className={`c41-rotulo px-2.5 pb-1 ${doGeral.length > 0 ? "pt-2.5" : "pt-1"}`}>{setor}</p>
        {blocos.length === 0 ? (
          <p className="px-2.5 py-1.5 text-fs-1 text-fg-muted">Nenhuma tela no menu.</p>
        ) : (
          blocos.map((b) =>
            b.tipo === "grupo"
              ? item(b.grupo, <Icone nome={ICONE_DO_GRUPO[b.grupo]} />, b.grupo, b.entradas.reduce((n, e) => n + 1 + dentroDa(e), 0))
              : item(b.grupo, <ModuleIcon code={b.entrada.tela.code} />, b.entrada.tela.label, dentroDa(b.entrada)),
          )
        )}
      </div>
      {(fora.length > 0 || ultima !== null) && (
        <p className="text-fs-1 leading-snug text-fg-muted">
          {fora.length > 0 && `Fora do menu: ${emFrase(fora)}.`}
          {fora.length > 0 && ultima !== null && " "}
          {ultima !== null && "Em azul, a última mudança."}
        </p>
      )}
    </div>
  );
}
