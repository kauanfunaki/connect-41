"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Select } from "@/components/ui/Select";
import { CampoMes } from "@/components/ui/CampoMes";
import { formatarRaiz } from "@/components/fiscal/sped/AbrangenciaLocalSped";

export type OpcaoDeEstabelecimento = { id: number; rotulo: string };

/**
 * Raiz, estabelecimento e competência do modo real, logo abaixo do cabeçalho —
 * o mesmo lugar do filtro da prévia. Só aparecem os estabelecimentos que a
 * pessoa vê (os que têm empresa no escritório). Trocar o recorte volta a lista
 * para o começo (sai o cursor e o item aberto).
 *
 * `peloFoco` (06/12/2026, MEL-1132): a empresa vem da faixa "Trabalhando em", e
 * a fileira fica só com a competência. As telas por raiz dizem "Todas as
 * filiais" ao lado, para ninguém achar que veem só a empresa da faixa.
 */
export function FiltroDoMotor({ raizes, raiz, estabelecimentos, estabelecimentoId, competencia, semEstabelecimento = false, rotuloDeTodos = "Todos os estabelecimentos", peloFoco = false }: {
  raizes: string[];
  raiz: string;
  estabelecimentos: OpcaoDeEstabelecimento[];
  estabelecimentoId: number | null;
  competencia: string;
  /** Telas por raiz (Contribuições): sem o seletor de estabelecimento. */
  semEstabelecimento?: boolean;
  /** O texto da opção vazia do estabelecimento. */
  rotuloDeTodos?: string;
  /** A raiz e o estabelecimento vêm da empresa em foco: sem os dois campos. */
  peloFoco?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const trocar = (mudanca: Record<string, string | null>) => {
    const q = new URLSearchParams(params.toString());
    for (const [k, v] of Object.entries(mudanca)) { if (v) q.set(k, v); else q.delete(k); }
    // O item aberto e o clique numa linha (CFOP, importação) são do recorte anterior.
    for (const k of ["cursor", "pagina", "execucao", "arquivo", "importacao", "grupo", "cfop", "cst", "aliquota"]) q.delete(k);
    // Os cursores das listas de decisão (`c_<tipo>`) carregam o filtro também.
    for (const k of [...q.keys()]) if (k.startsWith("c_")) q.delete(k);
    router.push(`${pathname}?${q.toString()}`);
  };
  // A fileira de filtros sem o rótulo em caixa alta ao lado de cada campo
  // (02/12/2026, melhoria-977): era 11px ao lado de um valor de 13px. Como nas
  // outras fileiras abaixo do cabeçalho, o valor se explica ("Raiz 12.345.678",
  // "Todos os estabelecimentos", "out 2026") e o nome fica no `aria-label`.
  return <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2">
    {!peloFoco && raizes.length > 1 && <Select id="motor-raiz" compact aria-label="Raiz do CNPJ" className="w-44" value={raiz} onChange={(e) => trocar({ raiz: e.target.value, estab: null })}>
      {raizes.map((r) => <option key={r} value={r}>Raiz {formatarRaiz(r)}</option>)}
    </Select>}
    {!peloFoco && !semEstabelecimento && <Select id="motor-estab" compact aria-label="Estabelecimento" className="w-72 max-w-full" value={estabelecimentoId === null ? "" : String(estabelecimentoId)} onChange={(e) => trocar({ estab: e.target.value || null })}>
      <option value="">{rotuloDeTodos}</option>
      {estabelecimentos.map((e) => <option key={e.id} value={e.id}>{e.rotulo}</option>)}
    </Select>}
    <CampoMes id="motor-competencia" compact className="w-40" aria-label="Competência" value={competencia} onChange={(v) => { if (v && v !== competencia) trocar({ competencia: v }); }} />
    {peloFoco && semEstabelecimento && <span className="text-ui text-fg-secondary">Todas as filiais</span>}
  </div>;
}
