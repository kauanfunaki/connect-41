import { Suspense } from "react";
import { redirect } from "next/navigation";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { FiscalPagina } from "@/components/fiscal/previa/FiscalPagina";
import { modoDoFiscal } from "@/lib/fiscal/motor/servidor";
import { prepararTelaDoMotor } from "@/lib/fiscal/motor/tela";
import { CascoDoMotor } from "@/components/fiscal/motor/CascoDoMotor";
import { DemonstrativoContribMotor, FechamentoMotor } from "@/components/fiscal/motor/ContribuicoesMotor";
import { CarregandoLeitura } from "@/components/fiscal/motor/LeituraDoMotor";
import { DecisoesMotor } from "@/components/fiscal/motor/DecisoesMotor";
import { permissoesDeDecisao } from "@/lib/fiscal/motor/permissoes";
import { AbasDeContribuicoes } from "@/components/fiscal/sped/AbasDeContribuicoes";
import { abasVisiveisDeContribuicoes } from "@/lib/fiscal/sped/contribuicoesServidor";
import { telaDaAbaDeContribuicoes } from "@/lib/fiscal/sped/contribuicoes";
import type { TipoDeDecisao } from "@/lib/fiscal/motor/decisoes";

// Parâmetros e ajustes junta as três listas de decisão do motor (desenho B,
// 04/12/2026, MIG-1056, fase 3): por registro (CST, vínculo e base, em lote),
// os ajustes do bloco M e os parâmetros da competência.
const TIPOS_DE_PARAMETROS: TipoDeDecisao[] = ["decisao_registro_contribuicoes", "ajuste_contribuicoes", "parametro_contribuicoes"];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo("fiscal_contribuicoes");
  const params = await searchParams;
  const aba = typeof params.aba === "string" ? params.aba : undefined;
  if (aba === "sped") redirect("/sped-fiscal/motor/entregas?obrigacao=contribuicoes");
  if (await modoDoFiscal(ctx) === "motor") {
    const tela = await prepararTelaDoMotor(params);
    if (tela) {
      // As abas de antes (ajustes, decisoes, parametros) abrem Parâmetros e ajustes. O
      // Fechamento do motor segue pelo endereço antigo; a aba Fechamento é a etapa local.
      const atual = aba === "demonstrativo" || aba === "fechamento" ? aba : "parametros";
      const matriz = tela.mapa.visiveis.find((e) => e.matriz) ?? tela.mapa.visiveis[0];
      const faixa = <AbasDeContribuicoes ativa={atual} recorte={{ raiz: tela.contexto?.raiz, competencia: tela.contexto?.competencia, empresa: matriz?.companyId }} visiveis={await abasVisiveisDeContribuicoes(ctx)} />;
      return <CascoDoMotor tela={tela} caminho="/sped-fiscal/motor/contribuicoes" aba={atual} titulo={telaDaAbaDeContribuicoes(atual).rotulo} faixaDeAbas={faixa} semEstabelecimento>
        {atual === "fechamento" ? <Suspense key={JSON.stringify(params)} fallback={<CarregandoLeitura oQue="o fechamento" />}><FechamentoMotor tela={tela} params={params} /></Suspense>
          : atual === "demonstrativo" ? <Suspense key={JSON.stringify(params)} fallback={<CarregandoLeitura oQue="as competências do demonstrativo" />}><DemonstrativoContribMotor tela={tela} params={params} /></Suspense>
          : <DecisoesMotor tela={tela} caminho="/sped-fiscal/motor/contribuicoes" aba={atual} tipos={TIPOS_DE_PARAMETROS} params={params} permissoes={await permissoesDeDecisao(ctx, TIPOS_DE_PARAMETROS)} />}
      </CascoDoMotor>;
    }
  }
  if (aba === "parametros") redirect("/sped-fiscal/motor/configuracoes?aba=parametros");
  return <Suspense fallback={<p className="text-ui text-fg-secondary">Carregando prévia fiscal…</p>}><FiscalPagina pagina="contribuicoes" /></Suspense>;
}
