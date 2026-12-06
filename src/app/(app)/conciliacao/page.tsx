import { FormularioDeFiltro } from "@/components/shared/NavegacaoSemRecarregar";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Landmark, History, Wand2, CheckCheck, ScrollText } from "lucide-react";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Selo } from "@/components/ui/Selo";
import { TabelaPadrao, TextoDaCelula, COLUNA_PELO_CONTEUDO } from "@/components/shared/ListaResponsiva";
import { NotaDeFonte } from "@/components/shared/NotaDeFonte";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, canViewSector, canActOnSector } from "@/lib/auth/context";
import { isModuleEnabled, setoresDoModulo } from "@/lib/modules";
import { getModuleDef } from "@/lib/module-catalog";
import { saoPauloParts } from "@/lib/agenda";
import { formatInstantDateTime } from "@/lib/format";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { EmptyState } from "@/components/ui/EmptyState";
import { Card } from "@/components/ui/Card";
import { StatusDot } from "@/components/shared/StatusDot";
import { CampoPeriodo } from "@/components/ui/CampoPeriodo";
import { Button } from "@/components/ui/Button";
import { FiltroDaEmpresa, EscolhaAEmpresa } from "@/components/empresas/FiltroDaEmpresa";
import { EmpresaDaTela } from "@/components/empresas/EmpresaDaTela";
import { escolherEmpresaDaTela } from "@/lib/empresas/ultimaEmpresa";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { ContaBancariaForm, AlternarContaAtiva } from "@/components/financeiro/conciliacao/ContaBancariaForm";
import { ImportarOfx } from "@/components/financeiro/conciliacao/ImportarOfx";
import { TransacoesDaConta, type LinhaDaTransacao } from "@/components/financeiro/conciliacao/TransacoesDaConta";
import { dataCurta } from "@/components/financeiro/conciliacao/data";
import { empresasDoSeletor } from "@/lib/financeiro/consultas";
import { centavosDeDecimal } from "@/lib/financeiro/contas";
import { competenciaDoInstante, dataValida } from "@/lib/financeiro/periodo";
import { moeda, tomDoValor } from "@/lib/financeiro/formato";
import type { SituacaoDoSaldo } from "@/lib/financeiro/conciliacao/saldo";
import { saldosDasContas } from "@/lib/financeiro/conciliacao/saldoDasContas";
import { rankearCandidatos, sugestaoDaTransacao, nivelDoCasamento, type CandidatoPontuado, type Motivo } from "@/lib/financeiro/conciliacao/casamento";
import { candidatosDaEmpresa } from "@/lib/financeiro/conciliacao/candidatos";
import { decisaoDaLinha, descricaoDaAcao, EXPLICACAO_DO_SO_SUGERE } from "@/lib/financeiro/conciliacao/regras";
import { regrasDaEmpresa, regrasDesfeitas } from "@/lib/financeiro/conciliacao/regrasServidor";
import { empresaLidaDoOmie } from "@/lib/integracoes/omie/viradaServidor";
import { ondeDaEmpresa } from "@/lib/financeiro/planoDeContas";
import { TIPOS_COM_PORTA_PROPRIA, ehContaForaDoCaixa, rotuloDoTipo, temExtrato, type TipoDeConta } from "@/lib/financeiro/tiposDeConta";
import { BANCO_SEM_EXTRATO } from "@/lib/financeiro/conciliacao/conta";
import { nomeDaContaBancaria } from "@/lib/financeiro/contaPrevista";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

export const dynamic = "force-dynamic";

const MODULE = "bpo_conciliacao";
// Setor que opera o módulo neste tenant (ver `setorDoModulo`); o do catálogo
// é só o padrão.
const SECTOR = getModuleDef(MODULE)!.sectorCode;

const SITUACOES = [
  { chave: "pendentes", rotulo: "Pendentes", status: "PENDENTE" },
  { chave: "conciliadas", rotulo: "Conciliadas", status: "CONCILIADA" },
  { chave: "ignoradas", rotulo: "Ignoradas", status: "IGNORADA" },
  { chave: "todas", rotulo: "Todas", status: null },
] as const;

/** Teto da lista. Acima disso, o período filtra — conciliação é trabalho de semana, não de ano. */
const LIMITE_DE_TRANSACOES = 300;

const MOTIVOS: Record<Motivo, string> = {
  baixa_mesmo_dia: "já baixado no mesmo dia",
  baixa_proxima: "já baixado em data próxima",
  vencimento: "valor e vencimento",
  documento: "CNPJ/CPF no extrato",
  nome: "nome no extrato",
  nome_parcial: "nome parecido",
  fora_da_janela: "mesmo valor",
};

/**
 * Conciliação bancária: o extrato da conta contra os lançamentos da empresa.
 *
 * A tela é por **conta**, não por empresa, porque o extrato é por conta e o
 * saldo que se confere é o dela. A empresa escolhe quais contas aparecem; a
 * conta escolhe o extrato.
 */
export default async function ConciliacaoPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const ctx = await getAuthContext();
  const setores = ctx.tenantId ? ((await setoresDoModulo(ctx.tenantId, MODULE)) ?? [SECTOR]) : [SECTOR];
  if (!ctx.tenantId || !canViewSector(ctx, setores)) notFound();
  if (!(await isModuleEnabled(ctx.tenantId, MODULE))) notFound();
  const podeAgir = canActOnSector(ctx, setores);
  const tenantId = ctx.tenantId;

  const params = await searchParams;
  // A empresa da URL, a última aberta pela pessoa — ou nenhuma, e a tela pede
  // (13/10/2026). Era a primeira em ordem alfabética: conciliar, cadastrar
  // conta e importar OFX gravavam nela sem ninguém ter escolhido.
  const empresas = await empresasDoSeletor(tenantId);
  // Com uma empresa em foco (21/10/2026), só ela, a matriz e as filiais.
  const { escolha, empresa, foco } = await escolherEmpresaDaTela(ctx, params.empresa, empresas, { comFoco: true });
  const companyId = empresa?.id ?? null;

  const cabecalho = (
    <PageHeader
      title="Conciliação bancária"
    />
  );

  // Trocar de empresa não leva a conta escolhida: a conta é de uma empresa só.
  const filtroDaEmpresa = <FiltroDaEmpresa foco={foco} />;

  if (!empresa || !companyId) {
    return (
      <PageContainer>
        {cabecalho}
        {empresas.length === 0 ? (
          <EmptyState title="Nenhuma empresa ativa" icon={<Landmark />} />
        ) : (
          <>
            {filtroDaEmpresa}
            <EscolhaAEmpresa escolha={escolha} porQue="O extrato, as contas bancárias e os lançamentos conferidos são de uma empresa por vez." />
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
  const contas = await prisma.bankAccount.findMany({
    // O adiantamento e o cartão de crédito (lote D, 20/10) moram em Contas a pagar e a receber.
    where: { tenantId, companyId, type: { notIn: [...TIPOS_COM_PORTA_PROPRIA] } },
    select: {
      id: true,
      nickname: true,
      bankCode: true,
      agency: true,
      accountNumber: true,
      type: true,
      openingBalance: true,
      openingBalanceDate: true,
      active: true,
      omieAccountId: true,
      omieAccountLabel: true,
      _count: { select: { transactions: true } },
    },
    orderBy: [{ active: "desc" }, { nickname: "asc" }],
  });

  const saldos = await saldosDasContas(tenantId, contas);

  // Abre na primeira conta com extrato: a caixinha e as fora do caixa (lote D,
  // 20/10) não têm o que conciliar.
  const comExtrato = contas.filter((c) => temExtrato(c.type));
  const conta = contas.find((c) => c.id === params.conta) ?? comExtrato.find((c) => c.active) ?? comExtrato[0] ?? null;

  // As abas da tela (06/12/2026, MEL-1150, seção 3 A do paralelo com o Omie),
  // como a "Movimentação de contas correntes" do Omie: Conciliar, Extrato,
  // Contas correntes e Regras numa tela só. As regras continuam no endereço
  // delas (/conciliacao/regras), com a mesma fileira de abas.
  type AbaDaConciliacao = "conciliar" | "extrato" | "contas";
  const aba: AbaDaConciliacao = params.aba === "extrato" || params.aba === "contas" ? params.aba : "conciliar";
  const hrefDaAba = (a: AbaDaConciliacao, contaId = conta?.id) =>
    `/conciliacao?empresa=${companyId}${contaId ? `&conta=${contaId}` : ""}${a === "conciliar" ? "" : `&aba=${a}`}`;
  const contasParaEscolher = comExtrato.filter((c) => c.active || c.id === conta?.id);

  return comEmpresa(
    <PageContainer>
      {/* "Nova conta" é da empresa toda: vai no cabeçalho da tela, como em
          pendências e no resto do app (08/10/2026) — ficava ao lado do h2. */}
      <PageHeader
        title="Conciliação bancária"
        action={podeAgir ? <ContaBancariaForm companyId={companyId} /> : undefined}
      />
      {filtroDaEmpresa}

      <AbasDeLink
        aria-label="Conciliação"
        ativa={aba}
        abas={[
          { chave: "conciliar", rotulo: "Conciliar", href: hrefDaAba("conciliar"), icone: <CheckCheck /> },
          { chave: "extrato", rotulo: "Extrato", href: hrefDaAba("extrato"), icone: <ScrollText /> },
          { chave: "contas", rotulo: "Contas correntes", href: hrefDaAba("contas"), icone: <Landmark /> },
          { chave: "regras", rotulo: "Regras", href: `/conciliacao/regras?empresa=${companyId}`, icone: <Wand2 /> },
        ]}
      />

      {aba !== "contas" && contasParaEscolher.length > 1 && conta && (
        <div className="mb-4">
          <SegmentedControl
            label="Conta"
            active={conta.id}
            items={contasParaEscolher.map((c) => ({ key: c.id, label: c.nickname, href: hrefDaAba(aba, c.id) }))}
          />
        </div>
      )}

      {aba !== "contas" && !conta && (
        <Card className="mb-6">
          <EmptyState
            title="Nenhuma conta com extrato"
            description="Cadastre a conta na aba “Contas correntes”, com banco, agência e número — é o que confere o extrato na importação."
            icon={<Landmark />}
          />
        </Card>
      )}

      {aba === "extrato" && conta && (
        temExtrato(conta.type) ? (
          <ExtratoResumido tenantId={tenantId} conta={conta} saldo={saldos.get(conta.id)!} hrefDeConciliar={hrefDaAba("conciliar")} />
        ) : (
          <Card className="p-4">
            <p className="text-ui font-semibold text-fg">{conta.nickname}</p>
            <p className="mt-1 text-helper text-fg-secondary">{rotuloDoTipo(conta.type)} não tem extrato.</p>
          </Card>
        )
      )}

      {aba === "contas" && (contas.length === 0 ? (
        <Card className="mb-6">
          <EmptyState
            title="Nenhuma conta bancária cadastrada"
            description="Cadastre a conta com banco, agência e número — é o que confere o extrato OFX na importação."
            icon={<Landmark />}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 mb-6">
          {contas.map((c) => {
            const selecionada = conta?.id === c.id;
            return (
              <Card key={c.id} className={`p-4 flex flex-col gap-2 min-w-0 ${selecionada ? "border-brand/60" : ""}`}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <Link
                      href={hrefDaAba("conciliar", c.id)}
                      className="text-ui font-semibold text-fg hover:underline"
                      aria-current={selecionada ? "true" : undefined}
                    >
                      {c.nickname}
                    </Link>
                    <span className="block text-micro text-fg-muted">{descricaoDaConta(c)}</span>
                    {c.omieAccountLabel && (
                      <span className="block text-micro text-fg-muted" title="O que o BPO conciliar nesta conta no Omie sai da fila daqui">
                        Ligada ao Omie: {c.omieAccountLabel}
                      </span>
                    )}
                  </div>
                  {/* Ativo/inativo de cadastro é a bolinha (escolha 2A, 08/10/2026). */}
                  {!c.active && <StatusDot color="var(--c41-fg-muted)" label="Inativa" className="flex-shrink-0" />}
                </div>
                {temExtrato(c.type) ? <BlocoDoSaldo situacao={saldos.get(c.id)!} /> : <SaldoSemExtrato tipo={c.type} situacao={saldos.get(c.id)!} />}
                {/* mt-auto: os botões ficam no pé do cartão, na mesma altura
                    em todos da linha, tenha o saldo uma linha ou quatro. */}
                {podeAgir && (
                  <div className="mt-auto flex items-center gap-2 pt-1">
                    <ContaBancariaForm
                      companyId={companyId}
                      conta={{
                        id: c.id,
                        nickname: c.nickname,
                        bankCode: c.bankCode,
                        agency: c.agency,
                        accountNumber: c.accountNumber,
                        // A consulta deixa o adiantamento e o cartão de fora: aqui só há tipo do cadastro.
                        type: c.type,
                        saldoInicial: c.openingBalance === null ? "" : textoDeCentavos(centavosDeDecimal(c.openingBalance)),
                        saldoInicialKey: c.openingBalanceDate ? saoPauloParts(c.openingBalanceDate).dateKey : "",
                        active: c.active,
                        temTransacoes: c._count.transactions > 0,
                      }}
                    />
                    <AlternarContaAtiva bankAccountId={c.id} ativa={c.active} />
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      ))}

      {aba === "conciliar" && conta && temExtrato(conta.type) && (
        <ExtratoDaConta
          tenantId={tenantId}
          companyId={companyId}
          conta={conta}
          // As outras contas ativas da empresa — o destino (ou a origem) de uma
          // transferência: banco, caixinha, empréstimo, administradora (lote D, 20/10).
          outrasContas={contas.filter((c) => c.active && c.id !== conta.id).map((c) => ({ id: c.id, nome: nomeDaContaBancaria(c) }))}
          // As contas com extrato — a condição "na conta" da regra de conciliação (21/10).
          contasDaRegra={comExtrato.filter((c) => c.active).map((c) => ({ id: c.id, nome: nomeDaContaBancaria(c) }))}
          podeAgir={podeAgir}
          params={params}
        />
      )}
      {aba === "conciliar" && conta && !temExtrato(conta.type) && (
        <Card className="p-4">
          <p className="text-ui font-semibold text-fg">{conta.nickname}</p>
          <p className="mt-1 text-helper text-fg-secondary">
            {rotuloDoTipo(conta.type)} não tem extrato a conciliar.
          </p>
        </Card>
      )}
    </PageContainer>
  );
}

/** "Conta corrente · Banco 341 · ag. 1234 · 12345-6" — sem o banco e o número que a conta sem extrato não tem. */
function descricaoDaConta(c: { type: TipoDeConta; bankCode: string; agency: string | null; accountNumber: string }): string {
  const partes: string[] = [rotuloDoTipo(c.type)];
  if (c.bankCode !== BANCO_SEM_EXTRATO) partes.push(`Banco ${c.bankCode}`);
  if (c.agency) partes.push(`ag. ${c.agency}`);
  if (c.accountNumber) partes.push(c.accountNumber);
  return partes.join(" · ");
}

/** O saldo da conta sem extrato, pelas baixas. A fora do caixa diz que não entra no saldo bancário. */
function SaldoSemExtrato({ tipo, situacao }: { tipo: TipoDeConta; situacao: SituacaoDoSaldo }) {
  const centavos = situacao.tipo === "sem_saldo_do_banco" ? situacao.calculadoCentavos : 0;
  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-baseline justify-between gap-2 text-fs-2">
        <span className="text-fg-muted">Saldo pelas baixas</span>
        <span className={`tabular-nums font-medium ${tomDoValor(centavos)}`}>{moeda(centavos)}</span>
      </div>
      <p className="text-micro text-fg-muted">
        {ehContaForaDoCaixa(tipo) ? "Sem extrato e fora do caixa: não entra no saldo bancário nem no fluxo de caixa." : "Sem extrato: o saldo inicial mais as baixas feitas por ela."}
      </p>
    </div>
  );
}

/** Centavos para o texto que o campo de valor aceita de volta ("-1234,56"). */
function textoDeCentavos(centavos: number): string {
  const abs = Math.abs(centavos);
  return `${centavos < 0 ? "-" : ""}${Math.trunc(abs / 100)},${String(abs % 100).padStart(2, "0")}`;
}

function BlocoDoSaldo({ situacao }: { situacao: SituacaoDoSaldo }) {
  const linha = (rotulo: string, valor: React.ReactNode, tom = "") => (
    <div className="flex items-baseline justify-between gap-2 text-fs-2">
      <span className="text-fg-muted">{rotulo}</span>
      <span className={`tabular-nums font-medium ${tom}`}>{valor}</span>
    </div>
  );

  switch (situacao.tipo) {
    case "sem_dados":
      return <VazioDeSecao>Sem extrato importado e sem saldo inicial.</VazioDeSecao>;
    case "sem_saldo_inicial":
      return (
        <div className="flex flex-col gap-0.5">
          {linha(
            `Saldo do banco${situacao.bancoDataKey ? ` em ${dataCurta(situacao.bancoDataKey)}` : ""}`,
            moeda(situacao.bancoCentavos),
            tomDoValor(situacao.bancoCentavos)
          )}
          <p className="text-micro text-fg-muted">Sem saldo inicial cadastrado, não há com que conferir.</p>
        </div>
      );
    case "sem_saldo_do_banco":
      return (
        <div className="flex flex-col gap-0.5">
          {linha("Saldo calculado", moeda(situacao.calculadoCentavos), tomDoValor(situacao.calculadoCentavos))}
          <p className="text-micro text-fg-muted">Nenhum extrato importado trouxe o saldo do banco.</p>
        </div>
      );
    case "banco_anterior_ao_inicial":
      return (
        <div className="flex flex-col gap-0.5">
          {linha("Saldo calculado", moeda(situacao.calculadoCentavos), tomDoValor(situacao.calculadoCentavos))}
          <p className="text-micro text-fg-muted">
            O saldo do banco mais recente ({dataCurta(situacao.bancoDataKey)}) é anterior ao saldo inicial — importe um
            extrato mais novo para conferir.
          </p>
        </div>
      );
    case "conferido": {
      const data = situacao.bancoDataKey ? ` em ${dataCurta(situacao.bancoDataKey)}` : "";
      return (
        <div className="flex flex-col gap-0.5">
          {linha(`Saldo calculado${data}`, moeda(situacao.calculadoNaDataCentavos), tomDoValor(situacao.calculadoNaDataCentavos))}
          {linha(`Saldo do banco${data}`, moeda(situacao.bancoCentavos), tomDoValor(situacao.bancoCentavos))}
          {situacao.divergenciaCentavos === 0 ? (
            linha("Divergência", "Fecha no centavo", "text-success-fg")
          ) : (
            linha("Divergência", moeda(situacao.divergenciaCentavos), "text-danger")
          )}
          {situacao.calculadoCentavos !== situacao.calculadoNaDataCentavos &&
            linha("Saldo calculado com tudo importado", moeda(situacao.calculadoCentavos), tomDoValor(situacao.calculadoCentavos))}
        </div>
      );
    }
  }
}

async function ExtratoDaConta({
  tenantId,
  companyId,
  conta,
  outrasContas,
  contasDaRegra,
  podeAgir,
  params,
}: {
  tenantId: string;
  companyId: string;
  conta: { id: string; nickname: string; active: boolean; omieAccountId: string | null; omieAccountLabel: string | null };
  outrasContas: { id: string; nome: string }[];
  contasDaRegra: { id: string; nome: string }[];
  podeAgir: boolean;
  params: Record<string, string | undefined>;
}) {
  const prisma = getPrisma();
  const situacao = SITUACOES.find((s) => s.chave === params.situacao) ?? SITUACOES[0];
  const de = dataValida(params.de);
  const ate = dataValida(params.ate);


  const [importacoes, transacoes] = await Promise.all([
    prisma.bankStatementImport.findMany({
      where: { tenantId, bankAccountId: conta.id },
      select: {
        id: true,
        fileName: true,
        periodStart: true,
        periodEnd: true,
        ledgerBalance: true,
        ledgerBalanceAt: true,
        transactionsRead: true,
        transactionsNew: true,
        createdAt: true,
        importedBy: { select: { name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 10,
    }),
    prisma.bankTransaction.findMany({
      where: {
        tenantId,
        bankAccountId: conta.id,
        ...(situacao.status ? { status: situacao.status } : {}),
        ...(de || ate
          ? {
              postedAt: {
                ...(de ? { gte: new Date(`${de}T00:00:00-03:00`) } : {}),
                ...(ate ? { lte: new Date(`${ate}T23:59:59.999-03:00`) } : {}),
              },
            }
          : {}),
      },
      select: {
        id: true,
        postedAt: true,
        amount: true,
        memo: true,
        payeeName: true,
        status: true,
        reconciledViaOmie: true,
        ignoredReason: true,
        matches: {
          select: {
            financeEntry: {
              select: {
                id: true,
                amount: true,
                dueDate: true,
                paidAt: true,
                description: true,
                transferId: true,
                counterpartyId: true,
                categoryId: true,
                costCenterId: true,
                projectId: true,
                counterparty: { select: { name: true } },
              },
            },
          },
        },
      },
      // Pendente mais antiga primeiro: é a que está há mais tempo sem dono.
      orderBy: situacao.chave === "pendentes" ? { postedAt: "asc" } : { postedAt: "desc" },
      take: LIMITE_DE_TRANSACOES + 1,
    }),
  ]);

  const limitado = transacoes.length > LIMITE_DE_TRANSACOES;
  const visiveis = transacoes.slice(0, LIMITE_DE_TRANSACOES);
  const pendentes = visiveis.filter((t) => t.status === "PENDENTE");

  // Candidatos de valor exato para as pendentes da tela, numa consulta só.
  const candidatos = pendentes.length && podeAgir ? await candidatosDaEmpresa(tenantId, companyId, pendentes) : [];
  // As regras de conciliação (21/10): a sugestão nas pendentes e, nas
  // conciliadas por uma regra, quem lançou — o desfazer delas é o da regra.
  const conciliadas = visiveis.filter((t) => t.status === "CONCILIADA").map((t) => t.id);
  const [regras, lidaDoOmie, desfeitas, aplicacoes] = podeAgir
    ? await Promise.all([
        regrasDaEmpresa(prisma, tenantId, companyId, { soAtivas: true }),
        empresaLidaDoOmie(tenantId, companyId),
        regrasDesfeitas(prisma, tenantId, pendentes.map((t) => t.id)),
        conciliadas.length
          ? prisma.bankRuleApplication.findMany({
              where: { tenantId, transactionId: { in: conciliadas }, undoneAt: null },
              select: { id: true, transactionId: true, financeEntryId: true, ruleName: true, automatic: true },
            })
          : [],
      ])
    : [[], false, new Map<string, Set<string>>(), []];
  const aplicacaoDaLinha = new Map(aplicacoes.map((a) => [a.transactionId, a]));
  const descricoes = new Map(candidatos.map((c) => [c.id, c.descricao]));

  // O candidato como a linha o mostra — o da sugestão forte e o "mais
  // provável" das torres (19/10) têm a mesma forma.
  const resumoDoCandidato = (c: CandidatoPontuado) => ({
    id: c.lancamento.id,
    contraparteNome: c.lancamento.contraparteNome,
    descricao: descricoes.get(c.lancamento.id) ?? null,
    centavos: c.lancamento.centavos,
    vencimentoKey: c.lancamento.vencimentoKey,
    pagoEmKey: c.lancamento.pagoEmKey,
    motivo: c.motivos.map((m) => MOTIVOS[m]).join(" · "),
    bloqueio: c.lancamento.bloqueioDeBaixa ?? null,
  });

  const linhas: LinhaDaTransacao[] = visiveis.map((t) => {
    const centavos = centavosDeDecimal(t.amount);
    const dataKey = saoPauloParts(t.postedAt).dateKey;
    let sugestao: LinhaDaTransacao["sugestao"] = null;
    let provavel: LinhaDaTransacao["provavel"] = null;
    let nivel: LinhaDaTransacao["nivel"] = null;
    let candidatosDeMesmoValor = 0;
    let travadosDeMesmoValor = 0;
    let regra: LinhaDaTransacao["regra"] = null;
    if (t.status === "PENDENTE") {
      const ranking = rankearCandidatos({ centavos, dataKey, memo: t.memo, nome: t.payeeName }, candidatos);
      candidatosDeMesmoValor = ranking.length;
      travadosDeMesmoValor = ranking.filter((c) => c.lancamento.bloqueioDeBaixa).length;
      const forte = sugestaoDaTransacao(ranking);
      if (forte) sugestao = { ...resumoDoCandidato(forte.candidato), bloqueio: forte.bloqueio };
      const casamento = nivelDoCasamento(ranking);
      nivel = casamento.nivel;
      if (!forte && casamento.destaque) provavel = resumoDoCandidato(casamento.destaque);
      // Com sugestão forte, a linha é de um lançamento que já existe: a regra
      // criaria outro — fica de fora.
      const decisao = forte
        ? null
        : decisaoDaLinha(regras, { centavos, memo: t.memo, nome: t.payeeName, bankAccountId: conta.id }, {
            lidaDoOmie,
            candidatosDeMesmoValor,
            desfeitas: desfeitas.get(t.id),
          });
      if (decisao && decisao.tipo !== "nenhuma") {
        regra = {
          id: decisao.regra.id,
          nome: decisao.regra.nome,
          acao: descricaoDaAcao(decisao.regra),
          aviso: decisao.tipo === "sugerir" && decisao.porQue ? EXPLICACAO_DO_SO_SUGERE[decisao.porQue] : null,
        };
      }
    }
    const aplicada = aplicacaoDaLinha.get(t.id);
    const [unico] = t.matches;
    // "Sempre que vier assim…": a linha conciliada com um lançamento só, que não
    // é transferência, não veio do Omie e não foi a regra que lançou.
    const paraRegra =
      t.status === "CONCILIADA" && t.matches.length === 1 && unico && !unico.financeEntry.transferId && !t.reconciledViaOmie && !aplicada
        ? {
            counterpartyId: unico.financeEntry.counterpartyId,
            categoryId: unico.financeEntry.categoryId,
            costCenterId: unico.financeEntry.costCenterId,
            projectId: unico.financeEntry.projectId,
            contraparteNome: unico.financeEntry.counterparty.name,
          }
        : null;
    return {
      id: t.id,
      dataKey,
      centavos,
      memo: t.memo,
      nome: t.payeeName,
      status: t.status,
      viaOmie: t.reconciledViaOmie,
      ignoredReason: t.ignoredReason,
      sugestao,
      provavel,
      nivel,
      candidatosDeMesmoValor,
      travadosDeMesmoValor,
      regra,
      regraAplicada: aplicada ? { applicationId: aplicada.id, nome: aplicada.ruleName, automatica: aplicada.automatic } : null,
      paraRegra,
      transferencia: t.matches.some((m) => m.financeEntry.transferId !== null),
      vinculados: t.matches.map((m) => ({
        id: m.financeEntry.id,
        contraparteNome: m.financeEntry.counterparty.name,
        descricao: m.financeEntry.description,
        centavos: centavosDeDecimal(m.financeEntry.amount),
        vencimentoKey: saoPauloParts(m.financeEntry.dueDate).dateKey,
        pagoEmKey: m.financeEntry.paidAt ? saoPauloParts(m.financeEntry.paidAt).dateKey : null,
      })),
    };
  });

  // Também com só conciliadas: o "criar regra" a partir da linha usa os cadastros.
  const [contrapartes, categorias, centros, projetos] =
    podeAgir && linhas.length > 0
      ? await Promise.all([
          prisma.financeCounterparty.findMany({
            where: { tenantId, companyId, active: true },
            select: { id: true, name: true, document: true, defaultCategoryId: true, defaultCostCenterId: true },
            orderBy: { name: "asc" },
          }),
          prisma.financeCategory.findMany({
            where: ondeDaEmpresa(tenantId, companyId),
            select: { id: true, name: true, kind: true },
            orderBy: { name: "asc" },
          }),
          prisma.costCenter.findMany({
            where: { tenantId, companyId, active: true },
            select: { id: true, name: true },
            orderBy: { name: "asc" },
          }),
          prisma.financeProject.findMany({
            where: { tenantId, companyId, active: true },
            select: { id: true, name: true },
            orderBy: { name: "asc" },
          }),
        ])
      : [[], [], [], []];

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h2 className="text-section font-semibold text-fg">Extrato — {conta.nickname}</h2>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 mb-5">
        {podeAgir && conta.active ? (
          <ImportarOfx
            bankAccountId={conta.id}
            omie={conta.omieAccountId ? { rotulo: conta.omieAccountLabel, mesInicial: competenciaDoInstante(new Date()) } : null}
          />
        ) : (
          <Card className="p-4 text-fs-2 text-fg-muted">
            {conta.active ? "Sem permissão para importar extrato." : "Conta inativa: reative para importar extrato."}
          </Card>
        )}
        <Card className="p-4 flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <History size={16} className="text-brand" />
            <h3 className="text-card-title font-semibold text-fg">Importações recentes</h3>
          </div>
          {importacoes.length === 0 ? (
            <VazioDeSecao>Nenhum extrato importado nesta conta.</VazioDeSecao>
          ) : (
            <ul className="flex flex-col gap-1.5 text-fs-2">
              {importacoes.map((i) => (
                <li key={i.id} className="flex flex-col border-b border-border-soft pb-1.5 last:border-0">
                  <span className="text-fg truncate" title={i.fileName}>
                    {i.fileName}
                  </span>
                  <span className="text-micro text-fg-muted">
                    {formatInstantDateTime(i.createdAt, { dateStyle: "short", timeStyle: "short" })}
                    {i.importedBy ? ` · ${i.importedBy.name}` : ""} · {i.transactionsNew} novas de {i.transactionsRead}
                    {i.periodStart && i.periodEnd
                      ? ` · ${dataCurta(saoPauloParts(i.periodStart).dateKey)} a ${dataCurta(saoPauloParts(i.periodEnd).dateKey)}`
                      : ""}
                    {i.ledgerBalance !== null ? ` · saldo ${moeda(centavosDeDecimal(i.ledgerBalance))}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {/* Situação no botão "Filtros"; o período fica ao lado, porque data se
          digita — não se escolhe numa lista (conferência de 30/09). */}
      <CascoDaTabela
        contagem={contarItens(linhas.length, "transação", "transações", limitado)}
        filtros={
          <FiltrosDaTela
            naBarra
            campos={[
              {
                chave: "situacao",
                rotulo: "Situação",
                vazioLabel: "Pendentes",
                opcoes: SITUACOES.filter((s) => s.chave !== "pendentes").map((s) => ({ value: s.chave, label: s.rotulo })),
              },
            ]}
          />
        }
        acoes={
          <FormularioDeFiltro action="/conciliacao" className="flex flex-wrap items-center gap-2">
            <input type="hidden" name="empresa" value={companyId} />
            <input type="hidden" name="conta" value={conta.id} />
            {situacao.chave !== "pendentes" && <input type="hidden" name="situacao" value={situacao.chave} />}
            <CampoPeriodo compact nomeDe="de" nomeAte="ate" defaultDe={de ?? ""} defaultAte={ate ?? ""} className="w-72 max-w-full" />
            {/* "Aplicar", como os outros filtros por formulário (08/10/2026). */}
            <Button type="submit" variant="secondary" size="sm">
              Aplicar
            </Button>
            {(de || ate) && (
              <Button
                href={`/conciliacao?empresa=${companyId}&conta=${conta.id}${situacao.chave !== "pendentes" ? `&situacao=${situacao.chave}` : ""}`}
                variant="ghost"
                size="sm"
              >
                Limpar período
              </Button>
            )}
          </FormularioDeFiltro>
        }
      >

        {linhas.length === 0 ? (
          <EmptyState
            title={situacao.chave === "pendentes" ? "Nada pendente" : "Nenhuma transação"}
            description={
              situacao.chave === "pendentes"
                ? "Toda transação importada neste período está conciliada ou ignorada."
                : "Nenhuma transação nesta situação e período."
            }
            icon={<Landmark />}
          />
        ) : (
          <>
            <TransacoesDaConta
              linhas={linhas}
              podeAgir={podeAgir}
              contrapartes={contrapartes.map((c) => ({
                id: c.id,
                nome: c.name,
                documento: c.document,
                defaultCategoryId: c.defaultCategoryId,
                defaultCostCenterId: c.defaultCostCenterId,
              }))}
              categorias={categorias.map((c) => ({ id: c.id, nome: c.name, kind: c.kind }))}
              centros={centros.map((c) => ({ id: c.id, nome: c.name }))}
              projetos={projetos.map((p) => ({ id: p.id, nome: p.name }))}
              companyId={companyId}
              bankAccountId={conta.id}
              outrasContas={outrasContas}
              contasDaRegra={contasDaRegra}
              lidaDoOmie={lidaDoOmie}
            />
            {limitado && (
              <p className="text-micro text-fg-muted mt-2">
                Mostrando as {LIMITE_DE_TRANSACOES} primeiras. Use o período para ver as demais.
              </p>
            )}
          </>
        )}
      </CascoDaTabela>
    </>
  );
}

const SITUACAO_NO_EXTRATO = {
  PENDENTE: { rotulo: "A conciliar", tom: "atencao" },
  CONCILIADA: { rotulo: "Conciliada", tom: "sucesso" },
  IGNORADA: { rotulo: "Ignorada", tom: "neutro" },
} as const;

/** Linhas do extrato na aba: um teto, como a lista do Conciliar. */
const LINHAS_DO_EXTRATO = 200;

/**
 * A aba Extrato (06/12/2026, MEL-1150, seção 3 A): os saldos da conta e as
 * linhas do extrato, da mais nova para a mais velha, com a situação de cada
 * uma — como o Extrato de conta corrente do Omie. Só para ler: conciliar é na
 * aba Conciliar.
 */
async function ExtratoResumido({
  tenantId,
  conta,
  saldo,
  hrefDeConciliar,
}: {
  tenantId: string;
  conta: { id: string; nickname: string };
  saldo: SituacaoDoSaldo;
  hrefDeConciliar: string;
}) {
  const linhas = await getPrisma().bankTransaction.findMany({
    where: { tenantId, bankAccountId: conta.id },
    orderBy: [{ postedAt: "desc" }, { id: "asc" }],
    take: LINHAS_DO_EXTRATO,
    select: { id: true, postedAt: true, amount: true, memo: true, payeeName: true, status: true, reconciledViaOmie: true },
  });
  return (
    <>
      <Card className="mb-4 p-4">
        <h2 className="mb-2 text-section font-semibold text-fg">Saldos — {conta.nickname}</h2>
        <BlocoDoSaldo situacao={saldo} />
      </Card>
      {linhas.length === 0 ? (
        <Card>
          <EmptyState title="Nenhuma linha de extrato" description="Importe o extrato na aba Conciliar, ou espere a leitura do Omie." icon={<ScrollText />} />
        </Card>
      ) : (
        <>
          <TabelaPadrao>
            <table className="w-full">
              <thead>
                <tr>
                  <th className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>Data</th>
                  <th className="px-3">Descrição</th>
                  <th className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>Valor</th>
                  <th className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>Situação</th>
                </tr>
              </thead>
              <tbody>
                {linhas.map((l) => {
                  const centavos = centavosDeDecimal(l.amount);
                  const situacao = SITUACAO_NO_EXTRATO[l.status];
                  return (
                    <tr key={l.id} className="border-b border-border">
                      <td className={`px-3 tabular-nums ${COLUNA_PELO_CONTEUDO}`}>{dataCurta(saoPauloParts(l.postedAt).dateKey)}</td>
                      <td className="px-3">
                        <TextoDaCelula>{[l.payeeName, l.memo].filter(Boolean).join(" · ") || "—"}</TextoDaCelula>
                      </td>
                      <td className={`px-3 tabular-nums ${COLUNA_PELO_CONTEUDO} ${tomDoValor(centavos)}`}>{moeda(centavos)}</td>
                      <td className={`px-3 ${COLUNA_PELO_CONTEUDO}`}>
                        <Selo tom={situacao.tom}>{l.status === "CONCILIADA" && l.reconciledViaOmie ? "Conciliada no Omie" : situacao.rotulo}</Selo>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TabelaPadrao>
          <NotaDeFonte>
            {linhas.length === LINHAS_DO_EXTRATO ? `As ${LINHAS_DO_EXTRATO} linhas mais recentes. ` : ""}Para conciliar, ignorar ou criar
            lançamento, use a aba <a href={hrefDeConciliar} className="font-medium text-brand hover:underline">Conciliar</a>.
          </NotaDeFonte>
        </>
      )}
    </>
  );
}
