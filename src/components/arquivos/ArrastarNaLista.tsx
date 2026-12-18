"use client";

import { useRef, useState, type DragEvent } from "react";
import { Eye, MoveRight, Upload } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { DA_PASTA, DO_ARQUIVO, podeReceberArrastados, type LinhaDaArvore } from "@/lib/drive/arvore";

/** Onde algo pode ser solto: a pasta aberta ou uma pasta da lista. */
export type DestinoDeSoltar = { id: string; nome: string; clienteVe: boolean };

/** O que se arrasta de dentro da lista: a linha, ou a seleção inteira quando a linha está nela. */
export type ItensArrastados = { arquivos: string[]; pastas: string[] };

/** O tipo do dado do arrastar entre linhas: outro site ou outra aba não solta aqui. */
const DAS_LINHAS = "application/x-connect-arquivos";

const temArquivos = (e: DragEvent) => e.dataTransfer.types.includes("Files");
const contarArquivos = (n: number) => (n === 1 ? "1 arquivo" : `${n} arquivos`);
const contarItens = (n: number) => (n === 1 ? "1 item" : `${n} itens`);

type Alvo = { destino: DestinoDeSoltar; tipo: "enviar" | "mover"; quantos: number; daLinha: boolean };

/**
 * Arrastar e soltar na lista dos Arquivos (18/12/2026, MEL-1477, decisão G1),
 * como na pasta de rede:
 *
 * - arquivos do computador soltos na lista vão para a pasta aberta; soltos em
 *   cima de uma pasta da lista, para ela. O envio é o de sempre
 *   (`EnvioDeArquivos`, a rota `/api/arquivos/enviar`): o mesmo limite, os
 *   mesmos tipos e a mesma permissão;
 * - uma linha (ou a seleção, quando a linha está nela) solta em cima de uma
 *   pasta da lista muda de lugar, com o "Desfazer" do lote.
 *
 * Uma faixa no alto da lista diz para onde vai e se o cliente vê, e a pasta
 * de destino acende. Só quem pode mexer vê o arrastar; a pasta do modelo não se
 * arrasta.
 */
export function useArrastarNaLista({
  pastaAberta,
  moverLinhas,
  escolhidos,
  onde,
  aoSoltarArquivos,
  aoMover,
}: {
  /** A pasta aberta, quando quem vê pode enviar nela; `null` no primeiro nível ou para quem só lê. */
  pastaAberta: DestinoDeSoltar | null;
  /** As linhas se arrastam para mover (dentro de uma pasta, para quem mexe nela). */
  moverLinhas: boolean;
  escolhidos: ReadonlySet<string>;
  /** Onde está cada item da lista (`ondeEstaCadaItem`): para não pôr uma pasta dentro dela mesma. */
  onde: ReadonlyMap<string, string | null>;
  aoSoltarArquivos: (destino: DestinoDeSoltar, arquivos: File[]) => void;
  aoMover: (destino: DestinoDeSoltar, itens: ItensArrastados) => void;
}) {
  const [alvo, setAlvo] = useState<Alvo | null>(null);
  const arrastados = useRef<{ chaves: Set<string>; itens: ItensArrastados } | null>(null);

  const podeReceber = (destinoId: string) => !!arrastados.current && podeReceberArrastados(destinoId, arrastados.current.chaves, onde);

  const limpar = () => setAlvo(null);

  /** A lista inteira: o que vem do computador vai para a pasta aberta. */
  const daSecao = {
    onDragOver: (e: DragEvent<HTMLElement>) => {
      // A linha que recebe para o evento aqui: chegar na lista é estar fora de uma pasta que recebe.
      if (!temArquivos(e) || !pastaAberta) {
        if (alvo) limpar();
        return;
      }
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      if (alvo?.destino.id !== pastaAberta.id || alvo.daLinha) setAlvo({ destino: pastaAberta, tipo: "enviar", quantos: e.dataTransfer.items.length, daLinha: false });
    },
    onDragLeave: (e: DragEvent<HTMLElement>) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) limpar();
    },
    onDrop: (e: DragEvent<HTMLElement>) => {
      limpar();
      if (!temArquivos(e) || !pastaAberta) return;
      e.preventDefault();
      aoSoltarArquivos(pastaAberta, [...e.dataTransfer.files]);
    },
  };

  /** Os atributos de arrastar e soltar de uma linha da lista. */
  function daLinha(l: Extract<LinhaDaArvore, { tipo: "pasta" | "arquivo" }>) {
    const chave = l.tipo === "pasta" ? DA_PASTA + l.pasta.id : DO_ARQUIVO + l.arquivo.id;
    const arrastavel = moverLinhas && l.podeMexer && !(l.tipo === "pasta" && l.pasta.daCasa);
    const destino: DestinoDeSoltar | null =
      l.tipo === "pasta" ? { id: l.pasta.id, nome: l.pasta.nome, clienteVe: l.clienteVe || l.pasta.compartilhada || l.pasta.enviados } : null;
    const recebe = destino !== null && l.podeMexer;
    return {
      draggable: arrastavel || undefined,
      onDragStart: arrastavel
        ? (e: DragEvent<HTMLElement>) => {
            const chaves = escolhidos.has(chave) ? new Set(escolhidos) : new Set([chave]);
            const itens = {
              arquivos: [...chaves].filter((k) => k.startsWith(DO_ARQUIVO)).map((k) => k.slice(DO_ARQUIVO.length)),
              pastas: [...chaves].filter((k) => k.startsWith(DA_PASTA)).map((k) => k.slice(DA_PASTA.length)),
            };
            arrastados.current = { chaves, itens };
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData(DAS_LINHAS, JSON.stringify(itens));
          }
        : undefined,
      onDragEnd: arrastavel
        ? () => {
            arrastados.current = null;
            limpar();
          }
        : undefined,
      onDragOver: recebe
        ? (e: DragEvent<HTMLElement>) => {
            const deFora = temArquivos(e);
            const daLista = !deFora && e.dataTransfer.types.includes(DAS_LINHAS) && podeReceber(destino.id);
            if (!deFora && !daLista) return;
            e.preventDefault();
            e.stopPropagation();
            e.dataTransfer.dropEffect = deFora ? "copy" : "move";
            const quantos = deFora ? e.dataTransfer.items.length : arrastados.current!.chaves.size;
            if (alvo?.destino.id !== destino.id || !alvo.daLinha) setAlvo({ destino, tipo: deFora ? "enviar" : "mover", quantos, daLinha: true });
          }
        : undefined,
      onDrop: recebe
        ? (e: DragEvent<HTMLElement>) => {
            const itens = arrastados.current?.itens;
            limpar();
            if (temArquivos(e)) {
              e.preventDefault();
              e.stopPropagation();
              aoSoltarArquivos(destino, [...e.dataTransfer.files]);
            } else if (itens && podeReceber(destino.id)) {
              e.preventDefault();
              e.stopPropagation();
              arrastados.current = null;
              aoMover(destino, itens);
            }
          }
        : undefined,
    };
  }

  return { daSecao, daLinha, alvoId: alvo?.daLinha ? alvo.destino.id : null, alvo };
}

/** A faixa do alto da lista enquanto algo é arrastado por cima: para onde vai e se o cliente vê. */
export function FaixaDeSoltar({ alvo }: { alvo: Alvo | null }) {
  return (
    <div role="status" aria-live="polite" className={alvo ? "px-4 pt-3 max-md:px-0" : "sr-only"}>
      {alvo && (
        <Aviso tom="marca" icone={alvo.tipo === "enviar" ? <Upload /> : <MoveRight />}>
          <span className="font-medium">
            {alvo.tipo === "enviar"
              ? `Solte para enviar ${alvo.quantos > 0 ? contarArquivos(alvo.quantos) : "os arquivos"} para “${alvo.destino.nome}”`
              : `Solte para mover ${contarItens(alvo.quantos)} para “${alvo.destino.nome}”`}
          </span>
          <span className="text-fg-secondary">
            {" · "}
            {alvo.destino.clienteVe ? (
              <>
                <Eye size={13} className="inline align-text-bottom" aria-hidden /> o cliente vê esta pasta
              </>
            ) : (
              "o cliente não vê esta pasta"
            )}
          </span>
        </Aviso>
      )}
    </div>
  );
}
