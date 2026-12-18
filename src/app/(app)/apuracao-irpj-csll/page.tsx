import Link from "next/link";
import { Calculator, Plus } from "lucide-react";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { Button } from "@/components/ui/Button";
import { Selo } from "@/components/ui/Selo";
import { EmptyState } from "@/components/ui/EmptyState";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { DebouncedSearchInput } from "@/components/shared/DebouncedSearchInput";
import { COLUNA_PELO_CONTEUDO, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { abrirTelaDoModulo, podeNoModulo } from "@/lib/auth/modulo";
import { formatCnpj, formatInstantDateTime } from "@/lib/format";
import { reais } from "@/lib/apuracao-irpj-csll/calculo";
import { MODULO_DA_APURACAO, ROTA_DA_APURACAO, ROTULO_DO_REGIME } from "@/lib/apuracao-irpj-csll/parametros";
import { anosComApuracao, listarApuracoes } from "@/lib/apuracao-irpj-csll/servidor";

export const dynamic = "force-dynamic";

/**
 * Apuração de IRPJ e CSLL (18/12/2026, FUN-900): as apurações trimestrais
 * salvas, da mais nova, com busca por empresa e o ano pela URL.
 */
export default async function ApuracaoIrpjCsllPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo(MODULO_DA_APURACAO);
  const params = await searchParams;
  const busca = params.busca?.trim() || null;
  const anoPedido = Number(params.ano);
  const ano = Number.isInteger(anoPedido) && anoPedido > 2000 ? anoPedido : null;

  const [podeAgir, apuracoes, anos] = await Promise.all([
    podeNoModulo(ctx, MODULO_DA_APURACAO, "agir"),
    listarApuracoes(ctx.tenantId, { busca, ano }),
    anosComApuracao(ctx.tenantId),
  ]);
  const href = (a: number | null) => {
    const q = new URLSearchParams();
    if (a) q.set("ano", String(a));
    if (busca) q.set("busca", busca);
    const s = q.toString();
    return s ? `${ROTA_DA_APURACAO}?${s}` : ROTA_DA_APURACAO;
  };

  return (
    <PageContainer>
      <PageHeader
        title="Apuração de IRPJ e CSLL"
        subtitle="Lucro presumido e lucro real trimestral, com a memória de cálculo e o DARF a pagar."
        action={
          podeAgir ? (
            <Button href={`${ROTA_DA_APURACAO}/nova`}>
              <Plus size={16} aria-hidden /> Nova apuração
            </Button>
          ) : undefined
        }
      />

      <CascoDaTabela
        contagem={contarItens(apuracoes.length, "apuração", "apurações", apuracoes.length === 500)}
        busca={<DebouncedSearchInput paramName="busca" placeholder="Empresa ou CNPJ" className="w-72 max-w-full" />}
        filtros={
          anos.length > 1 ? (
            <SegmentedControl
              label="Ano"
              active={ano ? String(ano) : "todos"}
              items={[{ key: "todos", label: "Todos", href: href(null) }, ...anos.map((a) => ({ key: String(a), label: String(a), href: href(a) }))]}
            />
          ) : undefined
        }
      >
        {apuracoes.length === 0 ? (
          <EmptyState
            icon={<Calculator />}
            title={busca || ano ? "Nenhuma apuração encontrada" : "Nenhum trimestre apurado ainda"}
            description={
              busca || ano
                ? "Confira o nome ou o CNPJ buscado, ou tire o filtro do ano."
                : "Clique em “Nova apuração”, escolha a empresa e o trimestre. A receita vem do acervo fiscal e pode ser corrigida."
            }
          />
        ) : (
          <TabelaPadrao>
            <table className="w-full">
              <thead>
                <tr>
                  <th>Empresa</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Período</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Regime</th>
                  <th className={COLUNA_PELO_CONTEUDO}>IRPJ a pagar</th>
                  <th className={COLUNA_PELO_CONTEUDO}>CSLL a pagar</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Apurada</th>
                </tr>
              </thead>
              <tbody>
                {apuracoes.map((a) => (
                  <tr key={a.id}>
                    <td>
                      <Link href={`${ROTA_DA_APURACAO}/${a.id}`} className="font-semibold text-fg hover:text-brand transition-colors">
                        <TextoDaCelula linhas={2}>{a.empresa}</TextoDaCelula>
                      </Link>
                      {a.cnpj && <span className="block text-micro text-fg-muted tabular-nums">{formatCnpj(a.cnpj)}</span>}
                    </td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>
                      {a.trimestre}º tri/{a.ano}
                    </td>
                    <td className={COLUNA_PELO_CONTEUDO}>
                      <Selo tom={a.regime === "REAL" ? "marca" : "neutro"}>{ROTULO_DO_REGIME[a.regime]}</Selo>
                    </td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{reais(a.irpjCentavos)}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{reais(a.csllCentavos)}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} text-fg-secondary`}>
                      {formatInstantDateTime(a.updatedAt)}
                      {a.apuradoPorNome && <span className="block text-micro text-fg-muted">{a.apuradoPorNome}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaPadrao>
        )}
      </CascoDaTabela>
    </PageContainer>
  );
}
