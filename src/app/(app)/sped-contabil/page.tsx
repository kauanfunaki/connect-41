import { iconeDaAbaFiscal } from "@/components/fiscal/iconeDaAbaFiscal";
import { Suspense } from "react";
import { abrirTelaDoModulo, podeNoModulo } from "@/lib/auth/modulo";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { EmptyState } from "@/components/ui/EmptyState";
import { Aviso } from "@/components/ui/Aviso";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { FiltroDaEmpresa, EscolhaAEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { FiltroDePeriodo } from "@/components/financeiro/FiltroDePeriodo";
import { escolherEmpresaDaTela } from "@/lib/empresas/ultimaEmpresa";
import { empresasDoSeletor } from "@/lib/financeiro/consultas";
import { competenciaDoInstante, competenciaValida, somarMeses } from "@/lib/financeiro/periodo";
import { empresaContabilVisivel, painelDasSaidas, painelDoContabil, type EmpresaDoContabil } from "@/lib/contabil/servidor";
import { areaContabil, etapaDaSecao, secoesDoGrupo, SECOES_ANTIGAS, SECOES_DO_CONTABIL } from "@/lib/contabil/navegacao";
import { ROTULO_CONTRIBUICOES } from "@/lib/contabil/menu";
import { DeparaWorkspace } from "@/components/contabil/DeparaWorkspace";
import { AreasContribuicoes } from "@/components/contabil/AreasContribuicoes";
import { LimiteDaAreaContabil } from "@/components/contabil/LimiteDaAreaContabil";
import { PagamentosSemNota } from "@/components/contabil/PagamentosSemNota";
import { ContasDosPagamentos } from "@/components/contabil/ContasDosPagamentos";
import { contasDosPagamentos, painelDosPagamentos } from "@/lib/contabil/pagamentosServidor";
import { getPrisma } from "@/lib/prisma";
import { SaidasDoContabil } from "@/components/contabil/SaidasDoContabil";
import { LoteDoAno } from "@/components/contabil/LoteDoAno";
import { oAno } from "@/lib/contabil/anoServidor";
import { ContraADominio } from "@/components/contabil/ContraADominio";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { ArrowUpFromLine, CircleAlert, CircleCheck, FileText, CircleMinus } from "lucide-react";
import type { PainelDoContabil } from "@/lib/contabil/servidor";
import { formatarNumero } from "@/lib/format";
import type { AuthContext } from "@/lib/auth/context";
import { podeExcluir } from "@/lib/auth/papeis";

export const dynamic = "force-dynamic";
const CAMINHO = "/sped-contabil";
type Params = Record<string, string | undefined>;

export default async function SpedDoContabilPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo("contabil_sped");
  const params: Params = Object.fromEntries(Object.entries(await searchParams).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  const mes = competenciaValida(params.mes) ?? somarMeses(competenciaDoInstante(new Date()), -1);
  const aba = params.aba === "contribuicoes" ? "contribuicoes" : "lancamentos";
  // Contribuições segue em seções; de-para e lançamentos viraram etapas
  // (03/11/2026), e o `grupo` antigo da URL deixou de mandar na tela.
  const contribuicoes = aba === "contribuicoes";
  const pedidaNoEndereco = areaContabil(params);
  const pedida = SECOES_ANTIGAS[pedidaNoEndereco] ?? pedidaNoEndereco;
  const secoesValidas = contribuicoes ? secoesDoGrupo("contribuicoes").map(([id]) => id) : SECOES_DO_CONTABIL;
  const secao = (params.secao || params.ver) && secoesValidas.includes(pedida) ? pedida : secoesValidas[0];
  const etapa = contribuicoes ? null : etapaDaSecao(secao);
  const areas = etapa ? etapa.secoes : secoesDoGrupo("contribuicoes");
  // Cada passo é uma tela do menu (18/12/2026, MIG-1085, menu B): o título é o
  // nome do passo no SPED Generator, e a fileira das sete etapas saiu.
  const titulo = contribuicoes ? ROTULO_CONTRIBUICOES : etapa!.rotulo;
  const empresas = await empresasDoSeletor(ctx.tenantId);
  const { escolha, empresa, foco } = await escolherEmpresaDaTela(ctx, params.empresa, empresas, { comFoco: true });
  const companyId = empresa?.id;
  const doContabil = companyId ? await empresaContabilVisivel(ctx, companyId) : null;
  const href = (mudar: Params) => CAMINHO + "?" + new URLSearchParams(Object.fromEntries(Object.entries({ empresa: companyId, mes, aba, secao, ...mudar }).filter(([, v]) => v)) as Record<string, string>);
  const daMatriz = doContabil && doContabil.baseId !== doContabil.id ? empresas.find((e) => e.id === doContabil.baseId)?.nome ?? "Matriz" : null;
  const abas = areas.length > 1 ? <AbasDeLink aria-label={"Seções de " + (etapa?.rotulo ?? titulo)} ativa={secao} abas={areas.map(([id, nome]) => ({ icone: iconeDaAbaFiscal(id, nome), chave: id, rotulo: nome, href: href({ secao: id }) }))} /> : null;
  // No passo 1 os números vêm antes das abas (desenho B do MIG-1085): quem
  // desenha as abas é o conteúdo, depois de carregar a conta do mês.
  const abasNoConteudo = etapa?.chave === "entradas" && !!doContabil;
  return <PageContainer>
    <PageHeader title={titulo} />
    <FiltroDaEmpresa foco={foco}>
      {companyId && <FiltroDePeriodo acao={CAMINHO} mes={mes} extras={{ empresa: companyId, aba, secao }} naFileira />}
    </FiltroDaEmpresa>
    {!abasNoConteudo && abas}
    <div>
      <section className="min-w-0" aria-label={areas.find(([id]) => id === secao)?.[1]}>
        {!doContabil ? empresas.length === 0 ? <EmptyState title="Nenhuma empresa ativa" /> : <EscolhaAEmpresa escolha={escolha} porQue="Selecione a empresa para consultar ou trabalhar nesta área." /> : <LimiteDaAreaContabil key={[aba, secao, companyId, mes, JSON.stringify(params)].join("|")}><Suspense fallback={<div role="status" className="animate-pulse rounded-lg border border-border p-6 text-label text-fg-muted">Carregando esta área…</div>}>
          <Conteudo ctx={ctx} empresa={doContabil} mes={mes} aba={aba} secao={secao} params={params} daMatriz={daMatriz} abas={abasNoConteudo ? abas : null} hrefDe={(secaoDe) => href({ secao: secaoDe })} />
        </Suspense></LimiteDaAreaContabil>}
      </section>
    </div>
  </PageContainer>;
}

async function Conteudo({ ctx, empresa, mes, aba, secao, params, daMatriz, abas, hrefDe }: { ctx: AuthContext; empresa: EmpresaDoContabil; mes: string; aba: string; secao: string; params: Params; daMatriz: string | null; abas: React.ReactNode; hrefDe: (secao: string) => string }) {
  if (aba === "contribuicoes") return <AreasContribuicoes ctx={ctx} empresa={empresa} mes={mes} secao={secao} params={params} />;
  const indisponivel = <Aviso tom="atencao">Não foi possível carregar esta área. Tente novamente. As outras áreas continuam disponíveis.</Aviso>;
  // O passo 1, "O que sobe e o que não sobe" (18/12/2026, MIG-1085, desenho B):
  // a conta do mês no alto e as abas Notas de entrada e Contra a Domínio.
  if (etapaDaSecao(secao).chave === "entradas") {
    const dados = await Promise.all([painelDoContabil(ctx.tenantId, empresa, mes, { sugestoes: false }), podeNoModulo(ctx, "contabil_sped", "agir")]).catch((err) => {
      console.error("[contabil/sped] o que sobe indisponível", err);
      return null;
    });
    if (!dados) return <>{abas}{indisponivel}</>;
    const [painel, podeAgir] = dados;
    return <>
      <FaixaDoQueSobe painel={painel} hrefPendencias={hrefDe("pendencias")} />
      {abas}
      {secao === "dominio"
        ? <ContraADominio key={empresa.id + mes} painel={painel} empresaId={empresa.id} mes={mes} podeAgir={podeAgir} permiteExcluir={podeExcluir(ctx)} />
        : <DeparaWorkspace key={empresa.id + mes + secao + JSON.stringify(params)} painel={painel} empresaId={empresa.id} mes={mes} secao="entradas" filtros={params} podeAgir={podeAgir} permiteExcluir={podeExcluir(ctx)} daMatriz={daMatriz} />}
    </>;
  }
  if (etapaDaSecao(secao).chave === "pagamentos") {
    const pagamentos = await Promise.all([painelDosPagamentos(ctx.tenantId, empresa, mes), podeNoModulo(ctx, "contabil_sped", "agir")]).catch((err) => {
      console.error("[contabil/sped] pagamentos sem nota indisponíveis", err);
      return null;
    });
    if (!pagamentos) return indisponivel;
    return <PagamentosSemNota key={empresa.id + mes + secao} painel={pagamentos[0]} empresaId={empresa.id} mes={mes} secao={secao} podeAgir={pagamentos[1]} permiteExcluir={podeExcluir(ctx)} daMatriz={daMatriz} />;
  }
  if (secao === "lote") {
    // "O ano" (MIG-1085, desenho B): os doze meses do ano da competência escolhida.
    const ano = Number(mes.slice(0, 4));
    const meses = await oAno(ctx.tenantId, empresa, ano, competenciaDoInstante(new Date())).catch((err) => {
      console.error("[contabil/sped] o ano indisponível", err);
      return null;
    });
    if (!meses) return indisponivel;
    return <LoteDoAno empresaId={empresa.id} ano={ano} meses={meses} />;
  }
  if (secao === "saidas") {
    const saidas = await Promise.all([painelDasSaidas(ctx.tenantId, empresa, mes), podeNoModulo(ctx, "contabil_sped", "agir")]).catch((err) => {
      console.error("[contabil/sped] saídas indisponíveis", err);
      return null;
    });
    if (!saidas) return indisponivel;
    return <SaidasDoContabil painel={saidas[0]} empresaId={empresa.id} mes={mes} podeAgir={saidas[1]} />;
  }
  const configuracao = secao === "configuracao";
  const dados = await Promise.all([
    painelDoContabil(ctx.tenantId, empresa, mes, { entradas: !configuracao && secao !== "regras" && secao !== "historicos", sugestoes: secao === "pendencias" }),
    podeNoModulo(ctx, "contabil_sped", "agir"),
    configuracao ? contasDosPagamentos(ctx.tenantId, empresa.baseId) : null,
    configuracao ? getPrisma().contabilContaPagamento.findMany({ where: { tenantId: ctx.tenantId, companyId: empresa.baseId }, select: { chave: true } }) : [],
  ]).catch((err) => {
    console.error("[contabil/sped] área indisponível", err);
    return null;
  });
  if (!dados) return indisponivel;
  const [painel, podeAgir, contasDoModelo, gravadas] = dados;
  return <>
    <DeparaWorkspace key={empresa.id + mes + secao + JSON.stringify(params)} painel={painel} empresaId={empresa.id} mes={mes} secao={secao} filtros={{ ...params, situacao: params.situacao ?? (params.ver === "fora" ? "fora" : undefined) }} podeAgir={podeAgir} permiteExcluir={podeExcluir(ctx)} daMatriz={daMatriz} />
    {contasDoModelo && <div className="mt-4"><ContasDosPagamentos key={empresa.baseId} empresaId={empresa.id} contas={contasDoModelo} gravadas={gravadas.map((g) => g.chave as keyof typeof contasDoModelo)} podeAgir={podeAgir} /></div>}
  </>;
}

const numero = (n: number) => formatarNumero(n, 0);

/** A conta do mês em documentos, no alto do passo 1: entradas = já na Domínio + vão subir + não vão subir + fora. */
function FaixaDoQueSobe({ painel: p, hrefPendencias }: { painel: PainelDoContabil; hrefPendencias: string }) {
  const c = p.conta;
  const naDominio = c.naDominioPeloSped + c.naDominioPeloRelatorio;
  const porTipo = Object.entries(p.conferencia.porTipo).filter(([, n]) => n > 0).map(([t, n]) => `${numero(n)} ${t}`).join(" · ");
  return <FaixaDeTotais className="mb-4" itens={[
    { rotulo: "Entradas", valor: numero(c.entradas), icone: <FileText />, detalhe: porTipo || undefined },
    { rotulo: "Já na Domínio", valor: numero(naDominio), icone: <CircleCheck />, tom: naDominio ? "text-success-fg" : undefined, detalhe: c.incluirOQueADominioTem ? "sobem também" : `${numero(c.naDominioPeloSped)} pela chave · ${numero(c.naDominioPeloRelatorio)} pelo relatório` },
    { rotulo: "Vão subir", valor: numero(c.vaoSubir), icone: <ArrowUpFromLine />, detalhe: "têm de-para" },
    { rotulo: "Não vão subir", valor: numero(c.naoVaoSubir), icone: <CircleAlert />, tom: c.naoVaoSubir ? "text-warning-fg" : undefined, detalhe: c.fornecedoresSemDePara ? `${numero(c.fornecedoresSemDePara)} fornecedor(es) sem de-para · ver Pendências` : "nenhuma sem de-para", href: c.naoVaoSubir ? hrefPendencias : undefined },
    { rotulo: "Fora do relatório", valor: numero(c.fora), icone: <CircleMinus />, detalhe: "canceladas, valor zero e desconsideradas" },
  ]} />;
}
