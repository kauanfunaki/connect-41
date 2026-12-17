"use client";

// O resultado de um item (17/12/2026, FUN-1434): os três números, a tabela de
// 2027 a 2033 e de onde vem a diferença.

import { CalendarClock, Percent, Tag } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { ParesRotuloValor } from "@/components/ui/ParesRotuloValor";
import { Select } from "@/components/ui/Select";
import { SecaoDaTela } from "@/components/ui/SecaoDaTela";
import { Selo } from "@/components/ui/Selo";
import { TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { NotaDeFonte } from "@/components/shared/NotaDeFonte";
import { formatarReais } from "@/lib/format";
import { percentual } from "@/lib/tributario/calculadora/regras";
import type { ItemDoPreco, PerfilDoPreco, ResultadoDoItem } from "@/lib/tributario/calculadora/precoPorItem";

export const variacaoComSinal = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${percentual(Math.abs(v), "duasCasas")}`;
const reaisComSinal = (v: number) => `${v > 0 ? "+ " : v < 0 ? "− " : ""}${formatarReais(Math.abs(v))}`;

export function PrecoAnoAAno({
  perfil,
  item,
  resultado,
  itens,
  onEscolher,
}: {
  perfil: PerfilDoPreco;
  item: ItemDoPreco;
  resultado: ResultadoDoItem;
  itens: { id: string; nome: string }[];
  onEscolher: (id: string) => void;
}) {
  const primeiro = resultado.anos[0];
  const ultimo = resultado.anos[resultado.anos.length - 1];
  const noDas = perfil.regime === "simples" && !perfil.simplesPorFora;
  const temIpi = item.ipiDepois > 0;
  const d = resultado.diferenca2033;
  const mudouAMargem = item.margem !== null;
  const traco = <td className="text-fg-muted">—</td>;

  return (
    <SecaoDaTela
      titulo={itens.length > 1 ? "Preço ano a ano" : `Preço ano a ano: ${item.nome}`}
      acao={
        itens.length > 1 ? (
          <Select compact aria-label="Item" value={item.id} onChange={(e) => onEscolher(e.target.value)} className="w-64 max-w-full">
            {itens.map((i) => (
              <option key={i.id} value={i.id}>
                {i.nome}
              </option>
            ))}
          </Select>
        ) : undefined
      }
    >
      <FaixaDeTotais
        className=""
        destaque={false}
        itens={[
          {
            rotulo: mudouAMargem ? "Margem usada" : "Margem mantida",
            valor: percentual(resultado.margemUsada, "duasCasas"),
            icone: <Percent />,
            detalhe: mudouAMargem ? `hoje é ${percentual(resultado.margemHoje, "duasCasas")}` : `${formatarReais(resultado.lucroHoje)} por unidade hoje`,
          },
          { rotulo: "Preço em 2027", valor: formatarReais(primeiro.total), icone: <Tag />, detalhe: `${variacaoComSinal(primeiro.variacao)} sobre hoje` },
          {
            rotulo: "Preço em 2033",
            valor: formatarReais(ultimo.total),
            icone: <CalendarClock />,
            detalhe: `${variacaoComSinal(ultimo.variacao)} sobre hoje${noDas ? "" : ", estimativa"}`,
          },
        ]}
      />

      {resultado.margemHoje < 0 && !mudouAMargem && (
        <Aviso tom="atencao">
          Hoje este item dá prejuízo: depois dos impostos, o preço não cobre o custo. Os preços abaixo mantêm esse prejuízo. Para sair dele, informe a margem desejada.
        </Aviso>
      )}

      <TabelaPadrao>
        <table className="w-full min-w-200">
          <caption className="sr-only">Preço de {item.nome} de hoje até 2033</caption>
          <thead>
            <tr>
              <th scope="col">Ano</th>
              <th scope="col">Valor na nota</th>
              {!noDas && <th scope="col">CBS</th>}
              {!noDas && <th scope="col">IBS</th>}
              {temIpi && <th scope="col">IPI</th>}
              <th scope="col">Total do cliente</th>
              <th scope="col">Sobre hoje</th>
              {!noDas && <th scope="col">Custo para cliente empresa</th>}
              {!noDas && <th scope="col">Alíquotas</th>}
            </tr>
          </thead>
          <tbody>
            <tr className="border-b border-border">
              <th scope="row" className="font-semibold">
                Hoje
              </th>
              <td className="tabular-nums text-fg-secondary">{formatarReais(item.precoHoje)}</td>
              {!noDas && traco}
              {!noDas && traco}
              {temIpi && traco}
              <td className="font-semibold tabular-nums">{formatarReais(item.precoHoje)}</td>
              {traco}
              {!noDas && traco}
              {!noDas && traco}
            </tr>
            {resultado.anos.map((a) => {
              const oficial = a.aliquotas.origemCbs === "oficial" && a.aliquotas.origemIbs === "oficial";
              return (
                <tr key={a.ano} className="border-b border-border">
                  <th scope="row" className="font-semibold tabular-nums">
                    {a.ano}
                  </th>
                  <td className="tabular-nums text-fg-secondary">{formatarReais(a.naNota)}</td>
                  {!noDas && <td className="tabular-nums text-fg-secondary">{formatarReais(a.cbs)}</td>}
                  {!noDas && <td className="tabular-nums text-fg-secondary">{formatarReais(a.ibs)}</td>}
                  {temIpi && <td className="tabular-nums text-fg-secondary">{formatarReais(a.ipi)}</td>}
                  <td className="font-semibold tabular-nums">{formatarReais(a.total)}</td>
                  <td className="whitespace-nowrap tabular-nums text-fg-secondary">{variacaoComSinal(a.variacao)}</td>
                  {!noDas && <td className="tabular-nums text-fg-secondary">{formatarReais(a.custoParaQuemCredita)}</td>}
                  {!noDas && (
                    <td>
                      <Selo
                        tom={oficial ? "sucesso" : "atencao"}
                        dica={`CBS ${percentual(a.aliquotas.cbs, "duasCasas")} e IBS ${percentual(a.aliquotas.ibs, "duasCasas")}, antes da redução`}
                      >
                        {oficial ? "Oficial" : "Estimativa"}
                      </Selo>
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </TabelaPadrao>

      <ParesRotuloValor
        disposicao="grade"
        pares={[
          { rotulo: "Diferença em 2033", valor: reaisComSinal(d.total) },
          { rotulo: "Por causa da reforma", valor: reaisComSinal(d.reforma) },
          { rotulo: "Pelo aumento dos custos", valor: reaisComSinal(d.custo) },
          { rotulo: "Pela margem escolhida", valor: mudouAMargem ? reaisComSinal(d.margem) : null },
          { rotulo: "Crédito das compras em 2027", valor: noDas ? null : formatarReais(primeiro.credito) },
          { rotulo: "Imposto Seletivo em 2027, dentro do valor", valor: item.seletivo > 0 ? formatarReais(primeiro.seletivo) : null },
        ]}
      />

      <NotaDeFonte>
        {noDas
          ? "Com a CBS e o IBS dentro do DAS, a conta considera que a guia e o preço das compras seguem como hoje: o preço só acompanha o aumento dos custos. "
          : "A conta considera que a CBS e o IBS das compras voltam inteiros como crédito (LC 214/2025, art. 47), que o fornecedor tira do preço o PIS e a Cofins que deixa de pagar e que a CBS e o IBS não entram na base do ICMS e do ISS, ponto que a lei não resolveu. "}
        IRPJ e CSLL ficam de fora. Cliente que é consumidor final ou está no Simples paga o total; a empresa que usa o crédito gasta menos.
      </NotaDeFonte>
    </SecaoDaTela>
  );
}
