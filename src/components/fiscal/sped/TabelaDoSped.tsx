"use client";
import { useState, type ReactNode } from "react";
import { FileText } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";

/**
 * A tabela das telas do SPED local, de 50 em 50 linhas. Saiu do EstacaoSped
 * (04/12/2026, MIG-1056) para a Classificação e a Apuração usarem a mesma.
 * `marcada` é o índice da linha aberta no painel ao lado (a Classificação).
 */
export function Tabela({ colunas, linhas, chave = "", marcada }: { colunas: ReactNode[]; linhas: ReactNode[][]; chave?: string; marcada?: number }) {
  const [pagina, setPagina] = useState(0);
  const atual = Math.min(pagina, Math.max(0, Math.ceil(linhas.length / 50) - 1));
  if (!linhas.length) return <div className="rounded-lg border border-border bg-surface"><EmptyState icon={<FileText />} title="Nenhum registro neste recorte" description="Confira a empresa, o período e os filtros, ou importe os documentos para começar." /></div>;
  return <div key={chave} className="space-y-2"><div className="c41-tabela overflow-x-auto rounded-lg border border-border bg-surface"><table className="w-full"><thead><tr>{colunas.map((c, i) => <th key={i} className="px-3">{c}</th>)}</tr></thead><tbody>{linhas.slice(atual * 50, atual * 50 + 50).map((l, i) => <tr key={i} aria-current={atual * 50 + i === marcada ? "true" : undefined} className={`border-b border-border-soft${atual * 50 + i === marcada ? " bg-brand-subtle" : ""}`}>{l.map((c, j) => <td key={j} className="px-3 align-top">{c}</td>)}</tr>)}</tbody></table></div><div className="flex flex-wrap justify-between items-center gap-2 text-helper text-fg-secondary"><span>{linhas.length} registro(s) · página {atual + 1} de {Math.ceil(linhas.length / 50)}</span><div className="flex gap-1"><Button variant="ghost" size="xs" disabled={atual === 0} onClick={() => setPagina(atual - 1)}>Anterior</Button><Button variant="ghost" size="xs" disabled={(atual + 1) * 50 >= linhas.length} onClick={() => setPagina(atual + 1)}>Próxima</Button></div></div></div>;
}
