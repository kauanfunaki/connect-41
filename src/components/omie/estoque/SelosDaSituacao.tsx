import { pedidoMaiorQueOSaldo, situacaoDoProduto, type ItemDoEstoque } from "@/lib/integracoes/omie/estoque";
import { Selo } from "@/components/ui/Selo";
import { qtd } from "./formato";

/**
 * A situação do produto em selos (08/12/2026, BUG-1200): a coluna Situação da
 * Posição, os cartões do celular, a gaveta e os atalhos da aba Movimentos.
 * Negativo em vermelho, abaixo do mínimo em âmbar, e o pedido de venda maior
 * que o saldo como um segundo selo âmbar, com quanto está em pedido na dica.
 * Sem nada disso, "Ok" em verde — só onde a coluna pede um valor (`comOk`).
 */
export function SelosDaSituacao({ p, comOk = false }: { p: Pick<ItemDoEstoque, "saldo" | "estoqueMinimo" | "pendente">; comOk?: boolean }) {
  const situacao = situacaoDoProduto(p);
  const pedido = pedidoMaiorQueOSaldo(p);
  if (situacao === "ok" && !pedido) return comOk ? <Selo tom="sucesso">Ok</Selo> : null;
  return (
    <span className="inline-flex flex-wrap items-center justify-center gap-1.5">
      {situacao === "negativo" && <Selo tom="perigo">Negativo</Selo>}
      {situacao === "abaixo-do-minimo" && <Selo tom="atencao">Abaixo do mínimo</Selo>}
      {pedido && (
        <Selo tom="atencao" dica={`Em pedido de venda: ${qtd(p.pendente)}; saldo: ${qtd(p.saldo)}`}>
          Pedido maior que o saldo
        </Selo>
      )}
    </span>
  );
}
