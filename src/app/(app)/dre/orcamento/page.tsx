import { notFound } from "next/navigation";
import { ArrowLeftRight, BadgeCheck, FilePen, Target } from "lucide-react";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, canViewSector, canActOnSector, canManageSector } from "@/lib/auth/context";
import { isModuleEnabled, setoresDoModulo } from "@/lib/modules";
import { getModuleDef } from "@/lib/module-catalog";
import { saoPauloParts } from "@/lib/agenda";
import { formatInstantDate } from "@/lib/format";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { EmptyState } from "@/components/ui/EmptyState";
import { Selo } from "@/components/ui/Selo";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { Button } from "@/components/ui/Button";
import { FiltroDePeriodo } from "@/components/financeiro/FiltroDePeriodo";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { FiltroDaEmpresa, EscolhaAEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { EmpresaDaTela } from "@/components/empresas/EmpresaDaTela";
import { escolherEmpresaDaTela } from "@/lib/empresas/ultimaEmpresa";
import { NovaVersao } from "@/components/dre/orcamento/NovaVersao";
import { GradeDoOrcamento } from "@/components/dre/orcamento/GradeDoOrcamento";
import { AcoesDaVersao } from "@/components/dre/orcamento/AcoesDaVersao";
import { empresasDoSeletor } from "@/lib/financeiro/consultas";
import { centavosDeDecimal } from "@/lib/dre/data";
import { competenciaDe } from "@/lib/financeiro/periodo";
import { gradeDeLinhas, linhasForaDoModelo, textoDaCelula } from "@/lib/dre/orcamento/grade";
import { modeloDaEmpresa } from "@/lib/dre/modeloDaEmpresa";
import { Aviso } from "@/components/ui/Aviso";
import { lerAno, versaoAprovada, versaoPadrao } from "@/lib/dre/orcamento/versoes";
import { MODULO_DE_ORCAMENTO } from "@/lib/dre/orcamento/dados";
import { NotaDeFonte } from "@/components/shared/NotaDeFonte";
import { AbasDaDre } from "@/components/dre/AbasDaDre";
import { Select } from "@/components/ui/Select";
import { TabelaDoMes } from "@/components/dre/orcamento/TabelaDoMes";
import { CopiarMes } from "@/components/dre/orcamento/CopiarMes";
import { NOMES_DOS_MESES, mesDaTela, nomeDoMes, orcamentoDoMes } from "@/lib/dre/orcamento/doMes";
import { realizadoEARealizarDoMes } from "@/lib/dre/orcamento/doMesServidor";

export const dynamic = "force-dynamic";

const MODULE = MODULO_DE_ORCAMENTO;
// Setor que opera o módulo neste tenant (ver `setorDoModulo`); o do catálogo
// é só o padrão.
const SECTOR = getModuleDef(MODULE)!.sectorCode;

/**
 * Orçamento anual por grupo da DRE, por empresa.
 *
 * Uma empresa e um ano por vez, com as versões lado a lado. A versão aprovada é
 * a que a DRE econômica e as análises comparam com o realizado — e há só uma
 * por ano. Editar e criar é de quem atua no setor; aprovar e reabrir, da
 * coordenação.
 */
export default async function OrcamentoPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const ctx = await getAuthContext();
  const setores = ctx.tenantId ? ((await setoresDoModulo(ctx.tenantId, MODULE)) ?? [SECTOR]) : [SECTOR];
  if (!ctx.tenantId || !canViewSector(ctx, setores)) notFound();
  if (!(await isModuleEnabled(ctx.tenantId, MODULE))) notFound();

  const params = await searchParams;
  const hoje = saoPauloParts(new Date()).dateKey;
  const ano = lerAno(params.ano) ?? Number(hoje.slice(0, 4));
  // A empresa da URL, a última aberta pela pessoa — ou nenhuma, e a tela pede
  // (13/10/2026); era a primeira em ordem alfabética.
  const empresas = await empresasDoSeletor(ctx.tenantId);
  // Com uma empresa em foco (21/10/2026), só ela, a matriz e as filiais.
  const { escolha, empresa, foco } = await escolherEmpresaDaTela(ctx, params.empresa, empresas, { comFoco: true });
  const companyId = empresa?.id ?? null;
  const podeEditar = canActOnSector(ctx, setores);
  const coordena = canManageSector(ctx, setores);

  const cabecalho = (action?: React.ReactNode) => (
    // "DRE", com a aba Orçado × realizado marcada embaixo (05/11/2026, escolha
    // 6A do Kauan): as quatro DREs são abas de uma tela só.
    <PageHeader
      title="DRE"
      action={action}
    />
  );
  if (!empresa || !companyId) {
    return (
      <PageContainer>
        {cabecalho()}
        {empresas.length === 0 ? (
          <EmptyState title="Nenhuma empresa ativa" icon={<Target />} />
        ) : (
          <>
            <FiltroDaEmpresa foco={foco} />
            <EscolhaAEmpresa escolha={escolha} porQue="O orçamento é de uma empresa por vez." />
          </>
        )}
      </PageContainer>
    );
  }

  // Todo formulário desta tela grava na empresa escolhida — o rodapé diz qual.
  const comEmpresa = (tela: React.ReactNode) => (
    <EmpresaDaTela empresa={{ nome: empresa.nome, cnpj: empresa.cnpj }}>{tela}</EmpresaDaTela>
  );

  const prisma = getPrisma();
  const todas = await prisma.budget.findMany({
    where: { tenantId: ctx.tenantId, companyId },
    select: {
      id: true,
      name: true,
      year: true,
      status: true,
      approvedAt: true,
      updatedAt: true,
      createdBy: { select: { name: true } },
      approvedBy: { select: { name: true } },
    },
    orderBy: [{ year: "desc" }, { name: "asc" }],
  });
  const doAno = todas.filter((v) => v.year === ano);
  const selecionada = doAno.find((v) => v.id === params.versao) ?? versaoPadrao(doAno);
  const aprovada = versaoAprovada(doAno);
  const linhas = selecionada
    ? await prisma.budgetLine.findMany({ where: { budgetId: selecionada.id }, select: { groupCode: true, month: true, amount: true } })
    : [];
  // A grade é a do modelo do DRE da empresa (21/10/2026).
  const modelo = await modeloDaEmpresa(ctx.tenantId, companyId);
  const lidas = linhas.map((l) => ({ groupCode: l.groupCode, month: l.month, centavos: centavosDeDecimal(l.amount) }));
  const grade = gradeDeLinhas(lidas, modelo);
  const foraDoModelo = linhasForaDoModelo(lidas, modelo);
  const textos = Object.fromEntries(modelo.grupos.map((g) => [g.code, (grade[g.code] ?? []).map(textoDaCelula)]));

  // O mês no formato do Orçamento de caixa do Omie (06/12/2026, MEL-1150):
  // previsto da versão, a realizar (títulos em aberto que vencem no mês) e
  // realizado (a DRE de caixa do mês), por grupo da DRE.
  const mes = mesDaTela(params.mes, ano, hoje);
  const doMes = selecionada ? await realizadoEARealizarDoMes(ctx.tenantId, companyId, ano, mes, modelo) : null;
  const tabelaDoMes = doMes ? orcamentoDoMes(mes, lidas, doMes.aRealizar, doMes.realizado, modelo) : null;

  const href = (id: string) => `/dre/orcamento?empresa=${companyId}&ano=${ano}&mes=${mes}&versao=${id}`;
  // O comparativo abre no mês mais recente do ano que já passou (ou dezembro).
  const mesDoComparativo = ano < Number(hoje.slice(0, 4)) ? 12 : Math.max(1, Number(hoje.slice(5, 7)));

  return comEmpresa(
    <PageContainer>
      {/* "Nova versão" no cabeçalho, numa janela (escolha 5A, 08/10/2026): ficava
          embaixo das abas e abria um cartão ali, empurrando a grade. */}
      {cabecalho(
        podeEditar ? (
          <NovaVersao
            companyId={companyId}
            ano={ano}
            jaTemVersao={doAno.length > 0}
            versoes={todas.map((v) => ({ id: v.id, nome: v.name, ano: v.year, aprovada: v.status === "APROVADO" }))}
          />
        ) : undefined
      )}
      <AbasDaDre ativa="orcamento" companyId={companyId} />
      {/* A empresa navega sozinha (e vira a última aberta); o ano, com "Aplicar".
          Trocar de empresa conserva o ano; a versão é da empresa anterior. */}
      <FiltroDaEmpresa foco={foco}>
        <FiltroDePeriodo acao="/dre/orcamento" extras={{ empresa: companyId }} naFileira>
          <Input compact type="number" name="ano" defaultValue={ano} min={2000} max={2100} className="w-24" aria-label="Ano" />
          <Select compact name="mes" defaultValue={String(mes)} aria-label="Mês" className="w-40">
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
              <option key={m} value={m}>
                {NOMES_DOS_MESES[m - 1]}
              </option>
            ))}
          </Select>
          {selecionada && <input type="hidden" name="versao" value={selecionada.id} />}
        </FiltroDePeriodo>
      </FiltroDaEmpresa>

      {/* As versões do ano são abas, e não pílulas (conferência de 30/09):
          escolher uma troca a grade inteira, o cabeçalho e as ações — é outra
          tela, não um recorte da mesma. A aprovada leva o selo no ícone e no
          nome, que a aba não tem lugar para o selo. */}
      {doAno.length > 0 && (
        <AbasDeLink
          abas={doAno.map((v) => ({
            chave: v.id,
            rotulo: v.status === "APROVADO" ? `${v.name} · aprovada` : v.name,
            href: href(v.id),
            icone: v.status === "APROVADO" ? <BadgeCheck className="text-success-fg" /> : <FilePen />,
          }))}
          ativa={selecionada?.id ?? ""}
        />
      )}

      {!selecionada ? (
        // Em cartão, como o vazio das listas (08/10/2026): solto, flutuava no fundo.
        <Card>
          <EmptyState
            title={`Nenhuma versão de orçamento em ${ano}`}
            // O vazio aponta o botão do cabeçalho, e não o repete (P19, 15/10/2026).
            description={
              podeEditar
                ? "Use “+ Nova versão”, no alto da tela, para criar a primeira."
                : "Ninguém criou uma versão para este ano ainda."
            }
            icon={<Target />}
          />
        </Card>
      ) : (
        <>
          <Card className="p-4 mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="text-ui">
              <p className="font-semibold text-fg flex items-center gap-2">
                {selecionada.name} · {ano}
                {/* Situação da versão: o `Selo` miúdo (escolha 2A, 08/10/2026). */}
                {selecionada.status === "APROVADO" ? <Selo tom="sucesso">Aprovada</Selo> : <Selo tom="marca">Rascunho</Selo>}
              </p>
              <p className="text-fs-2 text-fg-muted mt-0.5">
                Criada por {selecionada.createdBy.name}
                {selecionada.status === "APROVADO" && selecionada.approvedAt && (
                  <>
                    {" "}· aprovada por {selecionada.approvedBy?.name ?? "—"} em {formatInstantDate(selecionada.approvedAt)}
                  </>
                )}
                {" "}· atualizada em {formatInstantDate(selecionada.updatedAt)}
              </p>
              {selecionada.status === "RASCUNHO" && (
                <p className="text-fs-2 text-fg-muted mt-0.5">
                  {aprovada
                    ? `A aprovada de ${ano} é "${aprovada.name}".`
                    : `${ano} ainda não tem versão aprovada — a aba Competência não mostra orçado até uma ser aprovada.`}
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {/* Era link de texto; é ação, então é botão (30/09). */}
              {aprovada && (
                <Button href={`/dre/economica?empresa=${companyId}&mes=${competenciaDe(ano, mesDoComparativo)}`} variant="secondary" size="sm">
                  <ArrowLeftRight size={14} /> Ver orçado × realizado
                </Button>
              )}
              {coordena && (
                <AcoesDaVersao
                  budgetId={selecionada.id}
                  nome={selecionada.name}
                  ano={ano}
                  status={selecionada.status}
                  outraAprovada={aprovada && aprovada.id !== selecionada.id ? aprovada.name : null}
                />
              )}
            </div>
          </Card>

          {foraDoModelo > 0 && (
            // Orçamento feito noutro modelo do DRE: a grade mostra só o que cabe
            // nos grupos do modelo de agora, e diz quanto ficou de fora.
            <Aviso tom="atencao" className="mb-3">
              <span className="text-fg">
                {foraDoModelo} {foraDoModelo === 1 ? "valor desta versão está" : "valores desta versão estão"} em grupos de
                outro modelo do DRE e não aparecem na grade — esta empresa usa o modelo “{modelo.nome}”. Crie uma versão
                nova (do realizado ou vazia) para orçar nos grupos dele.
              </span>
            </Aviso>
          )}
          {tabelaDoMes && doMes && (
            <>
              <TabelaDoMes
                titulo={nomeDoMes(ano, mes)}
                dados={tabelaDoMes}
                acoes={
                  selecionada.status === "RASCUNHO" && podeEditar ? (
                    <CopiarMes budgetId={selecionada.id} ano={ano} mes={mes} lidoEm={selecionada.updatedAt.toISOString()} />
                  ) : undefined
                }
              />
              <NotaDeFonte>
                Previsto: o desta versão para o mês. A realizar: as contas a pagar e a receber em aberto que vencem no mês, pelo
                que falta ({doMes.titulosEmAberto} {doMes.titulosEmAberto === 1 ? "título" : "títulos"}). Realizado: o que foi pago e
                recebido no mês, como na aba Caixa{doMes.fonte.tipo === "import" ? " (do relatório importado do Omie)" : ""}. Saldo: o previsto
                menos o realizado e o a realizar; negativo, passou do orçado. O previsto de cada mês se edita na grade do ano, abaixo.
              </NotaDeFonte>
            </>
          )}
          <GradeDoOrcamento
            key={selecionada.id}
            budgetId={selecionada.id}
            modelo={modelo.codigo}
            lidoEm={selecionada.updatedAt.toISOString()}
            grade={textos}
            somenteLeitura={selecionada.status === "APROVADO" || !podeEditar}
          />
          <NotaDeFonte>
            Valores positivos: o sinal vem do grupo — receita soma, despesa subtrai, como na DRE. Os subtotais usam a mesma
            estrutura da DRE econômica (a margem parte da receita bruta). Versão aprovada é somente leitura; para mudar,
            a coordenação reabre. Orçamento é da empresa inteira — não há orçado por centro de custo nem por categoria.
          </NotaDeFonte>
        </>
      )}
    </PageContainer>
  );
}
