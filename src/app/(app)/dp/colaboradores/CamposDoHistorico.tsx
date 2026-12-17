"use client";

import { useState } from "react";
import { CampoComMascara } from "@/components/dp2/CampoComMascara";
import { CampoData } from "@/components/ui/CampoData";
import { CampoForm } from "@/components/ui/CampoForm";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Textarea } from "@/components/ui/Textarea";

type Lista = "FERIAS" | "SALDOS";

/** Os campos de colar a lista do sistema de antes (FUN-1274): as férias por período ou os saldos por colaborador. */
export function CamposDaLista({ ano, hoje }: { ano: number; hoje: string }) {
  const [lista, setLista] = useState<Lista>("FERIAS");
  return (
    <div className="flex flex-col gap-4">
      <input type="hidden" name="lista" value={lista} />
      <CampoForm label="O que vai colar" htmlFor="historico-lista">
        <SegmentedControl<Lista>
          label="O que vai colar"
          larguraCheia
          tone="brand"
          active={lista}
          onChange={setLista}
          items={[
            { key: "FERIAS", label: "Férias por período" },
            { key: "SALDOS", label: "Quitadas até, 13º e FGTS" },
          ]}
        />
      </CampoForm>
      {lista === "SALDOS" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <CampoForm label="Ano do 13º" htmlFor="historico-ano">
            <CampoComMascara id="historico-ano" name="decimoAno" mascara="digitos" maxDigitos={4} defaultValue={String(ano)} />
          </CampoForm>
          <CampoForm label="Dia do saldo do FGTS" htmlFor="historico-fgts-em" dica="A data do extrato. O FGTS das folhas fechadas no DP depois dela é somado.">
            <CampoData id="historico-fgts-em" name="fgtsEm" defaultValue={hoje} />
          </CampoForm>
        </div>
      )}
      <CampoForm
        key={lista}
        label="Linhas"
        htmlFor="historico-texto"
        required
        dica={
          lista === "FERIAS"
            ? "Uma linha por período aquisitivo: CPF; início; fim; dias gozados; dias abonados; faltas. Na Domínio: Processos › Férias › Períodos Aquisitivos. Vale ; ou tabulação (colado de planilha). Importar de novo troca o do mesmo período."
            : "Uma linha por colaborador: CPF; férias quitadas até; 13º adiantado no ano; saldo do FGTS. O que ficar em branco não muda. Vale ; ou tabulação (colado de planilha)."
        }
      >
        <Textarea
          id="historico-texto"
          name="texto"
          rows={8}
          required
          placeholder={lista === "FERIAS" ? "123.456.789-09;10/03/2024;09/03/2025;30;0;0\n123.456.789-09;10/03/2025;09/03/2026;15;0;2" : "123.456.789-09;09/03/2025;1.250,00;8.430,15\n987.654.321-00;31/07/2025;;12.004,77"}
          className="font-mono"
        />
      </CampoForm>
    </div>
  );
}
