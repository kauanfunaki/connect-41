"use client";

import { useState } from "react";
import { Download, Lock } from "lucide-react";
import { VisualizadorDeAnexo } from "@/components/anexos/VisualizadorDeAnexo";
import { tipoDaPrevia } from "@/lib/anexos/previa";

/**
 * O anexo do chamado em cartão (03/12/2026, MEL-1012, como no Hub): a imagem
 * aparece em miniatura, sem clicar; PDF, planilha e o resto, com o ícone do
 * tipo. Embaixo, o nome, quem enviou e quando. O clique no cartão abre o
 * visualizador (funcionalidade-987); o ícone de baixar baixa o original.
 * A miniatura que não carrega (arquivo sumido, tipo que o navegador não
 * mostra) cai para o ícone.
 */
export function AnexoComPrevia({
  anexo,
  icone,
  tamanho,
  enviadoPor,
  enviadoEm,
}: {
  anexo: { id: string; fileName: string; mimeType: string; internal: boolean };
  /** O ícone do tipo, grande, no lugar da miniatura. */
  icone: React.ReactNode;
  tamanho: string;
  enviadoPor: string;
  /** A data e a hora já escritas, e a data em ISO para o `<time>`. */
  enviadoEm: { texto: string; iso: string };
}) {
  const [aberto, setAberto] = useState(false);
  const [semMiniatura, setSemMiniatura] = useState(false);
  const base = `/api/chamados/anexos/${anexo.id}`;
  const miniatura = tipoDaPrevia(anexo.mimeType, anexo.fileName) === "imagem" && !semMiniatura;
  return (
    <div className={`flex w-44 min-w-0 flex-col overflow-hidden rounded-md border bg-surface transition-colors hover:border-border-strong ${anexo.internal ? "border-warning/40" : "border-border"}`}>
      <button
        type="button"
        onClick={() => setAberto(true)}
        aria-label={`Ver ${anexo.fileName}`}
        className="block w-full text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand"
      >
        <span className="flex aspect-video w-full items-center justify-center overflow-hidden bg-surface-2">
          {miniatura ? (
            // eslint-disable-next-line @next/next/no-img-element -- rota autenticada; o otimizador do Next não leva o cookie
            <img src={`${base}/ver`} alt="" loading="lazy" onError={() => setSemMiniatura(true)} className="size-full object-cover" />
          ) : icone}
        </span>
        <span className="block px-2 pt-1.5">
          <span className="block truncate text-helper font-medium text-fg" data-dica={anexo.fileName}>{anexo.fileName}</span>
          <span className="block truncate text-micro text-fg-muted">
            {enviadoPor} · <time dateTime={enviadoEm.iso}>{enviadoEm.texto}</time>
          </span>
        </span>
      </button>
      <span className="flex items-center gap-1.5 px-2 pb-1.5 pt-0.5 text-micro text-fg-muted">
        <span className="tabular-nums">{tamanho}</span>
        {anexo.internal && <span className="inline-flex items-center gap-0.5 text-warning-fg" data-dica="Somente a equipe vê"><Lock size={11} aria-hidden />Equipe<span className="sr-only"> (somente a equipe vê)</span></span>}
        <a
          href={base}
          download
          aria-label={`Baixar ${anexo.fileName}`}
          title="Baixar"
          className="ml-auto inline-flex size-6 items-center justify-center rounded-md text-fg-muted hover:bg-surface-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-brand"
        >
          <Download size={13} aria-hidden />
        </a>
      </span>
      {aberto && (
        <VisualizadorDeAnexo
          nome={anexo.fileName}
          mime={anexo.mimeType}
          urlVer={`${base}/ver`}
          urlLeitura={`${base}/ver?leitura=1`}
          urlBaixar={base}
          aoFechar={() => setAberto(false)}
        />
      )}
    </div>
  );
}
