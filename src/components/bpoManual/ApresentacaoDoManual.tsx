"use client";

import { useEffect, useState } from "react";
import { BookOpen } from "lucide-react";
import { ModoApresentacao } from "@/components/shared/ModoApresentacao";
import { READING_CLASS } from "@/components/bpoManual/ManualWorkspace";
import { apresentarManual, paginaNoApoio } from "@/lib/apresentacao";

export type PaginaParaApresentar = { id: string; title: string; content: string | null; coverImageUrl: string | null; icon: string | null };

type Props = {
  documento: string;
  setorRotulo: string;
  paginas: PaginaParaApresentar[];
  paginaInicial: string;
  /** O `?setor=` da tela de origem, quando ela o usa. */
  setorNoEndereco: string | null;
};

/**
 * O manual no modo Expandir (03/12/2026, funcionalidade-1016, alternativa
 * A): cada página da pasta é um passo, em modo leitura — também para quem
 * pode editar —, com a letra maior. O endereço acompanha a página
 * (`?pagina=`), e o "sair" volta à página em que a apresentação parou.
 */
export function ApresentacaoDoManual({ documento, setorRotulo, paginas, paginaInicial, setorNoEndereco }: Props) {
  const [passo, setPasso] = useState(() => Math.max(0, paginas.findIndex((p) => p.id === paginaInicial)));
  const pagina = paginas[passo];

  // Recarregar ou copiar o endereço mantém a página.
  useEffect(() => {
    window.history.replaceState(window.history.state, "", apresentarManual({ pagina: pagina.id, setor: setorNoEndereco }));
  }, [pagina.id, setorNoEndereco]);

  return (
    <ModoApresentacao
      titulo={documento}
      tipo="Manual"
      subtitulo={setorRotulo}
      icone={<BookOpen />}
      passos={paginas.map((p, i) => ({ rotulo: `Página ${i + 1} de ${paginas.length}`, nome: p.title }))}
      passo={passo}
      aoMudarDePasso={setPasso}
      voltarHref={paginaNoApoio({ pagina: pagina.id, setor: setorNoEndereco })}
    >
      {/* A chave por página devolve a rolagem ao topo a cada passo. */}
      <div key={pagina.id} className="h-full overflow-y-auto scroll-y">
        {pagina.coverImageUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- a capa do manual é upload do escritório, servida pela rota dela (como no ManualWorkspace).
          <img src={pagina.coverImageUrl} alt="" className="h-48 w-full object-cover" />
        )}
        {/* Letra maior por escala (zoom), para o título e o texto crescerem juntos, na proporção da leitura. */}
        <article className="mx-auto max-w-[72ch] px-6 py-10" style={{ zoom: 1.25 }}>
          <h2 className="mb-8 text-title font-semibold leading-tight tracking-[-0.02em] text-fg">
            {pagina.icon && <span className="mr-2" aria-hidden>{pagina.icon}</span>}
            {pagina.title}
          </h2>
          {pagina.content ? (
            // HTML sanitizado no servidor ao salvar (sanitizeDocumentHtml), como na leitura do manual.
            <div className={READING_CLASS} dangerouslySetInnerHTML={{ __html: pagina.content }} /> // nosemgrep: typescript.react.security.audit.react-dangerouslysetinnerhtml.react-dangerouslysetinnerhtml — HTML sanitizado no servidor (sanitizeDocumentHtml) (MEL-1032)
          ) : (
            <p className="text-body italic text-fg-muted">Esta página ainda não tem conteúdo.</p>
          )}
        </article>
      </div>
    </ModoApresentacao>
  );
}
