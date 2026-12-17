"use client";

import { Aviso } from "@/components/ui/Aviso";
import { ParesRotuloValor } from "@/components/ui/ParesRotuloValor";
import { Selo } from "@/components/ui/Selo";
import { SlideOver } from "@/components/ui/SlideOver";
import { FormSection } from "@/components/ui/FormSection";
import { TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { formatDateBR, formatMoney } from "@/lib/contabil-core/extratoSispag/money";
import { formatCnpj } from "@/lib/bpo/proFrotas/cnpj";
import { formatSources } from "@/lib/bpo/proFrotas/report";
import { ROTULO_NO_SELO, TOM_DA_SITUACAO, somar } from "@/lib/bpo/proFrotas/tela";
import type { ResultNote, ValidationResult } from "@/lib/bpo/proFrotas/tipos";

const dia = (iso: string | null) => (iso ? formatDateBR(iso) : "—");

/** A planilha e a NF-e da mesma nota, e as outras notas do mesmo lançamento. */
export function NotaDaCobranca({ nota, resultado, aoFechar }: { nota: ResultNote | null; resultado: ValidationResult; aoFechar: () => void }) {
  if (!nota) return null;
  const { sheet, xml } = nota;
  const grupo = sheet.groupId ? resultado.notes.filter((n) => n.sheet.groupId === sheet.groupId) : [];
  const maisDeUmArquivo = new Set(resultado.notes.flatMap((n) => n.sheet.sources.map((s) => s.file))).size > 1;
  return (
    <SlideOver open onClose={aoFechar} title={`Nota ${sheet.number}`} width="max-w-xl">
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center gap-2">
          <Selo tom={TOM_DA_SITUACAO[nota.category]}>{ROTULO_NO_SELO[nota.category]}</Selo>
          {nota.note && <span className="text-helper text-fg-secondary">{nota.note}</span>}
        </div>
        {nota.category === "cancelled" && <Aviso tom="perigo">O posto cancelou esta nota: ela não comprova a cobrança.</Aviso>}
        <FormSection title="Na planilha">
          <ParesRotuloValor
            pares={[
              { rotulo: "Posto", valor: sheet.stationName || "—" },
              { rotulo: "CNPJ do posto", valor: formatCnpj(sheet.stationCnpj) },
              { rotulo: "Abastecimento", valor: dia(sheet.fuelDate) },
              { rotulo: "Série", valor: sheet.series || "—" },
              { rotulo: "Valor no boleto", valor: formatMoney(nota.sheetAmount) },
              { rotulo: "Onde está", valor: formatSources(sheet.sources, maisDeUmArquivo) },
            ]}
          />
        </FormSection>
        <FormSection title="Na NF-e">
          {xml ? (
            <ParesRotuloValor
              pares={[
                { rotulo: "Emitente", valor: xml.issuerName || "—" },
                { rotulo: "Destinatário", valor: `${xml.recipientName} · ${formatCnpj(xml.recipientCnpj)}` },
                { rotulo: "Emissão", valor: dia(xml.issueDate) },
                { rotulo: "Série", valor: xml.series || "—" },
                { rotulo: "Valor da nota", valor: formatMoney(xml.amount) },
                { rotulo: "Diferença", valor: nota.difference ? formatMoney(nota.difference) : null },
                { rotulo: "Chave", valor: xml.key ? <span className="break-all">{xml.key}</span> : null },
              ]}
            />
          ) : (
            <p className="text-ui text-fg-secondary">Nenhuma NF-e com este número deste posto.</p>
          )}
        </FormSection>
        {grupo.length > 1 && (
          <FormSection title="Notas do mesmo lançamento">
            <TabelaPadrao>
              <table className="w-full">
                <thead>
                  <tr>
                    <th>Nota</th>
                    <th>Situação</th>
                    <th className="text-right">Planilha</th>
                    <th className="text-right">NF-e</th>
                  </tr>
                </thead>
                <tbody>
                  {grupo.map((n) => (
                    <tr key={n.id}>
                      <td className="whitespace-nowrap tabular-nums">{n.sheet.number}</td>
                      <td>{ROTULO_NO_SELO[n.category]}</td>
                      <td className="whitespace-nowrap text-right tabular-nums">{formatMoney(n.sheetAmount)}</td>
                      <td className="whitespace-nowrap text-right tabular-nums">{n.xmlAmount === null ? "—" : formatMoney(n.xmlAmount)}</td>
                    </tr>
                  ))}
                  <tr>
                    <td className="font-semibold">Soma</td>
                    <td>—</td>
                    <td className="whitespace-nowrap text-right font-semibold tabular-nums">{formatMoney(somar(grupo.map((n) => n.sheetAmount)))}</td>
                    <td className="whitespace-nowrap text-right font-semibold tabular-nums">{formatMoney(somar(grupo.map((n) => n.xmlAmount ?? 0)))}</td>
                  </tr>
                </tbody>
              </table>
            </TabelaPadrao>
          </FormSection>
        )}
      </div>
    </SlideOver>
  );
}
