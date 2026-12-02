"use client";

import { useState } from "react";
import { Download, Lock } from "lucide-react";
import { VisualizadorDeAnexo } from "@/components/anexos/VisualizadorDeAnexo";

/**
 * O anexo do chamado (02/12/2026, funcionalidade-987): o clique abre a
 * pré-visualização no próprio Connect, sem baixar; o ícone ao lado baixa o
 * original. Era um link de download direto.
 */
export function AnexoComPrevia({
  anexo,
  icone,
  tamanho,
}: {
  anexo: { id: string; fileName: string; mimeType: string; internal: boolean };
  icone: React.ReactNode;
  tamanho: string;
}) {
  const [aberto, setAberto] = useState(false);
  const base = `/api/chamados/anexos/${anexo.id}`;
  return (
    <span className="inline-flex max-w-full items-stretch overflow-hidden rounded-md border border-border bg-surface text-helper text-fg-secondary transition-colors hover:border-border-strong">
      <button
        type="button"
        onClick={() => setAberto(true)}
        title={`Ver ${anexo.fileName}`}
        className="inline-flex min-w-0 items-center gap-1.5 px-2 py-1 text-left hover:text-fg focus-visible:outline-2 focus-visible:outline-brand"
      >
        {icone}
        <span className="min-w-0 truncate font-medium text-brand">{anexo.fileName}</span>
        <span className="shrink-0 text-fg-muted">{tamanho}</span>
        {anexo.internal && <Lock size={12} aria-label="Somente a equipe" className="shrink-0 text-warning-fg" />}
      </button>
      <a
        href={base}
        download
        aria-label={`Baixar ${anexo.fileName}`}
        title="Baixar"
        className="inline-flex items-center border-l border-border px-1.5 text-fg-muted hover:bg-surface-hover hover:text-fg focus-visible:outline-2 focus-visible:outline-brand"
      >
        <Download size={13} aria-hidden />
      </a>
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
    </span>
  );
}
