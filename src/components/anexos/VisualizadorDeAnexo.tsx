"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Download, Maximize2, ZoomIn, ZoomOut, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { IconButton } from "@/components/ui/IconButton";
import { useDialog } from "@/components/ui/useDialog";
import { afastar, aproximar, rotuloDoZoom, tipoDaPrevia, zoomParaCaber, type LeituraDoAnexo } from "@/lib/anexos/previa";

type Props = {
  nome: string;
  mime: string;
  /** Imagem e PDF abertos no navegador. */
  urlVer: string;
  /** Word e Excel como texto ou células (`?leitura=1` da mesma rota). */
  urlLeitura: string;
  /** O arquivo original, para baixar. */
  urlBaixar: string;
  aoFechar: () => void;
};

const semAssinatura = () => () => {};

/**
 * A pré-visualização do anexo no próprio Connect (02/12/2026, funcionalidade-987,
 * pedido do Kauan): sem baixar. Imagem com zoom (aproximar, afastar, ajustar à
 * tela), roda do mouse e arraste quando ampliada; PDF no visualizador do
 * navegador, com as páginas e o zoom dele; Word e Excel para leitura, com o
 * tamanho do texto; o resto diz que não dá para mostrar. "Baixar" fica sempre
 * no alto e baixa o arquivo original. Esc ou o X fecha.
 */
export function VisualizadorDeAnexo({ nome, mime, urlVer, urlLeitura, urlBaixar, aoFechar }: Props) {
  const tipo = tipoDaPrevia(mime, nome);
  const painelRef = useDialog(true, aoFechar);
  const noNavegador = useSyncExternalStore(semAssinatura, () => true, () => false);

  const [zoom, setZoom] = useState(1);
  const [desloc, setDesloc] = useState({ x: 0, y: 0 });
  const areaRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const arraste = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const [leitura, setLeitura] = useState<LeituraDoAnexo | null | "carregando" | "erro">(tipo === "documento" || tipo === "planilha" ? "carregando" : null);
  const [aba, setAba] = useState(0);

  useEffect(() => {
    if (tipo !== "documento" && tipo !== "planilha") return;
    let vivo = true;
    fetch(urlLeitura)
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { ok: boolean; leitura?: LeituraDoAnexo } | null) => {
        if (vivo) setLeitura(j?.ok && j.leitura ? j.leitura : "erro");
      })
      .catch(() => vivo && setLeitura("erro"));
    return () => {
      vivo = false;
    };
  }, [tipo, urlLeitura]);

  function ajustar() {
    const img = imgRef.current;
    const area = areaRef.current;
    if (!img || !area) return;
    setZoom(zoomParaCaber({ largura: img.naturalWidth, altura: img.naturalHeight }, { largura: area.clientWidth - 32, altura: area.clientHeight - 32 }));
    setDesloc({ x: 0, y: 0 });
  }

  function mudarZoom(novo: number) {
    setZoom(novo);
    if (novo <= 1) setDesloc({ x: 0, y: 0 });
  }

  const comZoom = tipo === "imagem" || tipo === "documento" || tipo === "planilha";

  const janela = (
    <div className="c41-esmaecer fixed inset-0 z-[60] flex flex-col bg-black/85" onKeyDown={(e) => {
      if (!comZoom) return;
      if (e.key === "+" || e.key === "=") mudarZoom(aproximar(zoom));
      if (e.key === "-") mudarZoom(afastar(zoom));
    }}>
      <div
        ref={painelRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Pré-visualização de ${nome}`}
        tabIndex={-1}
        className="flex h-full flex-col focus:outline-none"
      >
        <div className="flex flex-wrap items-center gap-2 border-b border-white/10 bg-black/60 px-4 py-2.5 text-white">
          <p className="min-w-0 flex-1 truncate text-ui font-semibold" title={nome}>
            {nome}
          </p>
          {comZoom && (
            <div className="flex items-center gap-1" role="group" aria-label="Zoom">
              <IconButton onClick={() => mudarZoom(afastar(zoom))} aria-label="Afastar" className="text-white hover:bg-white/10">
                <ZoomOut size={16} />
              </IconButton>
              <span className="w-14 text-center text-fs-2 tabular-nums" aria-live="polite">
                {rotuloDoZoom(zoom)}
              </span>
              <IconButton onClick={() => mudarZoom(aproximar(zoom))} aria-label="Aproximar" className="text-white hover:bg-white/10">
                <ZoomIn size={16} />
              </IconButton>
              <IconButton
                onClick={() => (tipo === "imagem" ? ajustar() : mudarZoom(1))}
                aria-label={tipo === "imagem" ? "Ajustar à tela" : "Tamanho normal"}
                className="text-white hover:bg-white/10"
              >
                <Maximize2 size={16} />
              </IconButton>
            </div>
          )}
          <Button href={urlBaixar} variant="secondary" size="sm" className="border-white/30 text-white hover:bg-white/10" download>
            <Download size={14} aria-hidden /> Baixar
          </Button>
          <IconButton onClick={aoFechar} aria-label="Fechar" className="text-white hover:bg-white/10">
            <X size={16} />
          </IconButton>
        </div>

        <div
          ref={areaRef}
          className="relative min-h-0 flex-1 overflow-hidden"
          onClick={(e) => {
            if (e.target === e.currentTarget) aoFechar();
          }}
        >
          {tipo === "imagem" && (
            <div
              className={`flex h-full w-full items-center justify-center ${zoom > 1 ? "cursor-grab active:cursor-grabbing" : ""}`}
              onWheel={(e) => mudarZoom(e.deltaY < 0 ? aproximar(zoom) : afastar(zoom))}
              onPointerDown={(e) => {
                if (zoom <= 1) return;
                (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                arraste.current = { x: e.clientX, y: e.clientY, ox: desloc.x, oy: desloc.y };
              }}
              onPointerMove={(e) => {
                const a = arraste.current;
                if (!a) return;
                setDesloc({ x: a.ox + (e.clientX - a.x), y: a.oy + (e.clientY - a.y) });
              }}
              onPointerUp={() => {
                arraste.current = null;
              }}
              onDoubleClick={() => (zoom === 1 ? mudarZoom(2) : mudarZoom(1))}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- o anexo vem da rota protegida, fora do otimizador de imagens */}
              <img
                ref={imgRef}
                src={urlVer}
                alt={nome}
                draggable={false}
                onLoad={ajustar}
                className="max-w-none select-none transition-transform duration-75 motion-reduce:transition-none"
                style={{ transform: `translate(${desloc.x}px, ${desloc.y}px) scale(${zoom})` }}
              />
            </div>
          )}

          {tipo === "pdf" && <iframe src={urlVer} title={nome} className="h-full w-full border-0 bg-white" />}

          {(tipo === "documento" || tipo === "planilha") && (
            <div className="h-full overflow-auto p-4 md:p-8">
              {leitura === "carregando" ? (
                <p className="text-center text-ui text-white/80">Abrindo o arquivo…</p>
              ) : leitura === "erro" || leitura === null ? (
                <SemPrevia urlBaixar={urlBaixar} motivo="Não deu para abrir este arquivo para leitura." />
              ) : leitura.tipo === "texto" ? (
                <article
                  className="mx-auto max-w-[820px] rounded-md bg-surface p-6 text-fg shadow-[var(--c41-shadow-lg)] md:p-10"
                  style={{ fontSize: `${Math.round(15 * zoom)}px` }}
                >
                  {leitura.paragrafos.length === 0 ? (
                    <p className="text-fg-muted">O documento está vazio.</p>
                  ) : (
                    leitura.paragrafos.map((p, i) => (
                      <p key={i} className="min-h-[1em] whitespace-pre-wrap leading-relaxed">
                        {p}
                      </p>
                    ))
                  )}
                </article>
              ) : (
                <div className="mx-auto max-w-[1200px] rounded-md bg-surface p-3 text-fg shadow-[var(--c41-shadow-lg)]">
                  {leitura.abas.length > 1 && (
                    <div className="mb-2 flex flex-wrap gap-1" role="tablist" aria-label="Abas da planilha">
                      {leitura.abas.map((a, i) => (
                        <button
                          key={a.nome + i}
                          type="button"
                          role="tab"
                          aria-selected={aba === i}
                          onClick={() => setAba(i)}
                          className={`h-8 rounded-md px-3 text-fs-2 font-medium ${aba === i ? "bg-brand-subtle text-brand" : "text-fg-secondary hover:bg-surface-hover"}`}
                        >
                          {a.nome}
                        </button>
                      ))}
                    </div>
                  )}
                  {(() => {
                    const atual = leitura.abas[aba];
                    if (!atual || atual.linhas.length === 0) return <p className="p-3 text-fs-2 text-fg-muted">Esta aba está vazia.</p>;
                    return (
                      <div className="overflow-auto">
                        <table className="border-collapse" style={{ fontSize: `${Math.round(13 * zoom)}px` }}>
                          <tbody>
                            {atual.linhas.map((linha, r) => (
                              <tr key={r} className={r === 0 ? "bg-table-header-bg font-semibold" : ""}>
                                {linha.map((c, k) => (
                                  <td key={k} className="max-w-[24rem] truncate border border-border px-2 py-1 align-top" title={c}>
                                    {c}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                        {atual.cortada && <p className="mt-2 text-fs-1 text-fg-muted">Mostrando o começo da planilha. Para ver tudo, baixe o arquivo.</p>}
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          )}

          {tipo === "nenhuma" && <SemPrevia urlBaixar={urlBaixar} motivo="Este tipo de arquivo não tem pré-visualização no Connect." />}
        </div>
      </div>
    </div>
  );

  return noNavegador ? createPortal(janela, document.body) : null;
}

function SemPrevia({ urlBaixar, motivo }: { urlBaixar: string; motivo: string }) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center text-white">
      <p className="text-ui">{motivo}</p>
      <Button href={urlBaixar} variant="primary" download>
        <Download size={14} aria-hidden /> Baixar o arquivo
      </Button>
    </div>
  );
}
