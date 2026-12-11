"use client";

import { useState } from "react";
import { CampoForm } from "@/components/ui/CampoForm";
import { Select } from "@/components/ui/Select";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { competenciaDoDecimo, MESES_DA_PRIMEIRA_PARCELA, NOME_DO_MES, type Parcela } from "./decimo";

/**
 * Os campos da janela de abrir uma parcela do 13º (09/12/2026, MEL-1280,
 * escolha 13-1): Parcela (1ª · 2ª) e Ano; o mês sai sozinho — a 2ª é sempre
 * dezembro, e a 1ª é o mês escolhido, de fevereiro a novembro. Era o mês
 * livre e o Tipo com "Folha mensal" na tela do 13º. Envia a `competencia` e
 * o `tipo` que a ação de abrir já lê.
 */
export function CamposDoDecimo({ anos, anoInicial }: { anos: number[]; anoInicial: number }) {
  const [parcela, setParcela] = useState<Parcela>("DECIMO_1");
  const [ano, setAno] = useState(anoInicial);
  const [mes, setMes] = useState(11);
  return (
    <div className="flex flex-col gap-4">
      <input type="hidden" name="tipo" value={parcela} />
      <input type="hidden" name="competencia" value={competenciaDoDecimo(parcela, ano, mes)} />
      <CampoForm label="Parcela" htmlFor="decimo-parcela">
        <SegmentedControl<Parcela>
          label="Parcela"
          larguraCheia
          tone="brand"
          active={parcela}
          onChange={setParcela}
          items={[
            { key: "DECIMO_1", label: "1ª parcela" },
            { key: "DECIMO_2", label: "2ª parcela" },
          ]}
        />
      </CampoForm>
      <div className="grid gap-4 sm:grid-cols-2">
        <CampoForm label="Ano" htmlFor="decimo-ano">
          <Select id="decimo-ano" value={String(ano)} onChange={(e) => setAno(Number(e.target.value))}>
            {anos.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </Select>
        </CampoForm>
        {parcela === "DECIMO_1" ? (
          <CampoForm label="Mês do pagamento" htmlFor="decimo-mes" dica="A 1ª parcela é paga entre fevereiro e novembro (até 30/11).">
            <Select id="decimo-mes" value={String(mes)} onChange={(e) => setMes(Number(e.target.value))}>
              {MESES_DA_PRIMEIRA_PARCELA.map((m) => (
                <option key={m} value={m}>
                  {NOME_DO_MES[m - 1]}
                </option>
              ))}
            </Select>
          </CampoForm>
        ) : (
          <CampoForm label="Mês" htmlFor="decimo-mes-fixo">
            <p id="decimo-mes-fixo" className="flex h-9 items-center text-ui text-fg-secondary">
              dezembro (a 2ª parcela é sempre de dezembro)
            </p>
          </CampoForm>
        )}
      </div>
    </div>
  );
}
