import Link from "next/link";
import { after } from "next/server";
import { headers } from "next/headers";
import { ShoppingCart } from "lucide-react";
import { abrirTelaDoModulo, podeNoModulo } from "@/lib/auth/modulo";
import { saoPauloParts } from "@/lib/agenda";
import { empresasDoSeletor } from "@/lib/financeiro/consultas";
import { escolherEmpresaDaTela } from "@/lib/empresas/ultimaEmpresa";
import { empresasComContaOmie } from "@/lib/integracoes/omie/contas";
import { ehPrefetch } from "@/lib/manutencao/regras";
import { formatarReaisDeCentavos } from "@/lib/format";
import { MODULO_DA_TABELA_DINAMICA } from "@/lib/relatorios/tabelaDinamica";
import { RELATORIOS_DO_BPO } from "@/lib/relatorios/prontosDoBpo";
import { MODULO_NOTAS_A_RECEBER, inicioDaJanela } from "@/lib/integracoes/omie/recebimentos";
import { comprasDoRelatorio, pedirLeituraDasNotas } from "@/lib/integracoes/omie/recebimentosServidor";
import {
  SEM_CATEGORIA,
  categoriasDasCompras,
  diasDoPeriodo,
  filtrarCompras,
  itensDeCompra,
  lerFiltrosDasCompras,
  ordenarCompras,
  paramsDasCompras,
  resumirCompras,
} from "@/lib/relatorios/comprasPorCategoria";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { Card } from "@/components/ui/Card";
import { Aviso } from "@/components/ui/Aviso";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { PageContainer } from "@/components/shared/PageContainer";
import { NotaDeFonte } from "@/components/shared/NotaDeFonte";
import { BotaoDeExportar } from "@/components/shared/BotaoDeExportar";
import { FiltrosDaTela, type CampoDeFiltro } from "@/components/shared/FiltrosDaTela";
import { PilulaDePeriodo } from "@/components/shared/PilulasDeData";
import { FiltroDaEmpresa, EscolhaAEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { EsqueletoDoEstoque } from "@/components/omie/EsqueletoDoEstoque";
import { AcompanharLeituraDoEstoque } from "@/components/omie/AcompanharLeituraDoEstoque";
import { AtualizarNotasDoOmie } from "@/components/omie/AtualizarNotasDoOmie";
import { hora, leituraDasNotasNaTela } from "@/components/omie/compras/formato";
import { ListaDasCompras, QuadroDasCompras } from "@/components/relatorios/ProntosDoBpo";

export const dynamic = "force-dynamic";

const CARTAO = RELATORIOS_DO_BPO.find((r) => r.id === "compras-por-categoria")!;
const POR_PAGINA = 100;

/**
 * Compras por categoria (08/12/2026, MEL-1150, ponto 2, FUN-1230; módulo 5 do
 * plano do BPO): o modelo "compras por categoria" que o BPO monta no Omie, como
 * relatório pronto dos Relatórios. Os itens das notas de entrada recebidas
 * (concluídas) no Omie, um por linha, com o quadro categoria × mês da emissão.
 * Lê o espelho dos recebimentos de NF-e (`recebimentosServidor.ts`) — o mesmo
 * das Notas a receber —, e na primeira abertura da empresa pede a leitura.
 * Abre no ano corrente.
 */
export default async function ComprasPorCategoriaPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo(MODULO_DA_TABELA_DINAMICA);
  const tenantId = ctx.tenantId!;
  const sp = await searchParams;
  const hojeKey = saoPauloParts(new Date()).dateKey;
  const filtros = lerFiltrosDasCompras(sp, hojeKey);

  const listaDaTela = empresasComContaOmie(tenantId).then((ids) => (ids.length > 0 ? empresasDoSeletor(tenantId, ids) : []));
  const { escolha, empresa, foco } = await escolherEmpresaDaTela(ctx, sp.empresa, listaDaTela, { comFoco: true });
  const voltar = { rotulo: "Relatórios", href: `/tabela-dinamica?aba=prontos${empresa ? `&empresa=${empresa.id}` : ""}` };
  const cabecalho = (acao?: React.ReactNode) => <PageHeader title={CARTAO.rotulo} voltar={voltar} action={acao} />;

  if (!empresa) {
    const nenhuma = (await listaDaTela).length === 0;
    return (
      <PageContainer>
        {cabecalho()}
        <FiltroDaEmpresa foco={foco} />
        {nenhuma ? (
          <Card>
            <EmptyState icon={<ShoppingCart />} title="Nenhuma empresa com conta do Omie ligada" description="As notas de entrada são lidas no Omie de cada empresa." />
          </Card>
        ) : (
          <EscolhaAEmpresa escolha={escolha} porQue="As compras são de uma empresa por vez." />
        )}
      </PageContainer>
    );
  }

  const { deKey, ateKey } = diasDoPeriodo(filtros);
  let dados = await comprasDoRelatorio(tenantId, empresa.id, deKey, ateKey);
  let semConta: string | null = null;
  // Nunca lida: a primeira abertura pede a leitura, em segundo plano (como nas Notas a receber).
  if (!dados.leitura && !ehPrefetch(await headers())) {
    const pedido = await pedirLeituraDasNotas(tenantId, empresa.id, "tela");
    if (pedido.ok) {
      after(() => pedido.leitura);
      dados = await comprasDoRelatorio(tenantId, empresa.id, deKey, ateKey);
    } else if (pedido.semConta) {
      semConta = pedido.erro;
    }
  }

  const leitura = dados.leitura;
  const lendo = leitura?.lendo ?? false;
  const naTela = leitura ? leituraDasNotasNaTela(leitura) : null;
  const agora = new Date().getTime();

  const doPeriodo = filtrarCompras(itensDeCompra(dados.concluidas, dados.categorias), { ...filtros, categoria: null });
  const itens = ordenarCompras(filtrarCompras(doPeriodo, filtros));
  const resumo = resumirCompras(itens);
  const exportar = `/tabela-dinamica/compras-por-categoria/exportar?${paramsDasCompras(filtros, empresa.id)}`;
  const base = paramsDasCompras(filtros, empresa.id);
  const hrefCom = (mudar: Record<string, string | null>) => {
    const q = new URLSearchParams(base);
    for (const [k, v] of Object.entries(mudar)) {
      if (v === null) q.delete(k);
      else q.set(k, v);
    }
    return `/tabela-dinamica/compras-por-categoria?${q}`;
  };
  const pagina = Math.max(1, Number.parseInt(sp.pagina ?? "1", 10) || 1);
  const veNotas = await podeNoModulo(ctx, MODULO_NOTAS_A_RECEBER, "ver");
  const janela = inicioDaJanela(hojeKey);

  const categorias = categoriasDasCompras(doPeriodo);
  const campos: CampoDeFiltro[] = [
    {
      chave: "categoria",
      rotulo: "Categoria",
      vazioLabel: "Todas",
      opcoes: categorias.map((c) => ({ value: c.codigo ?? SEM_CATEGORIA, label: c.categoria, n: c.n })),
      rotuloDoValor: filtros.categoria ? (categorias.find((c) => (c.codigo ?? SEM_CATEGORIA) === filtros.categoria)?.categoria ?? filtros.categoria) : undefined,
    },
  ];
  const barra = (
    <>
      <FiltrosDaTela campos={campos} naBarra />
      {/* A emissão por dia (a pílula de Período com os atalhos de mês e ano,
          09/12/2026, MEL-1291): o padrão é este ano. */}
      <PilulaDePeriodo rotulo="Emissão" de={filtros.de} ate={filtros.ate} ligada comMeses tambemTira={["pagina"]} />
    </>
  );

  const acoes = semConta ? undefined : (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <AtualizarNotasDoOmie companyId={empresa.id} leitura={naTela} agoraDoServidor={agora} />
      {leitura?.lidaEm && (
        <BotaoDeExportar
          href={exportar}
          dica="Vão os itens do recorte, o quadro por categoria e mês e os filtros usados."
          descricoes={{ xlsx: "Os itens, o quadro por categoria e mês e uma aba por categoria, em Tabelas do Excel." }}
          pdf={{ href: `${exportar}&formato=pdf`, titulo: "PDF", descricao: "O relatório para enviar ou imprimir, com o total geral." }}
        />
      )}
    </div>
  );

  return (
    <PageContainer>
      {cabecalho(acoes)}
      <FiltroDaEmpresa foco={foco} />
      <AcompanharLeituraDoEstoque lendo={lendo} />

      {semConta ? (
        <Card>
          <EmptyState icon={<ShoppingCart />} title="Esta empresa não tem conta do Omie ligada" description={semConta} />
        </Card>
      ) : !leitura ? (
        <EsqueletoDoEstoque semFrase />
      ) : !leitura.lidaEm ? (
        leitura.lendo ? (
          <EsqueletoDoEstoque frase="Primeira leitura das notas de entrada desta empresa no Omie, com os itens. Pode levar alguns minutos; a tela se atualiza sozinha." />
        ) : (
          <Aviso tom="atencao">{leitura.erro ?? "As notas de entrada desta empresa ainda não foram lidas no Omie."} Use “Tentar de novo” para pedir outra vez.</Aviso>
        )
      ) : (
        <>
          <FaixaDeTotais
            itens={[
              { rotulo: "Total das compras", valor: formatarReaisDeCentavos(resumo.total.centavos), detalhe: `${resumo.total.notas} ${resumo.total.notas === 1 ? "nota recebida" : "notas recebidas"}` },
              { rotulo: "Itens", valor: String(resumo.total.itens), detalhe: `${resumo.porCategoria.length} ${resumo.porCategoria.length === 1 ? "categoria" : "categorias"}` },
              { rotulo: "Fornecedores", valor: String(resumo.total.fornecedores) },
            ]}
          />
          {!leitura.lendo && leitura.erro && (
            <Aviso tom="atencao" className="mb-3">
              {leitura.erro}
            </Aviso>
          )}
          {filtros.de < janela && (
            <Aviso tom="info" className="mb-3">
              A leitura do Omie guarda as notas emitidas desde {janela.slice(8, 10)}/{janela.slice(5, 7)}/{janela.slice(0, 4)}: antes disso o relatório fica vazio.
            </Aviso>
          )}
          {dados.aConferir > 0 && (
            <Aviso tom="info" className="mb-3">
              {dados.aConferir === 1 ? "1 nota emitida no período ainda está" : `${dados.aConferir} notas emitidas no período ainda estão`} a conferir no Omie e{" "}
              {dados.aConferir === 1 ? "fica" : "ficam"} de fora até o recebimento ser concluído.
              {veNotas && (
                <>
                  {" "}
                  <Link href={`/notas-a-receber?empresa=${encodeURIComponent(empresa.id)}`} className="font-medium underline">
                    Abrir as Notas a receber
                  </Link>
                </>
              )}
            </Aviso>
          )}
          {resumo.porCategoria.length > 0 && <QuadroDasCompras resumo={resumo} hrefDaCategoria={(c) => hrefCom({ categoria: c ?? SEM_CATEGORIA, pagina: null })} />}
          <ListaDasCompras
            itens={itens}
            pagina={pagina}
            porPagina={POR_PAGINA}
            total={resumo.total.centavos}
            filtros={barra}
            hrefDaPagina={(n) => hrefCom({ pagina: n > 1 ? String(n) : null })}
            vazio={
              doPeriodo.length === 0
                ? { titulo: "Nenhuma compra no período", descricao: "Nenhuma nota de entrada emitida no período foi recebida (concluída) no Omie." }
                : { titulo: "Nada neste recorte", descricao: "Mude a categoria ou o período." }
            }
          />
          <NotaDeFonte>
            Os itens das notas de entrada recebidas (concluídas) no Omie, pela data de emissão, lidos às {hora(leitura.lidaEm)}. O item que o recebimento ignora fica
            de fora. A categoria é a do item; sem ela, a da compra. O valor é o total do item na nota, que pode diferir da conta a pagar (parcelas, impostos, frete).
          </NotaDeFonte>
        </>
      )}
    </PageContainer>
  );
}
