import Link from "next/link";
import { AlertTriangle, Boxes, Coins, MinusCircle } from "lucide-react";
import type { FiltroDeSituacao, ResumoDoEstoque as Resumo } from "@/lib/integracoes/omie/estoque";
import { FaixaDeTotais, type ItemDeTotal } from "@/components/ui/FaixaDeTotais";
import { COR_DO_TOM, type TomDoSelo } from "@/components/ui/Selo";
import { hrefDoEstoque, qtd, reais, type ParametrosDoEstoque } from "./formato";

/** "Ver os 12 ›", "Ver o 1 ›". */
const verOs = (n: number) => (n === 1 ? "Ver o 1 ›" : `Ver os ${qtd(n)} ›`);

type Alerta = { situacao: Exclude<FiltroDeSituacao, "" | "ok">; n: number; frase: string; tom: TomDoSelo };

/** Os alertas da faixa "Pedem atenção", na ordem do desenho escolhido; só os que têm produto. */
export function alertasDoResumo(r: Resumo): Alerta[] {
  const todos: Alerta[] = [
    { situacao: "abaixo-do-minimo", n: r.abaixoDoMinimo, frase: `${qtd(r.abaixoDoMinimo)} abaixo do mínimo`, tom: "atencao" },
    { situacao: "negativo", n: r.negativos, frase: r.negativos === 1 ? "1 negativo" : `${qtd(r.negativos)} negativos`, tom: "perigo" },
    { situacao: "pedido-maior", n: r.pedidoMaior, frase: `${qtd(r.pedidoMaior)} com pedido maior que o saldo`, tom: "atencao" },
  ];
  return todos.filter((a) => a.n > 0);
}

/**
 * O resumo acima das abas do Estoque do cliente (08/12/2026, BUG-1200, escolha
 * E1 = A do Kauan: "Resumo acima das abas, com alertas que filtram"). Até aqui
 * só a Posição tinha três números, que sumiam ao trocar de aba, e nada dizia o
 * que pedia atenção antes de abrir a tabela.
 *
 * - Os quatro cartões são da empresa inteira (todos os locais) e valem para
 *   as três abas: o valor em estoque, quantos têm saldo (de quantos, e os
 *   zerados), abaixo do mínimo e saldo negativo. Os dois de alerta levam ao
 *   filtro da Posição ("Ver os 12 ›") e ficam marcados quando é ele que a
 *   Posição mostra.
 * - A faixa "Pedem atenção" junta os alertas como atalhos para o mesmo filtro,
 *   com o pedido de venda maior que o saldo, que não tem cartão.
 */
export function ResumoDoEstoque({
  resumo,
  params,
  situacaoNaTela,
}: {
  resumo: Resumo;
  params: ParametrosDoEstoque;
  /** A situação que a Posição mostra agora; `null` fora da aba Posição. */
  situacaoNaTela: FiltroDeSituacao | null;
}) {
  // O atalho vai para a Posição só com a empresa: os números são de todos os locais.
  const hrefDaSituacao = (situacao: FiltroDeSituacao) => hrefDoEstoque({ empresa: params.empresa }, { situacao });
  // O cartão ligado volta a todos no clique, como os recortes da faixa do Orquestrador (DESIGN-SYSTEM-ABAS-E-FILTROS).
  const cartaoDeAlerta = (rotulo: string, n: number, situacao: FiltroDeSituacao, tom: string, icone: React.ReactNode): ItemDeTotal => {
    const ligado = situacaoNaTela === situacao;
    return {
      rotulo,
      valor: qtd(n),
      tom: n > 0 ? tom : undefined,
      icone,
      detalhe: ligado ? "mostrando só estes · clique para ver todos" : n > 0 ? verOs(n) : undefined,
      href: ligado ? hrefDaSituacao("") : n > 0 ? hrefDaSituacao(situacao) : undefined,
      ativo: ligado,
    };
  };
  const alertas = alertasDoResumo(resumo);

  return (
    <section aria-label="Resumo do estoque" className="mb-4">
      <FaixaDeTotais
        className="mb-3"
        itens={[
          { rotulo: "Valor em estoque", valor: reais(resumo.valor), detalhe: "saldo × custo médio", icone: <Coins aria-hidden /> },
          {
            rotulo: "Com saldo",
            valor: `${qtd(resumo.comSaldo)} de ${qtd(resumo.produtos)}`,
            detalhe: resumo.zerados === 1 ? "1 zerado" : `${qtd(resumo.zerados)} zerados`,
            icone: <Boxes aria-hidden />,
          },
          cartaoDeAlerta("Abaixo do mínimo", resumo.abaixoDoMinimo, "abaixo-do-minimo", "text-warning-fg", <AlertTriangle aria-hidden />),
          cartaoDeAlerta("Saldo negativo", resumo.negativos, "negativo", "text-danger", <MinusCircle aria-hidden />),
        ]}
      />
      {alertas.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="c41-rotulo">Pedem atenção</span>
          <ul className="flex flex-wrap items-center gap-2">
            {alertas.map((a) => (
              <li key={a.situacao}>
                <Link
                  href={hrefDaSituacao(a.situacao)}
                  scroll={false}
                  aria-current={situacaoNaTela === a.situacao ? "true" : undefined}
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-helper font-medium hover:underline ${COR_DO_TOM[a.tom]}`}
                >
                  {a.frase} ›
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
