import { ClipboardList } from "lucide-react";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { saoPauloParts } from "@/lib/agenda";
import { empresasDoSeletor } from "@/lib/financeiro/consultas";
import { escolherEmpresaDaTela } from "@/lib/empresas/ultimaEmpresa";
import { empresasComContaOmie } from "@/lib/integracoes/omie/contas";
import { formatarReaisDeCentavos, formatInstantDateTime } from "@/lib/format";
import { MODULO_DA_TABELA_DINAMICA } from "@/lib/relatorios/tabelaDinamica";
import {
  ORDEM_DAS_SITUACOES,
  ROTULO_DA_SITUACAO,
  RELATORIOS_DO_BPO,
  filtrarParcelas,
  lerFiltrosDosPedidos,
  nomeDaEtapaDoPedido,
  ordenarParcelas,
  paramsDosPedidos,
  parcelasAFaturar,
  resumirPedidos,
} from "@/lib/relatorios/prontosDoBpo";
import { pedidosDoRelatorio } from "@/lib/relatorios/prontosDoBpoServidor";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { Card } from "@/components/ui/Card";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { PageContainer } from "@/components/shared/PageContainer";
import { NotaDeFonte } from "@/components/shared/NotaDeFonte";
import { BotaoDeExportar } from "@/components/shared/BotaoDeExportar";
import { FiltrosDaTela, type CampoDeFiltro } from "@/components/shared/FiltrosDaTela";
import { PilulaDePeriodo } from "@/components/shared/PilulasDeData";
import { FiltroDaEmpresa, EscolhaAEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { ListaDasParcelas, QuadroDosPedidos } from "@/components/relatorios/ProntosDoBpo";

export const dynamic = "force-dynamic";

const CARTAO = RELATORIOS_DO_BPO.find((r) => r.id === "pedidos-a-faturar")!;

/**
 * Pedidos a faturar (08/12/2026, MEL-1150, ponto 2): os modelos "pedidos
 * efetivados × em produção" e "vendas efetivadas × orçamentos" que o BPO abre
 * toda semana no Omie, como relatório pronto dos Relatórios. Os pedidos de
 * venda em aberto que a leitura do Omie já grava, parcela a parcela, por
 * situação, etapa e cliente; no alto, o que falta faturar por situação e o
 * quadro etapa × mês da previsão (a aba de observações dos modelos).
 */
export default async function PedidosAFaturarPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo(MODULO_DA_TABELA_DINAMICA);
  const tenantId = ctx.tenantId!;
  const sp = await searchParams;
  const hojeKey = saoPauloParts(new Date()).dateKey;
  const filtros = lerFiltrosDosPedidos(sp);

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
            <EmptyState icon={<ClipboardList />} title="Nenhuma empresa com conta do Omie ligada" description="Os pedidos de venda são lidos no Omie de cada empresa." />
          </Card>
        ) : (
          <EscolhaAEmpresa escolha={escolha} porQue="Os pedidos a faturar são de uma empresa por vez." />
        )}
      </PageContainer>
    );
  }

  const dados = await pedidosDoRelatorio(tenantId, empresa.id);
  const nomes = new Map(dados.etapas.map((e) => [e.codigo, e.nome]));
  const todas = parcelasAFaturar(dados.pedidos, nomes, hojeKey);
  const parcelas = ordenarParcelas(filtrarParcelas(todas, filtros));
  const resumo = resumirPedidos(parcelas);
  const exportar = `/tabela-dinamica/pedidos-a-faturar/exportar?${paramsDosPedidos(filtros, empresa.id)}`;

  // As opções do Filtros: as etapas e as situações que têm pedido, com quantos.
  const contar = (chave: (p: (typeof todas)[number]) => string) => {
    const pedidos = new Map<string, Set<string>>();
    for (const p of todas) pedidos.set(chave(p), (pedidos.get(chave(p)) ?? new Set()).add(p.pedidoId));
    return pedidos;
  };
  const porEtapa = contar((p) => p.etapaCodigo);
  const porSituacao = contar((p) => p.situacao);
  const campos: CampoDeFiltro[] = [
    {
      chave: "etapa",
      rotulo: "Etapa",
      vazioLabel: "Todas",
      opcoes: [...porEtapa.keys()]
        .sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }))
        .map((codigo) => ({ value: codigo, label: nomeDaEtapaDoPedido(codigo, nomes), n: porEtapa.get(codigo)!.size })),
      rotuloDoValor: filtros.etapa ? nomeDaEtapaDoPedido(filtros.etapa, nomes) : undefined,
    },
    {
      chave: "situacao",
      rotulo: "Situação",
      vazioLabel: "Todas",
      opcoes: ORDEM_DAS_SITUACOES.filter((s) => porSituacao.has(s)).map((s) => ({ value: s, label: ROTULO_DA_SITUACAO[s], n: porSituacao.get(s)!.size })),
    },
  ];
  const barra = (
    <>
      <FiltrosDaTela campos={campos} naBarra />
      {/* A previsão de faturamento por dia (a pílula de Período com os
          atalhos de mês e ano, 09/12/2026, MEL-1291): sem data, todos os
          pedidos em aberto, como os modelos do BPO. */}
      <PilulaDePeriodo rotulo="Previsão" de={filtros.de ?? ""} ate={filtros.ate ?? ""} vazio="Qualquer data" comMeses />
    </>
  );
  const nuncaLidos = dados.lidosEm === null && dados.pedidos.length === 0;

  return (
    <PageContainer>
      {cabecalho(
        !nuncaLidos && (
          <BotaoDeExportar
            href={exportar}
            dica="Vão as parcelas do recorte, o quadro por etapa e mês e os filtros usados."
            descricoes={{ xlsx: "As parcelas e o quadro por etapa e mês, em Tabelas do Excel." }}
            pdf={{ href: `${exportar}&formato=pdf`, titulo: "PDF", descricao: "O relatório para enviar ou imprimir, com o total geral." }}
          />
        )
      )}
      <FiltroDaEmpresa foco={foco} />

      {nuncaLidos ? (
        <Card>
          <EmptyState
            icon={<ClipboardList />}
            title="Os pedidos desta empresa ainda não foram lidos do Omie"
            description="A leitura das contas traz os pedidos de venda quando a tela Pedidos de venda está ligada (Configurações › Setores e módulos) ou quando os pedidos estão ligados no Modelo do fluxo de caixa da empresa."
          />
        </Card>
      ) : (
        <>
          <FaixaDeTotais
            itens={[
              { rotulo: "A faturar", valor: formatarReaisDeCentavos(resumo.total.centavos), detalhe: `${resumo.total.pedidos} ${resumo.total.pedidos === 1 ? "pedido" : "pedidos"}` },
              ...ORDEM_DAS_SITUACOES.map((s) => ({
                rotulo: ROTULO_DA_SITUACAO[s],
                valor: formatarReaisDeCentavos(resumo.porSituacao[s].centavos),
                detalhe: `${resumo.porSituacao[s].pedidos} ${resumo.porSituacao[s].pedidos === 1 ? "pedido" : "pedidos"}`,
                ...(s === "atrasado" && resumo.porSituacao[s].pedidos > 0 ? { tom: "text-danger" } : {}),
              })),
            ]}
          />
          {resumo.porEtapa.length > 0 && <QuadroDosPedidos resumo={resumo} />}
          <ListaDasParcelas
            parcelas={parcelas}
            total={resumo.total.centavos}
            filtros={barra}
            vazio={
              todas.length === 0
                ? { titulo: "Nenhum pedido a faturar", descricao: "A última leitura do Omie não trouxe pedido de venda em aberto." }
                : { titulo: "Nada neste recorte", descricao: "Mude a etapa, a situação ou a data da previsão." }
            }
          />
          <NotaDeFonte>
            Os pedidos de venda em aberto no Omie
            {dados.lidosEm ? `, lidos em ${formatInstantDateTime(dados.lidosEm)} com a leitura das contas (a cada 6 horas)` : ""}. A leitura traz os pedidos com
            previsão de faturamento de até um mês atrás; o cliente vem pela razão social. Para mudar um pedido, use o Omie.
          </NotaDeFonte>
        </>
      )}
    </PageContainer>
  );
}
