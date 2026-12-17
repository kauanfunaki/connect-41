import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { PageContainer } from "@/components/shared/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { LugarDaAcao } from "@/components/shared/AcaoNoAlto";
import { FiltroDaEmpresa, EscolhaAEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { EmpresaDaTela } from "@/components/empresas/EmpresaDaTela";
import { podeNoModulo } from "@/lib/auth/modulo";
import { isModuleEnabled } from "@/lib/modules";
import { MODULO_OPS } from "@/lib/ops/regras";
import { type EtapaDoSped } from "@/lib/fiscal/sped/etapas";
import { carregarBase, ErroFiscal, prepararTelaLocal } from "@/lib/fiscal/sped/local/servidor";
import { SEM_OPS, geracoesDaTela } from "@/lib/fiscal/sped/local/geracao";
import { faltasDoCadastroParaGerar } from "@/lib/fiscal/sped/local/escrituracao";
import { EstacaoSped } from "./EstacaoSped";
import type { GeracaoDaEstacao } from "./AcompanhamentoDaGeracao";
import { PeriodoLocalSped } from "./PeriodoLocalSped";
import { AbrangenciaLocalSped } from "./AbrangenciaLocalSped";
import { AbasDeContribuicoes } from "./AbasDeContribuicoes";
import { abasVisiveisDeContribuicoes } from "@/lib/fiscal/sped/contribuicoesServidor";
import { geracoesDoAno } from "@/lib/fiscal/sped/local/geracoesDoAno";
import { telaDaAbaDeContribuicoes, type MesDoAno } from "@/lib/fiscal/sped/contribuicoes";

/**
 * `cabecalho` e `vistaFixa` (06/12/2026, MEL-1132): os Contratos e recibos são
 * uma aba de Documentos, que põe o título e as abas dela no lugar do
 * `PageHeader`, e a estação abre só nessa visão, sem a fileira das visões.
 */
export async function AreaLocalSped({ aba, params, cabecalho, vistaFixa = false }: { aba: EtapaDoSped; params: Record<string, string | string[] | undefined>; cabecalho?: ReactNode; vistaFixa?: boolean }) {
  let tela;
  try { tela = await prepararTelaLocal(params, aba); } catch (e) { if (e instanceof ErroFiscal && e.status === 404) notFound(); throw e; }
  const base = tela.contexto ? await carregarBase(tela) : null;
  // A geração vai para a fila do Connect e o agente do motor vem buscar (06/11/2026): sem
  // chamar o motor aqui. O agente é uma automação do Ops Center, que precisa estar ligado.
  let geracao: GeracaoDaEstacao = { opsLigado: false, motivo: null, geracoes: [], agente: null, faltas: [] };
  // O Fechamento e o Gerar com PIS e COFINS são abas da área Contribuições (04/12/2026, MIG-1056, fase 3).
  const contribuicoes = aba === "fechamento" || aba === "gerar" && (params.obrigacao === "contribuicoes" || params.obrigacao !== "icms_ipi" && !tela.modulos.includes("fiscal_icms_ipi"));
  let doAno: MesDoAno[] | undefined;
  if (aba === "gerar" && tela.contexto && tela.empresa) {
    // No Gerar, o ICMS/IPI é do estabelecimento e o Contribuições é da raiz (consolidado).
    const icms = !tela.contexto.consolidado;
    const [opsLigado, dados, faltas] = await Promise.all([
      isModuleEnabled(tela.ctx.tenantId, MODULO_OPS),
      tela.competencia.length === 7 ? geracoesDaTela(tela.ctx.tenantId, tela.empresa, tela.competencia) : { geracoes: [], agente: null },
      // O cadastro que o agente exige para o ICMS/IPI, conferido antes do pedido (06/11/2026).
      icms && base ? faltasDoCadastroParaGerar(tela, base, tela.empresa.id, tela.empresa.cnpj) : [],
    ]);
    geracao = { opsLigado, motivo: opsLigado ? null : SEM_OPS, ...dados, faltas };
    // A aba Gerar arquivo lista as 12 competências do ano, com e sem arquivo.
    if (contribuicoes) doAno = await geracoesDoAno(tela.ctx.tenantId, tela.empresa.cnpj.slice(0, 8), tela.competencia.slice(0, 4));
  }
  const direitos = { importar: await podeNoModulo(tela.ctx, "fiscal_acervo", "agir"), configurar: await podeNoModulo(tela.ctx, "fiscal_configuracoes", "gerir"), entregas: await podeNoModulo(tela.ctx, "fiscal_entregas", "agir"), icms: await podeNoModulo(tela.ctx, "fiscal_icms_ipi", "ver"), contribuicoes: await podeNoModulo(tela.ctx, "fiscal_contribuicoes", "ver") };
  // Tudo numa linha do título (17/12/2026, MEL-1416): o mês, a abrangência e, postos pela
  // estação no `LugarDaAcao`, a obrigação, o Exportar e o "⋯". Eram quatro linhas antes do
  // conteúdo. Na aba de Documentos, que traz o próprio cabeçalho, seguem na fileira dos filtros.
  const recorte = <>
    {contribuicoes && <AbasDeContribuicoes ativa={aba === "gerar" ? "sped" : "fechamento"} recorte={{ empresa: tela.empresa?.id, raiz: tela.empresa?.cnpj.slice(0, 8), competencia: tela.competencia }} visiveis={await abasVisiveisDeContribuicoes(tela.ctx)} />}
    <PeriodoLocalSped competencia={tela.competencia} mensal={aba === "gerar"} />
    {tela.empresa && tela.escolheAbrangencia && <AbrangenciaLocalSped raiz={tela.empresa.cnpj.slice(0, 8)} consolidado={Boolean(tela.contexto?.consolidado)} />}
    <LugarDaAcao />
  </>;
  const conteudo = <PageContainer>
    {cabecalho ?? <PageHeader
      title={contribuicoes ? telaDaAbaDeContribuicoes(aba === "gerar" ? "sped" : "fechamento").rotulo : "SPED"}
      subtitle={tela.empresa && base ? `Revisão ${base.revisao}` : undefined}
      action={<div className="flex flex-wrap items-center gap-2">{recorte}</div>}
    />}
    <FiltroDaEmpresa foco={tela.foco}>{cabecalho ? recorte : undefined}</FiltroDaEmpresa>
    {!tela.empresa || !base || !tela.contexto ? <EscolhaAEmpresa escolha={tela.escolha} /> : <EstacaoSped key={`${tela.empresa.id}:${tela.competencia}:${aba}:${tela.contexto.consolidado}:${base.revisao}`} aba={aba} empresa={{ id: tela.empresa.id, nome: tela.empresa.nome, cnpj: tela.empresa.cnpj }} contexto={{ ...tela.contexto, revisao: base.revisao }} base={base} pode={tela.pode} direitos={direitos} grupo={tela.grupo.map(e => ({ id: e.id, nome: e.nome, cnpj: e.cnpj }))} vistaInicial={typeof params.vista === "string" ? params.vista : undefined} vistaFixa={vistaFixa} geracao={geracao} contribuicoes={contribuicoes} doAno={doAno} />}
  </PageContainer>;
  return tela.empresa ? <EmpresaDaTela empresa={{ nome: tela.empresa.nome, cnpj: tela.empresa.cnpj }}>{conteudo}</EmpresaDaTela> : conteudo;
}
