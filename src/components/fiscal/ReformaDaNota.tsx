"use client";

import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { InfoRow } from "@/components/empresas/InfoRow";
import { formatarReais } from "@/lib/format";
import { classificacoesDaNota, type ParcelaDaReforma, type ReformaDaNota } from "@/lib/fiscal/reforma";

const reais = (v: string | null | undefined) => (v === null || v === undefined ? "—" : formatarReais(Number(v)));

/** Alíquota do leiaute, em percentual ("0.9000" → "0,9%"). */
const percentual = (v: string | null | undefined) =>
  v === null || v === undefined ? "—" : `${Number(v).toLocaleString("pt-BR", { maximumFractionDigits: 4 })}%`;

/** Valor com a alíquota efetiva embaixo, e a redução quando há. */
function Parcela({ p }: { p: ParcelaDaReforma | null }) {
  if (!p) return <span className="text-fg-muted">—</span>;
  return (
    <>
      {reais(p.valor)}
      <span className="block text-helper text-fg-muted">
        {percentual(p.aliquotaEfetiva)}
        {p.reducao && Number(p.reducao) > 0 ? ` (red. ${percentual(p.reducao)})` : ""}
      </span>
    </>
  );
}

/**
 * O IBS, a CBS e o Imposto Seletivo da nota, item a item (melhoria-1002,
 * 03/12/2026), na ficha do documento. Recolhível que começa fechado, com a
 * contagem e os totais na linha (regra do Kauan, 08/10/2026): quem confere
 * abre; quem só olha a nota vê os totais acima e segue.
 */
export function ReformaDaNotaBloco({ reforma }: { reforma: ReformaDaNota }) {
  const { itens, totais } = reforma;
  const classificacoes = classificacoesDaNota(reforma);
  const temIs = itens.some((i) => i.impostoSeletivo) || totais.impostoSeletivo !== null;
  const ehNfe = reforma.documento === "NFE";
  const contagem = ehNfe ? `${itens.length} ${itens.length === 1 ? "item" : "itens"}` : classificacoes.length ? `cClassTrib ${classificacoes.join(", ")}` : null;

  return (
    <BlocoRecolhivel
      titulo="IBS/CBS por item"
      resumo={
        <span className="tnum">
          {contagem}
          <span className="hidden sm:inline">
            {contagem ? " · " : ""}IBS {reais(totais.ibs)} · CBS {reais(totais.cbs)}
          </span>
        </span>
      }
      className="mt-4 bg-surface"
      espacoDaAcao="pr-4"
    >
      <div className="space-y-4 pb-1">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-8 gap-y-3">
          <InfoRow label="Base do IBS/CBS" value={reais(totais.base)} />
          <InfoRow label="IBS estadual" value={reais(totais.ibsUf)} />
          <InfoRow label="IBS municipal" value={reais(totais.ibsMun)} />
          {temIs && <InfoRow label="Imposto Seletivo" value={reais(totais.impostoSeletivo)} />}
          {totais.creditoPresumidoIbs !== null && Number(totais.creditoPresumidoIbs) > 0 && (
            <InfoRow label="Crédito presumido de IBS" value={reais(totais.creditoPresumidoIbs)} />
          )}
          {totais.creditoPresumidoCbs !== null && Number(totais.creditoPresumidoCbs) > 0 && (
            <InfoRow label="Crédito presumido de CBS" value={reais(totais.creditoPresumidoCbs)} />
          )}
          {totais.totalComTributos !== null && <InfoRow label="Total com os tributos" value={reais(totais.totalComTributos)} />}
          {reforma.nbs && <InfoRow label="NBS" value={reforma.nbs} mono />}
          {reforma.codigoTributacaoNacional && <InfoRow label="Código de tributação nacional" value={reforma.codigoTributacaoNacional} mono />}
          {reforma.localidadeIncidencia && (
            <InfoRow
              label="Local de incidência"
              value={[reforma.localidadeIncidencia.nome, reforma.localidadeIncidencia.codigo].filter(Boolean).join(" · ")}
            />
          )}
        </div>

        {itens.length > 0 && (
          <div className="c41-tabela overflow-x-auto rounded-lg border border-border bg-surface">
            <table className="w-full">
              <thead>
                <tr>
                  {[ehNfe ? "Item" : null, ehNfe ? "Produto" : null, "CST", "cClassTrib", "Base", "IBS estadual", "IBS municipal", "CBS", temIs ? "Imposto Seletivo" : null]
                    .filter((c): c is string => c !== null)
                    .map((c) => (
                      <th key={c} scope="col" className="px-3">
                        {c}
                      </th>
                    ))}
                </tr>
              </thead>
              <tbody>
                {itens.map((i) => (
                  <tr key={i.numero} className="border-b border-border-soft">
                    {ehNfe && <td className="px-3 align-top tnum">{i.numero}</td>}
                    {ehNfe && (
                      <td className="px-3 align-top">
                        <span className="block max-w-[16rem] truncate" title={i.descricao ?? undefined}>
                          {i.descricao ?? "—"}
                        </span>
                        <span className="block text-helper text-fg-muted tnum">
                          {[i.codigo, i.ncm ? `NCM ${i.ncm}` : null].filter(Boolean).join(" · ")}
                        </span>
                      </td>
                    )}
                    <td className="px-3 align-top tnum">{i.cst ?? "—"}</td>
                    <td className="px-3 align-top tnum">{i.cClassTrib ?? "—"}</td>
                    <td className="px-3 align-top tnum whitespace-nowrap">{reais(i.base)}</td>
                    <td className="px-3 align-top tnum whitespace-nowrap"><Parcela p={i.ibsUf} /></td>
                    <td className="px-3 align-top tnum whitespace-nowrap"><Parcela p={i.ibsMun} /></td>
                    <td className="px-3 align-top tnum whitespace-nowrap"><Parcela p={i.cbs} /></td>
                    {temIs && (
                      <td className="px-3 align-top tnum whitespace-nowrap">
                        {i.impostoSeletivo ? (
                          <>
                            {reais(i.impostoSeletivo.valor)}
                            <span className="block text-helper text-fg-muted">{percentual(i.impostoSeletivo.aliquota)}</span>
                          </>
                        ) : (
                          <span className="text-fg-muted">—</span>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </BlocoRecolhivel>
  );
}
