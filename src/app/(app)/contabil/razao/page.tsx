import { BookOpenText, FileCode2, Library, Scale } from "lucide-react";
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
import { planoDaEmpresa, razaoNoMes } from "@/lib/contabil/razao/servidor";
import { balanceteDoPeriodo } from "@/lib/contabil/razao/livrosServidor";
import { reais, rotuloDoSaldo } from "@/lib/contabil/razao/partidas";
import { EscolhaDaConta } from "@/components/contabil/razao/EscolhaDaConta";
import { EmissaoDeLivros } from "@/components/contabil/razao/EmissaoDeLivros";
import { BaixarEcd } from "@/components/contabil/razao/BaixarEcd";
import { Aviso } from "@/components/ui/Aviso";
import { SecaoDaTela } from "@/components/ui/SecaoDaTela";
import { ParesRotuloValor } from "@/components/ui/ParesRotuloValor";
import { montarEcd } from "@/lib/contabil/razao/ecdServidor";
import { DESCRICAO_DOS_REGISTROS } from "@/lib/contabil/razao/ecd";
import { PLANOS_REFERENCIAIS } from "@/lib/contabil/razao/referencial";

export const dynamic = "force-dynamic";
const CAMINHO = "/contabil/razao";
const dataBr = (key: string) => key.split("-").reverse().join("/");

/**
 * Razão e saldos (18/12/2026, FUN-893): a consulta do razão próprio. Abas
 * (receita 5): o balancete do mês com as sintéticas, o razão de uma conta,
 * com o saldo anterior e o saldo corrido, como no razão da Domínio, e a
 * emissão dos livros (FUN-895) e o arquivo da ECD do ano, com a conferência
 * antes de baixar (FUN-897).
 */
export default async function RazaoPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo("contabil_razao");
  const params = Object.fromEntries(Object.entries(await searchParams).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
  const mes = competenciaValida(params.mes) ?? competenciaDoInstante(new Date());
  const aba = params.aba === "conta" || params.aba === "livros" || params.aba === "ecd" ? params.aba : "saldos";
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
          { chave: "livros", rotulo: "Livros", href: href({ aba: "livros" }), icone: <Library size={16} /> },
          { chave: "ecd", rotulo: "SPED Contábil (ECD)", href: href({ aba: "ecd" }), icone: <FileCode2 size={16} /> },
        ]}
      />
      {!doContabil
        ? empresas.length === 0 ? <EmptyState title="Nenhuma empresa ativa" /> : <EscolhaAEmpresa escolha={escolha} porQue="Selecione a empresa para consultar o razão." />
        : aba === "saldos"
          ? <Saldos tenantId={ctx.tenantId} empresa={doContabil} mes={mes} hrefDaConta={(conta) => href({ aba: "conta", conta })} />
          : aba === "livros" ? <EmissaoDeLivros empresaId={doContabil.id} mes={mes} />
          : aba === "ecd" ? <Ecd tenantId={ctx.tenantId} empresa={doContabil} ano={Number(mes.slice(0, 4))} />
          : <RazaoDaConta tenantId={ctx.tenantId} empresa={doContabil} mes={mes} contaId={params.conta ?? null} hrefBase={href({ aba: "conta" })} />}
    </PageContainer>
  );
}

/** O balancete do mês com as sintéticas (FUN-895): a analítica abre o razão dela. */
async function Saldos({ tenantId, empresa, mes, hrefDaConta }: { tenantId: string; empresa: { id: string; baseId: string }; mes: string; hrefDaConta: (conta: string) => string }) {
  const [plano, balancete] = await Promise.all([planoDaEmpresa(tenantId, empresa.baseId), balanceteDoPeriodo(tenantId, empresa.id, empresa.baseId, mes, mes)]);
  const idDa = new Map(plano.contas.map((c) => [c.classificacao, c.id]));
  const linhas = balancete.linhas;
  return (
    <>
      <FaixaDeTotais className="mb-4" itens={[
        { rotulo: "Contas com saldo ou movimento", valor: String(linhas.filter((l) => l.analitica).length) },
        { rotulo: "Débitos do mês", valor: reais(balancete.totais.debitos) },
        { rotulo: "Créditos do mês", valor: reais(balancete.totais.creditos) },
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
                {linhas.map((l) => (
                  <tr key={l.classificacao} className={l.analitica ? "" : "font-semibold"}>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{l.classificacao}</td>
                    <td><TextoDaCelula linhas={2} largura="max-w-96">{l.descricao}</TextoDaCelula></td>
                    <td className={`${COLUNA_PELO_CONTEUDO} text-right tabular-nums`}>{rotuloDoSaldo(l.anterior)}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} text-right tabular-nums`}>{reais(l.debitos)}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} text-right tabular-nums`}>{reais(l.creditos)}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} text-right tabular-nums`}>{rotuloDoSaldo(l.final)}</td>
                    <td className={COLUNA_PELO_CONTEUDO}>{l.analitica && idDa.get(l.classificacao) ? <Button variant="secondary" size="xs" href={hrefDaConta(idDa.get(l.classificacao)!)}>Ver razão</Button> : <span className="text-fg-muted">—</span>}</td>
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

const LIMITE_DE_ITENS = 15;

/**
 * A ECD do ano do filtro (FUN-897): o que entra, a conferência e o resumo dos
 * registros antes de baixar. É sempre a da matriz, com as filiais junto.
 */
async function Ecd({ tenantId, empresa, ano }: { tenantId: string; empresa: { id: string; baseId: string }; ano: number }) {
  const ecd = await montarEcd(tenantId, empresa.baseId, ano, 1);
  if (!ecd) return <EmptyState title="Empresa não encontrada" />;
  const erros = ecd.problemas.filter((p) => p.tom === "erro");
  const { entrada } = ecd;
  return (
    <div className="space-y-4">
      <SecaoDaTela
        id="ecd-arquivo"
        titulo={`ECD de ${ano}`}
        descricao="O Livro Diário do ano em arquivo para o PVA da Receita, gerado do razão próprio. O Connect não assina nem transmite: importe no PVA, valide, assine e transmita por lá. Até o fim dos testes de janeiro, a ECD da Domínio segue em paralelo."
        acao={<BaixarEcd empresaId={empresa.id} ano={ano} liberado={erros.length === 0} />}
      >
        <ParesRotuloValor disposicao="grade" pares={[
          { rotulo: "Período", valor: `01/01/${ano} a 31/12/${ano}` },
          { rotulo: "Empresa", valor: entrada.empresa.nome },
          { rotulo: "Estabelecimentos no livro", valor: ecd.estabelecimentos > 1 ? `Matriz e ${contarItens(ecd.estabelecimentos - 1, "filial", "filiais")}` : "Só a matriz" },
          { rotulo: "Plano referencial", valor: entrada.planoReferencial ? PLANOS_REFERENCIAIS[entrada.planoReferencial] : "Nenhum" },
          { rotulo: "Lançamentos", valor: contarItens(entrada.lotes.length, "lote", "lotes") },
          { rotulo: "Linhas do arquivo", valor: String(ecd.linhas.length) },
        ]} />
        {empresa.baseId !== empresa.id && <Aviso tom="info">A escrituração é centralizada na matriz: o arquivo é o da matriz, com os lançamentos das filiais.</Aviso>}
        {erros.length > 0 && <Aviso tom="perigo">Corrija os erros abaixo para liberar o arquivo.</Aviso>}
        {ecd.problemas.length === 0 && <Aviso tom="sucesso">Conferência sem pendências. Ainda assim, valide no PVA antes de assinar.</Aviso>}
      </SecaoDaTela>

      {ecd.problemas.length > 0 && (
        <SecaoDaTela id="ecd-conferencia" titulo="Conferência" descricao="Erros impedem o arquivo. Avisos deixam baixar, mas o PVA vai apontar.">
          {ecd.problemas.map((p) => (
            <Aviso key={p.titulo} tom={p.tom === "erro" ? "perigo" : "atencao"}>
              <p>{p.titulo}</p>
              {p.itens.length > 0 && (
                <ul className="mt-1 list-disc pl-5">
                  {p.itens.slice(0, LIMITE_DE_ITENS).map((i) => <li key={i}>{i}</li>)}
                  {p.itens.length > LIMITE_DE_ITENS && <li>e mais {p.itens.length - LIMITE_DE_ITENS}.</li>}
                </ul>
              )}
            </Aviso>
          ))}
        </SecaoDaTela>
      )}

      <SecaoDaTela id="ecd-registros" titulo="Registros do arquivo" descricao="A contagem que sai no bloco 9.">
        <TabelaPadrao>
          <table className="w-full">
            <thead>
              <tr>
                <th className={COLUNA_PELO_CONTEUDO}>Registro</th>
                <th>O que é</th>
                <th className={`${COLUNA_PELO_CONTEUDO} text-right`}>Quantidade</th>
              </tr>
            </thead>
            <tbody>
              {ecd.contagem.map((c) => (
                <tr key={c.registro}>
                  <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{c.registro}</td>
                  <td><TextoDaCelula>{DESCRICAO_DOS_REGISTROS[c.registro] ?? "—"}</TextoDaCelula></td>
                  <td className={`${COLUNA_PELO_CONTEUDO} text-right tabular-nums`}>{c.quantidade}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaPadrao>
      </SecaoDaTela>
    </div>
  );
}
