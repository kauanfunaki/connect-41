import { ReceiptText } from "lucide-react";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { saoPauloParts } from "@/lib/agenda";
import { empresasDoSeletor } from "@/lib/financeiro/consultas";
import { escolherEmpresaDaTela } from "@/lib/empresas/ultimaEmpresa";
import { formatarNumero, formatarReaisDeCentavos } from "@/lib/format";
import { MODULO_DA_TABELA_DINAMICA } from "@/lib/relatorios/tabelaDinamica";
import {
  RELATORIOS_DO_BPO,
  ROTULO_DO_TIPO,
  TIPOS_DO_FATURAMENTO,
  lerFiltrosDoFaturamento,
  montarFaturamento,
  paramsDoFaturamento,
} from "@/lib/relatorios/prontosDoBpo";
import { LIMITE_DE_NOTAS, notasDoFaturamento } from "@/lib/relatorios/prontosDoBpoServidor";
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
import { ListaDoFaturamento } from "@/components/relatorios/ProntosDoBpo";

export const dynamic = "force-dynamic";

const CARTAO = RELATORIOS_DO_BPO.find((r) => r.id === "faturamento-do-mes")!;

/**
 * Faturamento do mês (08/12/2026, MEL-1150, ponto 2): o modelo de fechamento
 * do faturamento que o BPO monta todo mês no Omie, como relatório pronto dos
 * Relatórios. As notas que a empresa emitiu no período, do acervo do Fiscal
 * (lidas do Omie e do SPED), com o CFOP e o total; a nota de entrada que a
 * empresa emite (a devolução) entra subtraindo, como no modelo. Abre no mês
 * passado, que é quando o fechamento é feito.
 */
export default async function FaturamentoDoMesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo(MODULO_DA_TABELA_DINAMICA);
  const tenantId = ctx.tenantId!;
  const sp = await searchParams;
  const hojeKey = saoPauloParts(new Date()).dateKey;
  const filtros = lerFiltrosDoFaturamento(sp, hojeKey);

  const { escolha, empresa, foco } = await escolherEmpresaDaTela(ctx, sp.empresa, empresasDoSeletor(tenantId), { comFoco: true });
  const voltar = { rotulo: "Relatórios", href: `/tabela-dinamica?aba=prontos${empresa ? `&empresa=${empresa.id}` : ""}` };
  const cabecalho = (acao?: React.ReactNode) => <PageHeader title={CARTAO.rotulo} voltar={voltar} action={acao} />;

  if (!empresa) {
    return (
      <PageContainer>
        {cabecalho()}
        <FiltroDaEmpresa foco={foco} />
        <EscolhaAEmpresa escolha={escolha} porQue="O faturamento é de uma empresa por vez." />
      </PageContainer>
    );
  }
  if (!empresa.cnpj) {
    return (
      <PageContainer>
        {cabecalho()}
        <FiltroDaEmpresa foco={foco} />
        <Card>
          <EmptyState icon={<ReceiptText />} title="A empresa não tem CNPJ no cadastro" description="As notas do faturamento são achadas pelo CNPJ da empresa como emitente." />
        </Card>
      </PageContainer>
    );
  }

  const { notas, limitada } = await notasDoFaturamento({ tenantId, companyId: empresa.id, cnpj: empresa.cnpj, de: filtros.de, ate: filtros.ate, tipo: filtros.tipo });
  const f = montarFaturamento(notas);
  const exportar = `/tabela-dinamica/faturamento-do-mes/exportar?${paramsDoFaturamento(filtros, empresa.id)}`;
  const moeda = formatarReaisDeCentavos;
  const notasNo = (n: number) => `${n} ${n === 1 ? "nota" : "notas"}`;

  const campos: CampoDeFiltro[] = [
    { chave: "tipo", rotulo: "Tipo", vazioLabel: "Todas", opcoes: TIPOS_DO_FATURAMENTO.map((t) => ({ value: t, label: ROTULO_DO_TIPO[t] })) },
  ];
  const barra = (
    <>
      <FiltrosDaTela campos={campos} naBarra />
      {/* O período pela emissão da nota, por dia (a pílula de Período com os
          atalhos de mês e ano, 09/12/2026, MEL-1291): o padrão é o mês
          passado, sempre à vista. */}
      <PilulaDePeriodo rotulo="Emissão" de={filtros.de} ate={filtros.ate} ligada comMeses />
    </>
  );

  return (
    <PageContainer>
      {cabecalho(
        <BotaoDeExportar
          href={exportar}
          dica="Vão as notas autorizadas do período, com o total geral e os filtros usados."
          descricoes={{ xlsx: "As notas numa Tabela do Excel, com a entrada em negativo." }}
          pdf={{ href: `${exportar}&formato=pdf`, titulo: "PDF", descricao: "O fechamento para enviar ou imprimir, com o total geral." }}
        />
      )}
      <FiltroDaEmpresa foco={foco} />

      <FaixaDeTotais
        itens={[
          { rotulo: "Total do faturamento", valor: moeda(f.total), detalhe: "Saídas menos entradas" },
          { rotulo: "Notas de saída", valor: moeda(f.saidas.centavos), detalhe: notasNo(f.saidas.n) },
          { rotulo: "Entradas (devoluções)", valor: moeda(-f.entradas.centavos), detalhe: notasNo(f.entradas.n), ...(f.entradas.n > 0 ? { tom: "text-danger" } : {}) },
          { rotulo: "Canceladas", valor: String(f.canceladas), detalhe: "Fora do total", ...(f.canceladas > 0 ? { tom: "text-fg-muted" } : {}) },
        ]}
      />

      {limitada && (
        <Aviso tom="atencao" className="mb-3">
          A consulta parou em {formatarNumero(LIMITE_DE_NOTAS, 0)} notas. Escolha um período menor para ver tudo.
        </Aviso>
      )}
      {f.semValor > 0 && (
        <Aviso tom="atencao" className="mb-3">
          {notasNo(f.semValor)} do período {f.semValor === 1 ? "chegou" : "chegaram"} ao acervo sem valor (só pelo índice do SPED) e {f.semValor === 1 ? "conta" : "contam"} zero no
          total.
        </Aviso>
      )}

      <ListaDoFaturamento faturamento={f} filtros={barra} />
      <NotaDeFonte>
        As notas autorizadas em que a empresa é a emitente, do acervo do Fiscal (lidas do Omie e do SPED). A nota de entrada que a própria empresa
        emite (CFOP começando por 1, 2 ou 3, como a devolução) entra subtraindo. O período é o da data de emissão. O CFOP aparece quando a nota chegou com o XML.
      </NotaDeFonte>
    </PageContainer>
  );
}
