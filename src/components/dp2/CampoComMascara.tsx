"use client";

import { useState } from "react";
import { Input } from "@/components/ui/Input";
import {
  EXEMPLO_DO_MOLDE,
  NOME_DO_MOLDE,
  PADRAO_DO_CPF_OU_CNPJ,
  casasDoTipo,
  completarCasas,
  ehMolde,
  mascarar,
  padraoDoMolde,
  valorDeInicio,
  type TipoDeMascara,
} from "@/lib/dp2/mascaras";

type Props = Omit<React.ComponentProps<typeof Input>, "type" | "value" | "defaultValue" | "onChange" | "inputMode" | "pattern"> & {
  /** O desenho do campo: documento (cpf, cnpj, cpfOuCnpj, cep, pis, cbo), código só de dígitos (digitos) ou número (inteiro, decimal, dinheiro, percentual). */
  mascara: TipoDeMascara;
  /** Casas depois da vírgula, no número. Padrão: 2 no dinheiro e no percentual, 4 no decimal. */
  casas?: number;
  /** Teto de dígitos antes da vírgula (no inteiro e nos dígitos, de dígitos no todo). */
  maxDigitos?: number;
  /** Controlado: o texto já mascarado. */
  value?: string;
  /** Não controlado: o valor de início, do banco ou já em português ("1234.5" e "1.234,50" valem). */
  defaultValue?: string | number | null;
  /** Recebe o texto mascarado. */
  onChange?: (valor: string) => void;
};

/**
 * Campo numérico do DP com máscara (15/12/2026, MEL-1349, item 13): só aceita
 * dígitos (e a vírgula, no número com casas) e põe os pontos, traços e barras
 * enquanto se digita — CPF, CNPJ, CEP, PIS, CBO, inteiro, decimal, dinheiro
 * ("1.234,56", com o "R$") e percentual (com o "%").
 *
 * O texto mascarado vai no `name`, no formato que as ações já leem
 * (`replace(/\D/g, "")` nos documentos, `lerNumero` nos números). Os
 * documentos levam o `pattern` do molde completo: a validação dos formulários
 * aponta o CPF pela metade antes de enviar. O dinheiro completa as duas casas
 * ao sair do campo.
 */
export function CampoComMascara({ mascara, casas, maxDigitos, value, defaultValue, onChange, onBlur, prefix, suffix, placeholder, title, maxLength, ...rest }: Props) {
  const opcoes = { casas, maxDigitos };
  const [interno, setInterno] = useState(() => valorDeInicio(mascara, defaultValue, opcoes));
  const atual = value !== undefined ? value : interno;
  const molde = ehMolde(mascara);
  const documento = mascara === "cpfOuCnpj";

  function trocar(novo: string) {
    if (value === undefined) setInterno(novo);
    onChange?.(novo);
  }

  return (
    <Input
      {...rest}
      type="text"
      inputMode={molde || documento || mascara === "inteiro" || mascara === "digitos" ? "numeric" : "decimal"}
      autoComplete={rest.autoComplete ?? "off"}
      pattern={molde ? padraoDoMolde(mascara) : documento ? PADRAO_DO_CPF_OU_CNPJ : undefined}
      title={title ?? (molde ? `Digite ${NOME_DO_MOLDE[mascara]} completo: ${EXEMPLO_DO_MOLDE[mascara]}.` : documento ? "Digite o CPF (11 dígitos) ou o CNPJ (14 dígitos) completo." : undefined)}
      placeholder={placeholder ?? (molde ? EXEMPLO_DO_MOLDE[mascara] : undefined)}
      maxLength={molde ? EXEMPLO_DO_MOLDE[mascara].length : documento ? EXEMPLO_DO_MOLDE.cnpj.length : maxLength}
      prefix={prefix ?? (mascara === "dinheiro" ? "R$" : undefined)}
      suffix={suffix ?? (mascara === "percentual" ? "%" : undefined)}
      value={atual}
      onChange={(e) => trocar(mascarar(mascara, e.target.value, opcoes))}
      onBlur={(e) => {
        if (mascara === "dinheiro") {
          const completo = completarCasas(atual, casasDoTipo("dinheiro", opcoes));
          if (completo !== atual) trocar(completo);
        }
        onBlur?.(e);
      }}
    />
  );
}
