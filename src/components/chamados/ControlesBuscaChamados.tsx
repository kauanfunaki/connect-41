"use client";

import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { FiltrosDaTela, type CampoDeFiltro } from "@/components/shared/FiltrosDaTela";
import type { EscopoDaBusca } from "@/lib/chamados/acesso";
import { ORIGENS_DO_FILTRO } from "@/lib/chamados/origem";

// A busca procura no chamado, em quem abriu, no setor solicitante e no
// responsável — os que o papel alcança, todos de uma vez. Até 07/12/2026 um
// seletor ao lado da caixa escolhia um por vez (26/10/2026); o Notion 07/12,
// ponto 30, tirou o seletor, e a caixa estica no lugar dele. O texto de exemplo
// diz onde ela procura. "Atribuídos a mim" mora aqui junto, como
// um filtro a mais — desde 03/12/2026 (MEL-1011, alternativa A) dentro do
// "Filtros", no modelo do FilterButton, e não mais numa pílula montada à mão.
// Desde 05/12/2026 (MEL-1083) é o `FiltrosDaTela` comum, com a etiqueta do
// filtro ligado e o "×" (docs/DESIGN-SYSTEM-FILTROS-DA-LISTA.md).
// Cada papel recebe só os escopos dele (`escoposDaBusca`). A caixa tem no
// mínimo w-72 (02/12/2026, melhoria-977: cabem ~28 caracteres nela,
// docs/DESIGN-SYSTEM-CAMPOS.md) e ocupa o resto da fileira; o exemplo fica
// curto, com "pessoa" por quem abriu e pelo responsável.

/** "Título, descrição ou CHA-45" só no chamado; com mais lugares, "Título, CHA-45, pessoa ou setor". */
export function exemploDaBusca(escopos: readonly EscopoDaBusca[]): string {
  const pessoa = escopos.includes("solicitante") || escopos.includes("responsavel");
  const setor = escopos.includes("setor");
  if (!pessoa && !setor) return "Título, descrição ou CHA-45";
  const partes = ["Título", "CHA-45", ...(pessoa ? ["pessoa"] : []), ...(setor ? ["setor"] : [])];
  return `${partes.slice(0, -1).join(", ")} ou ${partes[partes.length - 1]}`;
}
const RESPONSAVEL: CampoDeFiltro = { chave: "meus", rotulo: "Responsável", vazioLabel: "Todos", opcoes: [{ value: "1", label: "Atribuídos a mim" }] };
// Os chamados trazidos do Hub (07/12/2026, MIG-1189): mais um campo do mesmo
// "Filtros", só para quem vê algum chamado de lá (`doHub`).
const ORIGEM: CampoDeFiltro = { chave: "origem", rotulo: "Origem", vazioLabel: "Todas", opcoes: ORIGENS_DO_FILTRO };

export function ControlesBuscaChamados({ atribuidos, escopos, doHub = false }: { atribuidos: boolean; escopos: EscopoDaBusca[]; doHub?: boolean }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryString = searchParams.toString();
  const qAtual = searchParams.get("q") ?? "";
  const [q, setQ] = useState(qAtual);
  const campos = [...(atribuidos ? [RESPONSAVEL] : []), ...(doHub ? [ORIGEM] : [])];

  useEffect(() => {
    const valor = q.trim();
    if (valor === qAtual) return;
    const timer = setTimeout(() => {
      const params = new URLSearchParams(queryString);
      if (valor) params.set("q", valor); else params.delete("q");
      // O `em` do seletor que saiu: um link antigo não prende mais a busca.
      params.delete("em");
      params.delete("pagina");
      const sufixo = params.toString();
      router.replace(`/chamados${sufixo ? `?${sufixo}` : ""}`, { scroll: false });
    }, 300);
    return () => clearTimeout(timer);
  }, [q, qAtual, queryString, router]);

  return <div role="search" className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
    <CampoDeBusca compact className="min-w-72 flex-1" aria-label="Buscar chamados" placeholder={exemploDaBusca(escopos)} value={q} onChange={e => setQ(e.target.value)} />
    {campos.length > 0 && <FiltrosDaTela campos={campos} />}
  </div>;
}
