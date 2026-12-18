"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { abrirNaLista } from "@/app/(app)/arquivos/arvoreActions";
import {
  MAXIMO_DE_ABERTAS,
  achatarArvore,
  chaveDaExpansao,
  lerExpansao,
  ondeEstaCadaItem,
  pastasCarregadas,
  pastasParaCarregar,
  type EstadoDaPasta,
  type RaizDaArvore,
} from "@/lib/drive/arvore";
import type { ColunaDaPasta, Ordem } from "@/lib/drive/ordem";

const FALHA = "Não deu para abrir. Tente de novo.";
/** O aviso de que a lista de pastas abertas mudou, para as outras listas da mesma aba. */
const EVENTO = "connect:arquivos:abertas";

function lerDaSessao(chave: string): string {
  try {
    return window.sessionStorage.getItem(chave) ?? "";
  } catch {
    return "";
  }
}

function gravarNaSessao(chave: string, ids: readonly string[]) {
  try {
    window.sessionStorage.setItem(chave, JSON.stringify(ids.slice(-MAXIMO_DE_ABERTAS)));
  } catch {
    // Sem armazenamento, a expansão vale só enquanto a tela está aberta.
  }
  window.dispatchEvent(new Event(EVENTO));
}

const ouvir = (avisar: () => void) => {
  window.addEventListener(EVENTO, avisar);
  return () => window.removeEventListener(EVENTO, avisar);
};

/**
 * A setinha ▸ da lista dos Arquivos (18/12/2026, MEL-1477, E1): quais pastas
 * estão abertas, o que cada uma já carregou e as linhas que a lista desenha.
 *
 * - As pastas abertas ficam na sessão do navegador, por empresa: quem sai e
 *   volta à mesma empresa encontra aberto o que deixou, até fechar a aba.
 * - Cada pasta carrega quando abre (`abrirNaLista`); as abertas se pedem de
 *   novo quando a lista muda (outra ordem, ou a tela recarregou depois de uma
 *   ação), para não mostrar o que já saiu dali.
 */
export function useArvoreDaLista({ escopo, raiz, ordem }: { escopo: string | null; raiz: RaizDaArvore; ordem: Ordem<ColunaDaPasta> | null }) {
  const chave = chaveDaExpansao(escopo);
  const guardado = useSyncExternalStore(ouvir, () => lerDaSessao(chave), () => "");
  const abertas = useMemo(() => new Set(lerExpansao(guardado)), [guardado]);
  const [estados, setEstados] = useState<ReadonlyMap<string, EstadoDaPasta>>(() => new Map());
  // Os pedidos em andamento, por pasta: só vale a resposta do último.
  const pedidos = useRef(new Map<string, number>());
  const contador = useRef(0);

  const pedir = useCallback(
    (pastaId: string, desde = 0) => {
      const este = ++contador.current;
      pedidos.current.set(pastaId, este);
      abrirNaLista(pastaId, ordem, desde)
        .catch(() => ({ error: FALHA }))
        .then((r) => {
          if (pedidos.current.get(pastaId) !== este) return;
          pedidos.current.delete(pastaId);
          setEstados((antes) => {
            const agora = new Map(antes);
            const atual = antes.get(pastaId);
            if ("error" in r) {
              // Falhou o "Mostrar mais": fica o que já estava, com o erro.
              agora.set(pastaId, { filhos: desde > 0 ? atual?.filhos ?? null : null, carregando: false, erro: r.error });
            } else if (desde > 0 && atual?.filhos) {
              agora.set(pastaId, { filhos: { ...r.filhos, arquivos: [...atual.filhos.arquivos, ...r.filhos.arquivos], subpastas: atual.filhos.subpastas, desde: 0 }, carregando: false, erro: null });
            } else {
              agora.set(pastaId, { filhos: r.filhos, carregando: false, erro: null });
            }
            return agora;
          });
        });
    },
    [ordem]
  );

  // O que abriu e ainda não chegou. A linha "Carregando…" sai do próprio estado vazio.
  useEffect(() => {
    for (const id of pastasParaCarregar(raiz, abertas, estados)) if (!pedidos.current.has(id)) pedir(id);
  }, [raiz, abertas, estados, pedir]);

  // A lista mudou (ordem, ação, outra página): o que já carregou se pede de novo, sem fechar.
  const estadosAgora = useRef(estados);
  useEffect(() => {
    estadosAgora.current = estados;
  }, [estados]);
  useEffect(() => {
    // Só quando a lista de cima ou a ordem muda; abrir uma pasta é o efeito de cima.
    for (const id of pastasCarregadas(raiz, estadosAgora.current)) pedir(id);
  }, [raiz, pedir]);

  const gravar = useCallback((ids: Iterable<string>) => gravarNaSessao(chave, [...ids]), [chave]);

  const alternar = useCallback(
    (pastaId: string, abrir?: boolean) => {
      const agora = new Set(abertas);
      const vaiAbrir = abrir ?? !agora.has(pastaId);
      if (vaiAbrir === agora.has(pastaId)) return;
      if (vaiAbrir) agora.add(pastaId);
      else agora.delete(pastaId);
      // O erro de antes não prende a pasta: abrir de novo tenta de novo.
      if (vaiAbrir && estados.get(pastaId)?.erro) {
        setEstados((antes) => {
          const m = new Map(antes);
          m.delete(pastaId);
          return m;
        });
      }
      gravar(agora);
    },
    [abertas, estados, gravar]
  );

  const recolherTudo = useCallback(() => gravar([]), [gravar]);

  const mostrarMais = useCallback(
    (pastaId: string) => {
      const atual = estados.get(pastaId);
      if (!atual?.filhos || atual.carregando) return;
      setEstados((antes) => new Map(antes).set(pastaId, { ...atual, carregando: true, erro: null }));
      pedir(pastaId, atual.filhos.arquivos.length);
    },
    [estados, pedir]
  );

  const linhas = useMemo(() => achatarArvore(raiz, abertas, estados), [raiz, abertas, estados]);
  const onde = useMemo(() => ondeEstaCadaItem(raiz, estados), [raiz, estados]);
  const algumaAberta = linhas.some((l) => l.tipo === "pasta" && l.aberta);

  return { linhas, onde, alternar, recolherTudo, mostrarMais, algumaAberta };
}
