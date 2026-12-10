import Link from "next/link";
import { Building2, Calculator, ChartLine, FileSignature, Gift, Landmark, Palmtree, Plus, Sheet, UsersRound } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { Selo } from "@/components/ui/Selo";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { PilulaDeCompetencia } from "@/components/shared/PilulasDeData";
import { Secao } from "@/components/dp2/Secao";
import { ModalDoDp2 } from "@/components/dp2/ModalDoDp2";
import { CamposDaTabela, type TipoDaTabela, type VigentesDasTabelas } from "@/components/dp2/FormularioDeTabela";
import { abrirTelaDoModulo, podeNoModulo } from "@/lib/auth/modulo";
import { tabelasDoEscritorio } from "@/lib/dp2/servidor";
import { CENARIOS, calcularExemplos, exemploDaFormula, formulasDoTema, rubricasDaFormula, TEMAS, type TemaDaFormula } from "@/lib/dp2/formulas";
import { tabelaVigente, tabelasDaCompetencia, TIPOS_DE_TABELA, type DadosDaTabela } from "@/lib/dp2/tabelas";
import { mesAtual, nomeDaCompetencia } from "@/lib/dp2/tela";
import { num, reais } from "@/lib/dp2/formato";
import { salvarTabelaAction } from "../actions";
import { TabelasOficiais } from "./TabelasOficiais";

const ICONE: Record<TemaDaFormula | "TABELAS", React.ReactNode> = {
  MENSAL: <Calculator />,
  IMPOSTOS: <Landmark />,
  ENCARGOS: <Building2 />,
  MEDIAS: <ChartLine />,
  FERIAS: <Palmtree />,
  DECIMO: <Gift />,
  RESCISAO: <FileSignature />,
  SEM_VINCULO: <UsersRound />,
  TABELAS: <Sheet />,
};

/** A vigente de cada tabela no texto dos campos, para a janela de gravar começar com ela (TAB2). */
function vigentesNosCampos(mes: string, doEscritorio: Awaited<ReturnType<typeof tabelasDoEscritorio>>): VigentesDasTabelas {
  const inss = tabelaVigente("INSS", mes, doEscritorio)?.dados as DadosDaTabela["INSS"] | undefined;
  const irrf = tabelaVigente("IRRF", mes, doEscritorio)?.dados as DadosDaTabela["IRRF"] | undefined;
  const sm = tabelaVigente("SALARIO_MINIMO", mes, doEscritorio)?.dados as DadosDaTabela["SALARIO_MINIMO"] | undefined;
  const sf = tabelaVigente("SALARIO_FAMILIA", mes, doEscritorio)?.dados as DadosDaTabela["SALARIO_FAMILIA"] | undefined;
  return {
    INSS: inss ? { faixas: inss.faixas.map((f) => `${reais(f.ate)}; ${num(f.aliquota)}`).join("\n") } : null,
    IRRF: irrf
      ? {
          faixas: irrf.faixas.map((f) => `${f.ate === null ? "" : reais(f.ate)}; ${num(f.aliquota)}; ${reais(f.deducao)}`).join("\n"),
          deducaoDependente: reais(irrf.deducaoDependente),
          descontoSimplificado: reais(irrf.descontoSimplificado),
          minimoRetencao: reais(irrf.minimoRetencao),
          reducao: irrf.reducao
            ? {
                isentoAte: reais(irrf.reducao.isentoAte),
                reducaoMaxima: reais(irrf.reducao.reducaoMaxima),
                ate: reais(irrf.reducao.ate),
                constante: reais(irrf.reducao.constante),
                fator: num(irrf.reducao.fator),
                noDecimo: irrf.reducao.noDecimo,
              }
            : null,
        }
      : null,
    SALARIO_MINIMO: sm ? { valor: reais(sm.valor) } : null,
    SALARIO_FAMILIA: sf ? { limite: reais(sf.limite), cota: reais(sf.cota) } : null,
  };
}

/**
 * Apoio › Cálculos (18/11/2026, funcionalidade-778): todas as fórmulas que o
 * motor do DP usa, com um exemplo que sai da memória do próprio motor e as
 * tabelas da competência. O conteúdo mora em `src/lib/dp2/formulas.ts`.
 *
 * Desde 09/12/2026 (MEL-1280, escolhas X2, CA1, CA2, TAB1 e TAB2 da página de
 * opções do DP):
 * - as tabelas oficiais moram aqui, na aba Tabelas (`?aba=tabelas`): o item
 *   "Tabelas oficiais" saiu do menu e /dp2/tabelas leva para cá. A vigente
 *   aberta em tabela, as anteriores recolhidas, e "+ Gravar tabela do
 *   escritório" (quem gere o módulo de tabelas) abre a janela com as faixas na
 *   grade editável, a vigente copiada;
 * - cada fórmula é um recolhível fechado com o nome e a conta na linha; aberto,
 *   o detalhe, as rubricas, a base legal e o exemplo do motor.
 */
export default async function CalculosDoDp2({ searchParams }: { searchParams: Promise<{ mes?: string; aba?: string; tema?: string; gravar?: string; tipo?: string }> }) {
  const params = await searchParams;
  const { ctx } = await abrirTelaDoModulo("dp2_calculos");
  const mes = /^\d{4}-\d{2}$/.test(params.mes ?? "") ? params.mes! : mesAtual();
  const [ano, m] = mes.split("-").map(Number);
  // `?aba=` desde 09/12/2026; o `?tema=` dos links antigos continua abrindo a mesma aba.
  const pedida = (params.aba ?? params.tema ?? "").toUpperCase();
  const aba: TemaDaFormula | "TABELAS" = pedida === "TABELAS" || TEMAS.some((t) => t.tema === pedida) ? (pedida as TemaDaFormula | "TABELAS") : "MENSAL";

  const doEscritorio = await tabelasDoEscritorio(ctx.tenantId);
  const tab = tabelasDaCompetencia(mes, doEscritorio);
  // A mesma permissão de antes na tela de tabelas (e a da ação): quem gere o módulo de tabelas oficiais.
  const podeGravarTabela = await podeNoModulo(ctx, "dp2_tabelas", "gerir");
  const href = (t: string) => `/dp2/calculos?mes=${mes}&aba=${t.toLowerCase()}`;
  const abas = [
    ...TEMAS.map((t) => ({ chave: t.tema, rotulo: t.aba, href: href(t.tema), icone: ICONE[t.tema] })),
    { chave: "TABELAS", rotulo: "Tabelas", href: href("TABELAS"), icone: ICONE.TABELAS, dica: "As tabelas oficiais: INSS, IRRF, salário mínimo e salário-família." },
  ];

  let conteudo: React.ReactNode;
  if (aba === "TABELAS") {
    conteudo = (
      <div className="flex flex-col gap-5">
        <TabelasOficiais competencia={mes} doEscritorio={doEscritorio} />
        <Secao titulo="Os cenários dos exemplos" apoio="Cada exemplo das abas sai do motor rodando estes cenários com as tabelas acima. Monte o mesmo na Domínio para comparar.">
          <dl className="flex flex-col gap-3">
            {CENARIOS.map((c) => (
              <div key={c.nome}>
                <dt className="text-label font-medium">{c.nome}</dt>
                <dd className="text-ui text-fg-muted">{c.descricao}</dd>
              </div>
            ))}
          </dl>
        </Secao>
      </div>
    );
  } else if (!tab.ok) {
    conteudo = (
      <Aviso tom="perigo">
        Faltam tabelas para {nomeDaCompetencia(ano, m)}: {tab.faltam.join(", ")}. Escolha outra competência ou grave a tabela na{" "}
        <Link href={href("TABELAS")} className="underline">
          aba Tabelas
        </Link>
        .
      </Aviso>
    );
  } else {
    const t = TEMAS.find((x) => x.tema === aba)!;
    const exemplos = calcularExemplos(mes, tab.tabelas);
    const formulas = formulasDoTema(t.tema);
    conteudo = (
      <Secao titulo={t.titulo} apoio={t.apoio} contagem={formulas.length}>
        <div className="flex flex-col gap-2">
          {formulas.map((f) => {
            const rubricas = rubricasDaFormula(f);
            const linhas = exemploDaFormula(f, exemplos);
            return (
              <div key={f.id} id={f.id}>
                <BlocoRecolhivel
                  titulo={
                    <>
                      {f.nome}
                      <span className="ml-2 font-normal text-fg-muted">{f.conta}</span>
                    </>
                  }
                >
                  <div className="flex flex-col gap-3">
                    {f.detalhe && <p className="text-ui text-fg">{f.detalhe}</p>}
                    <div className="flex flex-wrap items-center gap-2 text-helper text-fg-muted">
                      {rubricas.map((r) => (
                        <Selo key={r} tom="neutro">
                          {r}
                        </Selo>
                      ))}
                      <span>{f.baseLegal}</span>
                    </div>
                    {linhas.length > 0 && (
                      <div>
                        <h3 className="c41-rotulo mb-1">Exemplo calculado pelo motor · {nomeDaCompetencia(ano, m)}</h3>
                        <ul className="text-ui tabular-nums space-y-0.5 break-words">
                          {linhas.map((l, i) => (
                            <li key={i}>{l}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </BlocoRecolhivel>
              </div>
            );
          })}
        </div>
      </Secao>
    );
  }

  const fecharHref = href("TABELAS");
  const tipoPedido = (params.tipo ?? "").toUpperCase();
  const janela =
    aba === "TABELAS" && podeGravarTabela && params.gravar === "1" ? (
      <ModalDoDp2 titulo="Gravar tabela do escritório" apoio="Quando a lei muda antes do Connect: na mesma vigência, a do escritório vale no cálculo de todas as empresas." acao={salvarTabelaAction} rotulo="Gravar tabela" fecharHref={fecharHref}>
        <CamposDaTabela
          vigentes={vigentesNosCampos(mes, doEscritorio)}
          tipoInicial={(TIPOS_DE_TABELA as readonly string[]).includes(tipoPedido) ? (tipoPedido as TipoDaTabela) : "INSS"}
        />
      </ModalDoDp2>
    ) : null;

  return (
    <PageContainer>
      <PageHeader
        title="Cálculos"
        subtitle={`Fórmulas do DP · ${nomeDaCompetencia(ano, m)}`}
        // A pílula de Competência no cabeçalho, como nas telas de tributos (08/12/2026, MEL-1214): era o mês solto numa linha própria.
        action={
          <div className="flex flex-wrap items-center gap-2">
            <PilulaDeCompetencia intervalo={false} de={mes} nomeDe="mes" ligada />
            {aba === "TABELAS" && podeGravarTabela && (
              <Button href={`${fecharHref}&gravar=1`} scroll={false}>
                <Plus size={14} aria-hidden="true" />
                Gravar tabela do escritório
              </Button>
            )}
          </div>
        }
      />
      <AbasDeLink abas={abas} ativa={aba} aria-label="Temas dos cálculos" />
      {conteudo}
      {janela}
    </PageContainer>
  );
}
