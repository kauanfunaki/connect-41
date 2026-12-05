import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { PageContainer } from "@/components/shared/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { modoDoFiscal } from "@/lib/fiscal/motor/servidor";
import { prepararTelaDoMotor } from "@/lib/fiscal/motor/tela";
import { param } from "@/lib/fiscal/motor/url";
import { ABAS_DA_NFSE, abaDaNfse, CAMINHO_DA_NFSE, periodoDasRetencoes } from "@/lib/fiscal/motor/nfse";
import { carregarNotasNfse, carregarResumoNfse, carregarRetencoesNfse } from "@/lib/fiscal/motor/telas/nfse";
import { CascoDoMotor } from "@/components/fiscal/motor/CascoDoMotor";
import { FaixaDaNfse, NfseNotas, NfsePorCompetencia, NfseRetencoes } from "@/components/fiscal/motor/NfseMotor";

export const dynamic = "force-dynamic";

const TITULO = "NFS-e";

/**
 * NFS-e do Fiscal (04/12/2026, MIG-1056 fase 3, desenho B): a faixa com o que
 * o motor catalogou e as abas Por competência (o resumo do motor), Retenções e
 * Notas (o acervo do Connect). Tudo é da raiz: não há escolha de
 * estabelecimento. A conferência dos pagamentos de NFS-e entra depois (FUN-835).
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo("fiscal_acervo");
  const params = await searchParams;
  const tela = await modoDoFiscal(ctx) === "motor" ? await prepararTelaDoMotor(params) : null;
  if (!tela) return <PageContainer>
    <PageHeader title={TITULO} />
    <EmptyState title="NFS-e usa o motor SPED" description="A integração com o motor SPED ainda não está ligada neste escritório." />
  </PageContainer>;

  const aba = abaDaNfse(param(params, "aba"));
  const { contexto } = tela;
  const periodo = periodoDasRetencoes(param(params, "de"), param(params, "ate"), contexto?.competencia ?? "");
  const [resumo, retencoes, notas] = await Promise.all([
    carregarResumoNfse(tela),
    contexto && aba === "retencoes" ? carregarRetencoesNfse(tela, periodo) : Promise.resolve(null),
    contexto && aba === "notas" ? carregarNotasNfse(tela, params) : Promise.resolve(null),
  ]);

  return <PageContainer>
    <CascoDoMotor tela={tela} caminho={CAMINHO_DA_NFSE} abas={ABAS_DA_NFSE.map((a) => ({ ...a }))} aba={aba} titulo={TITULO} semEstabelecimento>
      {contexto && resumo && <>
        <FaixaDaNfse resumo={resumo} />
        {aba === "competencias" ? <NfsePorCompetencia resumo={resumo} competencia={contexto.competencia} />
          : aba === "retencoes" ? <NfseRetencoes params={params} periodo={periodo} retencoes={retencoes} />
            : notas && <NfseNotas tela={tela} params={params} notas={notas} />}
      </>}
    </CascoDoMotor>
  </PageContainer>;
}
