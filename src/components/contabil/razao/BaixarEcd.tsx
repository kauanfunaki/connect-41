"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { CampoForm } from "@/components/ui/CampoForm";

/** O número do livro e o botão do arquivo da ECD (FUN-897). Sem ele liberado, o botão não aparece. */
export function BaixarEcd({ empresaId, ano, liberado }: { empresaId: string; ano: number; liberado: boolean }) {
  const [numero, setNumero] = useState("1");
  const valido = /^\d{1,4}$/.test(numero) && Number(numero) >= 1;
  const href = "/api/contabil/razao/ecd?" + new URLSearchParams({ empresa: empresaId, ano: String(ano), numero });
  return (
    <div className="flex flex-wrap items-end gap-3">
      <CampoForm label="Número do livro" htmlFor="ecd-numero" className="w-40" dica="O número de ordem do Livro Diário (I030 e J900): o da última ECD mais um." error={valido ? undefined : "Informe o número do livro."}>
        <Input id="ecd-numero" inputMode="numeric" value={numero} onChange={(e) => setNumero(e.target.value.replace(/\D/g, ""))} />
      </CampoForm>
      {liberado && valido && <Button href={href} download size="sm"><Download size={14} aria-hidden /> Baixar arquivo da ECD (.txt)</Button>}
    </div>
  );
}
