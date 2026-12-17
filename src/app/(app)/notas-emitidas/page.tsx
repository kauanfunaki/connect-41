import Link from "next/link";
import { ReceiptText } from "lucide-react";
import { saoPauloParts } from "@/lib/agenda";
import { abrirTelaDoModulo, podeNoModulo } from "@/lib/auth/modulo";
import { empresasDoSeletor } from "@/lib/financeiro/consultas";
import { escolherEmpresaDaTela } from "@/lib/empresas/ultimaEmpresa";
import { formatarReaisDeCentavos } from "@/lib/format";
import { diaDaChave } from "@/lib/financeiro/paginaDeContas";
import { ROTULO_DO_TIPO_DA_NOTA, TIPOS_DA_NOTA, competenciaDaUrl, tipoDaUrl, totaisDasNotas } from "@/lib/bpo/vendasECompras";
import { NOTAS_NA_TELA, notasEmitidasDoMes } from "@/lib/bpo/vendasEComprasServidor";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { Card } from "@/components/ui/Card";
import { Selo } from "@/components/ui/Selo";
import { CampoMes } from "@/components/ui/CampoMes";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { PageContainer } from "@/components/shared/PageContainer";
import { NotaDeFonte } from "@/components/shared/NotaDeFonte";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { COLUNA_PELO_CONTEUDO, CabecalhoDeAcoes, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { ArquivosDaNotaEmitida } from "@/components/bpo/ArquivosDaNotaEmitida";
import { FiltroDePeriodo } from "@/components/financeiro/FiltroDePeriodo";
import { FiltroDaEmpresa, EscolhaAEmpresa } from "@/components/empresas/FiltroDaEmpresa";

export const dynamic = "force-dynamic";

const MODULO = "bpo_notas_emitidas";
const TITULO = "Notas emitidas";

/**
 * Notas emitidas (06/12/2026, MEL-1150, seção 5 A do paralelo BPO × Omie):
 * o Painel de NF-e do Omie no menu do BPO — os totais do mês por situação e
 * por tipo, e a lista das notas de saída da empresa. Lê o acervo que o Fiscal
 * já grava (as notas do Omie e as do SPED): nada novo é lido aqui. A nota abre
 * na ficha do Documentos fiscais.
 *
 * Baixar o PDF e o XML de cada nota (09/12/2026, MEL-1293, retorno do BPO no
 * CHA-21): no "⋯" da linha, por /api/notas-emitidas/[id]. De onde vem cada
 * arquivo: src/lib/bpo/arquivosDaNota.ts.
 */
export default async function NotasEmitidasPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo(MODULO);
  const tenantId = ctx.tenantId!;
  const sp = await searchParams;
  const hojeKey = saoPauloParts(new Date()).dateKey;
  const competencia = competenciaDaUrl(sp.mes, hojeKey);
  const tipo = tipoDaUrl(sp.tipo);

  const empresas = await empresasDoSeletor(tenantId);
  const { escolha, empresa, foco } = await escolherEmpresaDaTela(ctx, sp.empresa, empresas, { comFoco: true });
  if (!empresa) {
    return (
      <PageContainer>
        <PageHeader title={TITULO} />
        <FiltroDaEmpresa foco={foco} />
        <EscolhaAEmpresa escolha={escolha} porQue="As notas emitidas são de uma empresa por vez." />
      </PageContainer>
    );
  }
  if (!empresa.cnpj) {
    return (
      <PageContainer>
        <PageHeader title={TITULO} />
        <FiltroDaEmpresa foco={foco} />
        <Card>
          <EmptyState icon={<ReceiptText />} title="A empresa não tem CNPJ no cadastro" description="As notas emitidas são achadas pelo CNPJ da empresa como emitente." />
        </Card>
      </PageContainer>
    );
  }

  const [{ contagem, notas, noTeto }, veDocumentos] = await Promise.all([
    notasEmitidasDoMes({ tenantId, companyId: empresa.id, cnpj: empresa.cnpj, competencia, tipo }),
    // A ficha é do Documentos fiscais: sem ele, o link dava "não encontrada" (BUG-1401).
    podeNoModulo(ctx, "fiscal_documentos", "ver"),
  ]);
  const totais = totaisDasNotas(contagem);
  const endereco = (t: string | null) => `/notas-emitidas?empresa=${empresa.id}&mes=${competencia}${t ? `&tipo=${t}` : ""}`;
  const moeda = formatarReaisDeCentavos;

  return (
    <PageContainer>
      <PageHeader title={TITULO} />
      <FiltroDaEmpresa foco={foco}>
        <FiltroDePeriodo acao="/notas-emitidas" extras={{ empresa: empresa.id, ...(tipo ? { tipo } : {}) }} naFileira>
          <CampoMes compact name="mes" defaultValue={competencia} className="w-40" aria-label="Mês de emissão" />
        </FiltroDePeriodo>
      </FiltroDaEmpresa>

      <FaixaDeTotais
        itens={[
          { rotulo: "Autorizadas", valor: `${totais.autorizadas.n} · ${moeda(totais.autorizadas.centavos)}` },
          { rotulo: "Canceladas", valor: String(totais.canceladas.n), tom: totais.canceladas.n > 0 ? "text-fg-muted" : undefined },
          { rotulo: "NF-e", valor: moeda(totais.porTipo.NFE.centavos) },
          { rotulo: "NFS-e", valor: moeda(totais.porTipo.NFSE.centavos) },
        ]}
      />

      <div className="mb-3">
        <SegmentedControl
          label="Tipo"
          active={tipo ?? "todas"}
          items={[{ key: "todas", label: "Todas", href: endereco(null) }, ...TIPOS_DA_NOTA.map((t) => ({ key: t, label: ROTULO_DO_TIPO_DA_NOTA[t], href: endereco(t) }))]}
        />
      </div>

      <CascoDaTabela contagem={contarItens(notas.length, "nota", "notas")}>
        {notas.length === 0 ? (
          <EmptyState icon={<ReceiptText />} title="Nenhuma nota emitida neste mês" description="As notas chegam ao acervo pela leitura do Omie e pelo SPED, no Fiscal." />
        ) : (
          <TabelaPadrao>
            <table className="w-full">
              <thead>
                <tr>
                  <th className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>Nº</th>
                  <th className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>Tipo</th>
                  <th className="px-3">Cliente</th>
                  <th className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>Emissão</th>
                  <th className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>Valor</th>
                  <th className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>Situação</th>
                  <CabecalhoDeAcoes />
                </tr>
              </thead>
              <tbody>
                {notas.map((n) => {
                  const nome = `${ROTULO_DO_TIPO_DA_NOTA[n.tipo]} ${n.numero}${n.serie ? `/${n.serie}` : ""}`;
                  return (
                    <tr key={n.id} className="relative border-b border-border">
                      <td className={`px-3 tabular-nums ${COLUNA_PELO_CONTEUDO}`}>
                        {veDocumentos ? (
                          <Link
                            href={`/documentos-fiscais/${n.id}`}
                            aria-label={`Abrir ${nome}`}
                            className="font-medium text-brand hover:underline after:absolute after:inset-0 after:content-['']"
                          >
                            {n.numero}
                            {n.serie ? `/${n.serie}` : ""}
                          </Link>
                        ) : (
                          <>
                            {n.numero}
                            {n.serie ? `/${n.serie}` : ""}
                          </>
                        )}
                      </td>
                      <td className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>{ROTULO_DO_TIPO_DA_NOTA[n.tipo]}</td>
                      <td className="px-3">
                        <TextoDaCelula>{n.cliente ?? "—"}</TextoDaCelula>
                      </td>
                      <td className={`px-3 tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{diaDaChave(n.emissao)}</td>
                      <td className={`px-3 tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{moeda(n.centavos)}</td>
                      <td className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>
                        {n.situacao === "CANCELADA" ? <Selo tom="neutro">Cancelada</Selo> : <Selo tom="sucesso">Autorizada</Selo>}
                      </td>
                      {/* Por cima do link da linha: o "⋯" não abre a ficha. */}
                      <td className={`relative z-10 px-3 ${COLUNA_PELO_CONTEUDO}`}>
                        <ArquivosDaNotaEmitida id={n.id} nome={nome} arquivos={n.arquivos} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TabelaPadrao>
        )}
      </CascoDaTabela>
      <NotaDeFonte>
        As notas em que a empresa é a emitente, do acervo do Fiscal (lidas do Omie e do SPED), pela competência.
        {noTeto ? ` A lista mostra as ${NOTAS_NA_TELA} mais recentes; os totais contam o mês inteiro.` : ""} As NFS-e emitidas direto no Omie aparecem quando o
        acervo as tem.
      </NotaDeFonte>
    </PageContainer>
  );
}
