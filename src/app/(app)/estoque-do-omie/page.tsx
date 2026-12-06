import { after } from "next/server";
import { headers } from "next/headers";
import { AlertTriangle, Loader2, Package } from "lucide-react";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { isFullWrite } from "@/lib/auth/papeis";
import { empresasDoSeletor } from "@/lib/financeiro/consultas";
import { moeda } from "@/lib/financeiro/formato";
import { escolherEmpresaDaTela } from "@/lib/empresas/ultimaEmpresa";
import { formatInstantTime } from "@/lib/format";
import { ehPrefetch } from "@/lib/manutencao/regras";
import { empresasComContaOmie } from "@/lib/integracoes/omie/contas";
import { abaixoDoMinimo, filtrarEstoque, juntarPorProduto, MODULO_ESTOQUE_OMIE, paginar, type ProdutoNaPosicao } from "@/lib/integracoes/omie/estoque";
import { espelhoDaEmpresa, pedirLeituraDoEstoque, type EspelhoDaEmpresa, type SituacaoDaLeitura } from "@/lib/integracoes/omie/estoqueServidor";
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
import { AcompanharLeituraDoEstoque } from "@/components/omie/AcompanharLeituraDoEstoque";

export const dynamic = "force-dynamic";

const POR_PAGINA = 50;
const ENDERECO = "/estoque-do-omie";

const QUANTIDADE = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 3 });
const qtd = (n: number | null) => (n === null ? "—" : QUANTIDADE.format(n));
const custo = (n: number | null) => (n === null ? "—" : moeda(Math.round(n * 100)));
const dataBr = (key: string) => `${key.slice(8, 10)}/${key.slice(5, 7)}/${key.slice(0, 4)}`;
const hora = (d: Date) => formatInstantTime(d, { hour: "2-digit", minute: "2-digit" });

function SeloDoMinimo({ i }: { i: ProdutoNaPosicao }) {
  return abaixoDoMinimo(i) ? <Selo tom="atencao">Abaixo do mínimo</Selo> : null;
}

/** O recorte da lista que a URL pede: a busca, a página e a empresa da URL, para os links. */
type Recorte = { busca: string; pedida: number; empresaDaUrl: string | undefined };

/**
 * Estoque (03/12/2026, FUN-1001; era "Estoque do Omie" até 04/12/2026, quando
 * virou item solto do BPO, MEL-1065): a posição de estoque de uma empresa
 * que opera no Omie, só para consulta. O BPO não vira ERP (decisão do Kauan,
 * 03/12/2026): o Omie é a fonte, e o Connect não grava nada lá.
 *
 * Desde 06/12/2026 (MEL-1145, alternativa A do ponto 14) a tela lê o espelho
 * no banco — a última leitura do Omie, por produto e local —, e não o Omie na
 * hora: abre sempre rápido, inclusive depois de deploy. A leitura roda de
 * madrugada e pelo "Ler de novo", em segundo plano; enquanto anda, a tela
 * mostra a posição anterior com o aviso e se atualiza sozinha. A primeira
 * abertura da empresa pede a primeira leitura (e a põe na fila da madrugada).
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
  let espelho = await espelhoDaEmpresa(tenantId, companyId);
  let semConta: string | null = null;

  // Nunca lida: a primeira abertura pede a leitura, em segundo plano. Não no
  // prefetch do link, para passar o mouse no menu não chamar o Omie.
  if (!espelho.leitura && !ehPrefetch(await headers())) {
    const pedido = await pedirLeituraDoEstoque(tenantId, companyId, "tela");
    if (pedido.ok) {
      after(() => pedido.leitura);
      espelho = await espelhoDaEmpresa(tenantId, companyId);
    } else if (pedido.semConta) {
      semConta = pedido.erro;
    }
  }

  const lendo = espelho.leitura?.lendo ?? false;

  return (
    <EmpresaDaTela empresa={{ nome: empresa.nome, cnpj: empresa.cnpj }}>
      <PageContainer>
        <PageHeader title="Estoque" action={<LerEstoqueDeNovo companyId={companyId} lendo={lendo} />} />
        <FiltroDaEmpresa foco={foco} />
        <AcompanharLeituraDoEstoque lendo={lendo} />
        {semConta ? (
          <EmptyState
            icon={<Package />}
            title="Esta empresa não tem conta do Omie ligada"
            description={`${semConta} A conta de cada empresa (App Key e App Secret) é cadastrada em Integrações, por quem administra o escritório.`}
            action={isFullWrite(ctx.role) ? <Button href="/admin/integracoes?integracao=omie" variant="secondary">Abrir Integrações</Button> : undefined}
          />
        ) : (
          <EstoqueDaEmpresa espelho={espelho} recorte={recorte} />
        )}
      </PageContainer>
    </EmpresaDaTela>
  );
}

/** A situação da leitura acima da tabela: lendo, ou a última falhou. */
function AvisoDaLeitura({ leitura }: { leitura: SituacaoDaLeitura }) {
  const anterior = leitura.lidaEm && leitura.dataDaPosicao ? ` A posição abaixo é a de ${dataBr(leitura.dataDaPosicao)}, lida às ${hora(leitura.lidaEm)}.` : "";
  if (leitura.lendo) {
    if (!leitura.lidaEm) return null; // a primeira leitura tem o esqueleto com a frase
    return (
      <div role="status" aria-live="polite" className="mb-4">
        <Aviso tom="neutro" icone={<Loader2 className="animate-spin" aria-hidden />}>
          Lendo o estoque no Omie{leitura.comecouEm ? ` desde as ${hora(leitura.comecouEm)}` : ""}.{anterior} A tela se atualiza quando terminar.
        </Aviso>
      </div>
    );
  }
  if (leitura.erro) {
    return (
      <Aviso tom="atencao" icone={<AlertTriangle aria-hidden />} className="mb-4">
        {leitura.erro}
        {anterior}
      </Aviso>
    );
  }
  return null;
}

/** O espelho da empresa: o aviso da leitura e a tabela da posição somada por produto. */
function EstoqueDaEmpresa({ espelho, recorte }: { espelho: EspelhoDaEmpresa; recorte: Recorte }) {
  const { leitura } = espelho;
  if (!leitura) return <EsqueletoDoEstoque semFrase />;
  if (!leitura.lidaEm) {
    // Ainda não houve leitura que deu certo: a primeira está andando, ou falhou.
    return leitura.lendo ? <EsqueletoDoEstoque /> : <Aviso tom="atencao">{leitura.erro ?? "O estoque desta empresa ainda não foi lido no Omie."} Use “Ler de novo” para tentar outra vez.</Aviso>;
  }
  return (
    <>
      <AvisoDaLeitura leitura={leitura} />
      <PosicaoNaTela espelho={espelho} leitura={leitura} recorte={recorte} />
    </>
  );
}

/** A tabela da posição, somada por produto em todos os locais. */
function PosicaoNaTela({ espelho, leitura, recorte }: { espelho: EspelhoDaEmpresa; leitura: SituacaoDaLeitura; recorte: Recorte }) {
  const { busca, pedida, empresaDaUrl } = recorte;
  const produtos = juntarPorProduto(espelho.linhas);
  const achados = filtrarEstoque(produtos, busca);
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
      {leitura.cortada && (
        <Aviso tom="atencao" className="mb-4">
          A empresa tem mais produtos do que uma leitura guarda: a lista mostra os primeiros {QUANTIDADE.format(produtos.length)}.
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
            title={produtos.length === 0 ? "Nenhum produto com estoque no Omie" : "Nada encontrado"}
            description={
              produtos.length === 0
                ? "O Omie respondeu que não existem registros de estoque nesta empresa na data da leitura."
                : "Nenhum produto com esse código ou descrição. Confira a grafia ou limpe a busca."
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
        Posição de {leitura.dataDaPosicao ? dataBr(leitura.dataDaPosicao) : "—"}, lida no Omie às {leitura.lidaEm ? hora(leitura.lidaEm) : "—"}, somada em todos
        os locais. O Connect guarda a última leitura e relê toda madrugada; não grava nada no Omie. CMC é o custo médio contábil do Omie.
      </NotaDeFonte>
    </>
  );
}
