"use client";
import { usePathname, useSearchParams, useRouter } from "next/navigation";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { TabelaDeDados, type LinhaDaTabela } from "@/components/shared/TabelaDeDados";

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
type PropsTabela = { colunas: string[]; linhas: LinhaDaTabela[]; vazio?: string; descricaoVazio?: string; pesquisar?: boolean; local?: boolean };
/**
 * A tabela do Contábil: desde 18/12/2026 (MEL-1473, lote 3) é a `TabelaDeDados`
 * com a barra do casco — a busca nas linhas carregadas (`pesquisar`) e a
 * contagem —, de 50 em 50. A página mora na URL (`?pagina=`), ou no estado da
 * tela com `local`. Era a busca solta em cima, uma moldura à mão em volta da
 * `TabelaFiscal` e o "Anterior / Próxima" escrito à mão embaixo.
 */
export function TabelaContabil({ colunas, linhas, vazio = "Nenhum registro neste filtro.", pesquisar = false, local = false }: PropsTabela) {
  const params = useSearchParams();
  const paginaNoEndereco = local ? undefined : {
    atual: Math.max(1, Math.trunc(Number(params.get("pagina"))) || 1),
    buildHref: (n: number) => hrefContabil(new URLSearchParams(params.toString()), { pagina: String(n) }),
  };
  return <TabelaDeDados colunas={colunas} linhas={linhas} vazio={vazio} rotulo={{ um: "registro", varios: "registros" }} busca={pesquisar ? {} : undefined} paginaNoEndereco={paginaNoEndereco} />;
}

export function TabelaContabilDoMotor(props: PropsTabela) {
  return <TabelaContabil {...props} pesquisar local />;
}
