import Link from "next/link";
import { notFound } from "next/navigation";
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, Landmark } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { NotaDeFonte } from "@/components/shared/NotaDeFonte";
import { FormularioDeFiltro } from "@/components/shared/NavegacaoSemRecarregar";
import { Card } from "@/components/ui/Card";
import { Aviso } from "@/components/ui/Aviso";
import { Accordion } from "@/components/ui/Accordion";
import { Button } from "@/components/ui/Button";
import { CampoMes } from "@/components/ui/CampoMes";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, canActOnSector, canViewSector } from "@/lib/auth/context";
import { isModuleEnabled, setoresDoModulo } from "@/lib/modules";
import { nomeExibicao } from "@/lib/companyName";
import { formatCnpj, formatInstantDate, formatarCompetencia } from "@/lib/format";
import { dataBR, hojeIso } from "@/lib/datas/calendario";
import { moeda } from "@/lib/financeiro/formato";
import { CAMPOS_DA_EMPRESA_NO_SELETOR } from "@/lib/empresas/opcoesDoSeletor";
import { escolherEmpresaDaTela } from "@/lib/empresas/ultimaEmpresa";
import { FiltroDaEmpresa, EscolhaAEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { FechamentoDaSerie } from "@/components/fiscal/reinf/FechamentoDaSerie";
import { SERIES, mudouDepoisDoFechamento, prazoDaCompetencia, resumoDaSerie, type LinhaDoEvento, type TributoDaReinf } from "@/lib/fiscal/reinf/apuracao";
import { apuracaoDaCompetencia, fechamentosDaCompetencia, TETO_DE_NOTAS } from "@/lib/fiscal/reinf/servidor";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

export const dynamic = "force-dynamic";

const SECTOR = "fiscal";
const MODULE = "fiscal_documentos";
const ROTA = "/documentos-fiscais/reinf";

/** A Reinf de um mês se entrega no mês seguinte: a tela abre no mês passado. */
function mesPassado(hoje: string): string {
  const [a, m] = hoje.slice(0, 7).split("-").map(Number);
  return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`;
}

const ROTULO_DO_TRIBUTO: Record<TributoDaReinf, string> = { INSS: "INSS", IRRF: "IR", CSLL: "CSLL", PIS: "PIS", COFINS: "COFINS" };

function Evento({ codigo, titulo, explicacao, quem, linhas }: { codigo: string; titulo: string; explicacao: string; quem: string; linhas: LinhaDoEvento[] }) {
  const retido = linhas.reduce((s, l) => s + l.retidoCentavos, 0);
  return (
    <Card className="p-4 flex flex-col gap-3">
      <div>
        <h2 className="text-fs-4 font-semibold text-fg">
          {codigo} · {titulo}
        </h2>
        <p className="text-fs-2 text-fg-secondary">{explicacao}</p>
      </div>
      {linhas.length === 0 ? (
        <VazioDeSecao>Nenhuma nota com esta retenção na competência.</VazioDeSecao>
      ) : (
        <>
          <p className="text-fs-2 text-fg-secondary">
            {linhas.length} {linhas.length === 1 ? "evento" : "eventos"} (um por {quem}) · retido {moeda(retido)}
          </p>
          <div className="flex flex-col gap-2">
            {linhas.map((l) => (
              <Accordion
                key={l.documento}
                className="rounded-lg border border-border-soft px-3 py-2"
                classeDoCabecalho="w-full text-left"
                classeDoConteudo="pt-3"
                titulo={
                  <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <span className="text-fg">{l.nome}</span>
                    <span className="text-micro text-fg-muted tabular-nums">{formatCnpj(l.documento)}</span>
                    <span className="text-micro text-fg-muted">
                      {l.notas.length} {l.notas.length === 1 ? "nota" : "notas"} · bruto {moeda(l.brutoCentavos)}
                    </span>
                    <span className="tabular-nums font-medium text-fg">retido {moeda(l.retidoCentavos)}</span>
                    {Object.keys(l.porTributo).length > 0 && (
                      <span className="text-micro text-fg-muted">
                        {Object.entries(l.porTributo)
                          .map(([t, v]) => `${ROTULO_DO_TRIBUTO[t as TributoDaReinf]} ${moeda(v ?? 0)}`)
                          .join(" · ")}
                      </span>
                    )}
                  </span>
                }
              >
                <div className="c41-tabela overflow-x-auto">
                  <table className="w-full min-w-[520px]">
                    <thead>
                      <tr>
                        {["Nota", "Emissão", "Bruto", "Retido"].map((c) => (
                          <th key={c} className="px-3 py-1.5">
                            {c}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {l.notas.map((n) => (
                        <tr key={n.id}>
                          <td className="px-3 py-1.5">
                            <Link href={`/documentos-fiscais/${n.id}`} className="text-brand underline">
                              {n.serie ? `${n.serie}-` : ""}
                              {n.numero}
                            </Link>
                          </td>
                          <td className="px-3 py-1.5 tabular-nums">{dataBR(n.emitidaEm)}</td>
                          <td className="px-3 py-1.5 tabular-nums">{moeda(n.brutoCentavos)}</td>
                          <td className="px-3 py-1.5 tabular-nums">{moeda(n.retidoCentavos)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </Accordion>
            ))}
          </div>
        </>
      )}
    </Card>
  );
}

/**
 * A EFD-Reinf da empresa (30/11/2026, funcionalidade-902): as retenções das
 * NFS-e da competência, já separadas no evento em que entram (R-2010, R-2020
 * e R-4020), o que falta para declarar, e o fechamento de cada série (R-2099 e
 * R-4099) registrado com o recibo.
 */
export default async function ReinfPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) notFound();
  // Abre para quem vê: a Diretoria lê (02/12/2026, FUN-962); registrar o fechamento pede "agir".
  const setores = (await setoresDoModulo(ctx.tenantId, MODULE)) ?? SECTOR;
  if (!canViewSector(ctx, setores)) notFound();
  const podeAgir = canActOnSector(ctx, setores);
  if (!(await isModuleEnabled(ctx.tenantId, MODULE))) notFound();
  const params = await searchParams;
  const hoje = hojeIso();
  const mes = params.mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.mes) && params.mes <= hoje.slice(0, 7) ? params.mes : mesPassado(hoje);

  const empresas = (
    await getPrisma().company.findMany({ where: { tenantId: ctx.tenantId, status: { in: ["ACTIVE", "PROSPECT"] } }, select: CAMPOS_DA_EMPRESA_NO_SELETOR })
  )
    .map((e) => ({ id: e.id, nome: nomeExibicao(e), logoUrl: e.logoUrl, cnpj: e.cnpj, matrizId: e.parentCompanyId }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const { escolha, empresa, foco } = await escolherEmpresaDaTela(ctx, params.empresa, empresas, { comFoco: true });

  const trilha = <Breadcrumb items={[{ label: "Documentos fiscais", href: "/documentos-fiscais" }, { label: "EFD-Reinf" }]} />;
  const filtro = (
    <FormularioDeFiltro action={ROTA} className="flex items-center gap-2">
      {params.empresa && <input type="hidden" name="empresa" value={params.empresa} />}
      <CampoMes compact name="mes" defaultValue={mes} max={hoje.slice(0, 7)} className="w-40" aria-label="Competência" />
      <Button type="submit" variant="secondary" size="sm">
        Aplicar
      </Button>
    </FormularioDeFiltro>
  );

  if (!empresa) {
    return (
      <PageContainer>
        {trilha}
        <PageHeader title="EFD-Reinf" />
        <FiltroDaEmpresa foco={foco} />
        <EscolhaAEmpresa escolha={escolha} porQue="A Reinf é de cada empresa: as retenções das notas dela no mês." />
      </PageContainer>
    );
  }

  const cnpj = (empresa.cnpj ?? "").replace(/\D/g, "");
  if (cnpj.length !== 14) {
    return (
      <PageContainer>
        {trilha}
        <PageHeader title="EFD-Reinf" />
        <FiltroDaEmpresa foco={foco} />
        <Aviso tom="atencao">A empresa não tem CNPJ no cadastro. A Reinf é por CNPJ: cadastre o CNPJ para ver as retenções.</Aviso>
      </PageContainer>
    );
  }

  const [{ apuracao, truncada }, fechamentos] = await Promise.all([
    apuracaoDaCompetencia(ctx.tenantId, empresa.id, cnpj, mes),
    fechamentosDaCompetencia(ctx.tenantId, empresa.id, mes),
  ]);
  const soma = (linhas: LinhaDoEvento[]) => linhas.reduce((s, l) => s + l.retidoCentavos, 0);
  const prazo = dataBR(prazoDaCompetencia(mes));

  return (
    <PageContainer>
      {trilha}
      <PageHeader title="EFD-Reinf" action={filtro} />
      <FiltroDaEmpresa foco={foco} />

      <FaixaDeTotais
        className="mb-4"
        itens={[
          { rotulo: "INSS retido de prestadores (R-2010)", valor: moeda(soma(apuracao.r2010)), detalhe: `${apuracao.r2010.length} prestadores`, icone: <ArrowDownLeft /> },
          { rotulo: "INSS retido pelos clientes (R-2020)", valor: moeda(soma(apuracao.r2020)), detalhe: `${apuracao.r2020.length} tomadores`, icone: <ArrowUpRight /> },
          { rotulo: "IR e CSRF retidos (R-4020)", valor: moeda(soma(apuracao.r4020)), detalhe: `${apuracao.r4020.length} beneficiários`, icone: <Landmark /> },
          {
            rotulo: "Pendências",
            valor: String(apuracao.pendencias.length),
            detalhe: `${apuracao.notasLidas} NFS-e de ${formatarCompetencia(mes)}`,
            tom: apuracao.pendencias.length > 0 ? "text-warning-fg" : undefined,
            icone: <AlertTriangle />,
          },
        ]}
      />

      {truncada && (
        <Aviso tom="atencao" className="mb-4">
          A competência tem mais de {Number(TETO_DE_NOTAS).toLocaleString("pt-BR")} NFS-e: a tela leu as primeiras {Number(TETO_DE_NOTAS).toLocaleString("pt-BR")}. Os totais estão incompletos.
        </Aviso>
      )}

      <div className="flex flex-col gap-4">
        <Card className="p-4 flex flex-col gap-3">
          <h2 className="text-fs-4 font-semibold text-fg">Fechamento de {formatarCompetencia(mes)}</h2>
          <div className="grid gap-3 md:grid-cols-2">
            {SERIES.map((serie) => {
              const f = fechamentos[serie];
              const agora = resumoDaSerie(apuracao, serie);
              return (
                <FechamentoDaSerie
                  key={`${empresa.id}|${mes}|${serie}`}
                  companyId={empresa.id}
                  competencia={mes}
                  serie={serie}
                  prazo={prazo}
                  eventos={agora.eventos}
                  hoje={hoje}
                  podeAgir={podeAgir}
                  fechamento={
                    f
                      ? {
                          id: f.id,
                          recibo: f.recibo,
                          enviadoEm: f.enviadoEm,
                          semMovimento: f.semMovimento,
                          registrado: `${formatInstantDate(f.registradoEm)}${f.registradoPor ? ` por ${f.registradoPor}` : ""}`,
                          mudou: mudouDepoisDoFechamento(f.resumo, agora),
                        }
                      : null
                  }
                />
              );
            })}
          </div>
        </Card>

        {apuracao.pendencias.length > 0 && (
          <Card className="p-4 flex flex-col gap-2">
            <h2 className="text-fs-4 font-semibold text-fg">O que falta para declarar</h2>
            <ul className="flex flex-col gap-1.5">
              {apuracao.pendencias.map((p) => (
                <li key={`${p.notaId}|${p.texto}`} className="text-fs-2 text-fg-secondary">
                  <Link href={`/documentos-fiscais/${p.notaId}`} className="text-brand underline">
                    NFS-e {p.numero}
                  </Link>
                  : {p.texto}
                </li>
              ))}
            </ul>
          </Card>
        )}

        <Evento
          codigo="R-2010"
          titulo="INSS retido nos serviços tomados"
          explicacao="A empresa contratou cessão de mão de obra ou empreitada e reteve o INSS (11%) do prestador. Um evento por prestador."
          quem="prestador"
          linhas={apuracao.r2010}
        />
        <Evento
          codigo="R-2020"
          titulo="INSS retido nos serviços prestados"
          explicacao="O cliente (tomador) reteve o INSS da nota da empresa. Um evento por tomador."
          quem="tomador"
          linhas={apuracao.r2020}
        />
        <Evento
          codigo="R-4020"
          titulo="IR e CSRF retidos de pessoas jurídicas"
          explicacao="IR, CSLL, PIS e COFINS que a empresa reteve ao pagar outra empresa. Um evento por beneficiário."
          quem="beneficiário"
          linhas={apuracao.r4020}
        />
      </div>

      <NotaDeFonte>
        Lê as NFS-e da empresa no acervo de documentos fiscais, pela competência da nota, sem as canceladas; as retenções são as que o XML
        declara. O que o acervo não traz e precisa ser informado na transmissão: o tipo de serviço do R-2010 e do R-2020 (tabela 06) e a natureza
        do rendimento do R-4020 (tabela 01). No R-4020 o fato gerador é o pagamento, não a emissão: nota emitida num mês e paga no outro vai no
        mês do pagamento. Pagamento a pessoa física (R-4010) e retenções fora de nota não saem daqui. O envio dos eventos ainda é feito fora do
        Connect: a transmissão pelo certificado espera a mesma decisão do eSocial do DP 2. Prazo: dia 15 do mês seguinte, antecipado quando não
        é dia útil.
      </NotaDeFonte>
    </PageContainer>
  );
}
