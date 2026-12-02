"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { Input } from "@/components/ui/Input";
import { Aviso } from "@/components/ui/Aviso";
import { salvarPrecosDoWhatsapp, type PrecosState } from "@/app/(app)/admin/whatsapp/actions";
import { CATEGORIAS, precoNoCampo, type CategoriaDeCobranca } from "@/lib/whatsapp/custos";

export type PrecoNaTela = { dentroDaJanela: number; foraDaJanela: number } | null;

/**
 * A tabela de preço por mensagem do escritório, editável (02/12/2026,
 * FUN-966): uma linha por categoria, com o valor dentro e fora da janela de
 * 24 h, em R$. Salvar grava só o que mudou, vigente a partir de agora.
 */
export function TabelaDePrecos({ vigente }: { vigente: Record<CategoriaDeCobranca, PrecoNaTela> }) {
  const [state, formAction, isPending] = useActionState<PrecosState, FormData>(salvarPrecosDoWhatsapp, null);
  return (
    <form action={formAction} className="flex flex-col gap-4">
      {state && "error" in state && <Aviso>{state.error}</Aviso>}
      {state && "success" in state && (
        <Aviso tom="sucesso">{state.mudaram === 0 ? "Nenhum preço mudou." : "Preços salvos, valendo a partir de agora."}</Aviso>
      )}
      <div className="flex flex-col divide-y divide-border-soft">
        {CATEGORIAS.map(({ chave, rotulo }) => (
          <div key={chave} role="group" aria-labelledby={`preco-${chave}`} className="grid grid-cols-1 items-end gap-3 py-3 first:pt-0 sm:grid-cols-[10rem_1fr_1fr]">
            <p id={`preco-${chave}`} className="text-label font-semibold text-fg sm:pb-2">
              {rotulo}
            </p>
            <CampoForm label="Dentro da janela de 24 h" htmlFor={`preco-${chave}-dentro`}>
              <Input
                id={`preco-${chave}-dentro`}
                name={`${chave}.dentro`}
                prefix="R$"
                inputMode="decimal"
                autoComplete="off"
                defaultValue={precoNoCampo(vigente[chave]?.dentroDaJanela)}
              />
            </CampoForm>
            <CampoForm label="Fora da janela" htmlFor={`preco-${chave}-fora`}>
              <Input
                id={`preco-${chave}-fora`}
                name={`${chave}.fora`}
                prefix="R$"
                inputMode="decimal"
                autoComplete="off"
                defaultValue={precoNoCampo(vigente[chave]?.foraDaJanela)}
              />
            </CampoForm>
          </div>
        ))}
      </div>
      <div className="flex justify-end border-t border-border-soft pt-3">
        <Button type="submit" disabled={isPending}>
          {isPending ? "Salvando…" : "Salvar preços"}
        </Button>
      </div>
    </form>
  );
}
