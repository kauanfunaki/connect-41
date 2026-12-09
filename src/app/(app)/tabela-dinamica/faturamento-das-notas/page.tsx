import { ReceiptText } from "lucide-react";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { saoPauloParts } from "@/lib/agenda";
import { empresasDoSeletor } from "@/lib/financeiro/consultas";
import { escolherEmpresaDaTela } from "@/lib/empresas/ultimaEmpresa";
import { formatarNumero, formatarReaisDeCentavos } from "@/lib/format";
import { MODULO_DA_TABELA_DINAMICA } from "@/lib/relatorios/tabelaDinamica";
import { RELATORIOS_DO_BPO, ROTULO_DO_TIPO, TIPOS_DO_FATURAMENTO } from "@/lib/relatorios/prontosDoBpo";
import {
  ORIGENS_DA_NOTA,
  ROTULO_DA_ORIGEM,
  ROTULO_DA_SITUACAO_DA_NOTA,
  SITUACOES_DA_NOTA_EMITIDA,
  clientesDasNotas,
  filtrarNotasEmitidas,
  lerFiltrosDasNotasEmitidas,
  linhasDasNotasEmitidas,
  paramsDasNotasEmitidas,
  resumirNotasEmitidas,
} from "@/lib/relatorios/notasEmitidas";
import { LIMITE_DAS_NOTAS_EMITIDAS, notasEmitidasDoRelatorio } from "@/lib/relatorios/notasEmitidasServidor";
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
import { ListaDasNotasEmitidas, QuadroDosClientes } from "@/components/relatorios/NotasEEstoqueDoBpo";

export const dynamic = "force-dynamic";

const CARTAO = RELATORIOS_DO_BPO.find((r) => r.id === "faturamento-das-notas")!;
const POR_PAGINA = 100;
/** Quantos clientes o quadro mostra na tela; o resto vira "Outros" (a exportação leva todos). */
const CLIENTES_NO_QUADRO = 20;

/**
 * Faturamento das notas emitidas (09/12/2026, MEL-1291, retorno do BPO no
 * CHA-21): as NF-e, NFC-e e NFS-e que a empresa emitiu no período —
 * autorizadas e canceladas —, com o quadro cliente × mês e os totais. Lê o
 * acervo do Fiscal (as notas lidas do Omie, as do SPED e as de XML enviado) e
 * as NFS-e emitidas pelo Connect. Abre em este ano, pela data de emissão.
 */
export default async function FaturamentoDasNotasPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo(MODULO_DA_TABELA_DINAMICA);
  const tenantId = ctx.tenantId!;
  const sp = await searchParams;
  const hojeKey = saoPauloParts(new Date()).dateKey;
  const filtros = lerFiltrosDasNotasEmitidas(sp, hojeKey);

  const { escolha, empresa, foco } = await escolherEmpresaDaTela(ctx, sp.empresa, empresasDoSeletor(tenantId), { comFoco: true });
  const voltar = { rotulo: "Relatórios", href: `/tabela-dinamica?aba=prontos${empresa ? `&empresa=${empresa.id}` : ""}` };
  const cabecalho = (acao?: React.ReactNode) => <PageHeader title={CARTAO.rotulo} voltar={voltar} action={acao} />;

  if (!empresa) {
    return (
      <PageContainer>
        {cabecalho()}
        <FiltroDaEmpresa foco={foco} />
        <EscolhaAEmpresa escolha={escolha} porQue="As notas emitidas são de uma empresa por vez." />
      </PageContainer>
    );
  }
  if (!empresa.cnpj) {
    return (
      <PageContainer>
        {cabecalho()}
        <FiltroDaEmpresa foco={foco} />
        <Card>
          <EmptyState icon={<ReceiptText />} title="A empresa não tem CNPJ no cadastro" description="As notas emitidas são achadas pelo CNPJ da empresa como emitente." />
        </Card>
      </PageContainer>
    );
  }

  // Todos os tipos: o Filtros conta cada um no período; o recorte é na memória.
  const { notas, limitada } = await notasEmitidasDoRelatorio({ tenantId, companyId: empresa.id, cnpj: empresa.cnpj, de: filtros.de, ate: filtros.ate, tipo: null });
  const doPeriodo = linhasDasNotasEmitidas(notas);
  const linhas = filtrarNotasEmitidas(doPeriodo, filtros);
  const resumo = resumirNotasEmitidas(linhas);
  const base = paramsDasNotasEmitidas(filtros, empresa.id);
  const exportar = `/tabela-dinamica/faturamento-das-notas/exportar?${base}`;
  const hrefCom = (mudar: Record<string, string | null>) => {
    const q = new URLSearchParams(base);
    for (const [k, v] of Object.entries(mudar)) {
      if (v === null) q.delete(k);
      else q.set(k, v);
    }
    return `/tabela-dinamica/faturamento-das-notas?${q}`;
  };
  const pagina = Math.max(1, Number.parseInt(sp.pagina ?? "1", 10) || 1);
  const moeda = formatarReaisDeCentavos;
  const notasNo = (n: number) => `${formatarNumero(n, 0)} ${n === 1 ? "nota" : "notas"}`;

  // As opções do Filtros contam o período inteiro (sem o próprio campo).
  const contar = (campo: "tipo" | "situacao" | "origem") => {
    const m = new Map<string, number>();
    for (const l of filtrarNotasEmitidas(doPeriodo, { ...filtros, [campo]: null })) m.set(l[campo], (m.get(l[campo]) ?? 0) + 1);
    return m;
  };
  const porTipo = contar("tipo");
  const porSituacao = contar("situacao");
  const porOrigem = contar("origem");
  const clientes = clientesDasNotas(filtrarNotasEmitidas(doPeriodo, { ...filtros, cliente: null }));
  const campos: CampoDeFiltro[] = [
    { chave: "tipo", rotulo: "Tipo", vazioLabel: "Todas", opcoes: TIPOS_DO_FATURAMENTO.map((t) => ({ value: t, label: ROTULO_DO_TIPO[t], n: porTipo.get(t) ?? 0 })) },
    {
      chave: "situacao",
      rotulo: "Situação",
      vazioLabel: "Todas",
      opcoes: SITUACOES_DA_NOTA_EMITIDA.map((s) => ({ value: s, label: ROTULO_DA_SITUACAO_DA_NOTA[s], n: porSituacao.get(s) ?? 0 })),
    },
    {
      chave: "origem",
      rotulo: "Origem",
      vazioLabel: "Todas",
      opcoes: ORIGENS_DA_NOTA.filter((o) => porOrigem.has(o) || filtros.origem === o).map((o) => ({ value: o, label: ROTULO_DA_ORIGEM[o], n: porOrigem.get(o) ?? 0 })),
    },
    {
      chave: "cliente",
      rotulo: "Cliente",
      vazioLabel: "Todos",
      opcoes: clientes.map((c) => ({ value: c.chave, label: c.nome, n: c.n })),
      rotuloDoValor: filtros.cliente ? (clientes.find((c) => c.chave === filtros.cliente)?.nome ?? "Cliente escolhido") : undefined,
    },
  ];
  const barra = (
    <>
      <FiltrosDaTela campos={campos} naBarra />
      {/* A emissão por dia, com os atalhos de mês e ano (a pílula de Período, 09/12/2026, MEL-1291). */}
      <PilulaDePeriodo rotulo="Emissão" de={filtros.de} ate={filtros.ate} ligada comMeses tambemTira={["pagina"]} />
    </>
  );
  const porTipoNoDetalhe = TIPOS_DO_FATURAMENTO.filter((t) => resumo.porTipo[t] > 0)
    .map((t) => `${resumo.porTipo[t]} ${ROTULO_DO_TIPO[t]}`)
    .join(" · ");

  return (
    <PageContainer>
      {cabecalho(
        <BotaoDeExportar
          href={exportar}
          dica="Vão as notas do recorte (autorizadas e canceladas), o quadro por cliente e mês e os filtros usados."
          descricoes={{ xlsx: "As notas e o quadro por cliente e mês, em Tabelas do Excel." }}
          pdf={{ href: `${exportar}&formato=pdf`, titulo: "PDF", descricao: "O relatório para enviar ou imprimir, com o total geral." }}
        />
      )}
      <FiltroDaEmpresa foco={foco} />

      <FaixaDeTotais
        itens={[
          { rotulo: "Faturado", valor: moeda(resumo.autorizadas.centavos), detalhe: "Autorizadas, saídas menos entradas" },
          { rotulo: "Notas autorizadas", valor: formatarNumero(resumo.autorizadas.n, 0), detalhe: porTipoNoDetalhe || undefined },
          {
            rotulo: "Canceladas",
            valor: formatarNumero(resumo.canceladas.n, 0),
            detalhe: resumo.canceladas.n > 0 ? `${moeda(resumo.canceladas.centavos)} fora do total` : "Fora do total",
            ...(resumo.canceladas.n > 0 ? { tom: "text-fg-muted" } : {}),
          },
          { rotulo: "Clientes", valor: formatarNumero(resumo.clientes, 0), detalhe: "Com nota autorizada" },
        ]}
      />

      {limitada && (
        <Aviso tom="atencao" className="mb-3">
          A consulta parou em {formatarNumero(LIMITE_DAS_NOTAS_EMITIDAS, 0)} notas. Escolha um período menor para ver tudo.
        </Aviso>
      )}
      {resumo.semValor > 0 && (
        <Aviso tom="atencao" className="mb-3">
          {notasNo(resumo.semValor)} do recorte {resumo.semValor === 1 ? "chegou" : "chegaram"} ao acervo sem valor (só pelo índice do SPED) e{" "}
          {resumo.semValor === 1 ? "conta" : "contam"} zero no total.
        </Aviso>
      )}

      {resumo.autorizadas.n > 0 && <QuadroDosClientes resumo={resumo} limite={CLIENTES_NO_QUADRO} hrefDoCliente={(c) => hrefCom({ cliente: c, pagina: null })} />}
      <ListaDasNotasEmitidas
        linhas={linhas}
        total={resumo.autorizadas.centavos}
        pagina={pagina}
        porPagina={POR_PAGINA}
        filtros={barra}
        hrefDaPagina={(n) => hrefCom({ pagina: n > 1 ? String(n) : null })}
        vazio={
          doPeriodo.length === 0
            ? { titulo: "Nenhuma nota emitida no período", descricao: "As notas chegam ao acervo do Fiscal pela leitura do Omie, pelo SPED e pela Emissão de NFS-e do Connect." }
            : { titulo: "Nada neste recorte", descricao: "Mude o tipo, a situação, a origem, o cliente ou o período." }
        }
      />
      <NotaDeFonte>
        As notas em que a empresa é a emitente, do acervo do Fiscal (lidas do Omie, do SPED e de XML enviado) e as NFS-e emitidas pelo Connect, pela data de
        emissão. O faturado soma as autorizadas; a cancelada aparece riscada e fica fora do total, e a nota de entrada que a própria empresa emite (CFOP começando
        por 1, 2 ou 3, como a devolução) entra subtraindo. O acervo é atualizado pela leitura do Omie do Fiscal, não por esta tela.
      </NotaDeFonte>
    </PageContainer>
  );
}
