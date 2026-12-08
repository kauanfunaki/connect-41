"use client";

// Os campos da tela NFS-e que vivem na URL (04/12/2026, MIG-1056 fase 3): o
// período da aba Retenções e a busca da aba Notas. Trocar volta a lista para
// a primeira página, sem recarregar a tela.

import { usePathname, useSearchParams } from "next/navigation";
import { PilulaDeCompetencia } from "@/components/shared/PilulasDeData";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { useNavegarSemRecarregar } from "@/components/shared/NavegacaoSemRecarregar";

function useTrocarNaUrl() {
  const pathname = usePathname();
  const params = useSearchParams();
  const { ir } = useNavegarSemRecarregar();
  return { params, trocar: (mudanca: Record<string, string | null>) => {
    const q = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(mudanca)) { if (v) q.set(k, v); else q.delete(k); }
    q.delete("pagina");
    ir(`${pathname}?${q.toString()}`);
  } };
}

/**
 * O período das retenções (no máximo doze meses) na pílula de Competência
 * (07/12/2026, Notion 07/12 ponto 37, MEL-1214): eram dois campos de mês com
 * "até" entre eles, sem rótulo.
 */
export function PeriodoDasRetencoes({ de, ate }: { de: string; ate: string }) {
  return <PilulaDeCompetencia de={de} ate={ate} nomeDe="de" nomeAte="ate" maximoDeMeses={12} ligada />;
}

/** Número da nota, nome do prestador ou do tomador, ou o CNPJ de um dos dois. */
export function BuscaDasNotas() {
  const { params, trocar } = useTrocarNaUrl();
  return <form className="max-w-full" onSubmit={(e) => {
    e.preventDefault();
    const valor = new FormData(e.currentTarget).get("q");
    trocar({ q: typeof valor === "string" ? valor.trim() : null });
  }}>
    <CampoDeBusca key={params.get("q") ?? ""} name="q" compact defaultValue={params.get("q") ?? ""} placeholder="Número, nome ou CNPJ" aria-label="Buscar NFS-e" className="w-72 max-w-full" />
  </form>;
}
