import { BookOpenText, Scale } from "lucide-react";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { EmptyState } from "@/components/ui/EmptyState";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { Button } from "@/components/ui/Button";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { TabelaPadrao, CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { FiltroDaEmpresa, EscolhaAEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { FiltroDePeriodo } from "@/components/financeiro/FiltroDePeriodo";
import { escolherEmpresaDaTela } from "@/lib/empresas/ultimaEmpresa";
import { empresasDoSeletor } from "@/lib/financeiro/consultas";
import { competenciaDoInstante, competenciaValida } from "@/lib/financeiro/periodo";
import { empresaContabilVisivel } from "@/lib/contabil/servidor";
import { planoDaEmpresa, razaoNoMes, saldosNoMes } from "@/lib/contabil/razao/servidor";
import { reais, rotuloDoSaldo } from "@/lib/contabil/razao/partidas";
import { compararClassificacao } from "@/lib/contabil/razao/plano";
import { EscolhaDaConta } from "@/components/contabil/razao/EscolhaDaConta";

export const dynamic = "force-dynamic";
const CAMINHO = "/contabil/razao";
const dataBr = (key: string) => key.split("-").reverse().join("/");

/**
 * Razão e saldos (18/12/2026, FUN-893): a consulta do razão próprio. Abas
 * (receita 5): o saldo de cada conta com movimento no mês e o razão de uma
 * conta, com o saldo anterior e o saldo corrido, como no razão da Domínio.
 */
export default async function RazaoPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo("contabil_razao");
  const params = Object.fromEntries(Object.entries(await searchParams).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  const mes = competenciaValida(params.mes) ?? competenciaDoInstante(new Date());
  const aba = params.aba === "conta" ? "conta" : "saldos";
  const empresas = await empresasDoSeletor(ctx.tenantId);
  const { escolha, empresa, foco } = await escolherEmpresaDaTela(ctx, params.empresa, empresas, { comFoco: true });
  const doContabil = empresa ? await empresaContabilVisivel(ctx, empresa.id) : null;
  const href = (mudar: Record<string, string | undefined>) => CAMINHO + "?" + new URLSearchParams(Object.fromEntries(Object.entries({ empresa: doContabil?.id, mes, aba, ...mudar }).filter(([, v]) => v)) as Record<string, string>);

  return (
    <PageContainer>
      <PageHeader title="Razão e saldos" />
      <FiltroDaEmpresa foco={foco}>
        {doContabil && <FiltroDePeriodo acao={CAMINHO} mes={mes} extras={{ empresa: doContabil.id, aba, conta: params.conta }} naFileira />}
      </FiltroDaEmpresa>
      <AbasDeLink
        aria-label="Partes do razão"
        ativa={aba}
        abas={[
          { chave: "saldos", rotulo: "Saldos do mês", href: href({ aba: "saldos" }), icone: <Scale size={16} /> },
          { chave: "conta", rotulo: "Razão da conta", href: href({ aba: "conta", conta: params.conta }), icone: <BookOpenText size={16} /> },
        ]}
      />
      {!doContabil
        ? empresas.length === 0 ? <EmptyState title="Nenhuma empresa ativa" /> : <EscolhaAEmpresa escolha={escolha} porQue="Selecione a empresa para consultar o razão." />
        : aba === "saldos"
          ? <Saldos tenantId={ctx.tenantId} empresa={doContabil} mes={mes} hrefDaConta={(conta) => href({ aba: "conta", conta })} />
          : <RazaoDaConta tenantId={ctx.tenantId} empresa={doContabil} mes={mes} contaId={params.conta ?? null} hrefBase={href({ aba: "conta" })} />}
    </PageContainer>
  );
}

async function Saldos({ tenantId, empresa, mes, hrefDaConta }: { tenantId: string; empresa: { id: string; baseId: string }; mes: string; hrefDaConta: (conta: string) => string }) {
  const [plano, saldos] = await Promise.all([planoDaEmpresa(tenantId, empresa.baseId), saldosNoMes(tenantId, empresa.id, mes)]);
  const contas = new Map(plano.contas.map((c) => [c.id, c]));
  const linhas = saldos.filter((s) => contas.has(s.contaId)).sort((a, b) => compararClassificacao(contas.get(a.contaId)!.classificacao, contas.get(b.contaId)!.classificacao));
  const debitos = linhas.reduce((s, l) => s + l.debitos, 0);
  const creditos = linhas.reduce((s, l) => s + l.creditos, 0);
  return (
    <>
      <FaixaDeTotais className="mb-4" itens={[
        { rotulo: "Contas com saldo ou movimento", valor: String(linhas.length) },
        { rotulo: "Débitos do mês", valor: reais(debitos) },
        { rotulo: "Créditos do mês", valor: reais(creditos) },
      ]} />
      <CascoDaTabela contagem={contarItens(linhas.length, "conta", "contas")}>
        {linhas.length === 0 ? (
          <EmptyState title="Nenhum saldo até este mês" description="Os saldos saem dos lotes lançados em Lançamentos contábeis." />
        ) : (
          <TabelaPadrao>
            <table className="w-full">
              <thead>
                <tr>
                  <th className={COLUNA_PELO_CONTEUDO}>Classificação</th>
                  <th>Conta</th>
                  <th className={`${COLUNA_PELO_CONTEUDO} text-right`}>Saldo anterior</th>
                  <th className={`${COLUNA_PELO_CONTEUDO} text-right`}>Débitos</th>
                  <th className={`${COLUNA_PELO_CONTEUDO} text-right`}>Créditos</th>
                  <th className={`${COLUNA_PELO_CONTEUDO} text-right`}>Saldo final</th>
                  <CabecalhoDeAcoes />
                </tr>
              </thead>
              <tbody>
                {linhas.map((s) => {
                  const c = contas.get(s.contaId)!;
                  return (
                    <tr key={s.contaId}>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{c.classificacao}</td>
                      <td><TextoDaCelula linhas={2} largura="max-w-96">{c.descricao}</TextoDaCelula></td>
                      <td className={`${COLUNA_PELO_CONTEUDO} text-right tabular-nums`}>{rotuloDoSaldo(s.anterior)}</td>
                      <td className={`${COLUNA_PELO_CONTEUDO} text-right tabular-nums`}>{reais(s.debitos)}</td>
                      <td className={`${COLUNA_PELO_CONTEUDO} text-right tabular-nums`}>{reais(s.creditos)}</td>
                      <td className={`${COLUNA_PELO_CONTEUDO} text-right tabular-nums font-medium`}>{rotuloDoSaldo(s.final)}</td>
                      <td className={COLUNA_PELO_CONTEUDO}><Button variant="secondary" size="xs" href={hrefDaConta(s.contaId)}>Ver razão</Button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TabelaPadrao>
        )}
      </CascoDaTabela>
    </>
  );
}

async function RazaoDaConta({ tenantId, empresa, mes, contaId, hrefBase }: { tenantId: string; empresa: { id: string; baseId: string }; mes: string; contaId: string | null; hrefBase: string }) {
  const plano = await planoDaEmpresa(tenantId, empresa.baseId);
  const analiticas = plano.contas.filter((c) => c.analitica);
  const conta = contaId ? analiticas.find((c) => c.id === contaId) ?? null : null;
  const opcoes = analiticas.map((c) => ({ value: c.id, label: `${c.classificacao} — ${c.descricao}`, descricao: c.reduzido ? `Reduzido ${c.reduzido}` : undefined, busca: `${c.reduzido ?? ""} ${c.classificacao.replace(/\./g, "")}` }));
  const escolha = <EscolhaDaConta opcoes={opcoes} conta={conta?.id ?? null} hrefBase={hrefBase} />;
  if (!conta) {
    return (
      <CascoDaTabela busca={escolha}>
        <EmptyState title={analiticas.length ? "Escolha a conta" : "Sem plano de contas"} description={analiticas.length ? "O razão mostra o saldo anterior, cada lançamento do mês e o saldo corrido." : "Carregue o plano em Lançamentos contábeis › Plano de contas."} />
      </CascoDaTabela>
    );
  }
  const r = await razaoNoMes(tenantId, empresa.id, conta.id, mes);
  return (
    <>
      <FaixaDeTotais className="mb-4" itens={[
        { rotulo: "Saldo anterior", valor: rotuloDoSaldo(r.saldoAnterior) },
        { rotulo: "Débitos", valor: reais(r.debitos) },
        { rotulo: "Créditos", valor: reais(r.creditos) },
        { rotulo: "Saldo final", valor: rotuloDoSaldo(r.saldoFinal) },
      ]} />
      <CascoDaTabela busca={escolha} contagem={contarItens(r.linhas.length, "lançamento", "lançamentos")}>
        {r.linhas.length === 0 ? (
          <EmptyState title="Nenhum lançamento no mês" description={`O saldo da conta segue em ${rotuloDoSaldo(r.saldoAnterior)}.`} />
        ) : (
          <TabelaPadrao>
            <table className="w-full">
              <thead>
                <tr>
                  <th className={COLUNA_PELO_CONTEUDO}>Data</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Lote</th>
                  <th>Histórico</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Contrapartida</th>
                  <th className={`${COLUNA_PELO_CONTEUDO} text-right`}>Débito</th>
                  <th className={`${COLUNA_PELO_CONTEUDO} text-right`}>Crédito</th>
                  <th className={`${COLUNA_PELO_CONTEUDO} text-right`}>Saldo</th>
                </tr>
              </thead>
              <tbody>
                {r.linhas.map((l, i) => (
                  <tr key={`${l.loteNumero}-${i}`}>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{dataBr(l.dataKey)}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{l.loteNumero}</td>
                    <td><TextoDaCelula linhas={2} largura="max-w-xl">{l.historico}</TextoDaCelula></td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{l.contrapartida}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} text-right tabular-nums`}>{l.natureza === "D" ? reais(l.centavos) : <span className="text-fg-muted">—</span>}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} text-right tabular-nums`}>{l.natureza === "C" ? reais(l.centavos) : <span className="text-fg-muted">—</span>}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} text-right tabular-nums`}>{rotuloDoSaldo(l.saldo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaPadrao>
        )}
      </CascoDaTabela>
    </>
  );
}
