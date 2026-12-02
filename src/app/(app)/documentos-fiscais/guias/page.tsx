import { notFound } from "next/navigation";
import { Receipt } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { NotaDeFonte } from "@/components/shared/NotaDeFonte";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Button } from "@/components/ui/Button";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, canActOnSector, canViewSector } from "@/lib/auth/context";
import { isModuleEnabled, setoresDoModulo } from "@/lib/modules";
import { nomeExibicao } from "@/lib/companyName";
import { formatInstantDate, formatarCompetencia } from "@/lib/format";
import { dataBR, hojeIso } from "@/lib/datas/calendario";
import { moeda } from "@/lib/financeiro/formato";
import { CAMPOS_DA_EMPRESA_NO_SELETOR } from "@/lib/empresas/opcoesDoSeletor";
import { escolherEmpresaDaTela } from "@/lib/empresas/ultimaEmpresa";
import { FiltroDaEmpresa, EscolhaAEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { RegistrarGuiaDoPortal } from "@/components/fiscal/guias/RegistrarGuiaDoPortal";
import { TabelaDeGuiasDoPortal } from "@/components/fiscal/guias/TabelaDeGuiasDoPortal";
import { guiasDoPortalDaEmpresa, LIMITE_DA_LISTA } from "@/lib/guias/doPortalServidor";

export const dynamic = "force-dynamic";

const SECTOR = "fiscal";
const MODULE = "fiscal_documentos";

/**
 * As guias estaduais e municipais da empresa (30/11/2026, funcionalidade-901):
 * GR-PR, DARE, DAE, GNRE e as guias do ISS. Elas não saem por API como as
 * federais (Serpro): quem gera no portal do estado ou da prefeitura registra
 * aqui pelo PDF, e a guia segue o caminho das outras — pasta Guias, Guias do
 * mês, envio ao cliente pelo portal e "paga".
 */
export default async function GuiasEstaduaisEMunicipaisPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const ctx = await getAuthContext();
  // Abre para quem vê (a Diretoria lê, 02/12/2026, FUN-962); registrar, enviar e excluir pedem "agir".
  if (!ctx.tenantId) notFound();
  const setores = (await setoresDoModulo(ctx.tenantId, MODULE)) ?? SECTOR;
  if (!canViewSector(ctx, setores)) notFound();
  if (!(await isModuleEnabled(ctx.tenantId, MODULE))) notFound();
  const podeAgir = canActOnSector(ctx, setores);
  const params = await searchParams;

  const empresas = (
    await getPrisma().company.findMany({ where: { tenantId: ctx.tenantId, status: { in: ["ACTIVE", "PROSPECT"] } }, select: CAMPOS_DA_EMPRESA_NO_SELETOR })
  )
    .map((e) => ({ id: e.id, nome: nomeExibicao(e), logoUrl: e.logoUrl, cnpj: e.cnpj, matrizId: e.parentCompanyId }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const { escolha, empresa, foco } = await escolherEmpresaDaTela(ctx, params.empresa, empresas, { comFoco: true });

  const trilha = <Breadcrumb items={[{ label: "Documentos fiscais", href: "/documentos-fiscais" }, { label: "Guias estaduais e municipais" }]} />;
  if (!empresa) {
    return (
      <PageContainer>
        {trilha}
        <PageHeader title="Guias estaduais e municipais" />
        <FiltroDaEmpresa foco={foco} />
        <EscolhaAEmpresa escolha={escolha} porQue="As guias são de cada empresa: o ICMS da UF dela e o ISS do município." />
      </PageContainer>
    );
  }

  const [cadastro, { guias, total }] = await Promise.all([
    getPrisma().company.findFirst({ where: { id: empresa.id, tenantId: ctx.tenantId }, select: { stateCode: true, city: true } }),
    guiasDoPortalDaEmpresa(ctx.tenantId, empresa.id, hojeIso()),
  ]);
  const paraOFormulario = { id: empresa.id, uf: cadastro?.stateCode ?? null, cidade: cadastro?.city ?? null };

  return (
    <PageContainer>
      {trilha}
      <PageHeader
        title="Guias estaduais e municipais"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button href="/autorizacoes/guias" variant="secondary">
              Guias do mês
            </Button>
            {podeAgir && <RegistrarGuiaDoPortal empresa={paraOFormulario} />}
          </div>
        }
      />
      <FiltroDaEmpresa foco={foco} />
      <Card className="p-4 flex flex-col gap-3">
        {guias.length === 0 ? (
          <EmptyState
            icon={<Receipt />}
            title="Nenhuma guia estadual ou municipal registrada"
            description="Gere a guia do ICMS ou do ISS no portal do estado ou da prefeitura e registre aqui pelo PDF: ela vai para Arquivos › Guias e para Guias do mês, pronta para enviar ao cliente."
          />
        ) : (
          <>
            <TabelaDeGuiasDoPortal
              // A lista troca de empresa sem recarregar: a key zera o que estiver aberto.
              key={empresa.id}
              companyId={empresa.id}
              podeAgir={podeAgir}
              guias={guias.map((g) => ({
                id: g.id,
                descricao: g.descricao,
                competencia: g.competencia ? formatarCompetencia(g.competencia) : "—",
                vencimento: g.vencimento ? dataBR(g.vencimento) : "—",
                valor: g.valorCentavos === null ? "—" : moeda(g.valorCentavos),
                linhaDigitavel: g.linhaDigitavel,
                situacao: g.situacao,
                arquivoId: g.arquivoId,
                envioId: g.envioId,
                registrada: `${formatInstantDate(g.registradaEm)}${g.registradaPor ? ` por ${g.registradaPor}` : ""}`,
              }))}
            />
            {total > guias.length && (
              <p className="text-fs-2 text-fg-muted">
                Mostrando as {LIMITE_DA_LISTA} mais recentes de {total}. As outras estão em Guias do mês, no mês do vencimento.
              </p>
            )}
          </>
        )}
      </Card>
      <NotaDeFonte>
        O ICMS e o ISS não saem por uma API única, como as federais pelo Serpro: cada UF e cada prefeitura tem o seu portal. A guia gerada lá entra
        aqui pelo PDF; o Connect lê a linha digitável (a de arrecadação, de 48 dígitos, e a de boleto, de 47), confere os dígitos e não deixa a mesma
        guia entrar duas vezes. O pagamento se marca em Guias do mês. A GNRE tem web service, mas só para quem é credenciado no Portal GNRE: a emissão
        direta pelo Connect fica para quando o credenciamento existir.
      </NotaDeFonte>
    </PageContainer>
  );
}
