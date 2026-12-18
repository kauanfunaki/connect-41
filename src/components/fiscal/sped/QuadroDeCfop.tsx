"use client";

import { useState } from "react";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { EmptyState } from "@/components/ui/EmptyState";
import { TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { GRUPOS_DA_APURACAO, type GrupoDaApuracao, type LinhaCfop } from "@/lib/fiscal/sped/arquivoIcms";
import { aliquotaDeCentesimos, contagem, reaisDeCentavos } from "@/lib/fiscal/sped/formato";

/**
 * As operações por CFOP, CST e alíquota (C190 e D190), um grupo por vez: no
 * painel eram quatro tabelas empilhadas, e a de CT-e de saída empurrava as
 * outras para fora da tela.
 */
export function QuadroDeCfop({ grupos }: { grupos: Record<GrupoDaApuracao, LinhaCfop[]> }) {
  const inicial = GRUPOS_DA_APURACAO.find((g) => grupos[g.chave].length > 0)?.chave ?? "saidasCte";
  const [grupo, setGrupo] = useState<GrupoDaApuracao>(inicial);
  const linhas = grupos[grupo];
  const total = linhas.reduce((s, l) => ({ op: s.op + l.valorOperacao, bc: s.bc + l.valorBc, icms: s.icms + l.valorIcms }), { op: 0, bc: 0, icms: 0 });
  return <div className="space-y-3">
    <SegmentedControl<GrupoDaApuracao> label="Grupo de operações" active={grupo} onChange={setGrupo}
      items={GRUPOS_DA_APURACAO.map((g) => ({ key: g.chave, label: g.rotulo, contagem: grupos[g.chave].length }))} />
    {linhas.length === 0 ? <EmptyState title="Nenhuma operação neste grupo" /> : <TabelaPadrao>
      <table className="w-full">
        <thead>
          <tr>
            <th>CFOP</th>
            <th>CST</th>
            <th>Alíquota</th>
            <th>Registros</th>
            <th>Valor da operação</th>
            <th>Base de cálculo</th>
            <th>ICMS</th>
          </tr>
        </thead>
        <tbody className="tabular-nums">
          {linhas.map((l) => <tr key={`${l.cfop}-${l.cst}-${l.aliquota}`} className="border-b border-border-soft">
            <td className="font-medium text-fg">{l.cfop}</td>
            <td className="text-fg-secondary">{l.cst || "—"}</td>
            <td>{aliquotaDeCentesimos(l.aliquota)}</td>
            <td>{contagem(l.qtd)}</td>
            <td>{reaisDeCentavos(l.valorOperacao)}</td>
            <td>{reaisDeCentavos(l.valorBc)}</td>
            <td>{reaisDeCentavos(l.valorIcms)}</td>
          </tr>)}
        </tbody>
        <tfoot className="tabular-nums">
          {/* Uma célula por coluna também no total: o "Total" na do CFOP. */}
          <tr className="border-t border-border-strong font-semibold text-fg">
            <td className="py-3">Total</td>
            <td />
            <td />
            <td />
            <td>{reaisDeCentavos(total.op)}</td>
            <td>{reaisDeCentavos(total.bc)}</td>
            <td>{reaisDeCentavos(total.icms)}</td>
          </tr>
        </tfoot>
      </table>
    </TabelaPadrao>}
  </div>;
}
