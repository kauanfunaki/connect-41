// As sete abas de `/dre/analises`. Componentes de servidor que buscam o
// próprio dado: só a aba aberta consulta o banco.

import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeftRight,
  ArrowRight,
  BarChart3,
  CalendarClock,
  HandCoins,
  Info,
  Percent,
  Scissors,
  ShieldAlert,
  Target,
  TrendingUp,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { NotaDeFonte as NotaDeFonteDoApp } from "@/components/shared/NotaDeFonte";
import { Prioridade } from "@/components/ui/Prioridade";
import { NIVEL_DA_DRE } from "@/lib/prioridade";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { Cascata, type PassoDaCascata } from "@/components/shared/Graficos";
import { saoPauloParts } from "@/lib/agenda";
import {
  serieEconomica,
  serieDeCaixa,
  dadosDaReconciliacao,
  paresDeLiquidacao,
  resultadoDoPeriodo,
} from "@/lib/dre/dataEconomica";
import {
  reconciliarLucroCaixa,
  compararResultados,
  type PassoDaReconciliacao,
  resultadoDePorGrupo,
  atrasoMedioEmDias,
  projetarSerie,
  calcularIndicadores,
  METODOS_DE_PROJECAO,
  type MetodoDeProjecao,
  type Indicador,
  type LinhaComparada,
} from "@/lib/dre/analises";
import { rotuloEconomico, valorDaLinha, linhaDeResultadoDe, linhaOperacionalDe, modeloDoResultado } from "@/lib/dre/economica";
import { responderAoCfo, PERGUNTAS_DO_CFO, type ChaveDaPergunta } from "@/lib/dre/cfo";
import { titulosEmAberto, movimentosRealizados } from "@/lib/financeiro/consultas";
import { saldoBancarioDoEscopo } from "@/lib/financeiro/conciliacao/saldoDasContas";
import { fluxoRealizado, abertosPorMes, projecaoPorJanela } from "@/lib/financeiro/fluxo";
import { rankingDeContrapartes } from "@/lib/financeiro/analise";
import {
  somarMeses,
  competenciasAte,
  acumuladoDoAno,
  rotuloDaCompetencia,
  partesDaCompetencia,
  diasNoMes,
} from "@/lib/financeiro/periodo";
import { moeda, percentual, dias, tomDoValor } from "@/lib/financeiro/formato";
import { SimuladorDeCenarios } from "./SimuladorDeCenarios";
import { orcamentosAprovados, orcamentoLigado, type OrcamentoAprovado } from "@/lib/dre/orcamento/dados";
import { porGrupoOrcado } from "@/lib/dre/orcamento/grade";
import { mesesDoAcumulado } from "@/lib/dre/orcamento/variacao";

type Base = { tenantId: string; companyId: string; mes: string };

const TH = "py-2 pr-3 font-medium";
const CABECALHO = "text-left text-micro uppercase tracking-wide text-fg-muted border-b border-border";

/**
 * A nota de rodapé compartilhada (08/10/2026: nasceu aqui e foi para
 * `shared`). Nas Análises ela leva o ⓘ, como antes; se todas as telas passam
 * a levá-lo é decisão do Kauan.
 */
function NotaDeFonte({ children }: { children: React.ReactNode }) {
  return <NotaDeFonteDoApp icone={<Info size={12} />}>{children}</NotaDeFonteDoApp>;
}

function TabelaComparada({ linhas, rotuloA, rotuloB, destacarAcima }: { linhas: LinhaComparada[]; rotuloA: string; rotuloB: string; destacarAcima?: number }) {
  return (
    <div className="overflow-x-auto border border-border rounded-lg bg-surface shadow-xs">
      <table className="w-full min-w-[640px] text-ui">
        <thead>
          <tr className={CABECALHO}>
            <th className={`${TH} pl-4`}>Linha</th>
            <th className={`${TH} text-right`}>{rotuloA}</th>
            <th className={`${TH} text-right`}>{rotuloB}</th>
            <th className={`${TH} text-right`}>Diferença</th>
            <th className={`${TH} pr-4 text-right`}>Variação</th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((l) => {
            const relevante = destacarAcima !== undefined && l.variacao !== null && Math.abs(l.variacao) >= destacarAcima;
            return (
              <tr key={l.code} className="border-b border-border-soft">
                <td className="py-2 pl-4 pr-3 text-fg-secondary">{l.label}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{moeda(l.atual)}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{moeda(l.comparado)}</td>
                <td className={`py-2 pr-3 text-right tabular-nums ${tomDoValor(l.diferenca)}`}>{moeda(l.diferenca)}</td>
                <td className={`py-2 pr-4 text-right tabular-nums ${relevante ? "text-warning-fg font-semibold" : "text-fg-muted"}`}>
                  <span className="inline-flex items-center gap-1">
                    {relevante && <AlertTriangle size={12} />}
                    {percentual(l.variacao)}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

// ─── Econômico × financeiro ─────────────────────────────────────────────────

export async function AbaEconomicoFinanceiro({ tenantId, companyId, mes }: Base) {
  const [econ, caixa, pares] = await Promise.all([
    serieEconomica(tenantId, companyId, [mes]),
    serieDeCaixa(tenantId, companyId, [mes]),
    paresDeLiquidacao(tenantId, companyId, mes),
  ]);
  // As linhas e os nomes são os do modelo do DRE da empresa (21/10/2026). A
  // linha de resultado muda de nome conforme o regime; lado a lado, os dois.
  const modelo = modeloDoResultado(econ.get(mes)!.resultado);
  const rotulo = (code: string, original: string) =>
    code === modelo.linhaOperacional
      ? `${modelo.numeros.competencia[0]} × ${modelo.numeros.caixa[0]}`
      : code === modelo.linhaDoResultado
        ? `${modelo.numeros.competencia[1]} × ${modelo.numeros.caixa[1]}`
        : rotuloEconomico(code, original);
  const linhas = compararResultados(econ.get(mes)!.resultado, caixa.get(mes)!, modelo.analises.principais, rotulo);
  const atrasoReceber = atrasoMedioEmDias(pares.RECEBER);
  const atrasoPagar = atrasoMedioEmDias(pares.PAGAR);

  return (
    <>
      {/* Os números antes da tabela, como no resto da família da DRE (padrão
          aceito pelo Kauan em 08/10/2026), e no cartão de número do app — eram
          dois cartões feitos à mão, embaixo da tabela. */}
      <FaixaDeTotais
        itens={[
          {
            rotulo: "Atraso médio de recebimento",
            valor: dias(atrasoReceber),
            icone: <HandCoins />,
            detalhe: `em ${pares.RECEBER.length} ${pares.RECEBER.length === 1 ? "título recebido" : "títulos recebidos"} no mês`,
          },
          {
            rotulo: "Atraso médio de pagamento",
            valor: dias(atrasoPagar),
            icone: <CalendarClock />,
            detalhe: `em ${pares.PAGAR.length} ${pares.PAGAR.length === 1 ? "título pago" : "títulos pagos"} no mês`,
          },
        ]}
      />
      <TabelaComparada linhas={linhas} rotuloA="Competência" rotuloB="Caixa" destacarAcima={0.15} />
      <NotaDeFonte>
        Atraso médio: dias entre o vencimento e a baixa, nos títulos baixados no mês — positivo é atraso. Variação de 15%
        ou mais aparece destacada — em geral é prazo de recebimento ou pagamento, não erro de lançamento.
        O caixa desta comparação usa só lançamentos do Connect; um mês importado do Omie na DRE de caixa pode mostrar
        outro número lá.
      </NotaDeFonte>
    </>
  );
}

// ─── Reconciliação ──────────────────────────────────────────────────────────

/** Os passos da ponte como degraus da `Cascata`. */
function passosDaCascata(passos: PassoDaReconciliacao[]): PassoDaCascata[] {
  return passos.map((p) => ({ chave: p.code, rotulo: p.label, valor: p.centavos, tipo: p.tipo }));
}

export async function AbaReconciliacao({ tenantId, companyId, mes }: Base) {
  const { conjuntos, mapeamento, modelo } = await dadosDaReconciliacao(tenantId, companyId, mes);
  const passos = reconciliarLucroCaixa(conjuntos, mapeamento, { impostosNoEbitda: true, modelo });

  return (
    <>
      {/* A ponte como cascata (08/10/2026, escolha 9A do Kauan: nas análises
          da DRE, os gráficos de apoio no padrão da Home). Era uma tabela com
          barras de magnitude alinhadas à esquerda, verdes e vermelhas pelo
          sinal, e os totais pareciam mais um ajuste. Agora os totais saem do
          zero em cinza e cada ajuste flutua de onde o anterior parou, no azul
          do que soma ou no mais claro do que subtrai — o sinal vai escrito. */}
      <Card className="p-5">
        <Cascata
          titulo={`Do resultado de ${rotuloDaCompetencia(mes)} à variação de caixa, em R$`}
          passos={passosDaCascata(passos)}
          formatar={moeda}
          vazio={`Nenhum lançamento com competência ou baixa em ${rotuloDaCompetencia(mes)}.`}
        />
      </Card>
      <NotaDeFonte>
        A ponte fecha no centavo, sem &ldquo;ajuste de timing&rdquo;: cada lançamento cai em exatamente um grupo — competência
        e caixa no mês, só competência, ou só caixa. {conjuntos.soCompetencia.length} lançamentos do mês não liquidados no
        mês e {conjuntos.soCaixa.length} liquidados no mês de outras competências. Só lançamentos do Connect, sem o import do
        Omie.
      </NotaDeFonte>
    </>
  );
}

// ─── Comparativos ───────────────────────────────────────────────────────────

const MODOS = [
  { chave: "mes_anterior", rotulo: "Mês × mês anterior" },
  { chave: "ano_anterior", rotulo: "Mês × mesmo mês do ano anterior" },
  { chave: "acumulado", rotulo: "Acumulado × acumulado do ano anterior" },
  { chave: "empresa", rotulo: "Empresa × empresa" },
  { chave: "orcado", rotulo: "Realizado × orçado — mês" },
  { chave: "orcado_acumulado", rotulo: "Realizado × orçado — acumulado do ano" },
] as const;

const MODOS_DE_ORCADO = new Set<string>(["orcado", "orcado_acumulado"]);

export async function AbaComparativos({
  tenantId,
  companyId,
  mes,
  modo: modoBruto,
  regime: regimeBruto,
  empresa2,
  empresas,
}: Base & { modo?: string; regime?: string; empresa2?: string; empresas: { id: string; nome: string }[] }) {
  // Os modos de orçado só existem com o módulo de orçamento ligado.
  const comOrcamento = await orcamentoLigado(tenantId);
  const modosDisponiveis = MODOS.filter((m) => comOrcamento || !MODOS_DE_ORCADO.has(m.chave));
  const modo = modosDisponiveis.find((m) => m.chave === modoBruto)?.chave ?? "mes_anterior";
  const contraOrcado = MODOS_DE_ORCADO.has(modo);
  // O orçamento é por competência: contra ele, o realizado é sempre a DRE econômica.
  const regime = regimeBruto === "caixa" && !contraOrcado ? "caixa" : "competencia";
  const outras = empresas.filter((e) => e.id !== companyId);
  const outra = outras.find((e) => e.id === empresa2) ?? outras[0];

  // Modo, regime e a outra empresa no botão "Filtros" (conferência de 30/09):
  // eram um formulário GET com três `<select>` e "Comparar". Cada escolha
  // navega na hora e preserva aba, empresa e mês. O padrão de cada campo é o
  // "sem filtro" (vazio), como o "Em aberto" de /pagar.
  const filtros = (
    <FiltrosDaTela
      className="mb-4"
      campos={[
        {
          chave: "modo",
          rotulo: "Comparação",
          vazioLabel: MODOS[0].rotulo,
          opcoes: modosDisponiveis.filter((m) => m.chave !== MODOS[0].chave).map((m) => ({ value: m.chave, label: m.rotulo })),
        },
        ...(contraOrcado
          ? []
          : [{ chave: "regime", rotulo: "Regime", vazioLabel: "Competência", opcoes: [{ value: "caixa", label: "Caixa" }] }]),
        ...(modo === "empresa" && outras.length > 0
          ? [
              {
                chave: "empresa2",
                rotulo: "Comparar com",
                vazioLabel: outras[0]!.nome,
                opcoes: outras.slice(1).map((e) => ({ value: e.id, label: e.nome })),
              },
            ]
          : []),
      ]}
    />
  );

  let rotuloA = rotuloDaCompetencia(mes);
  let rotuloB = "";
  let atual;
  let comparado;

  let orcamento: OrcamentoAprovado | null = null;
  if (contraOrcado) {
    const { ano, mes: numeroDoMes } = partesDaCompetencia(mes);
    orcamento = (await orcamentosAprovados(tenantId, companyId, [ano])).get(ano) ?? null;
    // Os filtros continuam na tela vazia: sem eles, quem escolheu um modo de
    // orçado sem versão aprovada não tinha como voltar para outro modo.
    if (!orcamento) {
      return (
        <>
          {filtros}
          <EmptyState
            title={`Sem orçamento aprovado para ${ano}`}
            description="O comparativo usa a versão aprovada do ano."
            action={
              <Button href={`/dre/orcamento?empresa=${companyId}&ano=${ano}`} variant="secondary" size="sm">
                <Target size={14} /> Abrir orçamento
              </Button>
            }
          />
        </>
      );
    }
    const meses = modo === "orcado" ? [numeroDoMes] : mesesDoAcumulado(numeroDoMes);
    const periodo = modo === "orcado" ? [mes] : acumuladoDoAno(mes);
    rotuloA = `Realizado ${periodo.length === 1 ? rotuloDaCompetencia(mes) : `jan a ${rotuloDaCompetencia(mes)}`}`;
    rotuloB = `Orçado — ${orcamento.nome}`;
    atual = await resultadoDoPeriodo(tenantId, companyId, periodo, "competencia");
    comparado = resultadoDePorGrupo(porGrupoOrcado(orcamento.grade, meses, orcamento.modelo), { impostosNoEbitda: true, modelo: orcamento.modelo });
  } else if (modo === "empresa") {
    if (!outra)
      return (
        <>
          {filtros}
          <EmptyState title="Não há outra empresa para comparar" />
        </>
      );
    rotuloA = empresas.find((e) => e.id === companyId)?.nome ?? "Empresa";
    rotuloB = outra.nome;
    [atual, comparado] = await Promise.all([
      resultadoDoPeriodo(tenantId, companyId, [mes], regime),
      resultadoDoPeriodo(tenantId, outra.id, [mes], regime),
    ]);
  } else {
    const periodoA = modo === "acumulado" ? acumuladoDoAno(mes) : [mes];
    const periodoB =
      modo === "mes_anterior"
        ? [somarMeses(mes, -1)]
        : modo === "ano_anterior"
          ? [somarMeses(mes, -12)]
          : acumuladoDoAno(somarMeses(mes, -12));
    const nome = (p: string[]) => (p.length === 1 ? rotuloDaCompetencia(p[0]!) : `${rotuloDaCompetencia(p[0]!)} a ${rotuloDaCompetencia(p.at(-1)!)}`);
    rotuloA = nome(periodoA);
    rotuloB = nome(periodoB);
    [atual, comparado] = await Promise.all([
      resultadoDoPeriodo(tenantId, companyId, periodoA, regime),
      resultadoDoPeriodo(tenantId, companyId, periodoB, regime),
    ]);
  }

  const linhas = compararResultados(atual, comparado, undefined, regime === "competencia" ? rotuloEconomico : undefined);

  return (
    <>
      {filtros}
      <TabelaComparada linhas={linhas} rotuloA={rotuloA} rotuloB={rotuloB} />
      <NotaDeFonte>
        Variação sobre o valor absoluto do comparado: despesa que vai de −100 para −150 aparece como −50%, piora.
        {regime === "caixa" && " Caixa só com lançamentos do Connect, sem o import do Omie."}
        {contraOrcado
          ? " Contra o orçado, o realizado é a DRE econômica (competência) da empresa inteira, e o orçado é a versão aprovada do ano, pelo mesmo motor de linhas — verde é melhor que o orçado (receita acima, despesa abaixo)."
          : comOrcamento
            ? " Realizado × orçado está nos dois últimos modos."
            : ""}
      </NotaDeFonte>
    </>
  );
}

// ─── Forecast ───────────────────────────────────────────────────────────────

export async function AbaForecast({ tenantId, companyId, mes, metodo: metodoBruto }: Base & { metodo?: string }) {
  const metodo: MetodoDeProjecao = METODOS_DE_PROJECAO.find((m) => m.chave === metodoBruto)?.chave ?? "tendencia";
  const janela = competenciasAte(mes, 12);
  const futuros = Array.from({ length: 6 }, (_, i) => somarMeses(mes, i + 1));
  const [serie, titulos, comOrcamento] = await Promise.all([
    serieEconomica(tenantId, companyId, janela),
    titulosEmAberto({ tenantId, companyIds: [companyId] }),
    orcamentoLigado(tenantId),
  ]);

  // O histórico começa no primeiro mês com lançamento. Zeros de antes de a
  // empresa existir no Connect puxariam a tendência para cima sem motivo.
  const inicio = janela.findIndex((c) => serie.get(c)!.lancamentos > 0);
  const historico = inicio < 0 ? [] : janela.slice(inicio);
  if (historico.length < 3) {
    return (
      <EmptyState
        title="Histórico curto demais para projetar"
        description={`São precisos ao menos três meses com lançamento por competência até ${rotuloDaCompetencia(mes)}; há ${historico.length}.`}
      />
    );
  }

  const mesesDoHistorico = historico.map((c) => partesDaCompetencia(c).mes);
  const mesesFuturos = futuros.map((c) => partesDaCompetencia(c).mes);
  const projetar = (code: string) =>
    projetarSerie(
      historico.map((c) => valorDaLinha(serie.get(c)!.resultado, code)),
      metodo,
      futuros.length,
      mesesDoHistorico,
      mesesFuturos
    );
  const modelo = modeloDoResultado(serie.get(historico[0]!)!.resultado);
  const receita = projetar("receita_bruta");
  const operacional = projetar(modelo.linhaOperacional);
  const resultado = projetar(modelo.linhaDoResultado);
  const abertos = abertosPorMes(titulos, futuros);

  // O orçado de cada mês mostrado, da versão aprovada do ano dele — a janela
  // atravessa a virada do ano, então são até dois orçamentos.
  const mostrados = [...historico.slice(-3), ...futuros];
  const orcamentos = comOrcamento
    ? await orcamentosAprovados(tenantId, companyId, mostrados.map((c) => partesDaCompetencia(c).ano))
    : new Map<number, OrcamentoAprovado>();
  const orcadoDoMes = (c: string, code: string): number | null => {
    const { ano, mes: m } = partesDaCompetencia(c);
    const o = orcamentos.get(ano);
    return o ? valorDaLinha(resultadoDePorGrupo(porGrupoOrcado(o.grade, [m], o.modelo), { impostosNoEbitda: true, modelo: o.modelo }), code) : null;
  };
  const temOrcado = orcamentos.size > 0;
  const celulaOrcada = (c: string, code: string) => {
    const v = orcadoDoMes(c, code);
    return <td className="py-2 pr-3 text-right tabular-nums text-fg-secondary">{v === null ? "—" : moeda(v)}</td>;
  };

  return (
    <>
      {/* O método de projeção no botão "Filtros" — era uma fileira de pílulas
          (conferência de 30/09). A tendência é o padrão, sem parâmetro. */}
      <FiltrosDaTela
        className="mb-4"
        campos={[
          {
            chave: "metodo",
            rotulo: "Método",
            vazioLabel: METODOS_DE_PROJECAO[0]!.rotulo,
            opcoes: METODOS_DE_PROJECAO.slice(1).map((m) => ({ value: m.chave, label: m.rotulo })),
          },
        ]}
      />
      <div className="overflow-x-auto border border-border rounded-lg bg-surface shadow-xs">
        <table className="w-full min-w-[680px] text-ui">
          <thead>
            <tr className={CABECALHO}>
              <th className={`${TH} pl-4`}>Mês</th>
              <th className={`${TH} text-right`}>Receita bruta</th>
              {temOrcado && <th className={`${TH} text-right`}>Receita orçada</th>}
              <th className={`${TH} text-right`}>Resultado operacional</th>
              <th className={`${TH} text-right`}>Resultado do período</th>
              {temOrcado && <th className={`${TH} text-right`}>Resultado orçado</th>}
              <th className={`${TH} pr-4 text-right`}>Títulos em aberto (líquido)</th>
            </tr>
          </thead>
          <tbody>
            {historico.slice(-3).map((c) => {
              const r = serie.get(c)!.resultado;
              return (
                <tr key={c} className="border-b border-border-soft text-fg-muted">
                  <td className="py-2 pl-4 pr-3">
                    {rotuloDaCompetencia(c)} <span className="text-micro">realizado</span>
                  </td>
                  <td className="py-2 pr-3 text-right tabular-nums">{moeda(valorDaLinha(r, "receita_bruta"))}</td>
                  {temOrcado && celulaOrcada(c, "receita_bruta")}
                  <td className="py-2 pr-3 text-right tabular-nums">{moeda(valorDaLinha(r, linhaOperacionalDe(r)))}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{moeda(valorDaLinha(r, linhaDeResultadoDe(r)))}</td>
                  {temOrcado && celulaOrcada(c, modelo.linhaDoResultado)}
                  <td className="py-2 pr-4 text-right">—</td>
                </tr>
              );
            })}
            {futuros.map((c, i) => (
              <tr key={c} className="border-b border-border-soft">
                <td className="py-2 pl-4 pr-3 font-medium">{rotuloDaCompetencia(c)}</td>
                <td className="py-2 pr-3 text-right tabular-nums">{moeda(receita[i]!)}</td>
                {temOrcado && celulaOrcada(c, "receita_bruta")}
                <td className={`py-2 pr-3 text-right tabular-nums ${tomDoValor(operacional[i]!)}`}>{moeda(operacional[i]!)}</td>
                <td className={`py-2 pr-3 text-right tabular-nums ${tomDoValor(resultado[i]!)}`}>{moeda(resultado[i]!)}</td>
                {temOrcado && celulaOrcada(c, modelo.linhaDoResultado)}
                <td className="py-2 pr-4 text-right tabular-nums">{moeda(abertos.get(c)!)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <NotaDeFonte>
        Projeção determinística sobre {historico.length} meses de competência, sem IA. A última coluna não é projeção: é o
        que já está lançado vencendo em cada mês (a receber menos a pagar). Sazonalidade com menos de dois anos de histórico
        pesa um ano só e tende a exagerar o mês atípico.
        {temOrcado
          ? " As colunas orçadas são da versão aprovada do ano de cada mês — travessão onde o ano não tem versão aprovada."
          : comOrcamento
            ? " Com uma versão de orçamento aprovada, o orçado de cada mês aparece ao lado da projeção."
            : ""}
      </NotaDeFonte>
    </>
  );
}

// ─── Cenários ───────────────────────────────────────────────────────────────

export async function AbaCenarios({ tenantId, companyId, mes }: Base) {
  const { ano, mes: numeroDoMes } = partesDaCompetencia(mes);
  const [serie, comOrcamento] = await Promise.all([serieEconomica(tenantId, companyId, [mes]), orcamentoLigado(tenantId)]);
  const dre = serie.get(mes)!;
  const modelo = modeloDoResultado(dre.resultado);
  const orcamento = comOrcamento ? (await orcamentosAprovados(tenantId, companyId, [ano])).get(ano) ?? null : null;

  // Duas bases possíveis: o mês real e, com versão aprovada, o orçado do mesmo
  // mês. Sem nenhuma das duas, não há de onde partir.
  const bases = [
    ...(dre.lancamentos > 0 ? [{ chave: "real", rotulo: `Mês real (${rotuloDaCompetencia(mes)})`, porGrupo: dre.resultado.porGrupo }] : []),
    ...(orcamento
      ? [
          {
            chave: "orcamento",
            rotulo: `Orçamento de ${rotuloDaCompetencia(mes)} (${orcamento.nome})`,
            porGrupo: porGrupoOrcado(orcamento.grade, [numeroDoMes], orcamento.modelo),
          },
        ]
      : []),
  ];
  if (bases.length === 0) {
    return (
      <EmptyState
        title={`Sem lançamentos com competência em ${rotuloDaCompetencia(mes)}`}
        description={comOrcamento ? "O cenário parte de um mês real ou do orçamento aprovado do mês — não há nenhum dos dois." : "O cenário parte de um mês real."}
      />
    );
  }
  return (
    <>
      <SimuladorDeCenarios bases={bases} modelo={modelo.codigo} />
      <NotaDeFonte>
        Simulação sobre a DRE econômica de {rotuloDaCompetencia(mes)}
        {orcamento ? " ou sobre o orçado do mês na versão aprovada" : ""}, calculada no navegador e não gravada. O variável
        acompanha a receita ({modelo.simulador.dicaDaReceita.replace(/\.$/, "").toLowerCase()}); outras despesas e outras receitas
        ficam constantes.
        {comOrcamento && !orcamento && ` Com uma versão de orçamento aprovada para ${ano}, dá para partir do orçado.`}
      </NotaDeFonte>
    </>
  );
}

// ─── Indicadores ────────────────────────────────────────────────────────────

const CATEGORIAS: Indicador["categoria"][] = ["Rentabilidade", "Capital de giro", "Caixa", "Risco"];

function valorDoIndicador(i: Indicador): string {
  if (i.valor === null) return "—";
  if (i.formato === "moeda") return moeda(i.valor);
  if (i.formato === "percentual") return percentual(i.valor);
  return dias(i.valor);
}

export async function AbaIndicadores({ tenantId, companyId, mes }: Base) {
  const escopo = { tenantId, companyIds: [companyId] };
  const ultimos = competenciasAte(mes, 3);
  const [serie, titulos, movimentos, saldo] = await Promise.all([
    serieEconomica(tenantId, companyId, [mes]),
    titulosEmAberto(escopo),
    movimentosRealizados(escopo, ultimos),
    saldoBancarioDoEscopo(escopo),
  ]);
  const hojeKey = saoPauloParts(new Date()).dateKey;
  const receber = titulos.filter((t) => t.kind === "RECEBER");
  const soma = (l: { centavos: number }[]) => l.reduce((n, t) => n + t.centavos, 0);
  const ranking = rankingDeContrapartes(
    receber.map((t) => ({
      situacao: t.vencimentoKey < hojeKey ? ("VENCIDA" as const) : ("A_VENCER" as const),
      valorCentavos: t.centavos,
      vencimentoKey: t.vencimentoKey,
      contraparteNome: t.contraparteNome,
    })),
    1
  );

  const indicadores = calcularIndicadores({
    economico: serie.get(mes)!.resultado,
    diasNoMes: diasNoMes(mes),
    aReceberEmAberto: soma(receber),
    aReceberVencido: soma(receber.filter((t) => t.vencimentoKey < hojeKey)),
    aPagarEmAberto: soma(titulos.filter((t) => t.kind === "PAGAR")),
    variacoesDeCaixa: fluxoRealizado(movimentos, ultimos).map((m) => m.saldoDoMes),
    maiorClienteEmAberto: ranking[0]?.emAberto ?? 0,
    saldoBancario: saldo.centavos === null ? null : { centavos: saldo.centavos, atualizadoAteKey: saldo.atualizadoAteKey },
  });

  return (
    <>
      {CATEGORIAS.map((cat) => (
        <section key={cat} className="mb-5">
          <h3 className="text-section font-semibold text-fg mb-2">{cat}</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {indicadores
              .filter((i) => i.categoria === cat)
              .map((i) => (
                // Padding p-4 (eram p-3.5) e o número em 22px (`text-title`, o da
                // FaixaDeTotais) desde 08/10/2026: os 19 e 20px de antes ficavam
                // fora da escala. Cartão próprio, e não a faixa, porque leva a
                // fórmula e a leitura de cada indicador.
                <Card key={i.codigo} className="p-4 flex flex-col gap-1">
                  <p className="text-helper text-fg-muted">{i.rotulo}</p>
                  <p className={`text-title font-semibold tabular-nums ${i.valor === null ? "text-fg-muted" : ""}`}>{valorDoIndicador(i)}</p>
                  <p className="text-micro text-fg-muted font-mono">{i.formula}</p>
                  <p className="text-micro text-fg-muted">{i.leitura}</p>
                  {i.motivo && <p className="text-micro italic text-warning-fg">{i.motivo}</p>}
                </Card>
              ))}
          </div>
        </section>
      ))}
      <NotaDeFonte>
        Rentabilidade pela competência de {rotuloDaCompetencia(mes)}. Prazos, capital de giro e risco pela posição em aberto
        de hoje. Endividamento, ROE e estoque dependem de balanço, que o Connect não tem.
      </NotaDeFonte>
    </>
  );
}

// ─── CFO ────────────────────────────────────────────────────────────────────

/** Um ícone por pergunta, para a lista se ler de relance. */
const ICONE_DA_PERGUNTA: Record<ChaveDaPergunta, React.ReactNode> = {
  margem_caiu: <Percent />,
  lucro_x_caixa: <ArrowLeftRight />,
  despesa_cresceu: <TrendingUp />,
  queda_operacional: <BarChart3 />,
  caixa_60_dias: <CalendarClock />,
  reduzir_despesas: <Scissors />,
  cliente_risco: <ShieldAlert />,
};

export async function AbaCfo({ tenantId, companyId, mes, pergunta }: Base & { pergunta?: string }) {
  const chave = PERGUNTAS_DO_CFO.find((p) => p.chave === pergunta)?.chave as ChaveDaPergunta | undefined;
  const href = (p: string) => `/dre/analises?aba=cfo&empresa=${companyId}&mes=${mes}&pergunta=${p}`;

  let resposta = null;
  if (chave) {
    const anterior = somarMeses(mes, -1);
    const [serie, reconciliacao, titulos, saldo] = await Promise.all([
      serieEconomica(tenantId, companyId, [anterior, mes]),
      dadosDaReconciliacao(tenantId, companyId, mes),
      titulosEmAberto({ tenantId, companyIds: [companyId] }),
      saldoBancarioDoEscopo({ tenantId, companyIds: [companyId] }),
    ]);
    const hojeKey = saoPauloParts(new Date()).dateKey;
    const projecao = projecaoPorJanela(titulos, hojeKey, [60]);
    const receber = titulos.filter((t) => t.kind === "RECEBER");
    const ranking = rankingDeContrapartes(
      receber.map((t) => ({
        situacao: t.vencimentoKey < hojeKey ? ("VENCIDA" as const) : ("A_VENCER" as const),
        valorCentavos: t.centavos,
        vencimentoKey: t.vencimentoKey,
        contraparteNome: t.contraparteNome,
      })),
      10
    );
    resposta = responderAoCfo(chave, {
      competencia: mes,
      atual: serie.get(mes)!.resultado,
      anterior: serie.get(anterior)!.resultado,
      reconciliacao: reconciliarLucroCaixa(reconciliacao.conjuntos, reconciliacao.mapeamento, {
        impostosNoEbitda: true,
        modelo: reconciliacao.modelo,
      }),
      proximos60: projecao.janelas[0]!,
      vencidos: projecao.vencidos,
      aReceber: ranking.map((r) => ({ nome: r.contraparteNome, emAberto: r.emAberto, vencido: r.vencido })),
      aReceberTotal: receber.reduce((n, t) => n + t.centavos, 0),
      saldoBancario: saldo.centavos === null ? null : { centavos: saldo.centavos, atualizadoAteKey: saldo.atualizadoAteKey },
    });
  }

  return (
    <>
      {/* As perguntas eram pílulas redondas (até 30/09). Cada uma troca a
          resposta inteira — é aba, não filtro —, mas sete perguntas longas numa
          fileira de abas passavam da largura da tela e sumiam na rolagem. Aqui
          viram abas na vertical, à esquerda da resposta, com o mesmo desenho
          da aba do Connect (texto, e o fio azul na ativa). */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,300px)_minmax(0,1fr)] items-start">
        <nav aria-label="Perguntas do CFO" className="flex flex-col border-l border-border">
          {PERGUNTAS_DO_CFO.map((p) => {
            const ativa = p.chave === chave;
            return (
              <Link
                key={p.chave}
                href={href(p.chave)}
                aria-current={ativa ? "page" : undefined}
                className={`relative flex items-start gap-2 pl-3.5 pr-2 py-2 rounded-r-md text-ui leading-snug transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/40 ${
                  ativa ? "text-brand font-medium" : "text-fg-secondary hover:text-fg hover:bg-surface-hover"
                }`}
              >
                {ativa && <span aria-hidden className="absolute -left-px top-1.5 bottom-1.5 w-[2px] rounded-full bg-brand" />}
                <span className="mt-0.5 flex-shrink-0 [&>svg]:w-4 [&>svg]:h-4">{ICONE_DA_PERGUNTA[p.chave]}</span>
                {p.rotulo}
              </Link>
            );
          })}
        </nav>

        <div className="min-w-0">
          {!resposta && (
            <Card className="p-5">
              <p className="text-ui text-fg-muted">Escolha uma pergunta para ver o diagnóstico de {rotuloDaCompetencia(mes)}.</p>
            </Card>
          )}

          {resposta && (
            <Card className="p-5 flex flex-col gap-4">
              <div className="flex items-start justify-between gap-3">
                <h3 className="text-card-title font-semibold text-fg">{resposta.titulo}</h3>
                {/* A prioridade na bandeira da escala do Connect (MEL-1067,
                    04/12/2026): era um Badge com Alta em vermelho e Baixa em
                    verde, a cor de "ok". */}
                <span className="shrink-0 inline-flex items-center gap-1.5 text-ui text-fg-muted">
                  Prioridade <Prioridade nivel={NIVEL_DA_DRE[resposta.prioridade]} />
                </span>
              </div>
              <Secao titulo="Diagnóstico" texto={resposta.diagnostico} />
              {resposta.evidencias.length > 0 && (
                <div>
                  <p className="c41-rotulo mb-1">Evidências</p>
                  <ul className="flex flex-col gap-0.5 text-ui text-fg-secondary">
                    {resposta.evidencias.map((e) => (
                      <li key={e}>· {e}</li>
                    ))}
                  </ul>
                </div>
              )}
              <div className="grid gap-4 sm:grid-cols-3">
                <Secao titulo="Causa provável" texto={resposta.causaProvavel} />
                <Secao titulo="Impacto" texto={resposta.impacto} />
                <Secao titulo="Recomendação" texto={resposta.recomendacao} />
              </div>
              {resposta.planoDeAcao.length > 0 && (
                <div>
                  <p className="c41-rotulo mb-1">Plano de ação</p>
                  <ol className="list-decimal pl-5 text-ui flex flex-col gap-0.5">
                    {resposta.planoDeAcao.map((p) => (
                      <li key={p}>{p}</li>
                    ))}
                  </ol>
                </div>
              )}
              {/* Era link de texto no pé do cartão; é ação, então é botão (30/09). */}
              <div>
                <Button
                  href={resposta.origem.href.includes("empresa=") ? resposta.origem.href : `${resposta.origem.href}${resposta.origem.href.includes("?") ? "&" : "?"}empresa=${companyId}`}
                  variant="secondary"
                  size="sm"
                >
                  Ver de onde vem: {resposta.origem.rotulo} <ArrowRight size={14} />
                </Button>
              </div>
            </Card>
          )}
        </div>
      </div>

      <NotaDeFonte>
        Perguntas fixas, com resposta calculada sobre os dados do mês — nenhuma chamada a IA externa, e nada é alterado.
        Toda frase sai de um número que a tela de origem mostra.
      </NotaDeFonte>
    </>
  );
}

function Secao({ titulo, texto }: { titulo: string; texto: string }) {
  return (
    <div>
      <p className="c41-rotulo mb-1">{titulo}</p>
      <p className="text-ui text-fg">{texto}</p>
    </div>
  );
}
