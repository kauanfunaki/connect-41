"use client";

import { CampoForm } from "@/components/ui/CampoForm";
import { Input } from "@/components/ui/Input";

/** Um campo de número do preço por item: em reais ou em %, com o erro embaixo. */
export function CampoDoPreco({
  id,
  rotulo,
  valor,
  onChange,
  erro,
  ajuda,
  dica,
  unidade,
  exemplo,
  obrigatorio = false,
}: {
  id: string;
  rotulo: string;
  valor: string;
  onChange: (valor: string) => void;
  erro?: string;
  ajuda?: string;
  dica?: string;
  unidade: "R$" | "%";
  exemplo?: string;
  obrigatorio?: boolean;
}) {
  return (
    <CampoForm label={rotulo} htmlFor={id} helper={ajuda} dica={dica} error={erro} required={obrigatorio}>
      <Input
        id={id}
        inputMode="decimal"
        autoComplete="off"
        prefix={unidade === "R$" ? "R$" : undefined}
        suffix={unidade === "%" ? "%" : undefined}
        placeholder={exemplo ?? (unidade === "R$" ? "0,00" : "0")}
        value={valor}
        onChange={(e) => onChange(e.target.value)}
        error={Boolean(erro)}
        aria-invalid={Boolean(erro) || undefined}
      />
    </CampoForm>
  );
}
