"use client";

import { useState } from "react";
import { Input } from "@/components/ui/Input";
import { DICA_DO_TELEFONE, EXEMPLO_DO_TELEFONE, PADRAO_DO_TELEFONE, mascararTelefone, telefoneValido } from "@/lib/validation/contato";

type Props = Omit<React.ComponentProps<typeof Input>, "type" | "value" | "defaultValue" | "onChange" | "pattern"> & {
  /** Controlado: o texto já mascarado. */
  value?: string;
  /** Não controlado: o valor de início (vai no `name`). */
  defaultValue?: string | null;
  onChange?: (valor: string) => void;
};

/** O texto de início: o telefone válido vem com a máscara; o resto, como está, para o `pattern` apontar. */
function deInicio(valor: string | null | undefined): string {
  const v = (valor ?? "").trim();
  return v && telefoneValido(v) ? mascararTelefone(v) : v;
}

/**
 * Campo de telefone brasileiro (Notion 07/12/2026, ponto 7): só dígitos, com a
 * máscara enquanto digita — "(41) 99999-9999" ou "(41) 3333-3333". O
 * `pattern` leva o erro para a validação dos formulários (o balão do
 * Connect), e o servidor confere a mesma regra (`telefoneValido`).
 */
export function CampoTelefone({ value, defaultValue, onChange, placeholder = EXEMPLO_DO_TELEFONE, title = DICA_DO_TELEFONE, ...rest }: Props) {
  const [interno, setInterno] = useState(() => deInicio(defaultValue));
  const atual = value !== undefined ? value : interno;
  return (
    <Input
      {...rest}
      type="tel"
      inputMode="tel"
      autoComplete={rest.autoComplete ?? "tel"}
      pattern={PADRAO_DO_TELEFONE}
      title={title}
      placeholder={placeholder}
      value={atual}
      onChange={(e) => {
        const mascarado = mascararTelefone(e.target.value);
        if (value === undefined) setInterno(mascarado);
        onChange?.(mascarado);
      }}
    />
  );
}

/** O valor de início do campo controlado, com a máscara quando o telefone é válido. */
export { deInicio as telefoneDeInicio };
