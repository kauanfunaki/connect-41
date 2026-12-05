import { Suspense } from "react";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { PageContainer } from "@/components/shared/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { modoDoFiscal } from "@/lib/fiscal/motor/servidor";
import { prepararTelaDoMotor } from "@/lib/fiscal/motor/tela";
import { escritaNaTela } from "@/lib/fiscal/motor/permissoes";
import { hrefDoMotor } from "@/lib/fiscal/motor/url";
import { carregarCobertura } from "@/lib/fiscal/motor/telas/documentos";
import { CAMINHO_DA_COBERTURA } from "@/lib/fiscal/motor/cobertura";
import { CascoDoMotor } from "@/components/fiscal/motor/CascoDoMotor";
import { CarregandoLeitura } from "@/components/fiscal/motor/LeituraDoMotor";
import { ApurarCobertura } from "@/components/fiscal/motor/EscritasDocumentos";
import { CoberturaDaCompetencia, CompetenciasApuradas } from "@/components/fiscal/motor/CoberturaDoMes";
import type { TelaDoMotor } from "@/lib/fiscal/motor/tela";
import type { Params } from "@/lib/fiscal/motor/telas/comum";

export const dynamic = "force-dynamic";

const TITULO = "Cobertura";

/**
 * Cobertura do Fiscal (04/12/2026, MIG-1056 fase 3, desenho A): antes de gerar,
 * o mês tem todos os documentos? Estabelecimento e competência no alto, com o
 * "Apurar" (a fila do motor, §13.1: pede `agir` no acervo e o token de escrita;
 * sem o token, aparece desabilitado com o motivo). Embaixo, as competências já
 * apuradas. Era a aba Cobertura de Documentos e importações, que leva para cá.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo("fiscal_acervo");
  const params = await searchParams;
  const tela = await modoDoFiscal(ctx) === "motor" ? await prepararTelaDoMotor(params) : null;
  if (!tela) return <PageContainer>
    <PageHeader title={TITULO} />
    <EmptyState title="Cobertura usa o motor SPED" description="A integração com o motor SPED ainda não está ligada neste escritório." />
  </PageContainer>;

  const { contexto, estabelecimento } = tela;
  const escrita = await escritaNaTela(ctx, tela.motor, "fiscal_acervo");
  const hrefFila = contexto && tela.modulos.includes("fiscal_operacao") ? hrefDoMotor("/sped-fiscal/motor/operacao", contexto, { aba: "executar" }) : null;
  const apurar = contexto && estabelecimento && escrita.visivel
    ? <ApurarCobertura raiz={contexto.raiz} estabelecimentoId={estabelecimento.id} competencia={contexto.competencia} permissao={escrita} hrefFila={hrefFila} rotulo="Apurar" />
    : null;

  return <PageContainer>
    <CascoDoMotor tela={tela} caminho={CAMINHO_DA_COBERTURA} titulo={TITULO} acao={apurar}>
      <Suspense key={JSON.stringify(params)} fallback={<CarregandoLeitura oQue="a cobertura" />}>
        <ConteudoDaCobertura tela={tela} params={params} apurar={apurar} />
      </Suspense>
    </CascoDoMotor>
  </PageContainer>;
}

async function ConteudoDaCobertura({ tela, params, apurar }: { tela: TelaDoMotor; params: Params; apurar: React.ReactNode }) {
  const d = await carregarCobertura(tela);
  if (!d) return null;
  return <div className="space-y-6">
    <CoberturaDaCompetencia tela={tela} params={params} d={d} apurar={apurar} />
    <CompetenciasApuradas tela={tela} params={params} d={d} />
  </div>;
}
