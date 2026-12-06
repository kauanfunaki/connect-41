import { Suspense } from "react";
import { redirect } from "next/navigation";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { podeExcluir } from "@/lib/auth/context";
import { PageContainer } from "@/components/shared/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { modoDoFiscal } from "@/lib/fiscal/motor/servidor";
import { prepararTelaDoMotor, type TelaDoMotor } from "@/lib/fiscal/motor/tela";
import { escritaNaTela } from "@/lib/fiscal/motor/permissoes";
import type { PermissaoDeEscrita } from "@/lib/fiscal/motor/escrita";
import { hrefComParams } from "@/lib/fiscal/motor/url";
import { carregarDcipDime, tabelasDeIcms } from "@/lib/fiscal/motor/telas/icmsIpi";
import type { Params } from "@/lib/fiscal/motor/telas/comum";
import { CAMINHO_DA_DCIP, filiaisDeSc } from "@/lib/fiscal/motor/dcipDime";
import { CascoDoMotor } from "@/components/fiscal/motor/CascoDoMotor";
import { CarregandoLeitura, EscolhaUmEstabelecimento } from "@/components/fiscal/motor/LeituraDoMotor";
import { DcipDimeDaFilial } from "@/components/fiscal/motor/DcipDimeDaFilial";
import { NovoLancamentoDcip } from "@/components/fiscal/motor/LancamentoDaDcip";

export const dynamic = "force-dynamic";

const TITULO = "DCIP e DIME";

/**
 * DCIP e DIME do Fiscal (04/12/2026, MIG-1056 fase 3, desenho C): filial de
 * SC e competência no alto; o que vai para a DIME, a lista dos lançamentos e o
 * "Novo lançamento" numa janela. Lançar e remover são decisões
 * `ajuste_apuracao` no motor: pedem o token de escrita. Era a aba DCIP e DIME
 * do ICMS e IPI do motor, que leva para cá.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo("fiscal_icms_ipi");
  const params = await searchParams;
  const lida = await modoDoFiscal(ctx) === "motor" ? await prepararTelaDoMotor(params) : null;
  if (!lida) return <PageContainer>
    <PageHeader title={TITULO} />
    <EmptyState title="DCIP e DIME usa o motor SPED" description="A integração com o motor SPED ainda não está ligada neste escritório." />
  </PageContainer>;

  // Só as filiais de SC: o filtro não oferece as outras, e com uma só ela já vem escolhida.
  const filiais = filiaisDeSc(lida.mapa.visiveis);
  const estabelecimento = lida.estabelecimento && filiais.some((e) => e.id === lida.estabelecimento!.id) ? lida.estabelecimento : null;
  // Pela faixa (06/12/2026) a filial é a empresa em foco: nada de escolher outra pelo endereço.
  if (!lida.foco && lida.contexto && !estabelecimento && filiais.length === 1) redirect(hrefComParams(CAMINHO_DA_DCIP, params, { estab: filiais[0].id }));
  const tela: TelaDoMotor = {
    ...lida,
    mapa: { ...lida.mapa, visiveis: filiais },
    estabelecimento,
    contexto: lida.contexto ? { ...lida.contexto, estabelecimentoId: estabelecimento?.id ?? null } : null,
  };
  const { contexto } = tela;
  const [escrita, tabelas] = await Promise.all([escritaNaTela(ctx, tela.motor, "fiscal_icms_ipi"), contexto && estabelecimento ? tabelasDeIcms(tela) : Promise.resolve(null)]);
  const t = tabelas?.dados ?? null;
  const novo = contexto && estabelecimento ? <NovoLancamentoDcip raiz={contexto.raiz} cnpj={estabelecimento.cnpj} competencia={contexto.competencia} permissao={escrita} tabelas={{
    codigos: (t?.codigos_sc ?? []).map((c) => ({ codigo: c.codigo, descricao: c.descricao })),
    itensDeCredito: (t?.itens_quadro_05 ?? []).map((i) => ({ valor: i.item, rotulo: `${i.item} · ${i.descricao}` })),
    itensDeDebito: (t?.itens_quadro_04 ?? []).map((i) => ({ valor: i.item, rotulo: `${i.item} · ${i.descricao}` })),
    origensDoQuadro46: (t?.origens_quadro_46 ?? []).map((o) => ({ valor: o.codigo, rotulo: `${o.codigo} · ${o.descricao}` })),
  }} /> : null;

  return <PageContainer>
    <CascoDoMotor tela={tela} caminho={CAMINHO_DA_DCIP} titulo={TITULO} acao={novo} rotuloDeTodos={filiais.length ? "Escolha a filial de SC" : "Nenhuma filial de SC"}>
      {!estabelecimento
        ? lida.foco
          ? lida.estabelecimento && <EmptyState title="Esta empresa não é de Santa Catarina" description="DCIP e DIME são de filial de Santa Catarina. Para lançar, troque na faixa acima para a filial de SC." />
          : <EscolhaUmEstabelecimento porQue={filiais.length ? "DCIP e DIME são de filial de Santa Catarina: escolha uma no filtro acima." : "Nenhuma das empresas que você vê nesta raiz é de Santa Catarina."} />
        : <Suspense key={JSON.stringify(params)} fallback={<CarregandoLeitura oQue="a DCIP e a DIME" />}>
          <ConteudoDaDcip tela={tela} params={params} escrita={escrita} podeRemover={podeExcluir(ctx)} />
        </Suspense>}
    </CascoDoMotor>
  </PageContainer>;
}

async function ConteudoDaDcip({ tela, params, escrita, podeRemover }: { tela: TelaDoMotor; params: Params; escrita: PermissaoDeEscrita; podeRemover: boolean }) {
  const d = await carregarDcipDime(tela);
  if (!d) return null;
  return <DcipDimeDaFilial tela={tela} params={params} d={d} escrita={escrita} podeRemover={podeRemover} />;
}
