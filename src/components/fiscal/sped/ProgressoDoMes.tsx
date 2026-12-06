import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { Calculator, FileCheck2, FileText, ListChecks, Send } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { Selo } from "@/components/ui/Selo";
import { PageContainer } from "@/components/shared/PageContainer";
import { SkeletonBlocks } from "@/components/shared/SkeletonParts";
import { CoberturaDoMesDaEmpresa, CoberturaNoAno } from "@/components/fiscal/motor/CoberturaDoMes";
import { ApurarCobertura } from "@/components/fiscal/motor/EscritasDocumentos";
import { EmpresaDaTela } from "@/components/empresas/EmpresaDaTela";
import { EscolhaAEmpresa, FiltroDaEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { podeNoModulo } from "@/lib/auth/modulo";
import { doMotor } from "@/lib/fiscal/motor/leitura";
import { escritaNaTela } from "@/lib/fiscal/motor/permissoes";
import { hrefDoMotor } from "@/lib/fiscal/motor/url";
import { CAMINHO_DO_ENVIO } from "@/lib/fiscal/motor/enviarEEntrega";
import { hrefDoSped } from "@/lib/fiscal/sped/etapas";
import { escolherEmpresaDoMes, motorDaEmpresa } from "@/lib/fiscal/sped/mesDoFiscal";
import { carregarBase, ErroFiscal, prepararTelaLocal, type BaseLocal } from "@/lib/fiscal/sped/local/servidor";
import { geracoesDaTela } from "@/lib/fiscal/sped/local/geracao";
import { etapasDoMes, hrefDoExecutar, hrefDoProgresso, type ChaveDaEtapa, type EntradaDoProgresso } from "@/lib/fiscal/sped/progresso";
import { CAMINHO_DAS_QUESTOES, MODULO_DAS_QUESTOES, resumoDasQuestoes } from "@/lib/fiscal/sped/questoes";
import { lerQuestoes } from "@/lib/fiscal/sped/questoesServidor";
import { PeriodoLocalSped } from "./PeriodoLocalSped";
import { SeloDoAgente } from "./SeloDoAgente";
import { ExtracoesDoMes } from "./ExtracoesDoMes";
import { QuestoesDoMes } from "./QuestoesDoMes";

const ICONE: Record<ChaveDaEtapa, ReactNode> = {
  documentos: <FileText aria-hidden className="size-4 text-fg-muted" />,
  classificacao: <ListChecks aria-hidden className="size-4 text-fg-muted" />,
  apuracao: <Calculator aria-hidden className="size-4 text-fg-muted" />,
  sped: <FileCheck2 aria-hidden className="size-4 text-fg-muted" />,
  entrega: <Send aria-hidden className="size-4 text-fg-muted" />,
};

/** Uma coluna por etapa no computador (classes por extenso: o Tailwind não lê classe montada). */
const COLUNAS_DAS_ETAPAS: Record<number, string> = { 1: "lg:grid-cols-1", 2: "lg:grid-cols-2", 3: "lg:grid-cols-3", 4: "lg:grid-cols-4", 5: "lg:grid-cols-5" };

/** A escrituração do Connect da empresa no mês, para Classificação e Apuração; `null` sem o módulo ou sem acesso. */
async function escrituracaoDoMes(empresaId: string, competencia: string, modulos: string[]): Promise<BaseLocal | null> {
  const aba = modulos.includes("fiscal_classificacao") ? "classificacao" : modulos.includes("fiscal_icms_ipi") ? "apuracao" : null;
  if (!aba) return null;
  try {
    const tela = await prepararTelaLocal({ empresa: empresaId, competencia, obrigacao: "icms_ipi" }, aba);
    if (tela.empresa?.id !== empresaId || !tela.contexto) return null;
    return await carregarBase(tela);
  } catch (err) {
    if (err instanceof ErroFiscal) return null;
    throw err;
  }
}

/** As questões do mês; se a leitura cair, o Progresso abre sem o cartão (ele é apoio, não a tela). */
async function questoesDoMes(tenantId: string, recorte: Parameters<typeof lerQuestoes>[1]) {
  try {
    return await lerQuestoes(tenantId, recorte);
  } catch (err) {
    console.error("[fiscal/progresso] questões do mês", err);
    return null;
  }
}

/**
 * O Progresso do mês: a empresa da faixa "Trabalhando em" e a competência do
 * alto, uma empresa por vez, como no SPED Generator.
 *
 * Desde 06/12/2026 (MEL-1132, seções 5 e 7, alternativa A) é também a Cobertura
 * e as Questões fiscais do mês, na ordem em que o mês é acompanhado:
 * 1. no alto, o que chegou de cada tipo de documento contra o mês anterior,
 *    com o "Apurar cobertura" (era a tela Cobertura);
 * 2. as etapas numa faixa, cada uma levando à sua tela; a Entrega diz quantas
 *    questões abertas a travam;
 * 3. as Questões do mês, com "Nova questão" e o Responder/Reabrir;
 * 4. embaixo, as extrações do mês e os 12 meses do ano, que leem mais do motor
 *    e por isso chegam depois (Suspense com esqueleto), sem segurar o alto.
 * As instâncias da extração e os agentes do motor são da TI e não aparecem; do
 * agente fica só o selo.
 */
export async function ProgressoDoMes({ params }: { params: Record<string, string | string[] | undefined> }) {
  const { ctx, modulos, empresa, escolha, foco, competencia } = await escolherEmpresaDoMes(params);
  const filtro = <FiltroDaEmpresa foco={foco}><PeriodoLocalSped competencia={competencia} mensal /></FiltroDaEmpresa>;
  if (!empresa) return <PageContainer><PageHeader title="Progresso" />{filtro}<EscolhaAEmpresa escolha={escolha} /></PageContainer>;

  const tem = (m: string) => modulos.includes(m);
  const recorte = { empresa: empresa.id, competencia };
  const [doMotor_, base, geracoes] = await Promise.all([
    motorDaEmpresa(ctx.tenantId, empresa, competencia),
    escrituracaoDoMes(empresa.id, competencia, modulos),
    tem("fiscal_operacao") ? geracoesDaTela(ctx.tenantId, empresa, competencia) : Promise.resolve(null),
  ]);
  const { motor, contexto, estabelecimento } = doMotor_;
  // As questões moram no Connect, mas a gravação confere a raiz no alcance do motor: sem o motor, o cartão fica de fora.
  const comQuestoes = !!motor && tem(MODULO_DAS_QUESTOES);
  const [cobertura, arquivos, questoes, podeQuestoes, escrita] = await Promise.all([
    motor && estabelecimento ? doMotor(() => motor.cliente.obterCobertura(contexto.raiz, estabelecimento.id, competencia)) : Promise.resolve(null),
    motor && estabelecimento ? doMotor(() => motor.cliente.listarArquivos(contexto.raiz, { competencia, cnpj: empresa.cnpj, obrigacao: "icms_ipi", apenas_considerados: true, limite: 5 })) : Promise.resolve(null),
    comQuestoes ? questoesDoMes(ctx.tenantId, { raiz: contexto.raiz, companyId: empresa.id, competencia }) : Promise.resolve(null),
    comQuestoes ? podeNoModulo(ctx, MODULO_DAS_QUESTOES, "agir") : Promise.resolve(false),
    motor && estabelecimento && tem("fiscal_acervo") ? escritaNaTela(ctx, motor, "fiscal_acervo") : Promise.resolve(null),
  ]);

  const coberturaDoMes = cobertura?.dados ? { registro: cobertura.dados.registro, semaforo: cobertura.dados.avaliacao?.semaforo ?? null } : null;
  const arquivo = arquivos?.dados?.itens[0] ?? null;
  const geracaoIcms = geracoes?.geracoes.find((g) => g.obrigacao === "icms_ipi") ?? null;
  const questoesQueTravam = questoes ? resumoDasQuestoes(questoes.questoes).bloqueiam : 0;
  const aqui = hrefDoProgresso(recorte);

  const entrada: EntradaDoProgresso = {
    documentos: {
      cobertura: coberturaDoMes,
      escriturados: base ? base.documentos.filter((d) => !d.cancelado).length : null,
      acervoSemItens: base ? base.acervo.filter((d) => d.situation !== "CANCELADA").length : null,
      // A cobertura está aqui mesmo, no alto: a etapa abre o acervo do mês.
      href: tem("fiscal_acervo") && contexto ? hrefDoMotor("/sped-fiscal/motor/documentos", contexto) : tem("fiscal_documentos") ? "/documentos-fiscais" : null,
    },
    ...(base && tem("fiscal_classificacao") ? { classificacao: { aDecidir: base.produtos.filter((p) => !p.decidido).length, decididos: base.produtos.filter((p) => p.decidido).length, href: hrefDoSped("classificacao", recorte) } } : {}),
    ...(base && tem("fiscal_icms_ipi") ? { apuracao: { documentos: base.documentos.filter((d) => !d.cancelado).length, pendencias: base.icms.pendencias.length, recolher: base.icms.tributos.find((t) => t.tributo === "icms")?.recolher ?? null, href: hrefDoSped("apuracao", recorte) } } : {}),
    ...(tem("fiscal_operacao") || tem("fiscal_entregas") ? { sped: {
      geracao: geracaoIcms,
      revisaoAtual: base?.revisao ?? null,
      arquivo,
      href: geracaoIcms || !arquivo ? (tem("fiscal_operacao") ? hrefDoExecutar(recorte) : null) : tem("fiscal_entregas") && contexto ? hrefDoMotor("/sped-fiscal/motor/entregas", contexto) : null,
    } } : {}),
    ...(tem("fiscal_entregas") && motor && estabelecimento ? { entrega: { arquivo, href: hrefDoMotor("/sped-fiscal/motor/entregas", contexto, { aba: "entregas" }), questoesQueTravam } } : {}),
  };
  const etapas = etapasDoMes(entrada);

  const apurar = escrita?.visivel && contexto && estabelecimento
    ? <ApurarCobertura raiz={contexto.raiz} estabelecimentoId={estabelecimento.id} competencia={competencia} permissao={escrita} hrefFila={tem("fiscal_operacao") ? hrefDoExecutar(recorte, "execucoes") : null} secundario />
    : null;
  const acoes = geracoes || apurar ? <div className="flex flex-wrap items-start justify-end gap-3">{geracoes && <SeloDoAgente agente={geracoes.agente} />}{apurar}</div> : undefined;
  const chave = `${empresa.id}:${competencia}`;

  const conteudo = <PageContainer>
    <PageHeader title="Progresso" action={acoes} />
    {filtro}
    <div className="space-y-5">
      <CoberturaDoMesDaEmpresa competencia={competencia} leitura={cobertura} motivo={motor && estabelecimento ? null : doMotor_.motivo}
        hrefEnviar={tem("fiscal_acervo") && contexto ? hrefDoMotor(CAMINHO_DO_ENVIO, contexto) : null} hrefDeNovo={aqui} comApurar={!!apurar} />

      {etapas.length > 0 && <section aria-label={`Etapas do mês de ${empresa.nome}`}>
        <Card className={`grid divide-y divide-border overflow-hidden lg:divide-x lg:divide-y-0 ${COLUNAS_DAS_ETAPAS[etapas.length] ?? "lg:grid-cols-5"}`}>
          {etapas.map((e) => <div key={e.chave} className={`relative flex min-w-0 flex-col items-start gap-1.5 px-4 py-3 ${e.href ? "transition-colors hover:bg-surface-hover" : ""}`.trim()}>
            <span className="flex items-center gap-2 text-ui font-semibold text-fg">
              {ICONE[e.chave]}
              {e.href
                ? <Link href={e.href} className="rounded-sm after:absolute after:inset-0 after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">{e.rotulo}</Link>
                : e.rotulo}
            </span>
            <Selo tom={e.situacao.tom}>{e.situacao.texto}</Selo>
            <span className="text-helper text-fg-secondary">{e.detalhe}</span>
          </div>)}
        </Card>
      </section>}

      {comQuestoes && questoes && <QuestoesDoMes questoes={questoes.questoes} semTabela={questoes.semTabela} pode={podeQuestoes} raiz={contexto.raiz} competencia={competencia}
        empresa={{ id: empresa.id, nome: empresa.nome }} hrefTodas={hrefDoMotor(CAMINHO_DAS_QUESTOES, { raiz: contexto.raiz, estabelecimentoId: null, competencia }, { todas: 1 })} />}

      {motor && <div className="grid gap-5 xl:grid-cols-2">
        <Suspense key={`extracoes:${chave}`} fallback={<SkeletonBlocks blocos={1} linhas={5} />}>
          <ExtracoesDoMes motor={motor} raiz={contexto.raiz} competencia={competencia} hrefDeNovo={aqui}
            hrefErros={tem("fiscal_operacao") ? hrefDoExecutar(recorte, "erros") : null}
            hrefImportacoes={tem("fiscal_acervo") ? hrefDoMotor(CAMINHO_DO_ENVIO, contexto, { aba: "importacoes" }) : null} />
        </Suspense>
        {estabelecimento && <Suspense key={`ano:${chave}`} fallback={<SkeletonBlocks blocos={1} linhas={3} />}>
          <CoberturaNoAno motor={motor} raiz={contexto.raiz} estabelecimentoId={estabelecimento.id} competencia={competencia} hrefDeNovo={aqui}
            hrefDoMes={(c) => hrefDoProgresso({ empresa: empresa.id, competencia: c })} />
        </Suspense>}
      </div>}
    </div>
  </PageContainer>;
  return <EmpresaDaTela empresa={{ nome: empresa.nome, cnpj: empresa.cnpj }}>{conteudo}</EmpresaDaTela>;
}
