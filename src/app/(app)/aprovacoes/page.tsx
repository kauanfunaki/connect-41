import { notFound } from "next/navigation";
import { ShieldCheck, Hourglass, Wallet, XCircle, Ban, ListChecks, Scale } from "lucide-react";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, canViewSector, canActOnSector, canManageSector } from "@/lib/auth/context";
import { isModuleEnabled, setoresDoModulo } from "@/lib/modules";
import { getModuleDef } from "@/lib/module-catalog";
import { formatInstantDate } from "@/lib/format";
import { nomeExibicao } from "@/lib/companyName";
import { PageHeader } from "@/components/ui/PageHeader";
import { AbasDoAtendimento } from "@/components/solicitacoes/AbasDoAtendimento";
import { PageContainer } from "@/components/shared/PageContainer";
import { EmptyState } from "@/components/ui/EmptyState";
import { StatusDot } from "@/components/shared/StatusDot";
import { CartoesNoCelular, TabelaNoDesktop, Cartao, TopoDoCartao, InfoDoCartao, PeDoCartao } from "@/components/shared/ListaResponsiva";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { FiltroDaEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { TabelaFiltravel, LinhaFiltravel, FiltroDaColuna } from "@/components/shared/FiltroDeColunas";
import { saoPauloParts } from "@/lib/agenda";
import { DecisaoDaEquipe } from "@/components/aprovacoes/DecisaoDaEquipe";
import { HistoricoDaAprovacao, SeloDaAprovacao, type EventoDaAprovacao } from "@/components/aprovacoes/HistoricoDaAprovacao";
import { NovaAlcada, AlternarAlcada } from "@/components/aprovacoes/FormAlcada";
import { centavosDeDecimal } from "@/lib/financeiro/contas";
import { moeda } from "@/lib/financeiro/formato";
import { podeDecidir, podeEnviarParaAprovacao } from "@/lib/financeiro/aprovacao/regras";
import { MODULO_DE_APROVACOES } from "@/lib/financeiro/aprovacao/servidor";
import { SITUACOES_DA_FILA, situacaoDaFila, whereDaFilaDeAprovacoes, type SituacaoDaFila } from "@/lib/financeiro/aprovacao/fila";
import { empresaDaFilaDeAprovacoes } from "@/lib/financeiro/aprovacao/filaServidor";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { Pagination } from "@/components/shared/Pagination";
import { paginaDaUrl, totalDePaginas } from "@/lib/financeiro/paginaDeContas";
import { usuariosAtivosDasEmpresas } from "@/lib/portal/empresasDaContaDb";

export const dynamic = "force-dynamic";

const MODULE = MODULO_DE_APROVACOES;
const SECTOR = getModuleDef(MODULE)!.sectorCode;

/**
 * Contas da fila por página (27/11/2026, melhoria-571): a fila ia até 500
 * contas de uma vez, com o aviso "filtre por empresa"; agora o banco traz só a
 * página aberta, e a contagem e os totais do topo somam o recorte inteiro.
 */
const POR_PAGINA = 50;

/**
 * Aprovações por alçada: a fila do que espera decisão e o cadastro das alçadas.
 *
 * A fila mostra aguardando e reprovadas — as duas travam a baixa. Aprovada sai
 * da fila e aparece em `/pagar` com o selo; cancelada sai de tudo.
 */
export default async function AprovacoesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) notFound();
  const setores = (await setoresDoModulo(ctx.tenantId, MODULE)) ?? [SECTOR];
  if (!canViewSector(ctx, setores) || !(await isModuleEnabled(ctx.tenantId, MODULE))) notFound();
  const podeAgir = canActOnSector(ctx, setores);
  const gerencia = canManageSector(ctx, setores);

  const params = await searchParams;
  const aba = params.aba === "alcadas" && gerencia ? "alcadas" : "fila";
  // A empresa vem da faixa (05/11/2026): a do foco, ou todas sem foco. A
  // escolha mora em `empresaDaFilaDeAprovacoes` desde 10/11/2026, com o balão
  // da aba "Aprovações" das Solicitações, que conta a fila nesta mesma empresa.
  const { foco, empresaId } = await empresaDaFilaDeAprovacoes(params.empresa);

  const abas = [
    { chave: "fila", rotulo: "Fila", href: `/aprovacoes${empresaId ? `?empresa=${empresaId}` : ""}`, icone: <ListChecks /> },
    ...(gerencia
      ? [{ chave: "alcadas", rotulo: "Alçadas", href: `/aprovacoes?aba=alcadas${empresaId ? `&empresa=${empresaId}` : ""}`, icone: <Scale /> }]
      : []),
  ];

  // "Nova alçada" no cabeçalho, na aba das alçadas (escolha 5A, 08/10/2026):
  // era um cartão aberto no topo da aba. Os usuários do portal são os do grupo
  // da empresa do filtro — a mesma consulta, que a aba fazia.
  const usuariosDaAlcada =
    aba === "alcadas" && empresaId ? await usuariosDoGrupoDaEmpresa(ctx.tenantId, empresaId) : [];

  return (
    <PageContainer>
      <PageHeader
        title="Aprovações"
        action={aba === "alcadas" ? <NovaAlcada companyId={empresaId} usuarios={usuariosDaAlcada} /> : undefined}
      />
      {/* Aba das Solicitações desde 21/10/2026, quando elas estão ligadas: a
          tela saiu do menu do BPO (ver TELAS_DO_BPO_NAS_SOLICITACOES). */}
      {(await isModuleEnabled(ctx.tenantId, "portal_solicitacoes")) && <AbasDoAtendimento ativa="aprovacoes" />}
      {/* A empresa das duas abas é a da faixa "Trabalhando em" (05/11/2026). */}
      <FiltroDaEmpresa foco={foco} />
      <AbasDeLink abas={abas} ativa={aba} />
      {aba === "fila" ? (
        <Fila
          tenantId={ctx.tenantId}
          userId={ctx.userId}
          empresaId={empresaId}
          situacao={situacaoDaFila(params.situacao)}
          paginaPedida={paginaDaUrl(params.pagina)}
          podeAgir={podeAgir}
          gerencia={gerencia}
        />
      ) : (
        <Alcadas tenantId={ctx.tenantId} empresaId={empresaId} />
      )}
    </PageContainer>
  );
}

async function Fila({
  tenantId,
  userId,
  empresaId,
  situacao,
  paginaPedida,
  podeAgir,
  gerencia,
}: {
  tenantId: string;
  userId: string;
  empresaId: string | null;
  situacao: SituacaoDaFila;
  paginaPedida: number;
  podeAgir: boolean;
  gerencia: boolean;
}) {
  const prisma = getPrisma();
  const base = whereDaFilaDeAprovacoes(tenantId, empresaId);
  const buscarPagina = (p: number) =>
    prisma.financeEntry.findMany({
      where: { ...base, approvalStatus: { in: [...situacao.status] } },
      select: {
        id: true,
        status: true,
        paidAt: true,
        kind: true,
        amount: true,
        dueDate: true,
        description: true,
        approvalStatus: true,
        createdById: true,
        createdBy: { select: { name: true } },
        counterparty: { select: { name: true } },
        company: { select: { name: true, displayName: true } },
        approvalEvents: {
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            decision: true,
            reason: true,
            createdAt: true,
            actorUser: { select: { name: true } },
            actorPortal: { select: { name: true } },
          },
        },
      },
      orderBy: [{ dueDate: "asc" }, { id: "asc" }],
      skip: (p - 1) * POR_PAGINA,
      take: POR_PAGINA,
    });
  const [primeira, contagem] = await Promise.all([
    buscarPagina(paginaPedida),
    prisma.financeEntry.groupBy({
      by: ["approvalStatus"],
      where: { ...base, approvalStatus: { in: ["AGUARDANDO", "REPROVADO"] } },
      _count: { _all: true },
      _sum: { amount: true },
    }),
  ]);

  const soma = (s: "AGUARDANDO" | "REPROVADO") => contagem.find((c) => c.approvalStatus === s);
  const aguardando = soma("AGUARDANDO");
  const reprovadas = soma("REPROVADO");

  // O total da lista sai da mesma contagem dos totais do topo: a situação do
  // filtro é aguardando, reprovadas ou as duas, e o `groupBy` já conta cada uma.
  let total = 0;
  for (const s of situacao.status) total += soma(s)?._count._all ?? 0;
  const ultima = totalDePaginas(total, POR_PAGINA);
  // Página além do fim (link antigo, a fila andou): mostra a última que existe.
  const pagina = Math.min(paginaPedida, ultima);
  const linhas = pagina === paginaPedida ? primeira : await buscarPagina(pagina);

  // O veredito e o histórico de cada linha, calculados uma vez: cartão e tabela
  // mostram a mesma decisão, e `podeDecidir` não roda duas vezes por conta.
  const decididas = linhas.map((l) => {
    const valorCentavos = centavosDeDecimal(l.amount);
    const veredito = podeDecidir({ ...l, valorCentavos }, { tipo: "EQUIPE", userId, gerenciaOSetor: gerencia }, "APROVAR");
    const eventos: EventoDaAprovacao[] = l.approvalEvents.map((e) => ({
      id: e.id,
      decisao: e.decision,
      autor: e.actorPortal?.name ?? e.actorUser?.name ?? "—",
      lado: e.actorPortal ? "cliente" : "equipe",
      motivo: e.reason,
      em: e.createdAt,
    }));
    return {
      l,
      valorCentavos,
      descricao: `${l.counterparty.name} · ${moeda(valorCentavos)}`,
      decidir: (l.approvalStatus !== "AGUARDANDO" || !podeAgir
        ? null
        : veredito.pode
          ? true
          : veredito.motivo) as true | string | null,
      eventos,
      ultimoMotivo: [...eventos].reverse().find((e) => e.decisao === "REPROVADO")?.motivo,
    };
  });

  const hrefSituacao = (chave: string) => {
    const q = new URLSearchParams();
    if (empresaId) q.set("empresa", empresaId);
    if (chave !== "todas") q.set("situacao", chave);
    const s = q.toString();
    return s ? `/aprovacoes?${s}` : "/aprovacoes";
  };
  // A página leva a empresa e a situação junto; a 1 fica sem `?pagina=`.
  const hrefPagina = (p: number) => {
    const q = new URLSearchParams();
    if (empresaId) q.set("empresa", empresaId);
    if (situacao.chave !== "todas") q.set("situacao", situacao.chave);
    if (p > 1) q.set("pagina", String(p));
    const s = q.toString();
    return s ? `/aprovacoes?${s}` : "/aprovacoes";
  };

  return (
    <>
      <FaixaDeTotais
        itens={[
          {
            rotulo: "Aguardando",
            valor: String(aguardando?._count._all ?? 0),
            tom: aguardando ? "text-warning-fg" : "",
            icone: <Hourglass />,
            href: hrefSituacao(situacao.chave === "aguardando" ? "todas" : "aguardando"),
            ativo: situacao.chave === "aguardando",
          },
          { rotulo: "Valor aguardando", valor: moeda(aguardando?._sum.amount ? centavosDeDecimal(aguardando._sum.amount) : 0), icone: <Wallet /> },
          {
            rotulo: "Reprovadas",
            valor: String(reprovadas?._count._all ?? 0),
            tom: reprovadas ? "text-danger" : "",
            icone: <XCircle />,
            href: hrefSituacao(situacao.chave === "reprovadas" ? "todas" : "reprovadas"),
            ativo: situacao.chave === "reprovadas",
          },
          {
            rotulo: "Valor reprovado",
            valor: moeda(reprovadas?._sum.amount ? centavosDeDecimal(reprovadas._sum.amount) : 0),
            tom: "text-fg-muted",
            icone: <Ban />,
          },
        ]}
      />
      {/* Situação no botão "Filtros" (conferência de 30/09); a empresa saiu
          para o seletor do topo (15/10/2026). */}
      <CascoDaTabela
        contagem={contarItens(total, "conta", "contas")}
        filtros={
          <FiltrosDaTela
            naBarra
            campos={[
              {
                chave: "situacao",
                rotulo: "Situação",
                vazioLabel: "Aguardando e reprovadas",
                opcoes: SITUACOES_DA_FILA.filter((s) => s.chave !== "todas").map((s) => ({ value: s.chave, label: s.rotulo })),
              },
            ]}
          />
        }
      >
        {linhas.length === 0 ? (
          <EmptyState
            icon={<ShieldCheck />}
            title="Nada esperando decisão"
            description="Contas a pagar lançadas em empresas com alçada entram aqui sozinhas."
          />
        ) : (
          <>
            <CartoesNoCelular>
              {decididas.map(({ l, valorCentavos, descricao, decidir, eventos, ultimoMotivo }) => (
                <Cartao key={l.id}>
                  <TopoDoCartao nome={l.counterparty.name} valor={moeda(valorCentavos)} />
                  {l.description && <InfoDoCartao>{l.description}</InfoDoCartao>}
                  <InfoDoCartao className="mt-1 tabular-nums">vence {formatInstantDate(l.dueDate)}</InfoDoCartao>
                  <InfoDoCartao>
                    {nomeExibicao(l.company)} · lançada por {l.createdBy?.name ?? "—"}
                  </InfoDoCartao>
                  {l.approvalStatus === "REPROVADO" && ultimoMotivo && (
                    <span className="block text-micro text-danger mt-1 break-words">“{ultimoMotivo}”</span>
                  )}
                  <PeDoCartao>
                    <SeloDaAprovacao status={l.approvalStatus} />
                    <HistoricoDaAprovacao eventos={eventos} />
                  </PeDoCartao>
                  <div className="mt-2">
                    <DecisaoDaEquipe
                      entryId={l.id}
                      descricao={descricao}
                      decidir={decidir}
                      reenviar={podeAgir && l.approvalStatus === "REPROVADO" && podeEnviarParaAprovacao(l).pode}
                    />
                  </div>
                </Cartao>
              ))}
            </CartoesNoCelular>

            {/* Desde a paginação (27/11/2026, melhoria-571) o funil das colunas
                filtra a página aberta, como em Exigências e Certificados. */}
            <TabelaFiltravel
              linhas={decididas.map(({ l }) => ({
                id: l.id,
                valores: {
                  vencimento: saoPauloParts(l.dueDate).dateKey,
                  fornecedor: l.counterparty.name,
                  lancadaPor: l.createdBy?.name ?? "",
                  empresa: nomeExibicao(l.company),
                  aprovacao: l.approvalStatus === "AGUARDANDO" ? "Aguardando" : l.approvalStatus === "REPROVADO" ? "Reprovada" : l.approvalStatus,
                },
              }))}
            >
            <TabelaNoDesktop padrao>
            <table className="w-full min-w-[960px]">
              <thead>
                <tr className="text-micro uppercase tracking-wide text-fg-muted border-b border-border">
                  <th className="py-2 pr-3 font-medium">
                    <FiltroDaColuna rotulo="Vencimento" chave="vencimento" tipo="data" />
                  </th>
                  <th className="py-2 pr-3 font-medium">
                    <FiltroDaColuna
                      rotulo="Fornecedor"
                      campos={[
                        { chave: "fornecedor", rotulo: "Fornecedor" },
                        { chave: "lancadaPor", rotulo: "Lançada por" },
                      ]}
                    />
                  </th>
                  <th className="py-2 pr-3 font-medium">
                    <FiltroDaColuna rotulo="Empresa" chave="empresa" />
                  </th>
                  <th className="py-2 pr-3 font-medium">Valor</th>
                  <th className="py-2 pr-3 font-medium">
                    <FiltroDaColuna rotulo="Aprovação" chave="aprovacao" align="right" />
                  </th>
                  <th className="py-2 font-medium"></th>
                </tr>
              </thead>
              <tbody>
                {decididas.map(({ l, valorCentavos, descricao, decidir, eventos, ultimoMotivo }) => (
                    <LinhaFiltravel key={l.id} id={l.id} className="border-b border-border-soft align-top">
                      <td className="py-2.5 pr-3 tabular-nums whitespace-nowrap">{formatInstantDate(l.dueDate)}</td>
                      <td className="py-2.5 pr-3">
                        <span className="font-medium">{l.counterparty.name}</span>
                        {l.description && <span className="block text-micro text-fg-muted truncate max-w-[240px]">{l.description}</span>}
                        <span className="block text-micro text-fg-muted">lançada por {l.createdBy?.name ?? "—"}</span>
                      </td>
                      <td className="py-2.5 pr-3 text-fg-secondary">{nomeExibicao(l.company)}</td>
                      <td className="py-2.5 pr-3 text-right tabular-nums font-medium">{moeda(valorCentavos)}</td>
                      <td className="py-2.5 pr-3">
                        <SeloDaAprovacao status={l.approvalStatus} />
                        {l.approvalStatus === "REPROVADO" && ultimoMotivo && (
                          <span className="block text-micro text-danger mt-1 max-w-[260px]">“{ultimoMotivo}”</span>
                        )}
                        <HistoricoDaAprovacao eventos={eventos} />
                      </td>
                      <td className="py-2.5">
                        <DecisaoDaEquipe
                          entryId={l.id}
                          descricao={descricao}
                          decidir={decidir}
                          reenviar={podeAgir && l.approvalStatus === "REPROVADO" && podeEnviarParaAprovacao(l).pode}
                        />
                      </td>
                    </LinhaFiltravel>
                ))}
              </tbody>
            </table>
            </TabelaNoDesktop>
            </TabelaFiltravel>
          </>
        )}
      </CascoDaTabela>
      <Pagination page={pagina} totalPages={ultima} buildHref={hrefPagina} total={total} rotulo="contas" />
    </>
  );
}

async function Alcadas({
  tenantId,
  empresaId,
}: {
  tenantId: string;
  empresaId: string | null;
}) {
  const prisma = getPrisma();
  const alcadas = await prisma.portalApprovalLimit.findMany({
    where: { tenantId, ...(empresaId ? { companyId: empresaId } : {}) },
    select: {
      id: true,
      maxAmount: true,
      active: true,
      company: { select: { name: true, displayName: true } },
      portalUser: { select: { name: true, email: true, active: true } },
    },
    orderBy: [{ companyId: "asc" }, { maxAmount: "desc" }],
    take: 1000,
  });

  return (
    <>
      {/* No casco da fila ao lado, com a contagem na barra e o vazio dentro
          (08/10/2026). */}
      <CascoDaTabela contagem={contarItens(alcadas.length, "alçada", "alçadas")}>
      {alcadas.length === 0 ? (
        <EmptyState icon={<ShieldCheck />} title="Nenhuma alçada cadastrada" description="Sem alçada, as contas não entram em aprovação sozinhas." />
      ) : (
        <>
          <CartoesNoCelular>
            {alcadas.map((a) => (
              <Cartao key={a.id}>
                <TopoDoCartao nome={nomeExibicao(a.company)} valor={moeda(centavosDeDecimal(a.maxAmount))} />
                <InfoDoCartao className="mt-1">
                  {a.portalUser.name} · {a.portalUser.email}
                </InfoDoCartao>
                <PeDoCartao>
                  <SituacaoDaAlcada ativa={a.active} usuarioAtivo={a.portalUser.active} />
                  <span className="ml-auto">
                    <AlternarAlcada id={a.id} ativa={a.active} />
                  </span>
                </PeDoCartao>
              </Cartao>
            ))}
          </CartoesNoCelular>

          {/* Funil na Empresa, no usuário e na Situação, que repetem valor
              (15/10/2026), como na Fila ao lado. */}
          <TabelaFiltravel
            linhas={alcadas.map((a) => ({
              id: a.id,
              valores: {
                empresa: nomeExibicao(a.company),
                usuario: a.portalUser.name,
                situacao: rotuloDaAlcada(a.active, a.portalUser.active),
              },
            }))}
          >
          <TabelaNoDesktop padrao>
          <table className="w-full min-w-[720px]">
            <thead>
              <tr className="text-left text-micro uppercase tracking-wide text-fg-muted border-b border-border">
                <th className="py-2 pr-3 font-medium"><FiltroDaColuna rotulo="Empresa" chave="empresa" /></th>
                <th className="py-2 pr-3 font-medium"><FiltroDaColuna rotulo="Usuário do portal" chave="usuario" /></th>
                <th className="py-2 pr-3 font-medium text-right">Teto</th>
                <th className="py-2 pr-3 font-medium"><FiltroDaColuna rotulo="Situação" chave="situacao" align="right" /></th>
                <th className="py-2 font-medium"></th>
              </tr>
            </thead>
            <tbody>
              {alcadas.map((a) => (
                <LinhaFiltravel key={a.id} id={a.id} className="border-b border-border-soft">
                  <td className="py-2.5 pr-3">{nomeExibicao(a.company)}</td>
                  <td className="py-2.5 pr-3">
                    {a.portalUser.name}
                    <span className="block text-micro text-fg-muted">{a.portalUser.email}</span>
                  </td>
                  <td className="py-2.5 pr-3 text-right tabular-nums">{moeda(centavosDeDecimal(a.maxAmount))}</td>
                  <td className="py-2.5 pr-3">
                    <SituacaoDaAlcada ativa={a.active} usuarioAtivo={a.portalUser.active} />
                  </td>
                  <td className="py-2.5">
                    <AlternarAlcada id={a.id} ativa={a.active} />
                  </td>
                </LinhaFiltravel>
              ))}
            </tbody>
          </table>
          </TabelaNoDesktop>
          </TabelaFiltravel>
        </>
      )}
      </CascoDaTabela>
    </>
  );
}

/**
 * Ativa ou inativa — o ativo/inativo de um cadastro, então a bolinha, e não o
 * selo de situação (escolha 2A do Kauan, 08/10/2026). Alçada ativa de usuário
 * desativado não conta — ver `whereDaAlcadaValida` —, e diz o porquê.
 */
function rotuloDaAlcada(ativa: boolean, usuarioAtivo: boolean): string {
  return !usuarioAtivo ? "Usuário inativo" : ativa ? "Ativa" : "Inativa";
}

function SituacaoDaAlcada({ ativa, usuarioAtivo }: { ativa: boolean; usuarioAtivo: boolean }) {
  const valendo = ativa && usuarioAtivo;
  return <StatusDot color={valendo ? "var(--c41-success)" : "var(--c41-fg-muted)"} label={rotuloDaAlcada(ativa, usuarioAtivo)} />;
}

/** Os acessos ativos que enxergam a empresa no portal (ligados a ela ou à matriz dela, desde 14/10/2026). */
async function usuariosDoGrupoDaEmpresa(tenantId: string, companyId: string) {
  const usuarios = await usuariosAtivosDasEmpresas(tenantId, [companyId]);
  return usuarios.map((u) => ({ id: u.id, nome: u.name, email: u.email }));
}
