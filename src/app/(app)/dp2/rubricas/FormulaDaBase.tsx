"use client";

import { useState } from "react";
import { CampoForm } from "@/components/ui/CampoForm";
import { EscolhaMultipla, type OpcaoMultipla } from "@/components/shared/EscolhaMultipla";

/**
 * A fórmula da base de cálculo escolhendo as rubricas (09/12/2026, MEL-1280,
 * página de opções do DP, tela Rubricas): o que soma e o que subtrai, cada um
 * num seletor de várias. Era uma caixa de texto com "+001, -053". A ação
 * recebe o mesmo texto de antes no campo `termos` ("+001, +010, -053").
 */
export function FormulaDaBase({ opcoes, soma, subtrai }: { opcoes: OpcaoMultipla[]; soma: string[]; subtrai: string[] }) {
  const [mais, setMais] = useState(soma);
  const [menos, setMenos] = useState(subtrai);
  const termos = [...mais.map((c) => `+${c}`), ...menos.map((c) => `-${c}`)].join(", ");
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <input type="hidden" name="termos" value={termos} />
      <CampoForm label="Somam (+)" htmlFor="base-soma" required dica="As rubricas do holerite que entram somando. Total de proventos e Total de descontos são os totais do holerite.">
        <EscolhaMultipla id="base-soma" opcoes={opcoes.filter((o) => !menos.includes(o.value))} valores={mais} onChange={setMais} placeholder="Escolha as rubricas…" />
      </CampoForm>
      <CampoForm label="Subtraem (−)" htmlFor="base-subtrai">
        <EscolhaMultipla id="base-subtrai" opcoes={opcoes.filter((o) => !mais.includes(o.value))} valores={menos} onChange={setMenos} placeholder="Nenhuma" />
      </CampoForm>
    </div>
  );
}
