import { ArrowLeftRight, Ruler } from "lucide-react";
import { abrirTelaDoModulo, podeNoModulo } from "@/lib/auth/modulo";
import { PageContainer } from "@/components/shared/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { param } from "@/lib/fiscal/motor/url";
import { ABAS_DAS_REGRAS, abaDasRegras, comProcedencias, definicoesDoDePara, hrefDaAbaDasRegras, regrasFiscais } from "@/lib/fiscal/sped/regras";
import { lerProcedencias } from "@/lib/fiscal/sped/procedenciasServidor";
import { DeParaCfop, RegrasFiscais } from "@/components/fiscal/sped/RegrasEDePara";

export const dynamic = "force-dynamic";

const ICONES = { depara: <ArrowLeftRight />, regras: <Ruler /> };
const MODULO = "fiscal_configuracoes";

/**
 * Regras e De-Para do Fiscal (04/12/2026, MIG-1056 fase 4, desenho B): uma
 * tela com as abas De-Para CFOP e Regras. A fonte é o de-para e o desempate
 * que a escrituração local usa (`src/lib/fiscal/sped/regras.ts`); o motor não
 * tem as regras na API. Só consulta, menos a procedência de cada regra, que o
 * "Anotar" grava no Connect desde 05/12/2026. Os antigos `?aba=depara` e
 * `?aba=regras` das Configurações fiscais levam para cá.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo(MODULO);
  const aba = abaDasRegras(param(await searchParams, "aba"));
  return <PageContainer>
    <PageHeader title="Regras e De-Para" />
    <AbasDeLink className="mb-5" aria-label="Seções de Regras e De-Para" ativa={aba}
      abas={ABAS_DAS_REGRAS.map((a) => ({ chave: a.chave, rotulo: a.rotulo, href: hrefDaAbaDasRegras(a.chave), icone: ICONES[a.chave] }))} />
    {aba === "depara" ? <DeParaCfop definicoes={definicoesDoDePara()} /> : <AbaRegras tenantId={ctx.tenantId} pode={podeNoModulo(ctx, MODULO, "agir")} />}
  </PageContainer>;
}

async function AbaRegras({ tenantId, pode }: { tenantId: string; pode: Promise<boolean> }) {
  const [{ anotacoes, semTabela }, podeAnotar] = await Promise.all([lerProcedencias(tenantId), pode]);
  return <RegrasFiscais regras={comProcedencias(regrasFiscais(), anotacoes)} anotar={podeAnotar && !semTabela} />;
}
