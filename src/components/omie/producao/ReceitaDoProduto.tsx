import { consumoPorUnidade, type EstruturaDoProduto } from "@/lib/integracoes/omie/producao";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { porCento, qtd } from "./formato";

/** O título de cada bloco da gaveta, em caixa alta como o rótulo do painel do FilterButton. */
function Rotulo({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-2 text-micro font-semibold uppercase tracking-wide text-fg-muted">{children}</h3>;
}

/**
 * A receita de um produto na gaveta da aba Estruturas (08/12/2026, FUN-1227),
 * como a aba Estrutura do cadastro de produto no Omie: cada matéria-prima com
 * quanto vai em uma unidade, a perda e o saldo no estoque lido. Uma linha por
 * matéria-prima, em lista — a gaveta é estreita para uma tabela.
 */
export function ReceitaDoProduto({
  estrutura,
  saldos,
  ordensEmAberto,
}: {
  estrutura: EstruturaDoProduto;
  saldos: ReadonlyMap<string, number | null>;
  ordensEmAberto: number;
}) {
  return (
    <div className="space-y-6">
      <p className="text-helper text-fg-muted">
        {estrutura.codigo}
        {estrutura.unidade ? <> · {estrutura.unidade}</> : null}
        {estrutura.familia ? <> · {estrutura.familia}</> : null}
        {" · "}
        {ordensEmAberto > 0 ? `${qtd(ordensEmAberto)} ${ordensEmAberto === 1 ? "ordem em aberto" : "ordens em aberto"}` : "sem ordem em aberto"}
      </p>

      <section>
        <Rotulo>Para uma unidade{estrutura.unidade ? ` (${estrutura.unidade})` : ""}</Rotulo>
        {estrutura.itens.length === 0 ? (
          <VazioDeSecao>O Omie não mandou as matérias-primas deste produto.</VazioDeSecao>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {estrutura.itens.map((i) => {
              const saldo = saldos.has(i.componenteId) ? (saldos.get(i.componenteId) ?? null) : null;
              const consumo = consumoPorUnidade(i);
              return (
                <li key={i.id} className="flex items-start justify-between gap-4 py-2.5">
                  <div className="min-w-0">
                    <p className="text-ui text-fg truncate" title={i.descricao}>
                      {i.descricao}
                    </p>
                    <p className="text-helper text-fg-muted">
                      {i.codigo || "—"} · saldo {saldos.has(i.componenteId) ? qtd(saldo) : "fora do estoque lido"}
                    </p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-ui font-semibold tabular-nums">
                      {qtd(i.quantidade)}
                      {i.unidade ? ` ${i.unidade}` : ""}
                    </p>
                    <p className="text-helper text-fg-muted tabular-nums">
                      perda {porCento(i.perda)}
                      {i.perda ? ` · consome ${qtd(consumo)}` : ""}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
