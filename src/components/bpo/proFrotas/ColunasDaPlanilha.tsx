"use client";

import { useId } from "react";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { CampoForm } from "@/components/ui/CampoForm";
import { FieldGrid } from "@/components/ui/FieldGrid";
import { Select } from "@/components/ui/Select";
import { FIELDS, columnSample, missingRequired, sheetColumns, type Field } from "@/lib/bpo/proFrotas/sheet";
import type { PlanilhaLida } from "@/lib/bpo/proFrotas/arquivos";

/**
 * As colunas reconhecidas pelo título, com o exemplo do que cada uma traz.
 * Fechado quando achou todas; aberto quando falta uma obrigatória.
 */
export function ColunasDaPlanilha({
  planilha,
  comNome,
  aoTrocarAba,
  aoTrocarColuna,
}: {
  planilha: PlanilhaLida;
  comNome: boolean;
  aoTrocarAba: (indice: number) => void;
  aoTrocarColuna: (campo: Field, coluna: number | null) => void;
}) {
  const base = useId();
  const { abas, layout } = planilha;
  const aba = abas[layout.sheetIndex];
  const faltam = missingRequired(layout.mapping);
  const colunas = sheetColumns(aba, layout.headerIndex);
  return (
    <BlocoRecolhivel
      key={faltam.length > 0 ? "faltando" : "completa"}
      abertoInicial={faltam.length > 0}
      titulo={comNome ? `Colunas de ${planilha.file.name}` : "Colunas da planilha"}
      resumo={faltam.length > 0 ? `Falta escolher ${faltam.length}` : "Reconhecidas pelo título"}
    >
      <FieldGrid columns="sm:grid-cols-2 lg:grid-cols-3">
        {abas.length > 1 && (
          <CampoForm label="Aba" htmlFor={`${base}-aba`}>
            <Select id={`${base}-aba`} value={String(layout.sheetIndex)} onChange={(e) => aoTrocarAba(Number(e.target.value))}>
              {abas.map((a, i) => (
                <option key={a.sheetName} value={i}>
                  {a.sheetName}
                </option>
              ))}
            </Select>
          </CampoForm>
        )}
        {FIELDS.map((f) => {
          const escolhida = layout.mapping[f.field];
          return (
            <CampoForm
              key={f.field}
              label={f.label}
              htmlFor={`${base}-${f.field}`}
              required={f.required}
              helper={escolhida === null ? undefined : `Exemplo: ${columnSample(aba, layout.headerIndex, escolhida, f.field)}`}
              error={f.required && escolhida === null ? "Escolha a coluna." : undefined}
            >
              <Select id={`${base}-${f.field}`} value={escolhida === null ? "" : String(escolhida)} onChange={(e) => aoTrocarColuna(f.field, e.target.value === "" ? null : Number(e.target.value))}>
                <option value="">{f.required ? "Escolha a coluna" : "Não usar"}</option>
                {colunas.map((c) => (
                  <option key={c.index} value={c.index}>
                    {c.letter} · {c.title || "sem título"}
                  </option>
                ))}
              </Select>
            </CampoForm>
          );
        })}
      </FieldGrid>
    </BlocoRecolhivel>
  );
}
