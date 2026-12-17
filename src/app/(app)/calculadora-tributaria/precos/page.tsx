import Link from "next/link";
import { Plus, Tags } from "lucide-react";
import { PageContainer } from "@/components/shared/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { DebouncedSearchInput } from "@/components/shared/DebouncedSearchInput";
import {
  COLUNA_PELO_CONTEUDO,
  CabecalhoDeAcoes,
  Cartao,
  CartoesNoCelular,
  InfoDoCartao,
  PeDoCartao,
  TabelaNoDesktop,
  TextoDaCelula,
  TopoDoCartao,
} from "@/components/shared/ListaResponsiva";
import { AbasDaCalculadora } from "@/components/tributario/calculadora/AbasDaCalculadora";
import { ExcluirSimulacaoDePreco } from "@/components/tributario/calculadora/ExcluirSimulacaoDePreco";
import { abrirTelaDoModulo, podeNoModulo } from "@/lib/auth/modulo";
import { formatInstantDate } from "@/lib/format";
import { MODULO_DA_CALCULADORA } from "@/lib/tributario/calculadora/regras";
import { ROTA_DOS_PRECOS } from "@/lib/tributario/calculadora/precoPorItem";
import { LIMITE_DE_SIMULACOES, listarSimulacoesDePreco } from "@/lib/tributario/calculadora/precoPorItemServidor";

export const dynamic = "force-dynamic";

/**
 * Preço por item até 2033 (17/12/2026, FUN-1434): as simulações guardadas, por
 * cliente. Não depende do serviço da Receita: a conta é do Connect.
 */
export default async function PrecosDaReformaPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo(MODULO_DA_CALCULADORA);
  const busca = (await searchParams).busca?.trim() || null;
  const [podeAgir, simulacoes] = await Promise.all([podeNoModulo(ctx, MODULO_DA_CALCULADORA, "agir"), listarSimulacoesDePreco(ctx.tenantId, busca)]);
  const nova = (
    <Button size="sm" href={`${ROTA_DOS_PRECOS}/nova`}>
      <Plus size={14} aria-hidden /> Nova simulação
    </Button>
  );

  return (
    <PageContainer>
      <PageHeader title="Calculadora da reforma" action={nova} />
      <AbasDaCalculadora ativa="precos" />
      <CascoDaTabela
        contagem={contarItens(simulacoes.length, "simulação", "simulações", simulacoes.length === LIMITE_DE_SIMULACOES)}
        busca={<DebouncedSearchInput paramName="busca" placeholder="Simulação ou cliente" className="w-72 max-w-full" />}
      >
        {simulacoes.length === 0 ? (
          <EmptyState
            icon={<Tags />}
            title={busca ? "Nenhuma simulação encontrada" : "Quanto cobrar em cada ano da reforma?"}
            description={
              busca
                ? "Tente outra busca."
                : "Informe o preço e o custo de cada produto ou serviço e veja o preço que mantém a margem, de 2027 a 2033. As simulações guardadas aparecem aqui."
            }
          />
        ) : (
          <>
            <CartoesNoCelular>
              {simulacoes.map((s) => (
                <Cartao key={s.id}>
                  <TopoDoCartao
                    nome={
                      <Link href={`${ROTA_DOS_PRECOS}/${s.id}`} className="text-fg transition-colors hover:text-brand">
                        {s.nome}
                      </Link>
                    }
                  />
                  <InfoDoCartao>
                    {s.empresa?.nome ?? "Sem cliente"} · {contarItens(s.itens, "item", "itens")}
                  </InfoDoCartao>
                  <InfoDoCartao>
                    Atualizada em {formatInstantDate(s.updatedAt)}
                    {s.atualizadoPor ? ` · ${s.atualizadoPor}` : ""}
                  </InfoDoCartao>
                  {podeAgir && (
                    <PeDoCartao>
                      <ExcluirSimulacaoDePreco id={s.id} nome={s.nome} revisao={s.revisao} />
                    </PeDoCartao>
                  )}
                </Cartao>
              ))}
            </CartoesNoCelular>
            <TabelaNoDesktop padrao>
              <table className="w-full">
                <thead>
                  <tr>
                    <th>Simulação</th>
                    <th>Cliente</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Itens</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Atualizada</th>
                    <th>Por</th>
                    <CabecalhoDeAcoes />
                  </tr>
                </thead>
                <tbody>
                  {simulacoes.map((s) => (
                    <tr key={s.id} className="border-b border-border">
                      <td>
                        <Link href={`${ROTA_DOS_PRECOS}/${s.id}`} className="font-semibold text-fg transition-colors hover:text-brand">
                          <TextoDaCelula title={s.nome}>{s.nome}</TextoDaCelula>
                        </Link>
                      </td>
                      <td className="text-fg-secondary">
                        {s.empresa ? <TextoDaCelula title={s.empresa.nome}>{s.empresa.nome}</TextoDaCelula> : <span className="text-fg-muted">—</span>}
                      </td>
                      <td className="tabular-nums text-fg-secondary">{s.itens}</td>
                      <td className="whitespace-nowrap text-fg-secondary">{formatInstantDate(s.updatedAt)}</td>
                      <td className="text-fg-secondary">{s.atualizadoPor ?? <span className="text-fg-muted">—</span>}</td>
                      <td>{podeAgir ? <ExcluirSimulacaoDePreco id={s.id} nome={s.nome} revisao={s.revisao} /> : <span className="text-fg-muted">—</span>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaNoDesktop>
          </>
        )}
      </CascoDaTabela>
    </PageContainer>
  );
}
