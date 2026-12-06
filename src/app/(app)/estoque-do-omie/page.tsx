import { Suspense } from "react";
import { Loader2, Package } from "lucide-react";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { isFullWrite } from "@/lib/auth/papeis";
import { empresasDoSeletor } from "@/lib/financeiro/consultas";
import { moeda } from "@/lib/financeiro/formato";
import { escolherEmpresaDaTela } from "@/lib/empresas/ultimaEmpresa";
import { formatInstantTime } from "@/lib/format";
import { empresasComContaOmie } from "@/lib/integracoes/omie/contas";
import { abaixoDoMinimo, filtrarEstoque, MODULO_ESTOQUE_OMIE, paginar, type ItemDoEstoque } from "@/lib/integracoes/omie/estoque";
import { posicaoDoEstoque, posicaoGuardadaDaEmpresa, type PosicaoDoEstoque } from "@/lib/integracoes/omie/estoqueServidor";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { EmptyState } from "@/components/ui/EmptyState";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { Selo } from "@/components/ui/Selo";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { CartoesNoCelular, TabelaNoDesktop, Cartao, TopoDoCartao, InfoDoCartao, PeDoCartao } from "@/components/shared/ListaResponsiva";
import { Pagination } from "@/components/shared/Pagination";
import { NotaDeFonte } from "@/components/shared/NotaDeFonte";
import { FormularioDeFiltro } from "@/components/shared/NavegacaoSemRecarregar";
import { FiltroDaEmpresa, EscolhaAEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { EmpresaDaTela } from "@/components/empresas/EmpresaDaTela";
import { LerEstoqueDeNovo } from "@/components/omie/LerEstoqueDeNovo";
import { EsqueletoDoEstoque } from "@/components/omie/EsqueletoDoEstoque";

export const dynamic = "force-dynamic";

const POR_PAGINA = 50;
const ENDERECO = "/estoque-do-omie";

const QUANTIDADE = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });
const qtd = (n: number | null) => (n === null ? "—" : QUANTIDADE.format(n));
const custo = (n: number | null) => (n === null ? "—" : moeda(Math.round(n * 100)));
const dataBr = (key: string) => `${key.slice(8, 10)}/${key.slice(5, 7)}/${key.slice(0, 4)}`;
const hora = (d: Date) => formatInstantTime(d, { hour: "2-digit", minute: "2-digit" });

function SeloDoMinimo({ i }: { i: ItemDoEstoque }) {
  return abaixoDoMinimo(i) ? <Selo tom="atencao">Abaixo do mínimo</Selo> : null;
}

/** O recorte da lista que a URL pede: a busca, a página e a empresa da URL, para os links. */
type Recorte = { busca: string; pedida: number; empresaDaUrl: string | undefined };

/**
 * Estoque (03/12/2026, FUN-1001; era "Estoque do Omie" até 04/12/2026, quando
 * virou item solto do BPO, MEL-1065): a posição de estoque de uma empresa
 * que opera no Omie, só para consulta. O BPO não vira ERP (decisão do Kauan,
 * 03/12/2026): o Connect lê a posição na hora, pela fila do Omie, e não grava
 * nada — nem aqui, nem lá. A busca e a paginação andam sobre a posição lida
 * (o Omie não busca por código nem descrição); a leitura fica guardada em
 * memória por 10 minutos (`estoqueServidor.ts`).
 *
 * A tela demorava a abrir (06/12/2026, BUG-1146): a leitura do Omie — até 20
 * páginas, uma depois da outra — corria antes de desenhar qualquer coisa.
 * Agora o cabeçalho e o seletor saem logo, e a tabela entra por `Suspense`
 * quando a leitura termina. Com uma posição guardada da empresa, mesmo
 * vencida, ela aparece no lugar do carregamento, com o aviso de que é de
 * antes. O seletor só oferece empresa com conta do Omie que dá para chamar.
 */
export default async function EstoqueDoOmiePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo(MODULO_ESTOQUE_OMIE);
  const tenantId = ctx.tenantId!;
  const params = await searchParams;
  const recorte: Recorte = {
    busca: (params.q ?? "").trim(),
    pedida: Math.max(1, Math.min(1000, Number.parseInt(params.pagina ?? "1", 10) || 1)),
    empresaDaUrl: params.empresa,
  };

  // A lista do seletor corre junto com as consultas do foco e da última aberta.
  const listaDaTela = empresasComContaOmie(tenantId).then((ids) => (ids.length > 0 ? empresasDoSeletor(tenantId, ids) : []));
  const { escolha, empresa, foco } = await escolherEmpresaDaTela(ctx, params.empresa, listaDaTela, { comFoco: true });

  if (!empresa) {
    const nenhuma = (await listaDaTela).length === 0;
    return (
      <PageContainer>
        <PageHeader title="Estoque" />
        <FiltroDaEmpresa foco={foco} />
        {nenhuma ? (
          <EmptyState
            icon={<Package />}
            title="Nenhuma empresa com conta do Omie ligada"
            description="A posição de estoque é lida no Omie de cada empresa. A conta (App Key e App Secret) é cadastrada em Integrações, por quem administra o escritório."
            action={isFullWrite(ctx.role) ? <Button href="/admin/integracoes?integracao=omie" variant="secondary">Abrir Integrações</Button> : undefined}
          />
        ) : (
          <EscolhaAEmpresa escolha={escolha} porQue="A posição de estoque é lida no Omie de uma empresa por vez." />
        )}
      </PageContainer>
    );
  }

  const companyId = empresa.id;
  const guardada = posicaoGuardadaDaEmpresa(companyId);

  return (
    <EmpresaDaTela empresa={{ nome: empresa.nome, cnpj: empresa.cnpj }}>
      <PageContainer>
        <PageHeader title="Estoque" action={<LerEstoqueDeNovo companyId={companyId} />} />
        <FiltroDaEmpresa foco={foco} />
        {/* A chave é a empresa: a busca e a página trocam sem voltar ao carregamento. */}
        <Suspense
          key={companyId}
          fallback={
            guardada ? (
              <>
                {guardada.vencida && <AvisoDeAntes posicao={guardada.posicao} />}
                <PosicaoNaTela posicao={guardada.posicao} recorte={recorte} />
              </>
            ) : (
              <EsqueletoDoEstoque />
            )
          }
        >
          <EstoqueLido tenantId={tenantId} companyId={companyId} recorte={recorte} podeAbrirIntegracoes={isFullWrite(ctx.role)} />
        </Suspense>
      </PageContainer>
    </EmpresaDaTela>
  );
}

/** A posição guardada passou dos 10 minutos: aparece enquanto a atual é lida, e diz de quando é. */
function AvisoDeAntes({ posicao }: { posicao: PosicaoDoEstoque }) {
  return (
    <div role="status" aria-live="polite" className="mb-4">
      <Aviso tom="neutro" icone={<Loader2 className="animate-spin" aria-hidden />}>
        Posição de {dataBr(posicao.dataDaPosicao)}, lida às {hora(posicao.lidaEm)}: pode estar desatualizada. Lendo a atual no Omie…
      </Aviso>
    </div>
  );
}

/** A leitura do Omie, dentro do `Suspense`: a guardada, a em andamento ou uma nova. */
async function EstoqueLido({ tenantId, companyId, recorte, podeAbrirIntegracoes }: { tenantId: string; companyId: string; recorte: Recorte; podeAbrirIntegracoes: boolean }) {
  const leitura = await posicaoDoEstoque(tenantId, companyId);
  if (leitura.ok) return <PosicaoNaTela posicao={leitura.posicao} recorte={recorte} />;
  if (leitura.semConta) {
    return (
      <EmptyState
        icon={<Package />}
        title="Esta empresa não tem conta do Omie ligada"
        description={`${leitura.erro} A conta de cada empresa (App Key e App Secret) é cadastrada em Integrações, por quem administra o escritório.`}
        action={podeAbrirIntegracoes ? <Button href="/admin/integracoes?integracao=omie" variant="secondary">Abrir Integrações</Button> : undefined}
      />
    );
  }
  // "Ler de novo" fica no cabeçalho, à vista também aqui.
  return <Aviso>{leitura.erro}</Aviso>;
}

/** A tabela da posição — a lida agora ou a guardada, no lugar do carregamento. */
function PosicaoNaTela({ posicao, recorte }: { posicao: PosicaoDoEstoque; recorte: Recorte }) {
  const { busca, pedida, empresaDaUrl } = recorte;
  const achados = filtrarEstoque(posicao.itens, busca);
  const pagina = paginar(achados, pedida, POR_PAGINA);
  const href = (p: number) => {
    const q = new URLSearchParams();
    if (empresaDaUrl) q.set("empresa", empresaDaUrl);
    if (busca) q.set("q", busca);
    if (p > 1) q.set("pagina", String(p));
    const t = q.toString();
    return t ? `${ENDERECO}?${t}` : ENDERECO;
  };

  return (
    <>
      {posicao.cortada && (
        <Aviso tom="atencao" className="mb-4">
          A empresa tem mais produtos do que a consulta lê de uma vez: a lista mostra os primeiros {QUANTIDADE.format(posicao.itens.length)}.
        </Aviso>
      )}

      <CascoDaTabela
        contagem={contarItens(achados.length, "produto", "produtos")}
        busca={
          <FormularioDeFiltro action={ENDERECO} className="max-w-full">
            {empresaDaUrl && <input type="hidden" name="empresa" value={empresaDaUrl} />}
            <CampoDeBusca compact name="q" defaultValue={busca} placeholder="Código ou descrição…" aria-label="Buscar no estoque do Omie" className="w-72 max-w-full" />
          </FormularioDeFiltro>
        }
      >
        {achados.length === 0 ? (
          <EmptyState
            icon={<Package />}
            title={posicao.semRegistros ? "Nenhum produto com estoque no Omie" : busca ? "Nada encontrado" : "Nenhum produto com estoque no Omie"}
            description={
              posicao.semRegistros
                ? "O Omie respondeu que não existem registros de estoque nesta empresa na data de hoje."
                : busca
                  ? "Nenhum produto com esse código ou descrição. Confira a grafia ou limpe a busca."
                  : undefined
            }
          />
        ) : (
          <>
            <CartoesNoCelular>
              {pagina.itens.map((i) => (
                <Cartao key={i.id}>
                  <TopoDoCartao nome={i.descricao || i.codigo} valor={<span className="tabular-nums">{qtd(i.saldo)}</span>} />
                  <InfoDoCartao>
                    {i.codigo}
                    {i.estoqueMinimo ? <> · mínimo {qtd(i.estoqueMinimo)}</> : null}
                  </InfoDoCartao>
                  <InfoDoCartao className="tabular-nums">
                    reservado {qtd(i.reservado)} · físico {qtd(i.fisico)} · CMC {custo(i.cmc)}
                  </InfoDoCartao>
                  {abaixoDoMinimo(i) && (
                    <PeDoCartao>
                      <SeloDoMinimo i={i} />
                    </PeDoCartao>
                  )}
                </Cartao>
              ))}
            </CartoesNoCelular>
            <TabelaNoDesktop padrao>
              <table className="w-full min-w-[860px]">
                <thead>
                  <tr className="text-micro uppercase tracking-wide text-fg-muted border-b border-border">
                    <th className="py-2 pr-3 font-medium text-left">Código</th>
                    <th className="py-2 pr-3 font-medium text-left">Descrição</th>
                    <th className="py-2 pr-3 font-medium text-right">Saldo</th>
                    <th className="py-2 pr-3 font-medium text-right">Reservado</th>
                    <th className="py-2 pr-3 font-medium text-right">Físico</th>
                    <th className="py-2 pr-3 font-medium text-right">Mínimo</th>
                    <th className="py-2 font-medium text-right">CMC</th>
                  </tr>
                </thead>
                <tbody>
                  {pagina.itens.map((i) => (
                    <tr key={i.id} className="border-b border-border-soft align-top text-ui">
                      <td className="py-2.5 pr-3 whitespace-nowrap tabular-nums">{i.codigo || "—"}</td>
                      <td className="py-2.5 pr-3 min-w-0">
                        <span className="break-words">{i.descricao || "—"}</span>
                        {abaixoDoMinimo(i) && (
                          <span className="block mt-1">
                            <SeloDoMinimo i={i} />
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 pr-3 text-right tabular-nums font-semibold">{qtd(i.saldo)}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums text-fg-secondary">{qtd(i.reservado)}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums text-fg-secondary">{qtd(i.fisico)}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums text-fg-secondary">{i.estoqueMinimo ? qtd(i.estoqueMinimo) : "—"}</td>
                      <td className="py-2.5 text-right tabular-nums text-fg-secondary whitespace-nowrap">{custo(i.cmc)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaNoDesktop>
            <Pagination page={pagina.pagina} totalPages={pagina.totalDePaginas} buildHref={href} total={achados.length} rotulo="produtos" />
          </>
        )}
      </CascoDaTabela>

      <NotaDeFonte>
        Posição de {dataBr(posicao.dataDaPosicao)}, lida no Omie às {hora(posicao.lidaEm)}. Só consulta: o Connect não grava o estoque nem altera nada no Omie. CMC
        é o custo médio contábil do Omie.
      </NotaDeFonte>
    </>
  );
}
