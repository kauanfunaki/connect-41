"use client";

import { useMemo, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { ChevronDown, Columns3 } from "lucide-react";
import { Dropdown } from "@/components/ui/Dropdown";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { useNavegarSemRecarregar } from "@/components/shared/NavegacaoSemRecarregar";
import { normalizar } from "@/lib/buscaDeTelas";

export type GrupoDeColunas = { grupo: string; colunas: { chave: string; titulo: string }[] };

/**
 * "Colunas ▾" do Relatório montado (09/12/2026, MEL-1280, D-IND-1 escolha A):
 * as colunas num painel no desenho do painel do Filtros — o rótulo de cada
 * grupo em caixa alta, a busca no topo e o "Marcar o grupo". Eram ~41 caixas
 * de marcar e a lista de rubricas abertas antes de qualquer linha. Aplicar vai
 * para o endereço (`col=`), que guarda o relatório; a tabela já abre com as
 * colunas padrão.
 */
export function PainelDeColunas({ grupos, escolhidas, padrao }: { grupos: GrupoDeColunas[]; escolhidas: string[]; padrao: string[] }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const { ir } = useNavegarSemRecarregar();
  const [marcadas, setMarcadas] = useState<string[]>(escolhidas);
  const [busca, setBusca] = useState("");
  const termo = normalizar(busca.trim());
  const visiveis = useMemo(
    () => grupos.map((g) => ({ ...g, colunas: g.colunas.filter((c) => !termo || normalizar(c.titulo).includes(termo)) })).filter((g) => g.colunas.length > 0),
    [grupos, termo]
  );

  function aplicar(colunas: string[], fechar: () => void) {
    const q = new URLSearchParams(params.toString());
    q.delete("col");
    for (const c of colunas) q.append("col", c);
    const ordem = q.get("ordem");
    if (ordem && !colunas.includes(ordem)) q.delete("ordem");
    fechar();
    ir(`${pathname}?${q.toString()}`);
  }

  const alternar = (chave: string) => setMarcadas((antes) => (antes.includes(chave) ? antes.filter((c) => c !== chave) : [...antes, chave]));
  const alternarGrupo = (chaves: string[], todas: boolean) =>
    setMarcadas((antes) => (todas ? antes.filter((c) => !chaves.includes(c)) : [...antes, ...chaves.filter((c) => !antes.includes(c))]));

  return (
    <Dropdown
      width={340}

      trigger={({ open, toggle }) => (
        <Button
          type="button"
          variant="secondary"
          size="sm"
          aria-expanded={open}
          onClick={() => {
            if (!open) setMarcadas(escolhidas);
            toggle();
          }}
        >
          <Columns3 size={14} /> Colunas <span className="text-fg-muted tabular-nums">{escolhidas.length}</span> <ChevronDown size={13} />
        </Button>
      )}
    >
      {({ close }) => (
        <div className="flex flex-col gap-3 p-3">
          <CampoDeBusca value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar coluna…" aria-label="Buscar coluna" />
          {visiveis.length === 0 && <p className="px-1 text-helper text-fg-muted">Nenhuma coluna com esse nome.</p>}
          {visiveis.map((g) => {
            const chaves = g.colunas.map((c) => c.chave);
            const todas = chaves.every((c) => marcadas.includes(c));
            return (
              <div key={g.grupo} className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="c41-rotulo px-1">{g.grupo}</p>
                  <Button type="button" variant="link" size="xs" onClick={() => alternarGrupo(chaves, todas)}>
                    {todas ? "Desmarcar o grupo" : "Marcar o grupo"}
                  </Button>
                </div>
                <div className="grid gap-1 px-1">
                  {g.colunas.map((c) => (
                    <Checkbox key={c.chave} id={`col-${c.chave}`} checked={marcadas.includes(c.chave)} onChange={() => alternar(c.chave)} label={c.titulo} />
                  ))}
                </div>
              </div>
            );
          })}
          <div className="flex items-center justify-between gap-2 border-t border-border pt-3">
            <Button type="button" variant="ghost" size="sm" onClick={() => aplicar(padrao, close)}>
              Voltar ao padrão
            </Button>
            <Button type="button" size="sm" disabled={marcadas.length === 0} onClick={() => aplicar(marcadas, close)}>
              Aplicar {marcadas.length} {marcadas.length === 1 ? "coluna" : "colunas"}
            </Button>
          </div>
        </div>
      )}
    </Dropdown>
  );
}
