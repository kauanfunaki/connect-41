"use client";

// Os campos da tela NFS-e que vivem na URL (04/12/2026, MIG-1056 fase 3): o
// período De/Até da aba Retenções e a busca da aba Notas. Trocar volta a
// lista para a primeira página, sem recarregar a tela.

import { usePathname, useSearchParams } from "next/navigation";
import { CampoMes } from "@/components/ui/CampoMes";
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

/** De e Até (no máximo doze meses), lado a lado: a leitura vai ao trocar qualquer um. */
export function PeriodoDasRetencoes({ de, ate }: { de: string; ate: string }) {
  const { trocar } = useTrocarNaUrl();
  return <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
    <CampoMes id="nfse-de" compact className="w-40" aria-label="De" value={de} onChange={(v) => { if (v && v !== de) trocar({ de: v }); }} />
    <span className="text-ui text-fg-secondary" aria-hidden>até</span>
    <CampoMes id="nfse-ate" compact className="w-40" aria-label="Até" value={ate} onChange={(v) => { if (v && v !== ate) trocar({ ate: v }); }} />
  </div>;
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
