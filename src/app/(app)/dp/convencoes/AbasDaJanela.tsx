"use client";

import { useId, useState } from "react";
import { Tabs } from "@/components/ui/Tabs";

/**
 * As abas dentro da janela da convenção (09/12/2026, MEL-1280, escolha CON2 B
 * da página de opções do DP): Geral · Hora extra · Contribuição e licenças. Era
 * uma grade só com 19 campos, as regras raras com o mesmo peso do piso.
 *
 * Todos os painéis ficam montados (o inativo só escondido), para o formulário
 * da janela enviar os campos de todas as abas no "Salvar".
 */
export function AbasDaJanela({ paineis }: { paineis: { chave: string; rotulo: string; icone: React.ReactNode; conteudo: React.ReactNode }[] }) {
  const base = useId();
  const [ativa, setAtiva] = useState(paineis[0]?.chave ?? "");
  return (
    <>
      <Tabs
        aria-label="Partes da convenção"
        className="mb-4"
        active={ativa}
        onChange={setAtiva}
        tabs={paineis.map((p) => ({ key: p.chave, label: p.rotulo, icon: p.icone, panelId: `${base}-${p.chave}` }))}
      />
      {paineis.map((p) => (
        <div key={p.chave} id={`${base}-${p.chave}`} role="tabpanel" hidden={p.chave !== ativa}>
          {p.conteudo}
        </div>
      ))}
    </>
  );
}
