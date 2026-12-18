// Exclusão de empresa.
//
// A ordem de apagar herda o que `limparDemo` (scripts/dados-de-demonstracao.ts)
// aprendeu na empresa [demo] do BPO, e cobre o resto das tabelas que apontam
// para a empresa. `plano.test.ts` confere a ordem contra as chaves do schema.
//
// Teto de segurança: com mais de LIMITE_DE_NOTAS notas fiscais a empresa não
// sai por aqui. Produção tem cliente com ~250 mil notas (dado real, não
// teste), e apagar isso numa transação seguraria o banco por minutos.

import type { PrismaClient } from "@/generated/prisma/client";
import { nomeExibicao } from "@/lib/companyName";
import { formatDocumento, formatarNumero } from "@/lib/format";
import {
  OPCOES_DA_TRANSACAO,
  Recusa,
  compactar,
  contarLigacoes,
  executarPlano,
  item,
  itensDasContagens,
  juntos,
  mensagemDeErro,
  n,
  nomeDoAtor,
  papelExclui,
  registrarExclusao,
  validarModo,
  type Passo,
  type Tx,
} from "./comum";
import { SO_ADMIN_EXCLUI } from "@/lib/auth/papeis";
import { anotar, apagarArquivos, curriculosSemUso, juntarArquivos, semArquivos, totalDeArquivos, type ArquivosDoCadastro } from "./arquivos";
import { PLANO_DA_PESSOA, arquivosDasPessoas, itensDasPessoas } from "./pessoa";
import { LIGACOES, contagem } from "./registro";
import type { ModoDaExclusao, Previa, ResultadoDaExclusao, ResultadoEmMassa } from "./tipos";

/** Acima disto a empresa é histórico de verdade, não teste — não sai por aqui. */
export const LIMITE_DE_NOTAS = 2000;

/** Exclusão em massa: quantas empresas por pedido. */
export const LIMITE_EM_MASSA = 100;

export type AlvoEmpresa = { tenantId: string; id: string };

const daEmpresa = (a: AlvoEmpresa) => ({ tenantId: a.tenantId, companyId: a.id });
const daEntidade = (a: AlvoEmpresa) => ({ tenantId: a.tenantId, entityType: "COMPANY" as const, entityId: a.id });

/** A empresa do Contábil Core ligada a esta (no máximo uma), como lista para o `in`. */
async function empresaDoCore(tx: Tx, a: AlvoEmpresa): Promise<string[]> {
  return (await tx.coreEmpresa.findMany({ where: daEmpresa(a), select: { id: true } })).map((e) => e.id);
}

function apagarDoCore(modelo: string, apagar: (tx: Tx, where: { tenantId: string; empresaId: { in: string[] } }) => Promise<{ count: number }>): Passo<AlvoEmpresa> {
  return {
    modelo,
    acao: "apagar",
    executar: async (tx, a) => {
      const ids = await empresaDoCore(tx, a);
      return ids.length === 0 ? 0 : n(apagar(tx, { tenantId: a.tenantId, empresaId: { in: ids } }));
    },
  };
}

const PASSOS_DO_CONTABIL_CORE: Passo<AlvoEmpresa>[] = [
  // Conferência do financeiro (B4): vínculos e documentos apontam para a análise. Os originais em disco
  // saem depois do commit, por `arquivosDaEmpresa`.
  apagarDoCore("CoreFinanceiroVinculo", (tx, where) => tx.coreFinanceiroVinculo.deleteMany({ where })),
  apagarDoCore("CoreFinanceiroDocumento", (tx, where) => tx.coreFinanceiroDocumento.deleteMany({ where })),
  apagarDoCore("CoreFinanceiroAnalise", (tx, where) => tx.coreFinanceiroAnalise.deleteMany({ where })),
  // Revisão manual da conciliação (B3): os vínculos apontam para a revisão; nenhuma das duas aponta para o extrato.
  apagarDoCore("CoreConciliacaoVinculo", (tx, where) => tx.coreConciliacaoVinculo.deleteMany({ where })),
  apagarDoCore("CoreConciliacaoRevisao", (tx, where) => tx.coreConciliacaoRevisao.deleteMany({ where })),
  // Notas fiscais (C1): apontam para a transação do extrato, então saem antes dela.
  apagarDoCore("CoreNotaFiscal", (tx, where) => tx.coreNotaFiscal.deleteMany({ where })),
  // Comprovantes de pagamento (C2): apontam para a transação e a conta bancária. Os arquivos em disco saem
  // depois do commit, por `arquivosDaEmpresa`.
  apagarDoCore("CoreComprovante", (tx, where) => tx.coreComprovante.deleteMany({ where })),
  // Cartões de crédito (C3): a distribuição, os documentos e os gastos apontam para a fatura; a fatura, para o
  // cartão e para a transação que a pagou (por isso saem antes dela); o gasto, para a conta contábil. Os PDFs
  // em disco saem depois do commit, por `arquivosDaEmpresa`.
  apagarDoCore("CoreFaturaDistribuicao", (tx, where) => tx.coreFaturaDistribuicao.deleteMany({ where })),
  apagarDoCore("CoreFaturaDocumento", (tx, where) => tx.coreFaturaDocumento.deleteMany({ where })),
  apagarDoCore("CoreLancamentoCartao", (tx, where) => tx.coreLancamentoCartao.deleteMany({ where })),
  apagarDoCore("CoreFaturaCartao", (tx, where) => tx.coreFaturaCartao.deleteMany({ where })),
  apagarDoCore("CoreCartaoCredito", (tx, where) => tx.coreCartaoCredito.deleteMany({ where })),
  // ConcilPro (D3b): as divergências e as conciliações apontam para o fornecedor e os lançamentos; os
  // lançamentos, para o fornecedor; o fornecedor, para o arquivo. Nada aponta para fora do ConcilPro. Os
  // arquivos em disco saem depois do commit, por `arquivosDaEmpresa`.
  apagarDoCore("CoreConcilproDivergencia", (tx, where) => tx.coreConcilproDivergencia.deleteMany({ where })),
  apagarDoCore("CoreConcilproConciliacao", (tx, where) => tx.coreConcilproConciliacao.deleteMany({ where })),
  apagarDoCore("CoreConcilproLancamento", (tx, where) => tx.coreConcilproLancamento.deleteMany({ where })),
  apagarDoCore("CoreConcilproFornecedor", (tx, where) => tx.coreConcilproFornecedor.deleteMany({ where })),
  apagarDoCore("CoreConcilproArquivo", (tx, where) => tx.coreConcilproArquivo.deleteMany({ where })),
  // Aplicar a regra aos anteriores (09/12/2026): as alterações apontam para o pedido e a transação; o pedido, para a regra.
  apagarDoCore("CoreRegraRetroativaAlteracao", (tx, where) => tx.coreRegraRetroativaAlteracao.deleteMany({ where })),
  apagarDoCore("CoreRegraRetroativa", (tx, where) => tx.coreRegraRetroativa.deleteMany({ where })),
  apagarDoCore("CoreNeoDecisao", (tx, where) => tx.coreNeoDecisao.deleteMany({ where })),
  apagarDoCore("CoreRegistro", (tx, where) => tx.coreRegistro.deleteMany({ where })),
  apagarDoCore("CoreTransacao", (tx, where) => tx.coreTransacao.deleteMany({ where })),
  apagarDoCore("CoreImportacao", (tx, where) => tx.coreImportacao.deleteMany({ where })),
  apagarDoCore("CoreRegra", (tx, where) => tx.coreRegra.deleteMany({ where })),
  apagarDoCore("CoreContraparte", (tx, where) => tx.coreContraparte.deleteMany({ where })),
  apagarDoCore("CoreAgencia", (tx, where) => tx.coreAgencia.deleteMany({ where })),
  {
    modelo: "CorePlanoConta",
    acao: "anular",
    coluna: "paiId",
    executar: async (tx, a) => {
      const ids = await empresaDoCore(tx, a);
      if (ids.length === 0) return 0;
      return n(tx.corePlanoConta.updateMany({ where: { tenantId: a.tenantId, empresaId: { in: ids }, paiId: { not: null } }, data: { paiId: null } }));
    },
  },
  apagarDoCore("CorePlanoConta", (tx, where) => tx.corePlanoConta.deleteMany({ where })),
  apagarDoCore("CorePlanoFaixa", (tx, where) => tx.corePlanoFaixa.deleteMany({ where })),
  apagarDoCore("CoreExportacao", (tx, where) => tx.coreExportacao.deleteMany({ where })),
  { modelo: "CoreEmpresa", acao: "apagar", executar: (tx, a) => n(tx.coreEmpresa.deleteMany({ where: daEmpresa(a) })) },
];

/** As candidaturas às vagas da empresa — saem com ela; o candidato fica. */
async function candidaturasDaEmpresa(tx: Tx, a: AlvoEmpresa): Promise<string[]> {
  return (
    await tx.candidatura.findMany({ where: { tenantId: a.tenantId, vaga: { companyId: a.id } }, select: { id: true } })
  ).map((c) => c.id);
}

async function vagasDaEmpresa(tx: Tx, a: AlvoEmpresa): Promise<string[]> {
  return (await tx.vaga.findMany({ where: daEmpresa(a), select: { id: true } })).map((v) => v.id);
}

/** Os documentos da ficha da empresa e os anexos das vagas dela. */
function documentosDaEmpresa(a: AlvoEmpresa, vagas: string[]) {
  return {
    tenantId: a.tenantId,
    OR: [
      { entityType: "COMPANY" as const, entityId: a.id },
      ...(vagas.length > 0 ? [{ entityType: "VAGA" as const, entityId: { in: vagas } }] : []),
    ],
  };
}

async function acordosDaEmpresa(tx: Tx, a: AlvoEmpresa): Promise<string[]> {
  return (await tx.collectionAgreement.findMany({ where: daEmpresa(a), select: { id: true } })).map((c) => c.id);
}

export const PLANO_DA_EMPRESA: readonly Passo<AlvoEmpresa>[] = [
  // Recrutamento: as candidaturas das vagas (com notas, avaliações e reuniões,
  // em cascata), depois as vagas. O candidato continua no banco de talentos.
  {
    modelo: "WhatsappThread",
    acao: "anular",
    coluna: "candidaturaId",
    executar: async (tx, a) => {
      const ids = await candidaturasDaEmpresa(tx, a);
      if (ids.length === 0) return 0;
      return n(tx.whatsappThread.updateMany({ where: { tenantId: a.tenantId, candidaturaId: { in: ids } }, data: { candidaturaId: null } }));
    },
  },
  // O teste enviado para a candidatura fica com o candidato, sem a candidatura.
  // Depois da migration 20261014200000 o banco faria isso sozinho (SET NULL);
  // antes dela a chave é RESTRICT e travava a exclusão da candidatura.
  {
    modelo: "AssessmentLink",
    acao: "anular",
    coluna: "candidaturaId",
    executar: async (tx, a) => {
      const ids = await candidaturasDaEmpresa(tx, a);
      if (ids.length === 0) return 0;
      return n(tx.assessmentLink.updateMany({ where: { tenantId: a.tenantId, candidaturaId: { in: ids } }, data: { candidaturaId: null } }));
    },
  },
  {
    modelo: "Candidatura",
    acao: "apagar",
    executar: (tx, a) => n(tx.candidatura.deleteMany({ where: { tenantId: a.tenantId, vaga: { companyId: a.id } } })),
  },
  // Os anexos da vaga (Document com entityType VAGA) — sem chave, ficariam soltos.
  {
    modelo: "Document",
    acao: "apagar",
    executar: async (tx, a) => {
      const vagas = await vagasDaEmpresa(tx, a);
      if (vagas.length === 0) return 0;
      return n(tx.document.deleteMany({ where: { tenantId: a.tenantId, entityType: "VAGA", entityId: { in: vagas } } }));
    },
  },
  { modelo: "Vaga", acao: "apagar", executar: (tx, a) => n(tx.vaga.deleteMany({ where: daEmpresa(a) })) },

  // Documentos enviados ao cliente: quem viu, para quem foi, o documento.
  {
    modelo: "ClientDocumentView",
    acao: "apagar",
    executar: (tx, a) => n(tx.clientDocumentView.deleteMany({ where: { recipient: { clientDocument: daEmpresa(a) } } })),
  },
  {
    modelo: "ClientDocumentRecipient",
    acao: "apagar",
    executar: (tx, a) => n(tx.clientDocumentRecipient.deleteMany({ where: { clientDocument: daEmpresa(a) } })),
  },
  { modelo: "ClientDocument", acao: "apagar", executar: (tx, a) => n(tx.clientDocument.deleteMany({ where: daEmpresa(a) })) },

  // Conciliação: o registro das regras (as regras vão em cascata com a
  // empresa), os vínculos, as transações do extrato, as importações.
  { modelo: "BankRuleApplication", acao: "apagar", executar: (tx, a) => n(tx.bankRuleApplication.deleteMany({ where: daEmpresa(a) })) },
  {
    modelo: "BankTransactionMatch",
    acao: "apagar",
    executar: (tx, a) =>
      n(
        tx.bankTransactionMatch.deleteMany({
          where: { OR: [{ transaction: { bankAccount: daEmpresa(a) } }, { financeEntry: daEmpresa(a) }] },
        })
      ),
  },
  {
    modelo: "BankTransaction",
    acao: "apagar",
    executar: (tx, a) => n(tx.bankTransaction.deleteMany({ where: { tenantId: a.tenantId, bankAccount: { companyId: a.id } } })),
  },
  {
    modelo: "BankStatementImport",
    acao: "apagar",
    executar: (tx, a) => n(tx.bankStatementImport.deleteMany({ where: { tenantId: a.tenantId, bankAccount: { companyId: a.id } } })),
  },

  // Cobrança: o lançamento solta o acordo (RESTRICT dos dois lados), o acordo
  // sai, o lançamento sai — eventos, contatos e lembretes vão em cascata.
  //
  // Os ids dos acordos vêm antes, e o UPDATE filtra por eles: um UPDATE com
  // filtro de relação na própria tabela é o caso que o MySQL recusa (erro 1093).
  {
    modelo: "FinanceEntry",
    acao: "anular",
    coluna: "agreementId",
    executar: async (tx, a) => {
      const acordos = await acordosDaEmpresa(tx, a);
      if (acordos.length === 0) return 0;
      return n(tx.financeEntry.updateMany({ where: { tenantId: a.tenantId, agreementId: { in: acordos } }, data: { agreementId: null } }));
    },
  },
  {
    modelo: "FinanceEntry",
    acao: "anular",
    coluna: "renegotiatedAgreementId",
    executar: async (tx, a) => {
      const acordos = await acordosDaEmpresa(tx, a);
      if (acordos.length === 0) return 0;
      return n(
        tx.financeEntry.updateMany({
          where: { tenantId: a.tenantId, renegotiatedAgreementId: { in: acordos } },
          data: { renegotiatedAgreementId: null },
        })
      );
    },
  },
  { modelo: "CollectionAgreement", acao: "apagar", executar: (tx, a) => n(tx.collectionAgreement.deleteMany({ where: daEmpresa(a) })) },
  // As baixas antes das contas: os vínculos com o extrato já saíram acima, e a
  // baixa só se apaga sem vínculo (Restrict).
  { modelo: "FinanceEntryPayment", acao: "apagar", executar: (tx, a) => n(tx.financeEntryPayment.deleteMany({ where: daEmpresa(a) })) },
  // O boleto e o PIX do Omie (08/12/2026, FUN-1263): iriam em cascata com a conta; saem antes, contados.
  { modelo: "OmieBoleto", acao: "apagar", executar: (tx, a) => n(tx.omieBoleto.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "FinanceEntry", acao: "apagar", executar: (tx, a) => n(tx.financeEntry.deleteMany({ where: daEmpresa(a) })) },
  {
    modelo: "CollectionReminderOptOut",
    acao: "apagar",
    executar: (tx, a) => n(tx.collectionReminderOptOut.deleteMany({ where: daEmpresa(a) })),
  },
  { modelo: "FinanceCounterparty", acao: "apagar", executar: (tx, a) => n(tx.financeCounterparty.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "PortalApprovalLimit", acao: "apagar", executar: (tx, a) => n(tx.portalApprovalLimit.deleteMany({ where: daEmpresa(a) })) },
  // As linhas do orçamento vão em cascata.
  { modelo: "Budget", acao: "apagar", executar: (tx, a) => n(tx.budget.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "CostCenter", acao: "apagar", executar: (tx, a) => n(tx.costCenter.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "FinanceProject", acao: "apagar", executar: (tx, a) => n(tx.financeProject.deleteMany({ where: daEmpresa(a) })) },
  // Plano de contas próprio: o que a empresa escondeu, o que ela classificou
  // na DRE, e o que outra empresa tenha feito com uma categoria desta.
  {
    modelo: "FinanceCategoryHidden",
    acao: "apagar",
    executar: (tx, a) =>
      n(
        tx.financeCategoryHidden.deleteMany({
          where: { tenantId: a.tenantId, OR: [{ companyId: a.id }, { category: { companyId: a.id } }] },
        })
      ),
  },
  {
    modelo: "DreCategoryMapping",
    acao: "apagar",
    executar: (tx, a) =>
      n(
        tx.dreCategoryMapping.deleteMany({
          where: { tenantId: a.tenantId, OR: [{ companyId: a.id }, { category: { companyId: a.id } }] },
        })
      ),
  },
  // O de-para do cliente (25/11/2026): o desta empresa e o que outra empresa
  // tenha ligado a uma categoria desta, antes das categorias.
  {
    modelo: "ClientCategoryMapping",
    acao: "apagar",
    executar: (tx, a) =>
      n(
        tx.clientCategoryMapping.deleteMany({
          where: { tenantId: a.tenantId, OR: [{ companyId: a.id }, { category: { companyId: a.id } }] },
        })
      ),
  },
  { modelo: "ClientCategory", acao: "apagar", executar: (tx, a) => n(tx.clientCategory.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "CashFlowSettings", acao: "apagar", executar: (tx, a) => n(tx.cashFlowSettings.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "OmieAccountBalance", acao: "apagar", executar: (tx, a) => n(tx.omieAccountBalance.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "SalesOrder", acao: "apagar", executar: (tx, a) => n(tx.salesOrder.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "PurchaseOrder", acao: "apagar", executar: (tx, a) => n(tx.purchaseOrder.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "OmieOrderStage", acao: "apagar", executar: (tx, a) => n(tx.omieOrderStage.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "OmieStockPosition", acao: "apagar", executar: (tx, a) => n(tx.omieStockPosition.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "OmieStockLocation", acao: "apagar", executar: (tx, a) => n(tx.omieStockLocation.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "OmieStockProduct", acao: "apagar", executar: (tx, a) => n(tx.omieStockProduct.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "OmieStockRead", acao: "apagar", executar: (tx, a) => n(tx.omieStockRead.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "OmieProductionOrder", acao: "apagar", executar: (tx, a) => n(tx.omieProductionOrder.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "OmieProductStructureItem", acao: "apagar", executar: (tx, a) => n(tx.omieProductStructureItem.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "OmieProductionRead", acao: "apagar", executar: (tx, a) => n(tx.omieProductionRead.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "OmieGoodsReceiptItem", acao: "apagar", executar: (tx, a) => n(tx.omieGoodsReceiptItem.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "OmieGoodsReceipt", acao: "apagar", executar: (tx, a) => n(tx.omieGoodsReceipt.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "OmieGoodsReceiptRead", acao: "apagar", executar: (tx, a) => n(tx.omieGoodsReceiptRead.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "OmieServiceContract", acao: "apagar", executar: (tx, a) => n(tx.omieServiceContract.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "OmieServiceContractRead", acao: "apagar", executar: (tx, a) => n(tx.omieServiceContractRead.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "CashFlowAssumption", acao: "apagar", executar: (tx, a) => n(tx.cashFlowAssumption.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "FinanceCategory", acao: "apagar", executar: (tx, a) => n(tx.financeCategory.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "BankAccount", acao: "apagar", executar: (tx, a) => n(tx.bankAccount.deleteMany({ where: daEmpresa(a) })) },

  // Conversa com o cliente — mensagens, anexos e lembretes vão em cascata.
  { modelo: "ClientRequest", acao: "apagar", executar: (tx, a) => n(tx.clientRequest.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "CompanyMessage", acao: "apagar", executar: (tx, a) => n(tx.companyMessage.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "ServiceRequest", acao: "apagar", executar: (tx, a) => n(tx.serviceRequest.deleteMany({ where: daEmpresa(a) })) },

  // Societário — etapas, protocolos, conversa, documentos e horas vão em cascata.
  { modelo: "ProcessFee", acao: "apagar", executar: (tx, a) => n(tx.processFee.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "Process", acao: "apagar", executar: (tx, a) => n(tx.process.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "License", acao: "apagar", executar: (tx, a) => n(tx.license.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "RecurringObligation", acao: "apagar", executar: (tx, a) => n(tx.recurringObligation.deleteMany({ where: daEmpresa(a) })) },

  // Fiscal e DRE.
  { modelo: "OmieEmissao", acao: "apagar", executar: (tx, a) => n(tx.omieEmissao.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "OmieNfseRascunho", acao: "apagar", executar: (tx, a) => n(tx.omieNfseRascunho.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "FiscalDocument", acao: "apagar", executar: (tx, a) => n(tx.fiscalDocument.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "DreImport", acao: "apagar", executar: (tx, a) => n(tx.dreImport.deleteMany({ where: daEmpresa(a) })) },
  // Revisão do fechamento: documentos, execuções e acompanhamento vão em cascata.
  { modelo: "RevisaoFechamento", acao: "apagar", executar: (tx, a) => n(tx.revisaoFechamento.deleteMany({ where: daEmpresa(a) })) },
  // Contábil Core (09/11/2026): as tabelas core_* não têm cascata (como no
  // original), então saem de baixo para cima — decisões e lançamentos antes das
  // transações, que saem antes dos lotes e das contas. O plano de contas solta a
  // hierarquia antes de sair, porque o MySQL confere a chave linha a linha.
  ...PASSOS_DO_CONTABIL_CORE,
  { modelo: "DrePublicacao", acao: "apagar", executar: (tx, a) => n(tx.drePublicacao.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "DrePublicacaoEmpresa", acao: "apagar", executar: (tx, a) => n(tx.drePublicacaoEmpresa.deleteMany({ where: daEmpresa(a) })) },

  // A folha e os benefícios do DP atual saíram com as tabelas (07/12/2026,
  // MIG-1173, etapa 5 do DP único); a folha do DP vai em cascata com a empresa.

  // Senhas do cofre: saem, em vez de ficarem soltas sem empresa (o banco
  // anularia o vínculo e deixaria a senha). Quem viu vai em cascata.
  { modelo: "BpoCredential", acao: "apagar", executar: (tx, a) => n(tx.bpoCredential.deleteMany({ where: daEmpresa(a) })) },

  // Referências sem chave estrangeira.
  { modelo: "Document", acao: "apagar", executar: (tx, a) => n(tx.document.deleteMany({ where: daEntidade(a) })) },
  { modelo: "Handoff", acao: "apagar", executar: (tx, a) => n(tx.handoff.deleteMany({ where: daEntidade(a) })) },
  { modelo: "Notification", acao: "apagar", executar: (tx, a) => n(tx.notification.deleteMany({ where: daEntidade(a) })) },
  {
    modelo: "CustomValue",
    acao: "apagar",
    executar: (tx, a) => n(tx.customValue.deleteMany({ where: { tenantId: a.tenantId, entityId: a.id } })),
  },
  // "Última empresa aberta" de quem abriu esta empresa: a preferência some com ela.
  {
    modelo: "UserLastCompany",
    acao: "apagar",
    executar: (tx, a) => n(tx.userLastCompany.deleteMany({ where: { tenantId: a.tenantId, companyId: a.id } })),
  },
  {
    modelo: "PipelineItem",
    acao: "anular",
    coluna: "entityId",
    executar: (tx, a) =>
      n(tx.pipelineItem.updateMany({ where: daEntidade(a), data: { entityType: null, entityId: null } })),
  },
  {
    modelo: "ValoraProposta",
    acao: "anular",
    coluna: "companyId",
    executar: (tx, a) => n(tx.valoraProposta.updateMany({ where: daEmpresa(a), data: { companyId: null } })),
  },
  // O pedido de situação fiscal da ficha (Serpro, 20/10/2026). O PDF mora nos
  // Arquivos da empresa, que vão junto; o custo fica em `serpro_calls`.
  { modelo: "SerproPedido", acao: "apagar", executar: (tx, a) => n(tx.serproPedido.deleteMany({ where: daEmpresa(a) })) },
  // A fila do robô do Societário (30/10/2026); o PDF guardado vai com os Arquivos.
  { modelo: "RobotTask", acao: "apagar", coluna: "companyId", executar: (tx, a) => n(tx.robotTask.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "Dp2BuscaEsocial", acao: "apagar", coluna: "companyId", executar: (tx, a) => n(tx.dp2BuscaEsocial.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "Dp2TotalizadorEsocial", acao: "apagar", coluna: "companyId", executar: (tx, a) => n(tx.dp2TotalizadorEsocial.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "Dp2Rescisao", acao: "apagar", coluna: "companyId", executar: (tx, a) => n(tx.dp2Rescisao.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "Dp2PlanoDeFerias", acao: "apagar", coluna: "companyId", executar: (tx, a) => n(tx.dp2PlanoDeFerias.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "Dp2Ferias", acao: "apagar", coluna: "companyId", executar: (tx, a) => n(tx.dp2Ferias.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "Dp2EntregaDeEpi", acao: "apagar", coluna: "companyId", executar: (tx, a) => n(tx.dp2EntregaDeEpi.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "Dp2Epi", acao: "apagar", coluna: "companyId", executar: (tx, a) => n(tx.dp2Epi.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "Dp2DiferencaRetroativa", acao: "apagar", coluna: "companyId", executar: (tx, a) => n(tx.dp2DiferencaRetroativa.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "Dp2NivelSalarial", acao: "apagar", coluna: "companyId", executar: (tx, a) => n(tx.dp2NivelSalarial.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "Dp2Parcelamento", acao: "apagar", coluna: "companyId", executar: (tx, a) => n(tx.dp2Parcelamento.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "Dp2Medico", acao: "apagar", coluna: "companyId", executar: (tx, a) => n(tx.dp2Medico.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "Dp2Ambiente", acao: "apagar", coluna: "companyId", executar: (tx, a) => n(tx.dp2Ambiente.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "Dp2Alocacao", acao: "apagar", coluna: "companyId", executar: (tx, a) => n(tx.dp2Alocacao.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "Dp2Transferencia", acao: "apagar", coluna: "companyId", executar: (tx, a) => n(tx.dp2Transferencia.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "Dp2HistoricoSalarial", acao: "apagar", coluna: "companyId", executar: (tx, a) => n(tx.dp2HistoricoSalarial.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "Dp2Consignado", acao: "apagar", coluna: "companyId", executar: (tx, a) => n(tx.dp2Consignado.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "Dp2Convocacao", acao: "apagar", coluna: "companyId", executar: (tx, a) => n(tx.dp2Convocacao.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "Dp2ResilicaoProfessor", acao: "apagar", coluna: "companyId", executar: (tx, a) => n(tx.dp2ResilicaoProfessor.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "Dp2AdesaoAoPlano", acao: "apagar", coluna: "companyId", executar: (tx, a) => n(tx.dp2AdesaoAoPlano.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "Dp2PlanoDeSaude", acao: "apagar", coluna: "companyId", executar: (tx, a) => n(tx.dp2PlanoDeSaude.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "Dp2Funcao", acao: "apagar", coluna: "companyId", executar: (tx, a) => n(tx.dp2Funcao.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "Dp2Ocorrencia", acao: "apagar", coluna: "companyId", executar: (tx, a) => n(tx.dp2Ocorrencia.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "Dp2Ausencia", acao: "apagar", coluna: "companyId", executar: (tx, a) => n(tx.dp2Ausencia.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "Dp2Horario", acao: "apagar", coluna: "companyId", executar: (tx, a) => n(tx.dp2Horario.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "Dp2SaldoInicialMedia", acao: "apagar", coluna: "companyId", executar: (tx, a) => n(tx.dp2SaldoInicialMedia.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "Dp2SaldoInicialPessoa", acao: "apagar", coluna: "companyId", executar: (tx, a) => n(tx.dp2SaldoInicialPessoa.deleteMany({ where: daEmpresa(a) })) },
  { modelo: "Dp2SaldoInicialFerias", acao: "apagar", coluna: "companyId", executar: (tx, a) => n(tx.dp2SaldoInicialFerias.deleteMany({ where: daEmpresa(a) })) },
  // XML recusado pelo leitor (06/11/2026): o arquivo guarda os dados da empresa e sai com ela.
  { modelo: "FiscalXmlRefusal", acao: "apagar", coluna: "companyId", executar: (tx, a) => n(tx.fiscalXmlRefusal.deleteMany({ where: daEmpresa(a) })) },

  // Setores contratados, departamentos, cargos, turnos, catálogo de benefícios,
  // sócios, configuração de rescisão e pastas de Arquivos vão em cascata;
  // filiais, funcionários, reuniões e certificados ficam, sem a empresa.
  { modelo: "Company", acao: "apagar", executar: (tx, a) => n(tx.company.deleteMany({ where: { tenantId: a.tenantId, id: a.id } })) },
];

/** Os arquivos em disco da empresa. Rodar dentro da transação, antes de apagar. */
export async function arquivosDaEmpresa(tx: Tx, a: AlvoEmpresa, logoUrl: string | null): Promise<ArquivosDoCadastro> {
  const arquivos = semArquivos();
  const vagas = await vagasDaEmpresa(tx, a);
  const [documentos, enviados, pendencias, mensagens, solicitacoes, processos, guias, drive, candidaturas, anexosDasContas, revisao, financeiroCore, comprovantesCore, faturasCore, concilproCore, transferencias] = await juntos(tx, [
    () => tx.document.findMany({ where: documentosDaEmpresa(a, vagas), select: { fileUrl: true } }),
    () => tx.clientDocument.findMany({ where: daEmpresa(a), select: { fileUrl: true } }),
    () => tx.clientRequestAttachment.findMany({ where: { request: daEmpresa(a) }, select: { fileUrl: true } }),
    () => tx.companyMessageAttachment.findMany({ where: { tenantId: a.tenantId, message: { companyId: a.id } }, select: { fileUrl: true } }),
    () => tx.serviceRequestAttachment.findMany({ where: { request: daEmpresa(a) }, select: { fileUrl: true } }),
    () => tx.processDocument.findMany({ where: { tenantId: a.tenantId, process: { companyId: a.id } }, select: { fileUrl: true } }),
    () => tx.processFee.findMany({
      where: { tenantId: a.tenantId, documentUrl: { not: null }, OR: [{ companyId: a.id }, { process: { companyId: a.id } }] },
      select: { documentUrl: true },
    }),
    () => tx.driveFile.findMany({ where: { tenantId: a.tenantId, folder: { companyId: a.id } }, select: { storageKey: true, thumbnailKey: true } }),
    () => tx.candidatura.findMany({ where: { tenantId: a.tenantId, vaga: { companyId: a.id }, resumeUrl: { not: null } }, select: { resumeUrl: true } }),
    // Os anexos das contas (lote H2): a linha sai em cascata com o lançamento; o arquivo, por aqui.
    () => tx.financeEntryAttachment.findMany({ where: { tenantId: a.tenantId, entry: { companyId: a.id } }, select: { fileUrl: true } }),
    // Os originais da Revisão do fechamento: a linha sai em cascata com o fechamento; o arquivo, por aqui.
    () => tx.revisaoDocumento.findMany({ where: { tenantId: a.tenantId, fechamento: { companyId: a.id } }, select: { arquivo: true } }),
    // Os originais da conferência do financeiro do Contábil Core (B4): a linha sai pelos passos do Core; o arquivo, por aqui.
    () => tx.coreFinanceiroDocumento.findMany({ where: { tenantId: a.tenantId, empresa: { companyId: a.id } }, select: { storageKey: true } }),
    // Os arquivos dos comprovantes de pagamento do Contábil Core (C2): a linha sai pelos passos do Core; o arquivo, por aqui.
    () => tx.coreComprovante.findMany({ where: { tenantId: a.tenantId, empresa: { companyId: a.id }, storageKey: { not: null } }, select: { storageKey: true } }),
    // Os PDFs das faturas de cartão do Contábil Core (C3): a linha sai pelos passos do Core; o arquivo, por aqui.
    () => tx.coreFaturaDocumento.findMany({ where: { tenantId: a.tenantId, empresa: { companyId: a.id }, storageKey: { not: null } }, select: { storageKey: true } }),
    // Os Razões de fornecedores do ConcilPro (D3b): a linha sai pelos passos do Core; o arquivo, por aqui.
    () => tx.coreConcilproArquivo.findMany({ where: { tenantId: a.tenantId, empresa: { companyId: a.id }, storageKey: { not: null } }, select: { storageKey: true } }),
    // Os documentos das transferências (FUN-1421): a linha sai em cascata com a transferência; o arquivo, por aqui.
    () => tx.handoffAttachment.findMany({ where: { tenantId: a.tenantId, handoff: daEntidade(a) }, select: { fileUrl: true } }),
  ]);
  anotar(arquivos, "documents", documentos.map((d) => d.fileUrl));
  anotar(arquivos, "client-documents", enviados.map((d) => d.fileUrl));
  anotar(arquivos, "client-requests", pendencias.map((d) => d.fileUrl));
  anotar(arquivos, "company-messages", mensagens.map((d) => d.fileUrl));
  anotar(arquivos, "service-requests", solicitacoes.map((d) => d.fileUrl));
  anotar(arquivos, "societario-processos", processos.map((d) => d.fileUrl));
  // A miniatura da grade (MEL-1478) mora na mesma pasta do arquivo e sai junto.
  anotar(arquivos, "drive", [...drive.flatMap((d) => (d.thumbnailKey ? [d.storageKey, d.thumbnailKey] : [d.storageKey])), ...transferencias.map((d) => d.fileUrl)]);
  anotar(arquivos, "finance-entries", anexosDasContas.map((d) => d.fileUrl));
  anotar(arquivos, "revisao-contabil", revisao.map((d) => d.arquivo));
  anotar(arquivos, "contabil-core/financeiro", financeiroCore.map((d) => d.storageKey));
  anotar(arquivos, "contabil-core/comprovantes", comprovantesCore.map((d) => d.storageKey));
  anotar(arquivos, "contabil-core/faturas", faturasCore.map((d) => d.storageKey));
  anotar(arquivos, "contabil-core/concilpro", concilproCore.map((d) => d.storageKey));
  for (const g of guias) if (g.documentUrl) arquivos.guias.push({ tenantId: a.tenantId, documentUrl: g.documentUrl });
  arquivos.curriculos.push(...candidaturas.map((c) => c.resumeUrl).filter((u): u is string => !!u));
  if (logoUrl) arquivos.publicos.push({ pasta: "companies", url: logoUrl });
  return arquivos;
}

type EmpresaDaPrevia = {
  id: string;
  name: string;
  displayName: string | null;
  kind: "PESSOA_JURIDICA" | "PESSOA_FISICA";
  cnpj: string | null;
  cpf: string | null;
  logoUrl: string | null;
};

const SELECAO = { id: true, name: true, displayName: true, kind: true, cnpj: true, cpf: true, logoUrl: true } as const;

/** Funcionários de empresa cliente desta empresa — a equipe do escritório nunca entra. */
async function funcionariosDaEmpresa(db: Tx, tenantId: string, id: string) {
  return db.person.findMany({
    where: { tenantId, currentCompanyId: id, type: "COLABORADOR", isInternal: false },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });
}

async function previaDe(db: Tx, tenantId: string, e: EmpresaDaPrevia): Promise<Previa> {
  const a = { tenantId, id: e.id };
  const vagas = await vagasDaEmpresa(db, a);
  const [contagens, candidaturas, transacoes, documentos, arquivos, transferencias, tarefas, propostas, funcionarios] =
    await juntos(db, [
      () => contarLigacoes(db, LIGACOES.Company, e.id),
      () => db.candidatura.count({ where: { tenantId, vaga: { companyId: e.id } } }),
      () => db.bankTransaction.count({ where: { tenantId, bankAccount: { companyId: e.id } } }),
      () => db.document.count({ where: documentosDaEmpresa(a, vagas) }),
      () => db.driveFile.count({ where: { tenantId, folder: { companyId: e.id } } }),
      () => db.handoff.count({ where: daEntidade(a) }),
      () => db.pipelineItem.count({ where: daEntidade(a) }),
      () => db.valoraProposta.count({ where: daEmpresa(a) }),
      () => funcionariosDaEmpresa(db, tenantId, e.id),
  ]);

  const itens = [
    ...itensDasContagens(contagens),
    ...compactar([
      item("Candidatura.vaga", candidaturas, ["candidatura nas vagas", "candidaturas nas vagas"], "apagar", true),
      item("BankTransaction.bankAccount", transacoes, ["transação de extrato bancário", "transações de extrato bancário"], "apagar", true),
      item("Document.entityId", documentos, ["documento da ficha ou das vagas", "documentos da ficha e das vagas"], "apagar", true),
      item("DriveFile.folder", arquivos, ["arquivo em Arquivos", "arquivos em Arquivos"], "apagar", true),
      item("Handoff.entityId", transferencias, ["transferência entre setores", "transferências entre setores"], "apagar", true),
      item("PipelineItem.entityId", tarefas, ["atividade do Quadro de tarefas (fica, sem a empresa)", "atividades do Quadro de tarefas (ficam, sem a empresa)"], "desligar"),
      item("ValoraProposta.companyId", propostas, ["proposta do Valora (fica, sem a empresa)", "propostas do Valora (ficam, sem a empresa)"], "desligar"),
    ]),
  ];

  const notas = contagens.find((c) => c.ligacao.modelo === "FiscalDocument")?.quantidade ?? 0;
  const bloqueio =
    notas > LIMITE_DE_NOTAS
      ? `Esta empresa tem ${contagem(notas, ["nota fiscal", "notas fiscais"])}. É histórico demais para apagar por aqui (o limite é ${formatarNumero(LIMITE_DE_NOTAS, 0)} notas) — para tirá-la das listas, inative o cadastro.`
      : null;

  let opcao: Previa["opcao"] = null;
  if (funcionarios.length > 0) {
    const itensDosFuncionarios = await itensDasPessoas(db, tenantId, funcionarios.map((f) => f.id));
    opcao = {
      rotulo:
        funcionarios.length === 1
          ? `Excluir também ${funcionarios[0].name}, funcionário desta empresa`
          : `Excluir também os ${formatarNumero(funcionarios.length, 0)} funcionários desta empresa`,
      ajuda: "Sem marcar, eles continuam nos Colaboradores do DP, sem empresa.",
      trazHistorico: itensDosFuncionarios.some((i) => i.historico),
      itens: itensDosFuncionarios,
    };
  }

  const documento = e.cnpj || e.cpf ? formatDocumento(e.kind, e.cnpj, e.cpf) : null;
  return {
    tipo: "empresa",
    id: e.id,
    nome: nomeExibicao(e),
    detalhe: documento ? `${e.kind === "PESSOA_FISICA" ? "CPF" : "CNPJ"} ${documento}` : null,
    itens,
    temHistorico: itens.some((i) => i.historico),
    bloqueio,
    avisos: [],
    opcao,
    rotuloDoModoCompleto: "Excluir com tudo o que está ligado",
  };
}

export async function previaDaEmpresa(db: Tx, tenantId: string, id: string): Promise<Previa | null> {
  const e = await db.company.findFirst({ where: { id, tenantId }, select: SELECAO });
  return e ? previaDe(db, tenantId, e) : null;
}

export type PedidoDaEmpresa = {
  tenantId: string;
  ator: { id: string; role: string };
  id: string;
  modo: ModoDaExclusao;
  confirmacao?: string;
  incluirFuncionarios?: boolean;
};

/**
 * Exclui a empresa. Confere tudo de novo dentro da transação — papel, tenant,
 * teto de notas, histórico e o nome digitado —, apaga na ordem do plano (os
 * funcionários antes, se pedido), grava o registro e, depois do commit, tira
 * os arquivos do disco.
 */
export async function excluirEmpresaDeVez(prisma: PrismaClient, pedido: PedidoDaEmpresa): Promise<ResultadoDaExclusao> {
  if (!pedido.tenantId || !papelExclui(pedido.ator.role)) return { ok: false, erro: SO_ADMIN_EXCLUI };

  let arquivos: ArquivosDoCadastro = semArquivos();
  let saida: { nome: string; resumo: string[] };
  try {
    saida = await prisma.$transaction(async (tx) => {
      const e = await tx.company.findFirst({ where: { id: pedido.id, tenantId: pedido.tenantId }, select: SELECAO });
      if (!e) throw new Recusa("Empresa não encontrada.");
      const previa = await previaDe(tx, pedido.tenantId, e);
      const comFuncionarios = !!pedido.incluirFuncionarios && !!previa.opcao;
      validarModo(previa, pedido.modo, pedido.confirmacao, comFuncionarios && !!previa.opcao?.trazHistorico);

      const alvo = { tenantId: pedido.tenantId, id: e.id };
      arquivos = await arquivosDaEmpresa(tx, alvo, e.logoUrl);
      let mexidoNosFuncionarios: Record<string, number> = {};
      let funcionarios: { id: string; name: string }[] = [];
      if (comFuncionarios) {
        funcionarios = await funcionariosDaEmpresa(tx, pedido.tenantId, e.id);
        const daLista = { tenantId: pedido.tenantId, ids: funcionarios.map((f) => f.id) };
        arquivos = juntarArquivos(arquivos, await arquivosDasPessoas(tx, daLista));
        mexidoNosFuncionarios = await executarPlano(tx, PLANO_DA_PESSOA, daLista);
      }
      const mexido = await executarPlano(tx, PLANO_DA_EMPRESA, alvo);

      const resumo = [
        ...previa.itens.filter((i) => i.efeito !== "desligar").map((i) => i.texto),
        ...(comFuncionarios ? [contagem(funcionarios.length, ["funcionário", "funcionários"])] : []),
      ];
      await registrarExclusao(tx, {
        tenantId: pedido.tenantId,
        ator: { id: pedido.ator.id, nome: await nomeDoAtor(tx, pedido.ator.id) },
        acao: "company.delete",
        entityType: "Company",
        entityId: e.id,
        metadata: {
          nome: e.name,
          ...(e.displayName ? { nomeDeExibicao: e.displayName } : {}),
          documento: e.cnpj ?? e.cpf,
          modo: pedido.modo,
          removido: resumo.join(" · ") || "nada ligado",
          arquivos: totalDeArquivos(arquivos),
          contagens: mexido,
          ...(comFuncionarios
            ? { funcionarios: funcionarios.map((f) => ({ id: f.id, nome: f.name })), contagensDosFuncionarios: mexidoNosFuncionarios }
            : {}),
        },
      });
      return { nome: previa.nome, resumo };
    }, OPCOES_DA_TRANSACAO);
  } catch (err) {
    return { ok: false, erro: mensagemDeErro(err, "empresa") };
  }

  arquivos.curriculos = await curriculosSemUso(prisma, arquivos.curriculos);
  const arquivosNaoApagados = await apagarArquivos(arquivos);
  return { ok: true, ...saida, arquivosNaoApagados, destino: "/empresas" };
}

/** "312 notas fiscais, 4 vagas e mais 3 tipos de registro". */
function resumoDoHistorico(previa: Previa): string {
  const historico = previa.itens.filter((i) => i.historico);
  const primeiros = historico.slice(0, 2).map((i) => i.texto);
  const resto = historico.length - primeiros.length;
  return resto > 0 ? `${primeiros.join(", ")} e mais ${contagem(resto, ["tipo de registro", "tipos de registro"])}` : primeiros.join(" e ");
}

/**
 * Exclusão em massa: só o modo simples. Empresa sem histórico sai; empresa com
 * histórico fica, e a tela diz por quê — digitar o nome de dezenas de empresas
 * de uma vez não confirmaria nada, então o modo com tudo é só pela ficha.
 * Uma por uma, cada qual na sua transação: uma recusa não segura as outras.
 */
export async function excluirEmpresasEmMassa(
  prisma: PrismaClient,
  pedido: { tenantId: string; ator: { id: string; role: string }; ids: string[] }
): Promise<ResultadoEmMassa | { erro: string }> {
  if (!pedido.tenantId || !papelExclui(pedido.ator.role)) return { erro: SO_ADMIN_EXCLUI };
  const ids = [...new Set(pedido.ids.filter((id) => typeof id === "string" && id))];
  if (ids.length === 0) return { excluidas: [], recusadas: [] };
  if (ids.length > LIMITE_EM_MASSA) return { erro: `Selecione no máximo ${LIMITE_EM_MASSA} empresas por vez.` };

  const resultado: ResultadoEmMassa = { excluidas: [], recusadas: [] };
  for (const id of ids) {
    const previa = await previaDaEmpresa(prisma, pedido.tenantId, id);
    if (!previa) {
      resultado.recusadas.push({ id, nome: "Empresa", motivo: "não encontrada neste escritório" });
      continue;
    }
    if (previa.bloqueio || previa.temHistorico) {
      resultado.recusadas.push({
        id,
        nome: previa.nome,
        motivo: `tem histórico (${resumoDoHistorico(previa)}) — para excluir com tudo, abra a ficha da empresa`,
      });
      continue;
    }
    const r = await excluirEmpresaDeVez(prisma, { tenantId: pedido.tenantId, ator: pedido.ator, id, modo: "simples" });
    if (r.ok) resultado.excluidas.push({ id, nome: r.nome });
    else resultado.recusadas.push({ id, nome: previa.nome, motivo: r.erro });
  }
  return resultado;
}
