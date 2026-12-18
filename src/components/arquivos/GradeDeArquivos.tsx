"use client";

import Link from "next/link";
import { useState, type KeyboardEvent } from "react";
import { Blocks, Download } from "lucide-react";
import { Checkbox } from "@/components/ui/Checkbox";
import { IconButton } from "@/components/ui/IconButton";
import { IconeDoArquivo } from "@/components/shared/IconeDoArquivo";
import { formatarBytes } from "@/lib/fileSize";
import { dataRelativa, rotuloDeArquivos, rotuloDoConteudo, tipoDoArquivo } from "@/lib/drive/tela";
import { enderecoDaMiniatura } from "@/lib/drive/miniatura";
import type { TamanhoDaGrade } from "@/lib/drive/exibicao";
import { cliqueAbrePrevia, enderecoDoArquivo, IconeDaPasta, MenuDaPasta, MenuDoArquivo, quemMandou, type DaPasta, type DoArquivo } from "./LinhasDoNavegador";

/** Um cartão da grade: a pasta ou o arquivo, com as mesmas props da linha da lista. */
export type ItemDaGrade = { tipo: "pasta"; chave: string; p: DaPasta } | { tipo: "arquivo"; chave: string; p: DoArquivo };

/** O ícone grande no lugar da miniatura, pelo tamanho do cartão. */
const LADO_DO_ICONE: Record<TamanhoDaGrade, number> = { p: 32, m: 44, g: 64 };

/** O nome cortado em duas linhas; o inteiro vai na dica (com o tipo, o tamanho e quem mandou). */
const NOME = "line-clamp-2 wrap-anywhere text-ui font-medium text-fg";
/** O link que cobre o cartão inteiro; a caixinha e o "⋯" ficam por cima. */
const CARTAO_INTEIRO = "after:absolute after:inset-0 after:rounded-md after:content-['']";
const POR_CIMA = "relative z-10";

/**
 * O teclado da grade (I3): as setas andam pelos cartões — ← e → de um em um,
 * ↑ e ↓ uma fileira (as colunas são as que couberam na largura) —, Espaço
 * marca, e Enter é o do próprio link: entra na pasta ou abre a prévia.
 */
function teclaDaGrade(e: KeyboardEvent<HTMLElement>) {
  if (!["ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft", " "].includes(e.key)) return;
  const alvo = e.target as HTMLElement;
  if (alvo.closest("input, select, textarea, [role=menu], [role=dialog]")) return;
  const cartao = alvo.closest<HTMLElement>("[data-cartao]");
  if (!cartao) return;
  const cartoes = [...e.currentTarget.querySelectorAll<HTMLElement>("[data-cartao]")];
  const i = cartoes.indexOf(cartao);
  const colunas = Math.max(1, getComputedStyle(e.currentTarget).gridTemplateColumns.split(" ").filter(Boolean).length);
  e.preventDefault();
  if (e.key === " ") {
    cartao.querySelector<HTMLInputElement>("input[type=checkbox]")?.click();
    return;
  }
  const passo = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : e.key === "ArrowDown" ? colunas : -colunas;
  cartoes[i + passo]?.querySelector<HTMLElement>("[data-foco]")?.focus();
}

function CaixaDoCartao({ escolhido, onEscolher, nome }: { escolhido: boolean; onEscolher: () => void; nome: string }) {
  return (
    <div className={`c41-no-canto ${POR_CIMA} absolute left-1.5 top-1.5 flex rounded-sm bg-surface/90 p-0.5`} data-caixa>
      <Checkbox checked={escolhido} onChange={onEscolher} aria-label={`Selecionar ${nome}`} />
    </div>
  );
}

function CartaoDaPasta({ p, tamanho }: { p: DaPasta; tamanho: TamanhoDaGrade }) {
  const { pasta, escolhido } = p;
  return (
    <li {...p.linha} data-cartao className="c41-cartao-do-arquivo" data-escolhido={escolhido ? "true" : undefined} data-alvo={p.alvo ? "true" : undefined}>
      <div className="c41-miniatura">
        <IconeDaPasta pasta={pasta} size={LADO_DO_ICONE[tamanho]} />
      </div>
      <div className="flex min-w-0 flex-col gap-0.5 px-2.5 py-2">
        <Link href={p.href} data-foco className={`${NOME} hover:text-brand ${CARTAO_INTEIRO}`} data-dica={`${pasta.nome} · ${rotuloDoConteudo(pasta.conteudo)}`}>
          {pasta.nome}
        </Link>
        {tamanho !== "p" && (
          <span className="truncate text-helper text-fg-muted tabular-nums">
            {pasta.conteudo.arquivos > 0 ? rotuloDeArquivos(pasta.conteudo.arquivos) : pasta.conteudo.pastas > 0 ? "sem arquivos" : "vazia"}
          </span>
        )}
      </div>
      {escolhido !== null && <CaixaDoCartao escolhido={escolhido} onEscolher={p.onEscolher} nome={pasta.nome} />}
      {(p.podeMexer || p.onFixar) && (
        <div className={`c41-no-canto ${POR_CIMA} absolute right-1 top-1 rounded-sm bg-surface/90`}>
          <MenuDaPasta {...p} />
        </div>
      )}
    </li>
  );
}

/** A miniatura guardada, ou o ícone grande do tipo (sem miniatura ainda, ou se a imagem não vier). */
function Miniatura({ p, tamanho }: { p: DoArquivo; tamanho: TamanhoDaGrade }) {
  const [falhou, setFalhou] = useState(false);
  const { arquivo } = p;
  return (
    <div className="c41-miniatura">
      {arquivo.miniatura && !falhou ? (
        // eslint-disable-next-line @next/next/no-img-element -- a miniatura vem da rota protegida, fora do otimizador de imagens
        <img src={enderecoDaMiniatura(arquivo.id)} alt="" loading="lazy" decoding="async" draggable={false} onError={() => setFalhou(true)} />
      ) : (
        <IconeDoArquivo nome={arquivo.nome} mime={arquivo.mime} size={LADO_DO_ICONE[tamanho]} />
      )}
    </div>
  );
}

function CartaoDoArquivo({ p, tamanho }: { p: DoArquivo; tamanho: TamanhoDaGrade }) {
  const { arquivo, escolhido } = p;
  const dica = `${arquivo.nome} · ${tipoDoArquivo(arquivo.nome)} · ${formatarBytes(arquivo.tamanho)} · ${quemMandou(arquivo)}`;
  return (
    <li {...p.linha} data-cartao className="c41-cartao-do-arquivo" data-escolhido={escolhido ? "true" : undefined}>
      <Miniatura p={p} tamanho={tamanho} />
      <div className="flex min-w-0 flex-col gap-0.5 px-2.5 py-2">
        <a
          data-foco
          href={enderecoDoArquivo(arquivo)}
          target={arquivo.previa ? "_blank" : undefined}
          rel="noreferrer"
          onClick={
            p.onAbrir
              ? (e) => {
                  if (!cliqueAbrePrevia(e)) return;
                  e.preventDefault();
                  p.onAbrir!();
                }
              : undefined
          }
          aria-label={`Ver a prévia de ${arquivo.nome}`}
          data-dica={dica}
          className={`${NOME} hover:text-brand ${CARTAO_INTEIRO}`}
        >
          {arquivo.nome}
        </a>
        {tamanho !== "p" && (
          <span className="truncate text-helper text-fg-muted tabular-nums">
            {dataRelativa(arquivo.modificadoEm, p.hoje).texto} · {formatarBytes(arquivo.tamanho)}
          </span>
        )}
      </div>
      {escolhido !== null && <CaixaDoCartao escolhido={escolhido} onEscolher={p.onEscolher} nome={arquivo.nome} />}
      <div className={`c41-no-canto ${POR_CIMA} absolute right-1 top-1 inline-flex items-center rounded-sm bg-surface/90`}>
        {tamanho === "g" && (
          <IconButton href={enderecoDoArquivo(arquivo, true)} nativo download size="sm" variant="ghost" aria-label={`Baixar ${arquivo.nome}`} data-dica="Baixar">
            <Download size={15} />
          </IconButton>
        )}
        <MenuDoArquivo {...p} />
      </div>
    </li>
  );
}

/**
 * A grade dos Arquivos (18/12/2026, MEL-1478, decisão I3): as pastas em
 * cartões antes dos arquivos, e cada arquivo com a miniatura (a primeira
 * página do PDF, a foto reduzida) ou o ícone grande do tipo. A caixinha no
 * canto marca para a mesma barra de lote da lista; o "⋯" tem as mesmas ações
 * da linha; o clique no arquivo abre a prévia. Arrastar e soltar (G1) vale
 * igual: os atributos da linha vão no cartão.
 *
 * Os tamanhos (P, M, G) mudam quantos cabem por fileira; no celular, sempre
 * dois. O P esconde a data e o tamanho, como o desenho escolhido.
 */
export function GradeDeArquivos({
  itens,
  tamanho,
  comSelecao,
  doConnect,
  rotulo,
}: {
  itens: ItemDaGrade[];
  tamanho: TamanhoDaGrade;
  /** Há caixinhas para marcar; com algo marcado, todas ficam à vista. */
  comSelecao: "nenhuma" | "vazia" | "com-itens";
  /** O "Do Connect" na raiz da empresa: o cartão dos anexos dos módulos, só leitura. */
  doConnect?: string | null;
  rotulo: string;
}) {
  return (
    <ul
      className="c41-grade-de-arquivos"
      data-tamanho={tamanho}
      data-com-selecao={comSelecao === "com-itens" ? "true" : undefined}
      aria-label={rotulo}
      onKeyDown={teclaDaGrade}
    >
      {itens.map((i) => (i.tipo === "pasta" ? <CartaoDaPasta key={i.chave} p={i.p} tamanho={tamanho} /> : <CartaoDoArquivo key={i.chave} p={i.p} tamanho={tamanho} />))}
      {doConnect && (
        <li data-cartao className="c41-cartao-do-arquivo">
          <div className="c41-miniatura">
            <Blocks size={LADO_DO_ICONE[tamanho]} className="text-brand" aria-hidden />
          </div>
          <div className="flex min-w-0 flex-col gap-0.5 px-2.5 py-2">
            <Link href={doConnect} data-foco className={`${NOME} hover:text-brand ${CARTAO_INTEIRO}`} data-dica="Os anexos das telas do Connect. Só leitura.">
              Do Connect
            </Link>
            {tamanho !== "p" && <span className="truncate text-helper text-fg-muted">Anexos das telas</span>}
          </div>
        </li>
      )}
    </ul>
  );
}
