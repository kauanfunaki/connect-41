"use client";

import { useState, useTransition } from "react";
import { ArrowDown, ArrowUp, Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { Aviso } from "@/components/ui/Aviso";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { useToast } from "@/components/ui/Toast";
import { ModuleIcon } from "@/components/shared/ModuleIcon";
import { montarMenuDoSetor, pelaOrdem, telasDoBloco, type BlocoDoMenu, type EntradaDoMenu, type OrdemDoMenu, type TelaDoMenu } from "@/lib/menuDoSetor";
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
 */
export function OrganizarMenu({ setor, codigoDoSetor, telas, geral = [], ordemInicial, personalizada, disponivel, salvar, restaurar }: Props) {
  const toast = useToast();
  const [isPending, startTransition] = useTransition();
  const [ordem, setOrdem] = useState<OrdemDoMenu>(ordemInicial);
  const [mexeu, setMexeu] = useState(personalizada);
  const [aviso, setAviso] = useState("");
  const blocos = montarMenuDoSetor(telas, ordem, codigoDoSetor);
  const todasAsTelas = (bs: BlocoDoMenu[]) => bs.flatMap(telasDoBloco).map((t) => t.code);

  function aplicar(nova: OrdemDoMenu, frase: string) {
    const anterior = ordem;
    setOrdem(nova);
    setAviso(frase);
    startTransition(async () => {
      const r = await salvar(JSON.stringify(nova));
      if (r?.error) {
        setOrdem(anterior);
        setAviso("");
        toast.error(r.error);
        return;
      }
      setMexeu(true);
    });
  }

  function moverBloco(i: number, passo: -1 | 1) {
    const nome = nomeDoBloco(blocos[i]!);
    aplicar({ ...ordem, grupos: trocar(blocos.map((b) => b.grupo), i, i + passo), telas: todasAsTelas(blocos) },`${nome} ${passo < 0 ? "subiu" : "desceu"} no menu de ${setor}.`);
  }

  /** Troca duas telas de lugar (irmãs: do mesmo grupo, ou filhas da mesma mãe). */
  function moverTela(a: TelaDoMenu, b: TelaDoMenu, passo: -1 | 1) {
    const lista = todasAsTelas(blocos);
    aplicar({ ...ordem, grupos: blocos.map((x) => x.grupo), telas:trocar(lista, lista.indexOf(a.code), lista.indexOf(b.code)) }, `${a.label} ${passo < 0 ? "subiu" : "desceu"} no menu de ${setor}.`);
  }

  /** O olho de uma tela do setor (`ocultas`). */
  function alternarTela(t: TelaDoMenu) {
    const sai = !(ordem.ocultas ?? []).includes(t.code);
    aplicar({ ...ordem, ocultas: alternarOculta(ordem.ocultas ?? [], t.code) }, `${t.label} ${sai ? "saiu do" : "voltou ao"} menu de ${setor}.`);
  }

  /** O olho de um item do Geral (`mae` ausente) ou de dentro de um menu (`ocultasDentro[mae]`). */
  function alternarItem(item: ItemDoOlho, mae?: string) {
    const atual = mae ? ordem.ocultasDentro?.[mae] ?? [] : ordem.ocultasGeral ?? [];
    const sai = !atual.includes(item.chave);
    const novo = alternarOculta(atual, item.chave);
    aplicar(
      mae ? { ...ordem, ocultasDentro: { ...ordem.ocultasDentro, [mae]: novo } } : { ...ordem, ocultasGeral: novo },
      `${item.label} ${sai ? "saiu do" : "voltou ao"} menu de ${setor}.`,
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
      setAviso(`O menu de ${setor} voltou à ordem padrão.`);
    });
  }

  const travado = !disponivel || isPending;
  const setas = (rotulo: string, i: number, total: number, mover: (passo: -1 | 1) => void) => (
    <span className="flex shrink-0 items-center gap-1">
      <IconButton size="sm" variant="framed" title={`Subir ${rotulo}`} disabled={travado || i === 0} onClick={() => mover(-1)}>
        <ArrowUp size={14} aria-hidden />
      </IconButton>
      <IconButton size="sm" variant="framed" title={`Descer ${rotulo}`} disabled={travado || i === total - 1} onClick={() => mover(1)}>
        <ArrowDown size={14} aria-hidden />
      </IconButton>
    </span>
  );
  // O olho fica na ponta direita de toda linha, depois das setas: a mesma coluna em todas.
  const olho = (label: string, oculto: boolean, alternar: () => void) => (
    <IconButton size="sm" variant="ghost" title={oculto ? `Mostrar ${label} no menu` : `Esconder ${label} do menu`} disabled={travado} onClick={alternar}>
      {oculto ? <EyeOff size={14} aria-hidden /> : <Eye size={14} aria-hidden />}
    </IconButton>
  );
  /** O nome da linha: apagado quando o item (ou o de cima) está escondido. */
  const nome = (label: string, apagado: boolean) => (
    <span className={`min-w-0 flex-1 truncate text-ui ${apagado ? "text-fg-muted" : "text-fg"}`}>
      {label}
      {apagado && <span className="sr-only"> (escondida do menu)</span>}
    </span>
  );
  const linhaDaTela = (t: TelaDoMenu, irmas: readonly TelaDoMenu[], i: number, recuo: string, apagadaPelaMae = false) => {
    const oculta = (ordem.ocultas ?? []).includes(t.code);
    return (
      <li key={t.code} className={`flex items-center gap-3 py-2 pr-3 ${recuo}`}>
        <span
          aria-hidden
          className={`inline-grid size-6 shrink-0 place-items-center rounded-md bg-surface-2 [&>svg]:size-3.5 ${oculta || apagadaPelaMae ? "text-fg-muted opacity-60" : "text-fg-secondary"}`}
        >
          <ModuleIcon code={t.code} />
        </span>
        {nome(t.label, oculta || apagadaPelaMae)}
        {irmas.length > 1 && setas(t.label, i, irmas.length, (passo) => moverTela(t, irmas[i + passo]!, passo))}
        {olho(t.label, oculta, () => alternarTela(t))}
      </li>
    );
  };
  /** Uma linha que não é tela do catálogo: um item do Geral, ou uma aba com entrada no menu. */
  const linhaDoItem = (item: ItemDoOlho, recuo: string, mae?: string, apagadaPelaMae = false) => {
    const oculto = escondido(item.chave, mae);
    return (
      <li key={item.chave} className={`flex items-center gap-3 py-2 pr-3 ${recuo}`}>
        {nome(item.label, oculto || apagadaPelaMae)}
        {olho(item.label, oculto, () => alternarItem(item, mae))}
      </li>
    );
  };
  const entrada = (e: EntradaDoMenu, irmas: readonly EntradaDoMenu[], i: number, recuo: string) => {
    const maeOculta = (ordem.ocultas ?? []).includes(e.tela.code);
    const abas = abasNoMenu(e.tela.code);
    return (
      <li key={e.tela.code}>
        <ul>
          {linhaDaTela(e.tela, irmas.map((x) => x.tela), i, recuo)}
          {(e.filhas.length > 0 || abas.length > 0) && (
            <li>
              {/* O fio passa pelo centro do ícone da mãe, como no menu. */}
              <ul aria-label={`Telas dentro de ${e.tela.label}`} className={`border-l border-border ${recuo === "pl-4" ? "ml-7" : "ml-[3.25rem]"}`}>
                {e.filhas.map((f, j) => linhaDaTela(f, e.filhas, j, "pl-3", maeOculta))}
                {abas.map((a) => linhaDoItem(a, "pl-3", e.tela.code, maeOculta))}
              </ul>
            </li>
          )}
        </ul>
      </li>
    );
  };
  const itensDoGeral = pelaOrdem(geral, (g) => g.chave, ordem.geral ?? []);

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

        {itensDoGeral.length > 0 && (
          <div className="border border-border rounded-lg overflow-hidden bg-surface">
            <p className="c41-rotulo bg-surface-2 py-2 pl-4 pr-3">Geral</p>
            <ul aria-label="Geral" className="divide-y divide-border border-t border-border">
              {itensDoGeral.map((g) => (
                <li key={g.chave}>
                  <ul>
                    {linhaDoItem(g, "pl-4")}
                    {g.filhos && g.filhos.length > 0 && (
                      <li>
                        <ul aria-label={`Telas dentro de ${g.label}`} className="ml-7 border-l border-border">
                          {pelaOrdem(g.filhos, (x) => x.chave, ordem.dentro?.[g.chave] ?? []).map((x) => linhaDoItem(x, "pl-3", g.chave, escondido(g.chave)))}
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
          <ul aria-label={`Menu de ${setor}`} className="border border-border rounded-lg divide-y divide-border overflow-hidden bg-surface">
            {blocos.map((b, i) => (
              <li key={b.grupo}>
                {b.tipo === "solta" ? (
                  <ul>{entrada(b.entrada, [b.entrada], 0, "pl-4")}</ul>
                ) : (
                  <>
                    <div className="flex items-center gap-3 bg-surface-2 py-2 pl-4 pr-3">
                      <span className="c41-rotulo min-w-0 flex-1 truncate">{b.grupo}</span>
                      <span className="text-micro tabular-nums text-fg-muted">{b.telas} {b.telas === 1 ? "tela" : "telas"}</span>
                    </div>
                    <ul aria-label={`Grupo ${b.grupo}`}>{b.entradas.map((e, j) => entrada(e, b.entradas, j, "pl-10"))}</ul>
                  </>
                )}
                {blocos.length > 1 && (
                  <div className="flex items-center justify-end gap-2 border-t border-border/60 px-3 py-1.5">
                    <span className="text-fs-1 text-fg-muted">{b.tipo === "grupo" ? `Grupo ${b.grupo}` : b.entrada.tela.label} no menu</span>
                    {setas(b.tipo === "grupo" ? `o grupo ${b.grupo}` : b.entrada.tela.label, i, blocos.length, (passo) => moverBloco(i, passo))}
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}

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
