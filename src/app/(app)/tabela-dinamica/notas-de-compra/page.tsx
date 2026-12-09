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
import { formatarNumero, formatarReaisDeCentavos } from "@/lib/format";
import { MODULO_DA_TABELA_DINAMICA } from "@/lib/relatorios/tabelaDinamica";
import { RELATORIOS_DO_BPO } from "@/lib/relatorios/prontosDoBpo";
import { MODULO_NOTAS_A_RECEBER, ROTULO_DA_SITUACAO_DO_RECEBIMENTO, SITUACOES_DO_RECEBIMENTO, inicioDaJanela } from "@/lib/integracoes/omie/recebimentos";
import { notasDeCompraDoRelatorio, pedirLeituraDasNotas } from "@/lib/integracoes/omie/recebimentosServidor";
import {
  SITUACAO_PADRAO_DAS_COMPRAS,
  contarPorSituacao,
  filtrarNotasDeCompra,
  fornecedoresDasNotas,
  lerFiltrosDasNotasDeCompra,
  notasDeCompra,
  ordenarNotasDeCompra,
  paramsDasNotasDeCompra,
  resumirNotasDeCompra,
} from "@/lib/relatorios/notasDeCompra";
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
import { ListaDasNotasDeCompra, QuadroDosFornecedores } from "@/components/relatorios/NotasEEstoqueDoBpo";

export const dynamic = "force-dynamic";

const CARTAO = RELATORIOS_DO_BPO.find((r) => r.id === "notas-de-compra")!;
const POR_PAGINA = 100;
const FORNECEDORES_NO_QUADRO = 20;

/**
 * Notas de compra (09/12/2026, MEL-1291, retorno do BPO no CHA-21): as notas
 * de entrada da empresa no Omie, uma por linha, por data e fornecedor, com o
 * total por fornecedor. Lê o espelho dos recebimentos de NF-e (FUN-1264), o
 * mesmo das Notas a receber e das Compras por categoria — que soma os itens
 * por categoria. Abre nas notas recebidas (concluídas) deste ano, pela
 * emissão; na primeira abertura da empresa, pede a leitura.
 */
export default async function NotasDeCompraPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo(MODULO_DA_TABELA_DINAMICA);
  const tenantId = ctx.tenantId!;
  const sp = await searchParams;
  const hojeKey = saoPauloParts(new Date()).dateKey;
  const filtros = lerFiltrosDasNotasDeCompra(sp, hojeKey);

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
          <EscolhaAEmpresa escolha={escolha} porQue="As notas de compra são de uma empresa por vez." />
        )}
      </PageContainer>
    );
  }

  let dados = await notasDeCompraDoRelatorio(tenantId, empresa.id, filtros.de, filtros.ate);
  let semConta: string | null = null;
  // Nunca lida: a primeira abertura pede a leitura, em segundo plano (como nas Compras por categoria).
  if (!dados.leitura && !ehPrefetch(await headers())) {
    const pedido = await pedirLeituraDasNotas(tenantId, empresa.id, "tela");
    if (pedido.ok) {
      after(() => pedido.leitura);
      dados = await notasDeCompraDoRelatorio(tenantId, empresa.id, filtros.de, filtros.ate);
    } else if (pedido.semConta) {
      semConta = pedido.erro;
    }
  }

  const leitura = dados.leitura;
  const lendo = leitura?.lendo ?? false;
  const naTela = leitura ? leituraDasNotasNaTela(leitura) : null;
  const agora = new Date().getTime();

  const doPeriodo = notasDeCompra(dados.notas, dados.categorias);
  const notas = ordenarNotasDeCompra(filtrarNotasDeCompra(doPeriodo, filtros));
  const resumo = resumirNotasDeCompra(notas);
  const base = paramsDasNotasDeCompra(filtros, empresa.id);
  const exportar = `/tabela-dinamica/notas-de-compra/exportar?${base}`;
  const hrefCom = (mudar: Record<string, string | null>) => {
    const q = new URLSearchParams(base);
    for (const [k, v] of Object.entries(mudar)) {
      if (v === null) q.delete(k);
      else q.set(k, v);
    }
    return `/tabela-dinamica/notas-de-compra?${q}`;
  };
  const pagina = Math.max(1, Number.parseInt(sp.pagina ?? "1", 10) || 1);
  const veNotas = await podeNoModulo(ctx, MODULO_NOTAS_A_RECEBER, "ver");
  const janela = inicioDaJanela(hojeKey);

  const porSituacao = contarPorSituacao(filtrarNotasDeCompra(doPeriodo, { ...filtros, situacao: "todas" }));
  const fornecedores = fornecedoresDasNotas(filtrarNotasDeCompra(doPeriodo, { ...filtros, fornecedor: null }));
  const campos: CampoDeFiltro[] = [
    {
      // As recebidas (concluídas) são o padrão da tela, sem parâmetro na URL.
      chave: "situacao",
      rotulo: "Situação",
      padrao: SITUACAO_PADRAO_DAS_COMPRAS,
      opcoes: [
        ...SITUACOES_DO_RECEBIMENTO.map((s) => ({ value: s, label: ROTULO_DA_SITUACAO_DO_RECEBIMENTO[s], n: porSituacao[s] })),
        { value: "todas", label: "Todas", n: Object.values(porSituacao).reduce((a, b) => a + b, 0) },
      ],
    },
    {
      chave: "fornecedor",
      rotulo: "Fornecedor",
      vazioLabel: "Todos",
      opcoes: fornecedores.map((f) => ({ value: f.chave, label: f.nome, n: f.n })),
      rotuloDoValor: filtros.fornecedor ? (fornecedores.find((f) => f.chave === filtros.fornecedor)?.nome ?? "Fornecedor escolhido") : undefined,
    },
  ];
  const barra = (
    <>
      <FiltrosDaTela campos={campos} naBarra />
      {/* A emissão por dia, com os atalhos de mês e ano (a pílula de Período, 09/12/2026, MEL-1291): o padrão é este ano. */}
      <PilulaDePeriodo rotulo="Emissão" de={filtros.de} ate={filtros.ate} ligada comMeses tambemTira={["pagina"]} />
    </>
  );

  const acoes = semConta ? undefined : (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <AtualizarNotasDoOmie companyId={empresa.id} leitura={naTela} agoraDoServidor={agora} />
      {leitura?.lidaEm && (
        <BotaoDeExportar
          href={exportar}
          dica="Vão as notas do recorte, o total por fornecedor e os filtros usados."
          descricoes={{ xlsx: "As notas e o total por fornecedor, em Tabelas do Excel." }}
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
              { rotulo: "Total das notas", valor: formatarReaisDeCentavos(resumo.total.centavos), detalhe: `${formatarNumero(resumo.total.notas, 0)} ${resumo.total.notas === 1 ? "nota" : "notas"}` },
              { rotulo: "Fornecedores", valor: formatarNumero(resumo.total.fornecedores, 0) },
              { rotulo: "Itens", valor: formatarNumero(resumo.total.itens, 0), detalhe: "Sem os ignorados no recebimento" },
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
          {filtros.situacao === SITUACAO_PADRAO_DAS_COMPRAS && porSituacao["a-conferir"] > 0 && (
            <Aviso tom="info" className="mb-3">
              {porSituacao["a-conferir"] === 1 ? "1 nota emitida no período ainda está" : `${porSituacao["a-conferir"]} notas emitidas no período ainda estão`} a conferir no Omie;
              para vê-las, escolha “A conferir” em Filtros › Situação.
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
          {resumo.porFornecedor.length > 0 && (
            <QuadroDosFornecedores resumo={resumo} limite={FORNECEDORES_NO_QUADRO} hrefDoFornecedor={(f) => hrefCom({ fornecedor: f, pagina: null })} />
          )}
          <ListaDasNotasDeCompra
            notas={notas}
            total={resumo.total.centavos}
            pagina={pagina}
            porPagina={POR_PAGINA}
            filtros={barra}
            hrefDaPagina={(n) => hrefCom({ pagina: n > 1 ? String(n) : null })}
            vazio={
              doPeriodo.length === 0
                ? { titulo: "Nenhuma nota de entrada no período", descricao: "Nenhuma nota de entrada emitida no período foi lida do Omie." }
                : { titulo: "Nada neste recorte", descricao: "Mude a situação, o fornecedor ou o período." }
            }
          />
          <NotaDeFonte>
            As notas de entrada da empresa no Omie (o Recebimento de NF-e), pela data de emissão, lidas às {hora(leitura.lidaEm)}. O valor é o total da nota; sem
            ele, a soma dos itens que o recebimento não ignora. Para os itens por categoria, use o relatório Compras por categoria.
          </NotaDeFonte>
        </>
      )}
    </PageContainer>
  );
}
