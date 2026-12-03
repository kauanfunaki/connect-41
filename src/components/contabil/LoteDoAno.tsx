"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Select } from "@/components/ui/Select";
import { CampoForm } from "@/components/ui/CampoForm";
import { RadioGroup } from "@/components/ui/RadioGroup";

/**
 * O passo 7 (03/11/2026): os doze meses da empresa num ZIP, para quando o
 * Contábil importa o ano de uma vez. Cada mês vira uma pasta com um arquivo
 * por passo, e o _RESUMO.csv diz o que saiu e o que ficou pendente.
 */
export function LoteDoAno({ empresaId, mes }: { empresaId: string; mes: string }) {
  const atual = Number(mes.slice(0, 4));
  const [ano, setAno] = useState(String(atual));
  const [formato, setFormato] = useState("xlsx");
  const anos = Array.from({ length: 6 }, (_, i) => String(atual - i));
  const href = "/api/contabil/lote?" + new URLSearchParams({ empresa: empresaId, ano, formato });
  return <Card className="p-4 space-y-4 max-w-2xl">
    {/* O que entra no lote foi para o artigo de ajuda (17/11/2026, melhoria-707). */}
    <h3 className="text-card-title font-semibold">Gerar o ano inteiro</h3>
    <div className="flex flex-wrap items-end gap-4">
      {/* O rótulo do `CampoForm` (02/12/2026, melhoria-977): era 12px à mão. */}
      <CampoForm label="Ano" htmlFor="lote-do-ano" className="w-32">
        <Select id="lote-do-ano" value={ano} onChange={(e) => setAno(e.target.value)}>{anos.map((a) => <option key={a} value={a}>{a}</option>)}</Select>
      </CampoForm>
      <RadioGroup variante="linha" legenda="Formato" valor={formato} onChange={setFormato} opcoes={[{ valor: "xlsx", rotulo: "Planilha (.xlsx)" }, { valor: "txt", rotulo: "Texto (.txt)" }]} />
    </div>
    <Button href={href} download><Download size={14} aria-hidden />Baixar o ZIP de {ano}</Button>
  </Card>;
}
