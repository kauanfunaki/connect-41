import { PilulaDeCompetencia } from "@/components/shared/PilulasDeData";
import { notFound } from "next/navigation";
import { AlertTriangle, CalendarDays, CheckCircle2, FileText, MailCheck, MailWarning, Send, UserX } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { NotaDeFonte } from "@/components/shared/NotaDeFonte";
import { EmptyState } from "@/components/ui/EmptyState";
import { Selo, type TomDoSelo } from "@/components/ui/Selo";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { GuiaPaga } from "@/components/autorizacoes/GuiaPaga";
import { FilaDasGuias, type LinhaDaFila } from "@/components/autorizacoes/FilaDasGuias";
import { EnvioAutomatico } from "@/components/autorizacoes/EnvioAutomatico";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { Aviso } from "@/components/ui/Aviso";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth/context";
import { scopedCompanyWhere } from "@/lib/auth/scope";
import { acessoAsAutorizacoes } from "@/lib/autorizacoes/servidor";
import { guiasDoMes } from "@/lib/guias/servidor";
import { filaDeEnvio, PARTES_DA_FILA, type FilaDeEnvio, type GuiaNaFila, type ParteDaFila } from "@/lib/guias/filaDeEnvio";
import { empresasNoAutomatico } from "@/lib/guias/porEmailServidor";
import { CAMPOS_DA_EMPRESA_NO_SELETOR, opcoesDeEmpresa } from "@/lib/empresas/opcoesDoSeletor";
import { temSmtpConfigurado } from "@/lib/email/sendMail";
import { nomeExibicao } from "@/lib/companyName";
import { ROTULO_DA_SITUACAO, type SituacaoDaGuia } from "@/lib/guias/situacao";
import { paginaDaUrl } from "@/lib/financeiro/paginaDeContas";
import { Pagination } from "@/components/shared/Pagination";
import { rotaDeEnviarOArquivo, rotaDoEnvio } from "@/lib/envios/regras";
import { hojeIso, dataBR } from "@/lib/datas/calendario";
import { moeda } from "@/lib/financeiro/formato";
import { formatarCompetencia, formatInstantDate, formatInstantDateTime } from "@/lib/format";
import { Card } from "@/components/ui/Card";

export const dynamic = "force-dynamic";

const TOM: Record<SituacaoDaGuia, TomDoSelo> = { VENCIDA: "perigo", EMITIDA: "atencao", ENVIADA: "marca", ABERTA: "marca", PAGA: "sucesso" };

/**
 * As guias do mês (Guias pelo Connect, 28/10/2026): as guias emitidas pelo
 * Connect que vencem no mês, com a situação de cada uma — emitida, enviada,
 * aberta pelo cliente, paga ou vencida — e o que fazer com ela.
 *
 * As outras abas são a fila do envio por e-mail (16/12/2026, FUN-1373): a
 * enviar, sem destinatário, a conferir e enviadas. A aba vai no `?aba=`.
 */
export default async function GuiasDoMesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const ctx = await getAuthContext();
  const acesso = await acessoAsAutorizacoes(ctx);
  if (!acesso) notFound();

  const params = await searchParams;
  const hoje = hojeIso();
  const escopo = await scopedCompanyWhere(ctx);
  const aba: ParteDaFila | "mes" = PARTES_DA_FILA.find((x) => x === params.aba) ?? "mes";
  // No mês, a fila é lida só para as contagens das abas.
  const fila = await filaDeEnvio({ tenantId: acesso.tenantId, escopo, parte: aba === "mes" ? "enviar" : aba, pagina: aba === "mes" ? 1 : paginaDaUrl(params.pagina) });
  const abas = <AbasDasGuias ativa={aba} contagem={fila.contagem} />;
  if (aba !== "mes") return <EnvioPorEmail tenantId={acesso.tenantId} escopo={escopo} podeEnviar={acesso.podeEditar} parte={aba} fila={fila} abas={abas} />;

  const mes = params.mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.mes) ? params.mes : hoje.slice(0, 7);
  // Paginada no servidor (27/11/2026, melhoria-571): a página já vem na ordem
  // da tela (as vencidas primeiro), e os cartões contam o mês inteiro.
  const {
    guias: ordenadas,
    total,
    pagina,
    totalDePaginas,
    contagem: conta,
    aPagarCentavos: aPagar,
  } = await guiasDoMes(acesso.tenantId, mes, hoje, escopo, paginaDaUrl(params.pagina));
  const hrefDaPagina = (p: number) => `/autorizacoes/guias?mes=${mes}${p > 1 ? `&pagina=${p}` : ""}`;

  return (
    <PageContainer>
      <Breadcrumb items={[{ label: "Autorizações de acesso", href: "/autorizacoes" }, { label: "Guias do mês" }]} />
      <PageHeader
        title="Guias do mês"
        action={
          // A pílula de Competência (07/12/2026, MEL-1214): era o mês com o "Aplicar".
          <PilulaDeCompetencia intervalo={false} de={mes} nomeDe="mes" ligada />
        }
      />
      {abas}

      <FaixaDeTotais
        className="mb-6"
        itens={[
          { rotulo: "A pagar no mês", valor: moeda(aPagar), detalhe: `${total - conta.PAGA} de ${total} guias`, icone: <FileText /> },
          { rotulo: "Vencidas", valor: String(conta.VENCIDA), tom: conta.VENCIDA > 0 ? "text-danger" : undefined, icone: <AlertTriangle /> },
          { rotulo: "Sem envio ao cliente", valor: String(conta.EMITIDA), icone: <Send /> },
          { rotulo: "Pagas", valor: String(conta.PAGA), detalhe: `${conta.ABERTA} abertas e ${conta.ENVIADA} só enviadas`, icone: <CheckCircle2 /> },
        ]}
      />

      {total === 0 ? (
        <Card>
          <EmptyState
            title="Nenhuma guia neste mês"
            description="As guias entram aqui quando são emitidas pelo Connect, em Emitir guia na ficha da empresa, ou registradas em Documentos fiscais › Guias de ICMS e ISS."
            icon={<FileText />}
          />
        </Card>
      ) : (
        <div className="c41-tabela overflow-x-auto bg-surface border border-border rounded-lg">
          <table className="w-full min-w-[900px]">
            <thead>
              <tr className="text-micro uppercase tracking-wide text-fg-muted border-b border-border">
                <th className="py-2 pr-3 font-medium">Vencimento</th>
                <th className="py-2 pr-3 font-medium">Empresa</th>
                <th className="py-2 pr-3 font-medium">Guia</th>
                <th className="py-2 pr-3 font-medium">Valor</th>
                <th className="py-2 pr-3 font-medium">Situação</th>
                <th className="py-2 font-medium">Ações</th>
              </tr>
            </thead>
            <tbody>
              {ordenadas.map((g) => (
                <tr key={g.id} className="border-b border-border-soft">
                  <td className="py-2 pr-3 tabular-nums whitespace-nowrap">
                    {g.vencimento ? dataBR(g.vencimento) : "—"}
                    {g.validoAte && g.validoAte !== g.vencimento && <span className="block text-micro text-fg-muted">pagável até {dataBR(g.validoAte)}</span>}
                  </td>
                  <td className="py-2 pr-3">{g.empresa}</td>
                  <td className="py-2 pr-3">
                    {g.descricao}
                    {g.competencia && <span className="block text-micro text-fg-muted">competência {formatarCompetencia(g.competencia)}</span>}
                  </td>
                  <td className="py-2 pr-3 tabular-nums whitespace-nowrap">{g.valorCentavos === null ? "—" : moeda(g.valorCentavos)}</td>
                  <td className="py-2 pr-3">
                    <Selo tom={TOM[g.situacao]}>{ROTULO_DA_SITUACAO[g.situacao]}</Selo>
                  </td>
                  <td className="py-2">
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      {g.arquivoId && (
                        <a href={`/api/arquivos/${g.arquivoId}?ver=1`} target="_blank" rel="noreferrer" className="text-ui text-brand underline">
                          PDF
                        </a>
                      )}
                      {g.envioId ? (
                        <a href={rotaDoEnvio(g.envioId)} className="text-ui text-brand underline">
                          Ver envio
                        </a>
                      ) : g.porEmailEm ? (
                        <span className="text-micro text-fg-muted">por e-mail em {formatInstantDate(g.porEmailEm)}</span>
                      ) : (
                        g.arquivoId &&
                        acesso.podeEditar &&
                        g.situacao !== "PAGA" && (
                          <a href={rotaDeEnviarOArquivo(g.companyId, g.arquivoId)} className="text-ui text-brand underline">
                            Enviar ao cliente
                          </a>
                        )
                      )}
                      {acesso.podeEditar && <GuiaPaga guiaId={g.id} paga={g.situacao === "PAGA"} />}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination page={pagina} totalPages={totalDePaginas} total={total} rotulo="guias" buildHref={hrefDaPagina} />

      <NotaDeFonte>
        Entram as guias emitidas pelo Connect a partir de 28/10/2026 (DAS, DAS do MEI, DCTFWeb, DARF e parcela), no mês do vencimento; a
        DCTFWeb e a parcela, que o Serpro não devolve com vencimento, entram no mês da competência. &quot;Enviada&quot; é o envio ao cliente
        publicado ou o e-mail com o PDF anexo, e
        &quot;aberta&quot;, quando alguém do cliente abriu pelo portal ou pelo link do e-mail (o PDF anexo não avisa que foi aberto). Vencida é a que passou do último dia
        em que o banco aceita a guia. O pagamento é marcado à mão: o Connect ainda não lê o pagamento no extrato. O ICMS e o ISS, que o Serpro
        não gera, entram quando a guia do portal do estado ou da prefeitura é registrada em Documentos fiscais › Guias de ICMS e ISS; o FGTS, quando
        a GFD é anexada na competência do DP.
      </NotaDeFonte>
    </PageContainer>
  );
}

const ABAS: Record<ParteDaFila, { rotulo: string; icone: React.ReactNode }> = {
  enviar: { rotulo: "A enviar", icone: <Send size={16} /> },
  "sem-destinatario": { rotulo: "Sem destinatário", icone: <UserX size={16} /> },
  conferir: { rotulo: "A conferir", icone: <MailWarning size={16} /> },
  enviadas: { rotulo: "Enviadas", icone: <MailCheck size={16} /> },
};

function AbasDasGuias({ ativa, contagem }: { ativa: ParteDaFila | "mes"; contagem: FilaDeEnvio["contagem"] }) {
  return (
    <AbasDeLink
      ativa={ativa}
      aria-label="Guias do mês e envio por e-mail"
      abas={[
        { chave: "mes", rotulo: "Do mês", href: "/autorizacoes/guias", icone: <CalendarDays size={16} /> },
        ...PARTES_DA_FILA.map((p) => ({ chave: p, href: `/autorizacoes/guias?aba=${p}`, contagem: p === "enviadas" ? undefined : contagem[p], ...ABAS[p] })),
      ]}
    />
  );
}

const VAZIO: Record<ParteDaFila, { titulo: string; texto: string }> = {
  enviar: { titulo: "Nada a enviar", texto: "A guia nova entra aqui quando tem o PDF, não venceu e a empresa tem um contato “Recebe guias” com e-mail." },
  "sem-destinatario": { titulo: "Todas as guias têm para quem ir", texto: "Aqui ficam as guias das empresas sem contato marcado como “Recebe guias”." },
  conferir: { titulo: "Nada a conferir", texto: "Aqui ficam os envios que falharam ou ficaram sem resposta do servidor de e-mail." },
  enviadas: { titulo: "Nenhuma guia enviada por e-mail ainda", texto: "As que saírem ficam aqui, com para quem foi, quando e por quem." },
};

/** Data e hora do escritório: "16/12 14:30". */
const quando = (d: Date) => formatInstantDateTime(d, { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

function linhaDaFila(g: GuiaNaFila): LinhaDaFila {
  return {
    id: g.id,
    companyId: g.companyId,
    empresa: g.empresa,
    descricao: g.descricao,
    competencia: g.competencia,
    vencimento: g.vencimento ? dataBR(g.vencimento) : g.validoAte ? `até ${dataBR(g.validoAte)}` : "—",
    valor: g.valorCentavos === null ? "—" : moeda(g.valorCentavos),
    arquivoId: g.arquivoId,
    para: g.destinatarios.map(({ nome, email }) => ({ nome, email })),
    saiEm: g.saiEm ? quando(g.saiEm) : null,
    envio: g.envio && {
      id: g.envio.id,
      situacao: g.envio.situacao,
      motivo: g.envio.motivo,
      quando: `${quando(g.envio.quando)}${g.envio.por ? ` por ${g.envio.por}` : g.envio.automatico ? ", automático" : ""}`,
      destinatarios: g.envio.destinatarios.map(({ nome, email, situacao, motivo }) => ({ nome, email, situacao, motivo })),
    },
  };
}

/** A fila do envio por e-mail (16/12/2026, FUN-1373). */
async function EnvioPorEmail({
  tenantId,
  escopo,
  podeEnviar,
  parte,
  fila,
  abas,
}: {
  tenantId: string;
  escopo: Awaited<ReturnType<typeof scopedCompanyWhere>>;
  podeEnviar: boolean;
  parte: ParteDaFila;
  fila: FilaDeEnvio;
  abas: React.ReactNode;
}) {
  const [comSmtp, ligadas, empresas] = await Promise.all([
    temSmtpConfigurado(tenantId),
    podeEnviar ? empresasNoAutomatico(tenantId, escopo) : [],
    podeEnviar
      ? getPrisma().company.findMany({ where: { AND: [escopo, { tenantId, status: "ACTIVE", guiasPorEmailDesde: null }] }, select: CAMPOS_DA_EMPRESA_NO_SELETOR })
      : [],
  ]);
  return (
    <PageContainer>
      <Breadcrumb items={[{ label: "Autorizações de acesso", href: "/autorizacoes" }, { label: "Guias do mês" }]} />
      <PageHeader
        title="Guias do mês"
        action={
          podeEnviar ? (
            <EnvioAutomatico
              ligadas={ligadas.map((e) => ({ id: e.id, nome: e.nome, desde: formatInstantDate(e.desde), contatos: e.contatos }))}
              opcoes={opcoesDeEmpresa(empresas.map((e) => ({ ...e, nome: nomeExibicao(e) })))}
            />
          ) : undefined
        }
      />
      {abas}
      {!comSmtp && (
        <Aviso tom="atencao" className="mb-4">
          O escritório ainda não tem servidor de e-mail: nenhuma guia sai daqui. O administrador configura o E-mail (SMTP) em
          Configurações › Integrações.
        </Aviso>
      )}
      {fila.linhas.length === 0 ? (
        <EmptyState icon={ABAS[parte].icone} title={VAZIO[parte].titulo} description={VAZIO[parte].texto} />
      ) : (
        <FilaDasGuias key={parte} linhas={fila.linhas.map(linhaDaFila)} parte={parte} total={fila.contagem[parte]} podeEnviar={podeEnviar && comSmtp} />
      )}
      <Pagination
        page={fila.pagina}
        totalPages={fila.totalDePaginas}
        total={fila.contagem[parte]}
        rotulo="guias"
        buildHref={(p) => `/autorizacoes/guias?aba=${parte}${p > 1 ? `&pagina=${p}` : ""}`}
      />
      <NotaDeFonte>
        Entram as guias dos últimos 60 dias que estão no Connect (Serpro, DP e as registradas à mão), em aberto, dentro do prazo, com o PDF nos Arquivos
        e ainda sem envio pelo portal. A guia emitida de novo (DAS, DCTFWeb, parcela e FGTS da mesma competência) entra no lugar da anterior.
      </NotaDeFonte>
    </PageContainer>
  );
}
