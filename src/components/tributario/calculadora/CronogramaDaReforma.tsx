"use client";

// As alíquotas da reforma ano a ano, com a fonte (15/12/2026): um bloco que
// recolhe embaixo da calculadora, fechado ao abrir a tela (regra de
// 08/10/2026), com o resumo na linha. O ano da data escolhida fica marcado.
// Os números vêm de `cronograma.ts`; o que não tem número oficial aparece como
// "a confirmar", nunca como estimativa.

import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { NotaDeFonte } from "@/components/shared/NotaDeFonte";
import { TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { CRONOGRAMA_DA_REFORMA, FONTES_DO_CRONOGRAMA, citarFonte, type AliquotaPrevista } from "@/lib/tributario/calculadora/cronograma";
import { percentual } from "@/lib/tributario/calculadora/regras";

function Aliquota({ a }: { a: AliquotaPrevista }) {
  if (a.valor === null) return <span className="text-fg-muted">a confirmar</span>;
  return (
    <span className="tabular-nums text-fg" data-dica={a.fonte ? citarFonte(a.fonte) : undefined}>
      {percentual(a.valor, "duasCasas")}
    </span>
  );
}

export function CronogramaDaReforma({ anoEscolhido }: { anoEscolhido: number | null }) {
  return (
    <BlocoRecolhivel titulo="Alíquotas da reforma por ano" resumo="2026 a 2033, com a fonte" className="bg-surface shadow-xs" classeDoConteudo="px-4 pb-4">
      <TabelaPadrao>
        <table className="w-full min-w-180">
          <caption className="sr-only">Alíquotas de CBS e IBS por ano e o que acontece com os tributos antigos</caption>
          <thead>
            <tr>
              <th className="px-4">Ano</th>
              <th>CBS</th>
              <th>IBS estadual</th>
              <th>IBS municipal</th>
              <th className="c41-a-esquerda px-4">O que muda</th>
            </tr>
          </thead>
          <tbody>
            {CRONOGRAMA_DA_REFORMA.map((a) => (
              <tr
                key={a.ano}
                className={`border-b border-border ${a.ano === anoEscolhido ? "bg-selected-bg" : ""}`}
                aria-current={a.ano === anoEscolhido ? "true" : undefined}
              >
                <td className="px-4 font-semibold tabular-nums">{a.ano}</td>
                <td>
                  <Aliquota a={a.cbs} />
                </td>
                <td>
                  <Aliquota a={a.ibsUf} />
                </td>
                <td>
                  <Aliquota a={a.ibsMun} />
                </td>
                <td className="c41-a-esquerda px-4 text-ui text-fg-secondary">{a.tributosAntigos}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </TabelaPadrao>
      <NotaDeFonte>
        Alíquotas-padrão, antes das reduções da classificação (60%, 30% ou zero). Passe o mouse no número para ver a norma. Fontes:{" "}
        {FONTES_DO_CRONOGRAMA.map((f, i) => (
          <span key={f.norma}>
            {i > 0 && " · "}
            <a href={f.url} target="_blank" rel="noopener noreferrer" className="text-brand underline-offset-2 hover:underline">
              {citarFonte(f)}
            </a>
          </span>
        ))}
        . “A confirmar”: o Senado ainda não fixou o número do ano.
      </NotaDeFonte>
    </BlocoRecolhivel>
  );
}
