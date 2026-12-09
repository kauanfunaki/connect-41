import { ShoppingCart } from "lucide-react";
import { paginar } from "@/lib/integracoes/omie/estoque";
import { buscarMaterias, recortarMaterias, situacaoDaMateria, type FiltroDaMateria, type MateriaPrima, type SituacaoDaMateria } from "@/lib/integracoes/omie/producao";
import { EmptyState } from "@/components/ui/EmptyState";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { Selo, type TomDoSelo } from "@/components/ui/Selo";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { CartoesNoCelular, TabelaNoDesktop, Cartao, TopoDoCartao, InfoDoCartao, PeDoCartao, TextoDaCelula, COLUNA_PELO_CONTEUDO } from "@/components/shared/ListaResponsiva";
import { Pagination } from "@/components/shared/Pagination";
import { FormularioDeFiltro } from "@/components/shared/NavegacaoSemRecarregar";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { ENDERECO_DA_PRODUCAO, hrefDaProducao, qtd, type ParametrosDaProducao } from "./formato";

const POR_PAGINA = 50;

const SELO: Record<SituacaoDaMateria, { rotulo: string; tom: TomDoSelo; dica?: string }> = {
  falta: { rotulo: "Falta", tom: "atencao" },
  "fora-do-estoque": { rotulo: "Fora do estoque lido", tom: "neutro", dica: "A última leitura do Estoque do cliente não tinha este produto: o saldo é desconhecido, e o que as ordens pedem conta inteiro como falta." },
  coberta: { rotulo: "Coberta", tom: "sucesso" },
};

export function SeloDaMateria({ m }: { m: Pick<MateriaPrima, "saldo" | "falta"> }) {
  const s = SELO[situacaoDaMateria(m)];
  return (
    <Selo tom={s.tom} dica={s.dica}>
      {s.rotulo}
    </Selo>
  );
}

const comUnidade = (n: number | null, unidade: string | null) => (unidade && n !== null ? `${qtd(n)} ${unidade}` : qtd(n));

/**
 * A aba Falta comprar da Produção (08/12/2026, FUN-1227): a matéria-prima que
 * as ordens em aberto vão consumir (a quantidade da ordem vezes a receita,
 * com a perda), contra o saldo da última leitura do Estoque do cliente, em
 * todos os locais. A que falta primeiro; a situação é campo do painel de
 * Filtros. A conta e o que ela supõe estão em `faltaComprar`
 * (lib/integracoes/omie/producao.ts).
 */
export function AbaFaltaComprar({
  materias,
  params,
  busca,
  pedida,
  filtro,
}: {
  materias: MateriaPrima[];
  params: ParametrosDaProducao;
  busca: string;
  pedida: number;
  filtro: FiltroDaMateria;
}) {
  const achadas = recortarMaterias(buscarMaterias(materias, busca), filtro);
  const pagina = paginar(achadas, pedida, POR_PAGINA);
  const n = { falta: 0, coberta: 0, "fora-do-estoque": 0 };
  for (const m of materias) n[situacaoDaMateria(m)]++;

  return (
    <CascoDaTabela
      contagem={contarItens(achadas.length, "matéria-prima", "matérias-primas")}
      busca={
        <FormularioDeFiltro action={ENDERECO_DA_PRODUCAO} className="max-w-full">
          {params.empresa && <input type="hidden" name="empresa" value={params.empresa} />}
          <input type="hidden" name="aba" value="falta" />
          {filtro && <input type="hidden" name="situacao" value={filtro} />}
          <CampoDeBusca compact name="q" defaultValue={busca} placeholder="Código ou descrição…" aria-label="Buscar na matéria-prima" className="w-72 max-w-full" />
        </FormularioDeFiltro>
      }
      filtros={
        <FiltrosDaTela
          naBarra
          campos={[
            {
              chave: "situacao",
              rotulo: "Situação",
              vazioLabel: "Todas",
              opcoes: [
                { value: "falta", label: "Falta", n: n.falta },
                { value: "fora-do-estoque", label: "Fora do estoque lido", n: n["fora-do-estoque"] },
                { value: "coberta", label: "Coberta pelo saldo", n: n.coberta },
              ],
            },
          ]}
        />
      }
    >
      {achadas.length === 0 ? (
        <EmptyState
          icon={<ShoppingCart />}
          title={materias.length === 0 ? "Nenhuma matéria-prima pedida" : "Nada encontrado"}
          description={
            materias.length === 0
              ? "Nenhuma ordem em aberto com estrutura lida: não há o que as ordens vão consumir."
              : "Nenhuma matéria-prima com esse código, descrição ou filtro. Confira a busca ou limpe os filtros."
          }
        />
      ) : (
        <>
          <CartoesNoCelular>
            {pagina.itens.map((m) => (
              <Cartao key={m.componenteId}>
                <TopoDoCartao nome={m.descricao} valor={<span className={`tabular-nums${m.falta > 0 ? " text-warning-fg" : ""}`}>{comUnidade(m.falta, m.unidade)}</span>} />
                <InfoDoCartao>
                  {m.codigo || "—"} · {m.ordens === 1 ? "1 ordem" : `${qtd(m.ordens)} ordens`}
                </InfoDoCartao>
                <InfoDoCartao className="tabular-nums">
                  precisa {comUnidade(m.precisa, m.unidade)} · saldo {m.saldo === null ? "—" : comUnidade(m.saldo, m.unidade)}
                </InfoDoCartao>
                <PeDoCartao>
                  <SeloDaMateria m={m} />
                </PeDoCartao>
              </Cartao>
            ))}
          </CartoesNoCelular>
          <TabelaNoDesktop padrao>
            <table className="w-full min-w-235">
              <thead>
                <tr>
                  <th className={COLUNA_PELO_CONTEUDO}>Código</th>
                  <th>Matéria-prima</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Precisa</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Saldo</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Falta</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Ordens</th>
                </tr>
              </thead>
              <tbody>
                {pagina.itens.map((m) => (
                  <tr key={m.componenteId}>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{m.codigo || "—"}</td>
                    <td>
                      <TextoDaCelula largura="max-w-80">{m.descricao}</TextoDaCelula>
                    </td>
                    <td className={COLUNA_PELO_CONTEUDO}>
                      <SeloDaMateria m={m} />
                    </td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{comUnidade(m.precisa, m.unidade)}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums ${m.saldo !== null && m.saldo < 0 ? "text-danger" : "text-fg-secondary"}`}>{m.saldo === null ? "—" : qtd(m.saldo)}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums font-semibold${m.falta > 0 ? " text-warning-fg" : " text-fg-muted"}`}>{m.falta > 0 ? qtd(m.falta) : "—"}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums text-fg-secondary`}>{qtd(m.ordens)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaNoDesktop>
          <Pagination page={pagina.pagina} totalPages={pagina.totalDePaginas} buildHref={(n) => hrefDaProducao(params, { pagina: String(n) })} total={achadas.length} rotulo="matérias-primas" />
        </>
      )}
    </CascoDaTabela>
  );
}
