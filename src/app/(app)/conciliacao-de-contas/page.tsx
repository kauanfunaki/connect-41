import { ArrowLeftRight, Scale, Users } from "lucide-react";
import { PageContainer } from "@/components/shared/PageContainer";
import { FormularioDeFiltro } from "@/components/shared/NavegacaoSemRecarregar";
import { CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { ListaComTitulo } from "@/components/shared/ListaComTitulo";
import { EscolhaAEmpresa, FiltroDaEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { Button } from "@/components/ui/Button";
import { CampoMes } from "@/components/ui/CampoMes";
import { Selo } from "@/components/ui/Selo";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { ConciliacaoDeClientes, ExcluirConta, FormularioDaConta } from "@/components/contabil/onda2/Conciliacao";
import { abrirTelaDoModulo, podeNoModulo } from "@/lib/auth/modulo";
import { escolherEmpresaDaTela } from "@/lib/empresas/ultimaEmpresa";
import { empresasDoSeletor } from "@/lib/financeiro/consultas";
import { formatarNumero, formatarReaisDeCentavos } from "@/lib/format";
import { saoPauloParts } from "@/lib/agenda";
import { getPrisma } from "@/lib/prisma";
import { centavosDoDecimal } from "@/lib/contabil/telasDoContabil";
import { diferenca, MODULO_CONCILIACAO_CONTAS, totaisDasContas, type ContaConciliada } from "@/lib/contabil/conciliacao/contas";
import { excluirConta, salvarConta } from "./actions";

export const dynamic = "force-dynamic";

const reaisNoCampo = (c: number) => `${c < 0 ? "-" : ""}${formatarNumero(Math.abs(c) / 100, 2)}`;

/**
 * Conciliação de contas (18/12/2026, FUN-1471): a de clientes pelo Razão, no
 * molde do ConcilPro, e a das outras contas patrimoniais (saldo do Razão ×
 * suporte). Receita 5 (abas); cada aba é 4 (totais) + 1 (lista).
 */
export default async function ConciliacaoDeContasPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo(MODULO_CONCILIACAO_CONTAS);
  const params = await searchParams;
  const empresas = await empresasDoSeletor(ctx.tenantId!);
  const { escolha, empresa, foco } = await escolherEmpresaDaTela(ctx, params.empresa, empresas, { comFoco: true });

  if (!empresa) {
    return (
      <PageContainer>
        <PageHeader title="Conciliação de contas" />
        {empresas.length === 0 ? (
          <EmptyState title="Nenhuma empresa ativa" icon={<Scale />} />
        ) : (
          <>
            <FiltroDaEmpresa foco={foco} />
            <EscolhaAEmpresa escolha={escolha} porQue="O Razão e os saldos são de uma empresa por vez." />
          </>
        )}
      </PageContainer>
    );
  }

  const aba = params.aba === "outras" ? "outras" : "clientes";
  const base = `/conciliacao-de-contas?empresa=${empresa.id}`;
  const podeAgir = await podeNoModulo(ctx, MODULO_CONCILIACAO_CONTAS, "agir");
  const abas = (
    <AbasDeLink
      ativa={aba}
      aria-label="Partes da conciliação"
      className="mb-4"
      abas={[
        { chave: "clientes", rotulo: "Clientes", href: base, icone: <Users size={16} /> },
        { chave: "outras", rotulo: "Outras contas", href: `${base}&aba=outras`, icone: <ArrowLeftRight size={16} /> },
      ]}
    />
  );

  if (aba === "clientes") {
    return (
      <PageContainer>
        <PageHeader title="Conciliação de contas" meta={empresa.nome} />
        <FiltroDaEmpresa foco={foco} />
        {abas}
        {podeAgir ? (
          <ConciliacaoDeClientes key={empresa.id} companyId={empresa.id} />
        ) : (
          <EmptyState icon={<Users />} title="Conciliar o Razão de clientes é de quem age no módulo" />
        )}
      </PageContainer>
    );
  }

  const competencia = params.mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(params.mes) ? params.mes : saoPauloParts(new Date()).dateKey.slice(0, 7);
  const linhas = await getPrisma().conciliacaoConta.findMany({ where: { tenantId: ctx.tenantId!, companyId: empresa.id, competencia }, orderBy: { conta: "asc" } });
  const contas: ContaConciliada[] = linhas.map((l) => ({
    id: l.id,
    conta: l.conta,
    descricao: l.descricao,
    saldoRazao: centavosDoDecimal(l.saldoRazao),
    valorSuporte: centavosDoDecimal(l.valorSuporte),
    suporte: l.suporte,
    observacao: l.observacao,
  }));
  const totais = totaisDasContas(contas);

  return (
    <PageContainer>
      <PageHeader title="Conciliação de contas" meta={empresa.nome} />
      <FiltroDaEmpresa foco={foco}>
        <FormularioDeFiltro action="/conciliacao-de-contas" className="flex items-center gap-2">
          <input type="hidden" name="empresa" value={empresa.id} />
          <input type="hidden" name="aba" value="outras" />
          <CampoMes compact name="mes" defaultValue={competencia} className="w-40" aria-label="Competência" />
          <Button type="submit" variant="secondary" size="sm">
            Aplicar
          </Button>
        </FormularioDeFiltro>
      </FiltroDaEmpresa>
      {abas}
      <FaixaDeTotais
        className="mb-4"
        itens={[
          { rotulo: "Contas", valor: String(totais.contas), icone: <Scale /> },
          { rotulo: "Conciliadas", valor: String(totais.conciliadas), tom: "text-success-fg" },
          { rotulo: "Com diferença", valor: String(totais.comDiferenca), tom: totais.comDiferenca > 0 ? "text-warning-fg" : undefined },
          { rotulo: "Diferença somada", valor: formatarReaisDeCentavos(totais.diferencaAbsoluta), detalhe: "Em valor absoluto" },
        ]}
      />
      <ListaComTitulo
        titulo="Contas patrimoniais"
        contagem={contas.length}
        dica="O saldo do Razão no fim da competência contra o valor do suporte (extrato, relatório, inventário). A diferença é Razão menos suporte."
        acao={podeAgir ? <FormularioDaConta companyId={empresa.id} competencia={competencia} action={salvarConta.bind(null, null)} /> : undefined}
      >
        {contas.length === 0 ? (
          <EmptyState icon={<ArrowLeftRight />} title="Nenhuma conta nesta competência" description={podeAgir ? "Clique em “Incluir conta”." : undefined} />
        ) : (
          <TabelaPadrao className="rounded-t-none border-0">
            <table className="w-full">
              <thead>
                <tr>
                  <th>Conta</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Razão</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Suporte</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Diferença</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
                  <CabecalhoDeAcoes />
                </tr>
              </thead>
              <tbody>
                {contas.map((c) => {
                  const dif = diferenca(c);
                  return (
                    <tr key={c.id}>
                      <td>
                        <TextoDaCelula linhas={2}>
                          {c.conta} · {c.descricao}
                        </TextoDaCelula>
                        {(c.suporte || c.observacao) && <span className="block text-helper text-fg-muted">{[c.suporte, c.observacao].filter(Boolean).join(" — ")}</span>}
                      </td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{formatarReaisDeCentavos(c.saldoRazao)}</td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{formatarReaisDeCentavos(c.valorSuporte)}</td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums ${dif !== 0 ? "text-warning-fg" : ""}`.trim()}>{formatarReaisDeCentavos(dif)}</td>
                      <td className={COLUNA_PELO_CONTEUDO}>{dif === 0 ? <Selo tom="sucesso">Conciliada</Selo> : <Selo tom="atencao">Diferença</Selo>}</td>
                      <td className={COLUNA_PELO_CONTEUDO}>
                        {podeAgir && (
                          <div className="flex items-center justify-end gap-2">
                            <FormularioDaConta
                              companyId={empresa.id}
                              competencia={competencia}
                              action={salvarConta.bind(null, c.id)}
                              conta={{ conta: c.conta, descricao: c.descricao, saldoRazao: reaisNoCampo(c.saldoRazao), valorSuporte: reaisNoCampo(c.valorSuporte), suporte: c.suporte, observacao: c.observacao }}
                            />
                            <ExcluirConta conta={c.conta} action={excluirConta.bind(null, c.id, empresa.id)} />
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TabelaPadrao>
        )}
      </ListaComTitulo>
    </PageContainer>
  );
}
