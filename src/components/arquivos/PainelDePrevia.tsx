"use client";

import { useEffect } from "react";
import { ChevronLeft, ChevronRight, Download, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { ParesRotuloValor } from "@/components/ui/ParesRotuloValor";
import { SlideOver } from "@/components/ui/SlideOver";
import { IconeDoArquivo } from "@/components/shared/IconeDoArquivo";
import { formatarBytes } from "@/lib/fileSize";
import { formatInstantDateTime } from "@/lib/format";
import { tipoDoArquivo } from "@/lib/drive/tela";
import { enderecoDoArquivo, MenuDoArquivo, quemMandou, SelosDoArquivo, type DoArquivo } from "./LinhasDoNavegador";

const QUANDO: Intl.DateTimeFormatOptions = { dateStyle: "short", timeStyle: "short" };
const quando = (iso: string) => formatInstantDateTime(new Date(iso), QUANDO);

/** Um arquivo que a prévia pode mostrar: as props da linha e o nome da pasta em que ele está. */
export type ArquivoDaPrevia = { p: DoArquivo; pastaNome: string };

/** Se o que se vê é o PDF num quadro, a foto, ou nada (o resto baixa). */
function comoMostrar(mime: string, nome: string): "pdf" | "imagem" | "nenhum" {
  const m = mime.toLowerCase();
  if (m === "application/pdf" || /\.pdf$/i.test(nome)) return "pdf";
  if (m.startsWith("image/") || /\.(png|jpe?g|gif|webp)$/i.test(nome)) return "imagem";
  return "nenhum";
}

/** O teclado da prévia vale fora de campo e de menu aberto: ← e → passam de arquivo. */
function teclaDeNavegar(e: KeyboardEvent): -1 | 1 | null {
  if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return null;
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return null;
  const alvo = e.target as HTMLElement | null;
  if (alvo?.closest?.("input, select, textarea, [contenteditable], [role=menu], [role=listbox]")) return null;
  return e.key === "ArrowLeft" ? -1 : 1;
}

/**
 * A prévia do arquivo ao lado da lista (18/12/2026, MEL-1478, com a observação
 * do Kauan na decisão I3: "com preview"), como o painel de visualização do
 * Explorador: o clique no arquivo, nos dois modos (Detalhes e Grade), mostra o
 * PDF ou a foto sem sair da pasta, com os dados do arquivo e as ações dele.
 * ← e → passam para o anterior e o seguinte da mesma pasta; Esc fecha.
 *
 * No computador é o painel da direita (`SlideOver`, com o fundo leve para a
 * lista continuar à vista); no celular, a tela inteira. O PDF abre no
 * visualizador do próprio navegador, dentro de um quadro (a rota do arquivo com
 * `?ver=1` aceita ser emoldurada pelo Connect — next.config.ts); o que não é
 * PDF nem foto mostra o ícone do tipo e o "Baixar".
 */
export function PainelDePrevia({ arquivos, id, onTrocar, onFechar }: { arquivos: readonly ArquivoDaPrevia[]; id: string; onTrocar: (id: string) => void; onFechar: () => void }) {
  const i = arquivos.findIndex((x) => x.p.arquivo.id === id);
  const atual = i >= 0 ? arquivos[i] : null;
  const anterior = i > 0 ? arquivos[i - 1].p.arquivo.id : null;
  const seguinte = i >= 0 && i < arquivos.length - 1 ? arquivos[i + 1].p.arquivo.id : null;

  useEffect(() => {
    function aoTeclar(e: KeyboardEvent) {
      const passo = teclaDeNavegar(e);
      if (passo === null) return;
      const para = passo < 0 ? anterior : seguinte;
      if (!para) return;
      e.preventDefault();
      onTrocar(para);
    }
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [anterior, seguinte, onTrocar]);

  // O arquivo saiu da lista (foi para a lixeira, mudou de pasta): a prévia fecha.
  useEffect(() => {
    if (!atual) onFechar();
  }, [atual, onFechar]);
  if (!atual) return null;

  const { p, pastaNome } = atual;
  const a = p.arquivo;
  const como = comoMostrar(a.mime, a.nome);

  return (
    <SlideOver open onClose={onFechar} title={a.nome} width="max-w-xl" fundo="leve">
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button href={enderecoDoArquivo(a, true)} download variant="secondary" size="sm">
            <Download size={14} aria-hidden /> Baixar
          </Button>
          {a.previa && (
            <Button href={enderecoDoArquivo(a)} nativo target="_blank" rel="noreferrer" variant="secondary" size="sm">
              <ExternalLink size={14} aria-hidden /> Abrir em nova aba
            </Button>
          )}
          <MenuDoArquivo {...p} />
          <div className="ml-auto flex items-center gap-1" role="group" aria-label="Outros arquivos da pasta">
            <IconButton size="sm" variant="ghost" disabled={!anterior} onClick={() => anterior && onTrocar(anterior)} aria-label="Arquivo anterior" data-dica="Anterior (←)">
              <ChevronLeft size={16} />
            </IconButton>
            <span className="text-helper text-fg-muted tabular-nums" aria-live="polite">
              {i + 1} de {arquivos.length}
            </span>
            <IconButton size="sm" variant="ghost" disabled={!seguinte} onClick={() => seguinte && onTrocar(seguinte)} aria-label="Próximo arquivo" data-dica="Próximo (→)">
              <ChevronRight size={16} />
            </IconButton>
          </div>
        </div>

        <div className="c41-previa-do-arquivo flex items-center justify-center overflow-hidden rounded-md border border-border bg-surface-2">
          {como === "pdf" ? (
            <iframe key={a.id} src={`${enderecoDoArquivo(a)}#view=FitH`} title={`Prévia de ${a.nome}`} className="h-full w-full border-0 bg-surface" />
          ) : como === "imagem" ? (
            // eslint-disable-next-line @next/next/no-img-element -- o arquivo vem da rota protegida, fora do otimizador de imagens
            <img key={a.id} src={enderecoDoArquivo(a)} alt={a.nome} className="max-h-full max-w-full object-contain" />
          ) : (
            <div className="flex flex-col items-center gap-3 p-6 text-center">
              <IconeDoArquivo nome={a.nome} mime={a.mime} size={64} />
              <p className="text-ui text-fg-secondary">Este tipo de arquivo não tem prévia no Connect. Baixe para abrir no computador.</p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 empty:hidden">
          <SelosDoArquivo {...p} />
        </div>

        <ParesRotuloValor
          pares={[
            { rotulo: "Tipo", valor: tipoDoArquivo(a.nome) },
            { rotulo: "Tamanho", valor: formatarBytes(a.tamanho), mono: true },
            { rotulo: "Modificado", valor: quando(a.modificadoEm), mono: true },
            { rotulo: "Enviado por", valor: `${quemMandou(a)}, em ${quando(a.enviadoEm)}` },
            { rotulo: "Pasta", valor: pastaNome },
          ]}
        />
      </div>
    </SlideOver>
  );
}
