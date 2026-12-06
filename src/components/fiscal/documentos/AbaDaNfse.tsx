import type { ReactNode } from "react";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { EmptyState } from "@/components/ui/EmptyState";
import { Card } from "@/components/ui/Card";
import { iconeDaAbaFiscal } from "@/components/fiscal/iconeDaAbaFiscal";
import { CascoDoMotor } from "@/components/fiscal/motor/CascoDoMotor";
import { FaixaDaNfse, NfseNotas, NfsePorCompetencia, NfseRetencoes } from "@/components/fiscal/motor/NfseMotor";
import type { AuthContext } from "@/lib/auth/context";
import { modoDoFiscal } from "@/lib/fiscal/motor/servidor";
import { prepararTelaDoMotor } from "@/lib/fiscal/motor/tela";
import { hrefDoMotor, param } from "@/lib/fiscal/motor/url";
import { ABAS_DA_NFSE, abaDaNfse, CAMINHO_DA_NFSE, PARAMETRO_DA_SECAO_DA_NFSE, periodoDasRetencoes } from "@/lib/fiscal/motor/nfse";
import { carregarNotasNfse, carregarResumoNfse, carregarRetencoesNfse } from "@/lib/fiscal/motor/telas/nfse";

type Params = Record<string, string | string[] | undefined>;

/**
 * A aba NFS-e de Documentos (06/12/2026, MEL-1132): o que era a tela NFS-e
 * (04/12/2026, MIG-1056 fase 3, desenho B), com a faixa do que o motor
 * catalogou e as seções Por competência (o resumo do motor), Retenções e Notas
 * (o acervo do Connect). A seção vai em `secao`, porque `aba` é a de Documentos.
 * Tudo é da raiz: não há escolha de estabelecimento.
 */
export async function AbaDaNfse({ ctx, params, cabecalho }: { ctx: AuthContext; params: Params; cabecalho: ReactNode }) {
  const tela = await modoDoFiscal(ctx) === "motor" ? await prepararTelaDoMotor(params) : null;
  if (!tela) return <>
    {cabecalho}
    <Card><EmptyState title="NFS-e usa o motor SPED" description="A integração com o motor SPED ainda não está ligada neste escritório." /></Card>
  </>;

  const secao = abaDaNfse(param(params, PARAMETRO_DA_SECAO_DA_NFSE));
  const { contexto } = tela;
  const periodo = periodoDasRetencoes(param(params, "de"), param(params, "ate"), contexto?.competencia ?? "");
  const [resumo, retencoes, notas] = await Promise.all([
    carregarResumoNfse(tela),
    contexto && secao === "retencoes" ? carregarRetencoesNfse(tela, periodo) : Promise.resolve(null),
    contexto && secao === "notas" ? carregarNotasNfse(tela, params) : Promise.resolve(null),
  ]);
  const secoes = <AbasDeLink className="mb-5" aria-label="Seções da NFS-e" ativa={secao} abas={ABAS_DA_NFSE.map((a) => ({
    chave: a.chave, rotulo: a.rotulo, icone: iconeDaAbaFiscal(a.chave, a.rotulo),
    href: hrefDoMotor(CAMINHO_DA_NFSE, contexto, { aba: "nfse", [PARAMETRO_DA_SECAO_DA_NFSE]: a.chave === "competencias" ? null : a.chave }),
  }))} />;

  return <CascoDoMotor tela={tela} caminho={CAMINHO_DA_NFSE} titulo="NFS-e" cabecalho={cabecalho} faixaDeAbas={secoes} semEstabelecimento>
    {contexto && resumo && <>
      <FaixaDaNfse resumo={resumo} />
      {secao === "competencias" ? <NfsePorCompetencia resumo={resumo} competencia={contexto.competencia} />
        : secao === "retencoes" ? <NfseRetencoes params={params} periodo={periodo} retencoes={retencoes} />
          : notas && <NfseNotas tela={tela} params={params} notas={notas} />}
    </>}
  </CascoDoMotor>;
}
