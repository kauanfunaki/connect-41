"use client";
import { isValidElement, useState } from "react";
import { usePathname, useSearchParams, useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { TabelaFiscal } from "@/components/fiscal/previa/Compartilhados";

export function hrefContabil(params: URLSearchParams, mudar: Record<string, string | undefined>) {
  const q = new URLSearchParams(params);
  for (const [k, v] of Object.entries(mudar)) { if (v) q.set(k, v); else q.delete(k); }
  return "/sped-contabil?" + q;
}
export function FiltrosContabeis({ filtros = [], children }: { filtros?: { chave: string; nome: string; opcoes: readonly (readonly [string, string])[] }[]; children?: React.ReactNode }) {
  const params = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  // A fileira de filtro do app (02/12/2026, melhoria-977): busca com lupa e o
  // "Filtros" com um seletor por filtro, o rótulo dentro do painel. Eram um
  // "Buscar" e um nome por lista em 12px, acima de campos de 13px, e um botão
  // "Filtrar" para aplicar. Agora cada filtro aplica na hora, e a busca no Enter.
  return <div className="mb-4 flex flex-wrap items-center gap-2">
    <form role="search" className="max-w-full" onSubmit={(e) => {
      e.preventDefault();
      const q = new URLSearchParams(params.toString());
      for (const [k, v] of new FormData(e.currentTarget)) { if (String(v)) q.set(k, String(v)); else q.delete(k); }
      q.delete("pagina"); router.push(pathname + "?" + q);
    }}>
      <CampoDeBusca compact name="q" defaultValue={params.get("q") ?? ""} aria-label="Buscar" placeholder="Fornecedor, documento ou conta" className="w-80 max-w-full" />
    </form>
    {filtros.length > 0 && <FiltrosDaTela campos={filtros.map((f) => ({ chave: f.chave, rotulo: f.nome, vazioLabel: "Todos", opcoes: f.opcoes.map(([id, nome]) => ({ value: id, label: nome })) }))} />}
    {children}
  </div>;
}
function textoDaCelula(v: React.ReactNode): string {
  if (typeof v === "string" || typeof v === "number") return String(v);
  if (Array.isArray(v)) return v.map(textoDaCelula).join(" ");
  if (isValidElement<{ children?: React.ReactNode }>(v)) return textoDaCelula(v.props.children);
  return "";
}
type PropsTabela = { colunas: string[]; linhas: { id: string; celulas: React.ReactNode[] }[]; vazio?: string; descricaoVazio?: string; pesquisar?: boolean; local?: boolean };
export function TabelaContabil({ colunas, linhas, vazio = "Nenhum registro neste filtro.", pesquisar = false, local = false }: PropsTabela) {
  const params = useSearchParams();
  const [busca, setBusca] = useState("");
  const [paginaLocal, setPaginaLocal] = useState(1);
  const filtradas = pesquisar && busca.trim() ? linhas.filter((l) => l.celulas.map(textoDaCelula).join(" ").toLowerCase().includes(busca.trim().toLowerCase())) : linhas;
  const paginas = Math.max(1, Math.ceil(filtradas.length / 50));
  const pagina = Math.min(paginas, local ? paginaLocal : Math.max(1, Math.trunc(Number(params.get("pagina"))) || 1));
  return <div className="space-y-3">
    {/* A busca do app, com lupa e o "limpar" (02/12/2026, melhoria-977): era um rótulo de 12px sobre um `Input` cru. */}
    {pesquisar && <CampoDeBusca compact value={busca} onChange={(e) => { setBusca(e.target.value); setPaginaLocal(1); }} aria-label="Buscar nos registros carregados" placeholder="Buscar nesta lista" className="w-72 max-w-full" />}
    <div className="overflow-x-auto rounded-lg border border-border bg-surface"><TabelaFiscal colunas={colunas} linhas={filtradas.slice((pagina - 1) * 50, pagina * 50)} vazio={vazio} descricaoVazio="" /></div>
    <div className="flex flex-wrap justify-between items-center gap-2 text-helper text-fg-secondary">
      <span>{filtradas.length} registro(s) · Página {pagina} de {paginas}</span>
      {paginas > 1 && <span className="flex gap-2"><Button variant="secondary" size="sm" disabled={pagina <= 1} onClick={local ? () => setPaginaLocal(pagina - 1) : undefined} href={!local && pagina > 1 ? hrefContabil(new URLSearchParams(params.toString()), { pagina: String(pagina - 1) }) : undefined}>Anterior</Button><Button variant="secondary" size="sm" disabled={pagina >= paginas} onClick={local ? () => setPaginaLocal(pagina + 1) : undefined} href={!local && pagina < paginas ? hrefContabil(new URLSearchParams(params.toString()), { pagina: String(pagina + 1) }) : undefined}>Próxima</Button></span>}
    </div>
  </div>;
}

export function TabelaContabilDoMotor(props: PropsTabela) {
  return <TabelaContabil {...props} pesquisar local />;
}
