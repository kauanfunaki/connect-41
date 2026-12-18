type Props = {
  label: string;
  value?: string | null | undefined;
  mono?: boolean;
  href?: string;
  /** Classes do bloco — para ocupar colunas na grade (`sm:col-span-2`). */
  className?: string;
  /** Valor montado (um link interno, um selo) no lugar do texto de `value`. */
  children?: React.ReactNode;
};

// Par rótulo/valor da ficha — rótulo em cima, valor embaixo. Usado nos cards
// de informação da ficha de empresa e, desde a revisão de alinhamento de
// 30/09, também na de pessoa, que tinha uma cópia própria com outros tamanhos
// (11px/13px contra 13px/15px daqui) — a mesma informação parecia menor numa
// ficha que na outra.
/**
 * @deprecated Desde 18/12/2026 (MEL-1473, lote 3) o par das fichas é o
 * `ParesRotuloValor` de `@/components/ui/ParesRotuloValor`, com
 * `disposicao="grade" leitura vazio="—"` e as colunas da ficha em `colunas`
 * (o mesmo desenho: rótulo `text-helper` em cima, valor `text-body`); `mono`,
 * `href` e o `className` de ocupar colunas vão em cada par. Já trocados: o
 * contrato no DP da ficha da pessoa, a Reforma da nota, o documento fiscal,
 * a pendência e a solicitação. As fichas que ainda usam este (empresa,
 * pessoa, lead, Valora) trocam a grade inteira de uma vez, num lote seguinte.
 */
export function InfoRow({ label, value, mono, href, className = "", children }: Props) {
  return (
    <div className={`min-w-0 ${className}`.trim()}>
      <p className="text-helper text-fg-muted mb-0.5">{label}</p>
      {children ? (
        <div className="text-body text-fg break-words">{children}</div>
      ) : href ? (
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className={`text-body text-brand hover:underline break-words ${mono ? "tnum" : ""}`}
        >
          {value ?? "—"}
        </a>
      ) : (
        <p className={`text-body text-fg break-words ${mono ? "tnum" : ""}`}>{value || "—"}</p>
      )}
    </div>
  );
}
