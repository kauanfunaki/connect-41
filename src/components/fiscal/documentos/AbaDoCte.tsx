import { Truck, FileText, ChevronRight } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/EmptyState";
import { Button } from "@/components/ui/Button";
import { Aviso } from "@/components/ui/Aviso";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { PilulaDePeriodo } from "@/components/shared/PilulasDeData";
import { CartoesNoCelular, TabelaNoDesktop, Cartao, TopoDoCartao, InfoDoCartao, PeDoCartao, COLUNA_PELO_CONTEUDO } from "@/components/shared/ListaResponsiva";
import { listarCtePorRota, ErroDoSped } from "@/lib/sped/client";
import { credenciaisDoSped } from "@/lib/sped/credenciais";
import { raizesDoAlcance, janelaDoMesCorrente, ehDataValida } from "@/lib/sped/raizes";
import { alcanceDaEquipe } from "@/app/(app)/documentos-fiscais/alcance";
import { CAMINHO_DOS_DOCUMENTOS } from "@/lib/fiscal/abasDosDocumentos";
import { formatCnpj } from "@/lib/format";

const POR_PAGINA = 100;

/** O sentido que a API devolve cru ("saida", sem acento) em rótulo de tela (07/10/2026). */
const SENTIDO_LABEL: Record<"entrada" | "saida" | "indefinido", string> = {
  entrada: "Entrada",
  saida: "Saída",
  indefinido: "Indefinido",
};

/**
 * A aba "Consultar CT-e" de Documentos (07/12/2026, Notion 07/12, ponto 20):
 * era a tela /documentos-fiscais/cte, aberta pelo "Mais ações". A consulta é a
 * mesma — ao vivo no SPED, sem ingestão —, e o endereço antigo leva para cá.
 *
 * ─── Por que esta aba não usa o acervo ───────────────────────────────────────
 *
 * Decidido em 09/09, com dois números na mesa. Um mês de CT-e tem 2,3 a 4,8
 * milhões de documentos, contra 140 mil do acervo inteiro — ingerir seria
 * multiplicar a tabela por 16 a 34 **por mês**, e degradar as consultas de NF-e
 * e NFS-e que hoje vão bem. É o mesmo argumento que o lado do SPED usou para
 * recusar crescer o índice deles 195×.
 *
 * E o que se ganharia é pouco: a listagem devolve `valor: null`, então
 * `podeLancar` recusa com `sem_valor` e **nenhum CT-e viraria lançamento**.
 * Sobra consulta — que é justamente o que dá para fazer sem gravar nada.
 *
 * ─── A janela é de rota, não de competência ──────────────────────────────────
 *
 * `data_rota` é a única dimensão indexada do lado de lá, e ela não coincide com
 * a competência: numa janela de 29/12 a 03/01, 59% dos documentos são de
 * dezembro e 41% de janeiro. A coluna Competência abaixo vem exata, da chave —
 * ela só não é o que filtra.
 */
export async function AbaDoCte({ tenantId, params }: { tenantId: string; params: Record<string, string | undefined> }) {
  const permitidas = await raizesDoAlcance(alcanceDaEquipe(tenantId));
  const raizes = [...permitidas].sort();

  // Raiz da URL só vale se estiver no alcance — o parâmetro é do usuário, e sem
  // esta conferência ele leria o frete de qualquer contribuinte.
  const raiz = params.raiz && permitidas.has(params.raiz) ? params.raiz : (raizes[0] ?? null);

  const padrao = janelaDoMesCorrente();
  const de = params.de && ehDataValida(params.de) ? params.de : padrao.de;
  const ate = params.ate && ehDataValida(params.ate) ? params.ate : padrao.ate;

  const creds = await credenciaisDoSped(tenantId);

  let documentos: Awaited<ReturnType<typeof listarCtePorRota>>["documentos"] = [];
  let proximoCursor: string | null = null;
  let erro: string | null = null;

  if (raiz && creds) {
    try {
      const pagina = await listarCtePorRota(creds, raiz, { de, ate }, { cursor: params.cursor, limite: POR_PAGINA });
      documentos = pagina.documentos;
      proximoCursor = pagina.proximo_cursor;
    } catch (e) {
      // Cursor de outra janela responde `cursor_invalido` de propósito, em vez
      // de devolver um pedaço do meio dela em silêncio. Traduzir aqui evita que
      // pareça falha de rede.
      erro =
        e instanceof ErroDoSped && e.codigo === "cursor_invalido"
          ? "A janela mudou depois desta página. Recomece a consulta."
          : e instanceof ErroDoSped
            ? `O SPED recusou a consulta (${e.status}).`
            : "Não foi possível consultar o SPED agora.";
    }
  }

  const url = (p: Record<string, string | undefined>) => {
    const q = new URLSearchParams();
    q.set("aba", "cte");
    if (raiz) q.set("raiz", raiz);
    q.set("de", de);
    q.set("ate", ate);
    for (const [k, v] of Object.entries(p)) {
      if (v === undefined) q.delete(k);
      else q.set(k, v);
    }
    return `${CAMINHO_DOS_DOCUMENTOS}?${q.toString()}`;
  };

  if (!creds) {
    return (
      <Card>
        <EmptyState
          icon={<Truck />}
          title="Integração com o SPED não configurada"
          description="Este workspace não tem a integração do SPED ligada em Integrações — sem ela, não há o que consultar."
        />
      </Card>
    );
  }
  if (!raiz) {
    return (
      <Card>
        <EmptyState
          icon={<Truck />}
          title="Nenhuma raiz de CNPJ no seu alcance"
          description="A consulta é por raiz de CNPJ do cliente, que vem do cadastro de clientes."
        />
      </Card>
    );
  }

  return (
    <>
      {/* No padrão de filtros do Connect (07/12/2026, Notion 07/12 ponto 37,
          MEL-1214): a raiz no painel do Filtros, com a etiqueta sempre à vista
          (uma por vez, sem "todas"), e a janela de rota na pílula de Período
          ao lado — era um formulário com a raiz, "Rota de", "Rota até" e o
          "Consultar". Trocar qualquer um consulta na hora e descarta o
          cursor, que é de uma janela só. */}
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <FiltrosDaTela
          campos={[{ chave: "raiz", rotulo: "Cliente (raiz do CNPJ)", padrao: raizes[0], sempreVisivel: true, opcoes: raizes.map((r) => ({ value: r, label: r })) }]}
        />
        <PilulaDePeriodo rotulo="Rota" de={de} ate={ate} ligada />
      </div>

      {erro ? (
        <Aviso>
          <p className="text-fg">{erro}</p>
        </Aviso>
      ) : (
        <>
          {/* Sem funil por coluna: a página é um pedaço de 100 da janela, por
              cursor, e o SPED só filtra por raiz e rota — funil nas linhas da
              tela mentiria sobre as outras páginas. */}
          <CascoDaTabela contagem={`${contarItens(documentos.length, "CT-e", "CT-e")} nesta página`}>
            {documentos.length === 0 ? (
              <EmptyState icon={<Truck />} title="Nenhum CT-e nesta janela" description="Ajuste o período de rota." />
            ) : (
              <>
                <CartoesNoCelular>
                  {documentos.map((d) => (
                    <Cartao key={d.identificador}>
                      <TopoDoCartao nome={<span className="tabular-nums">CT-e {d.numero}{d.serie ? ` · série ${d.serie}` : ""}</span>} />
                      <InfoDoCartao className="tabular-nums">
                        Competência {d.competencia} · emitente {d.cnpj_emitente ? formatCnpj(d.cnpj_emitente) : "—"}
                      </InfoDoCartao>
                      <PeDoCartao>
                        <Badge variant={d.sentido === "saida" ? "info" : "warning"}>{SENTIDO_LABEL[d.sentido] ?? d.sentido}</Badge>
                        <span className="ml-auto">
                          {d.renderizavel && d.chave ? <AbrirPdf chave={d.chave} raiz={raiz} /> : <span className="text-ui text-fg-muted">sem XML</span>}
                        </span>
                      </PeDoCartao>
                    </Cartao>
                  ))}
                </CartoesNoCelular>
                <TabelaNoDesktop padrao>
                  <table className="w-full">
                    <thead>
                      <tr>
                        <th className={COLUNA_PELO_CONTEUDO}>Número</th>
                        <th className={COLUNA_PELO_CONTEUDO}>Série</th>
                        <th className={COLUNA_PELO_CONTEUDO}>Competência</th>
                        <th>Emitente</th>
                        <th className={COLUNA_PELO_CONTEUDO}>Sentido</th>
                        <th className={COLUNA_PELO_CONTEUDO}>PDF</th>
                      </tr>
                    </thead>
                    <tbody>
                      {documentos.map((d) => (
                        <tr key={d.identificador}>
                          <td className={`${COLUNA_PELO_CONTEUDO} text-fg tabular-nums`}>{d.numero}</td>
                          <td className={`${COLUNA_PELO_CONTEUDO} text-fg-muted`}>{d.serie ?? "—"}</td>
                          <td className={`${COLUNA_PELO_CONTEUDO} text-fg tabular-nums`}>{d.competencia}</td>
                          <td className="text-fg-muted tabular-nums">{d.cnpj_emitente ? formatCnpj(d.cnpj_emitente) : "—"}</td>
                          <td className={COLUNA_PELO_CONTEUDO}>
                            {/* `saida` é o caso normal do acervo — o frete que a
                                transportadora emitiu. `entrada` e `indefinido`
                                chamam atenção porque são a exceção. */}
                            <Badge variant={d.sentido === "saida" ? "info" : "warning"}>{SENTIDO_LABEL[d.sentido] ?? d.sentido}</Badge>
                          </td>
                          <td className={COLUNA_PELO_CONTEUDO}>
                            {d.renderizavel && d.chave ? <AbrirPdf chave={d.chave} raiz={raiz} /> : <span className="text-fg-muted">sem XML</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </TabelaNoDesktop>
              </>
            )}
          </CascoDaTabela>

          {/* Só "próxima": a paginação é por cursor, sem total nem volta — por
              isso não é o `Pagination`. */}
          {proximoCursor && (
            <div className="flex justify-end mt-4">
              <Button href={url({ cursor: proximoCursor })} variant="secondary" size="sm">
                Próxima página <ChevronRight size={14} />
              </Button>
            </div>
          )}
        </>
      )}
    </>
  );
}

/**
 * Botão, e não link de texto (30/09) — mas num formulário GET, e não no
 * `Button href`: o `href` vira `<Link>`, que pré-carrega a rota ao aparecer na
 * tela, e aqui cada linha pediria o PDF ao SPED.
 */
function AbrirPdf({ chave, raiz }: { chave: string; raiz: string }) {
  return (
    <form action="/api/documentos-fiscais/cte/pdf" method="get" target="_blank" className="inline-flex">
      <input type="hidden" name="chave" value={chave} />
      <input type="hidden" name="raiz" value={raiz} />
      <Button type="submit" variant="secondary" size="xs">
        <FileText size={11} /> Abrir
      </Button>
    </form>
  );
}
