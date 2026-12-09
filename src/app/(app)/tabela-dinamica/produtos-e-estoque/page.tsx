import { after } from "next/server";
import { headers } from "next/headers";
import { Package } from "lucide-react";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { empresasDoSeletor } from "@/lib/financeiro/consultas";
import { escolherEmpresaDaTela } from "@/lib/empresas/ultimaEmpresa";
import { empresasComContaOmie } from "@/lib/integracoes/omie/contas";
import { ehPrefetch } from "@/lib/manutencao/regras";
import { formatarNumero, formatarReaisDeCentavos } from "@/lib/format";
import { MODULO_DA_TABELA_DINAMICA } from "@/lib/relatorios/tabelaDinamica";
import { RELATORIOS_DO_BPO } from "@/lib/relatorios/prontosDoBpo";
import type { LeituraNaTela } from "@/lib/integracoes/omie/atualizacaoDoEstoque";
import { espelhoDaEmpresa, pedirLeituraDoEstoque, type SituacaoDaLeitura } from "@/lib/integracoes/omie/estoqueServidor";
import {
  RECORTES_DO_ESTOQUE,
  ROTULO_DO_RECORTE,
  contarRecortes,
  familiasDosProdutos,
  filtrarProdutos,
  lerFiltrosDoEstoque,
  nomeDoLocal,
  paramsDoEstoque,
  produtosDoRelatorio,
  resumirProdutos,
  resumoDosLocais,
} from "@/lib/relatorios/produtosEEstoque";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { Card } from "@/components/ui/Card";
import { Aviso } from "@/components/ui/Aviso";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { PageContainer } from "@/components/shared/PageContainer";
import { NotaDeFonte } from "@/components/shared/NotaDeFonte";
import { BotaoDeExportar } from "@/components/shared/BotaoDeExportar";
import { FiltrosDaTela, type CampoDeFiltro } from "@/components/shared/FiltrosDaTela";
import { FiltroDaEmpresa, EscolhaAEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { EsqueletoDoEstoque } from "@/components/omie/EsqueletoDoEstoque";
import { AcompanharLeituraDoEstoque } from "@/components/omie/AcompanharLeituraDoEstoque";
import { AtualizarEstoqueDoOmie } from "@/components/omie/AtualizarEstoqueDoOmie";
import { dataBr, hora } from "@/components/omie/estoque/formato";
import { ListaDosProdutos, QuadroDosLocais } from "@/components/relatorios/NotasEEstoqueDoBpo";

export const dynamic = "force-dynamic";

const CARTAO = RELATORIOS_DO_BPO.find((r) => r.id === "produtos-e-estoque")!;
const POR_PAGINA = 100;

/** A leitura como o "Atualizado há X" recebe (a mesma conta do Estoque do cliente). */
function leituraNaTela(l: SituacaoDaLeitura): LeituraNaTela {
  const ms = (d: Date | null) => (d ? d.getTime() : null);
  return { lendo: l.lendo, comecouEm: ms(l.comecouEm), lidaEm: ms(l.lidaEm), terminouEm: ms(l.terminouEm), falhou: !l.lendo && l.erro !== null, gatilho: l.gatilho };
}

/**
 * Produtos e estoque (09/12/2026, MEL-1291, retorno do BPO no CHA-21): a
 * posição de estoque por produto, como relatório pronto — saldo, mínimo,
 * custo médio, valor em estoque e o que está abaixo do mínimo —, com o filtro
 * por local e a exportação. Lê o espelho do Estoque do cliente (a última
 * leitura do Omie); na primeira abertura da empresa, pede a leitura. Sem
 * período: a posição é a da data da leitura.
 */
export default async function ProdutosEEstoquePage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo(MODULO_DA_TABELA_DINAMICA);
  const tenantId = ctx.tenantId!;
  const sp = await searchParams;

  const listaDaTela = empresasComContaOmie(tenantId).then((ids) => (ids.length > 0 ? empresasDoSeletor(tenantId, ids) : []));
  const { escolha, empresa, foco } = await escolherEmpresaDaTela(ctx, sp.empresa, listaDaTela, { comFoco: true });
  const voltar = { rotulo: "Relatórios", href: `/tabela-dinamica?aba=prontos${empresa ? `&empresa=${empresa.id}` : ""}` };
  const cabecalho = (acao?: React.ReactNode, meta?: string) => <PageHeader title={CARTAO.rotulo} voltar={voltar} action={acao} meta={meta} />;

  if (!empresa) {
    const nenhuma = (await listaDaTela).length === 0;
    return (
      <PageContainer>
        {cabecalho()}
        <FiltroDaEmpresa foco={foco} />
        {nenhuma ? (
          <Card>
            <EmptyState icon={<Package />} title="Nenhuma empresa com conta do Omie ligada" description="O estoque é lido no Omie de cada empresa." />
          </Card>
        ) : (
          <EscolhaAEmpresa escolha={escolha} porQue="O estoque é de uma empresa por vez." />
        )}
      </PageContainer>
    );
  }

  let espelho = await espelhoDaEmpresa(tenantId, empresa.id);
  let semConta: string | null = null;
  // Nunca lida: a primeira abertura pede a leitura, em segundo plano (como no Estoque do cliente).
  if (!espelho.leitura && !ehPrefetch(await headers())) {
    const pedido = await pedirLeituraDoEstoque(tenantId, empresa.id, "tela");
    if (pedido.ok) {
      after(() => pedido.leitura);
      espelho = await espelhoDaEmpresa(tenantId, empresa.id);
    } else if (pedido.semConta) {
      semConta = pedido.erro;
    }
  }

  const leitura = espelho.leitura;
  const lendo = leitura?.lendo ?? false;
  const naTela = leitura ? leituraNaTela(leitura) : null;
  const agora = new Date().getTime();

  const filtros = lerFiltrosDoEstoque(sp, espelho.locais);
  const doLocal = produtosDoRelatorio(espelho.linhas, espelho.locais, filtros.local);
  const produtos = filtrarProdutos(doLocal, filtros);
  const resumo = resumirProdutos(produtos);
  const locais = resumoDosLocais(espelho.linhas, espelho.locais);
  const base = paramsDoEstoque(filtros, empresa.id);
  const exportar = `/tabela-dinamica/produtos-e-estoque/exportar?${base}`;
  const hrefCom = (mudar: Record<string, string | null>) => {
    const q = new URLSearchParams(base);
    for (const [k, v] of Object.entries(mudar)) {
      if (v === null) q.delete(k);
      else q.set(k, v);
    }
    return `/tabela-dinamica/produtos-e-estoque?${q}`;
  };
  const pagina = Math.max(1, Number.parseInt(sp.pagina ?? "1", 10) || 1);

  const recortes = contarRecortes(filtrarProdutos(doLocal, { ...filtros, recorte: null }));
  const familias = familiasDosProdutos(filtrarProdutos(doLocal, { ...filtros, familia: null }));
  const campos: CampoDeFiltro[] = [
    {
      chave: "local",
      rotulo: "Local",
      vazioLabel: "Todos os locais",
      opcoes: locais.map((l) => ({ value: l.id, label: l.local, n: l.produtos })),
      rotuloDoValor: filtros.local ? nomeDoLocal(filtros.local, espelho.locais) : undefined,
    },
    { chave: "recorte", rotulo: "Situação", vazioLabel: "Todos", opcoes: RECORTES_DO_ESTOQUE.map((r) => ({ value: r, label: ROTULO_DO_RECORTE[r], n: recortes[r] })) },
    ...(familias.length > 1 || filtros.familia ? [{ chave: "familia", rotulo: "Família", vazioLabel: "Todas", opcoes: familias.map((f) => ({ value: f.valor, label: f.nome, n: f.n })) }] : []),
  ];
  const barra = <FiltrosDaTela campos={campos} naBarra />;

  const acoes = semConta ? undefined : (
    <div className="flex flex-wrap items-center justify-end gap-2">
      <AtualizarEstoqueDoOmie companyId={empresa.id} leitura={naTela} agoraDoServidor={agora} />
      {leitura?.lidaEm && (
        <BotaoDeExportar
          href={exportar}
          dica="Vão os produtos do recorte, o estoque por local e os filtros usados."
          descricoes={{ xlsx: "A posição por produto e o resumo por local, em Tabelas do Excel." }}
          pdf={{ href: `${exportar}&formato=pdf`, titulo: "PDF", descricao: "A posição para enviar ou imprimir, com o valor em estoque." }}
        />
      )}
    </div>
  );

  return (
    <PageContainer>
      {cabecalho(acoes, leitura?.lidaEm && leitura.dataDaPosicao ? `Posição de ${dataBr(leitura.dataDaPosicao)}` : undefined)}
      <FiltroDaEmpresa foco={foco} />
      <AcompanharLeituraDoEstoque lendo={lendo} />

      {semConta ? (
        <Card>
          <EmptyState icon={<Package />} title="Esta empresa não tem conta do Omie ligada" description={semConta} />
        </Card>
      ) : !leitura ? (
        <EsqueletoDoEstoque semFrase />
      ) : !leitura.lidaEm ? (
        leitura.lendo ? (
          <EsqueletoDoEstoque />
        ) : (
          <Aviso tom="atencao">{leitura.erro ?? "O estoque desta empresa ainda não foi lido no Omie."} Use “Tentar de novo” para pedir outra vez.</Aviso>
        )
      ) : (
        <>
          <FaixaDeTotais
            itens={[
              { rotulo: "Valor em estoque", valor: formatarReaisDeCentavos(resumo.valorCentavos), detalhe: "Saldo × custo médio" },
              { rotulo: "Produtos", valor: formatarNumero(resumo.produtos, 0), detalhe: `${formatarNumero(resumo.comSaldo, 0)} com saldo` },
              { rotulo: "Abaixo do mínimo", valor: formatarNumero(resumo.abaixoDoMinimo, 0), ...(resumo.abaixoDoMinimo > 0 ? { tom: "text-warning-fg" } : {}) },
              { rotulo: "Saldo negativo", valor: formatarNumero(resumo.negativos, 0), ...(resumo.negativos > 0 ? { tom: "text-danger" } : {}) },
            ]}
          />
          {!leitura.lendo && leitura.erro && (
            <Aviso tom="atencao" className="mb-3">
              {leitura.erro}
            </Aviso>
          )}
          {leitura.cortada && (
            <Aviso tom="atencao" className="mb-3">
              A empresa tem mais produtos do que uma leitura guarda: a posição mostra só os que o Omie mandou.
            </Aviso>
          )}
          {locais.length > 1 && <QuadroDosLocais locais={locais} hrefDoLocal={(id) => hrefCom({ local: id, pagina: null })} />}
          <ListaDosProdutos
            produtos={produtos}
            total={resumo.valorCentavos}
            pagina={pagina}
            porPagina={POR_PAGINA}
            filtros={barra}
            hrefDaPagina={(n) => hrefCom({ pagina: n > 1 ? String(n) : null })}
            vazio={
              doLocal.length === 0
                ? { titulo: "Nenhum produto em estoque", descricao: "A última leitura do Omie não trouxe produto com posição de estoque." }
                : { titulo: "Nada neste recorte", descricao: "Mude o local, a situação ou a família." }
            }
          />
          <NotaDeFonte>
            A posição do Estoque do cliente{leitura.dataDaPosicao ? ` de ${dataBr(leitura.dataDaPosicao)}` : ""}, lida no Omie às {hora(leitura.lidaEm)}. Em todos os
            locais, o saldo e o mínimo somam e o custo médio (o CMC do Omie) é a média pelos saldos; o valor em estoque é o saldo vezes o CMC. Abaixo do mínimo só
            conta quando o Omie tem o mínimo cadastrado.
          </NotaDeFonte>
        </>
      )}
    </PageContainer>
  );
}
