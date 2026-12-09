// Contas a pagar e a receber gravando no Omie — o banco do Connect (08/12/2026,
// MEL-1150 fase 2, módulo 4). O fluxo de cada ação está em
// ./contasNoOmieFluxo.ts; aqui, a `DadosDasContasNoOmie` de verdade: ler o
// título e os cadastros (sempre com o escritório no `where`) e pôr no espelho
// o que o Omie respondeu, sem esperar a leitura de 6 em 6 horas.
//
// O espelho segue as regras da leitura (./sincronizacaoFinanceiro.ts): a
// categoria e o projeto pelo código do Omie, o departamento único no centro de
// mesmo código (e o código em `omieDepartmentId`, que trava o centro), vários
// departamentos no rateio; o que o Omie não diz fica como está. A baixa feita
// pelo Connect entra com a origem OMIE e o código da baixa de lá — a leitura
// seguinte a reconhece e não a duplica.

import { getPrisma } from "@/lib/prisma";
import { saoPauloParts } from "@/lib/agenda";
import { nomeExibicao } from "@/lib/companyName";
import { centavosDeDecimal } from "@/lib/financeiro/contas";
import { nomeDaContaBancaria } from "@/lib/financeiro/contaPrevista";
import { decimalDeCentavos } from "@/lib/financeiro/manual";
import { instanteDaData } from "@/lib/financeiro/periodo";
import { ondeDaEmpresa } from "@/lib/financeiro/planoDeContas";
import { repartir, resumoDoRateio, type LinhaDoRateio } from "@/lib/financeiro/rateio";
import { gravarRateio } from "@/lib/financeiro/rateioServidor";
import { recalcularConta, registrarBaixa } from "@/lib/financeiro/baixa/servidor";
import { sincronizarAcordos } from "@/lib/financeiro/cobranca/sincronizar";
import type { Prisma } from "@/generated/prisma/client";
import type { CadastroComOmie, DadosDasContasNoOmie, DependenciasDasContas, TituloNoConnect } from "./contasNoOmieFluxo";
import type { LadoDaConta } from "./contasNoOmie";
import { empresaLidaDoOmie } from "./viradaServidor";

const CADASTRO = { select: { id: true, name: true, omieCode: true } } as const;
const cadastro = (c: { id: string; name: string; omieCode: string | null } | null): CadastroComOmie | null => (c ? { id: c.id, nome: c.name, omieCode: c.omieCode } : null);
const dia = (d: Date) => saoPauloParts(d).dateKey;

async function titulo(tenantId: string, entryId: string): Promise<TituloNoConnect | null> {
  const e = await getPrisma().financeEntry.findFirst({
    where: { id: entryId, tenantId },
    select: {
      id: true,
      tenantId: true,
      companyId: true,
      kind: true,
      status: true,
      approvalStatus: true,
      amount: true,
      paidPrincipal: true,
      dueDate: true,
      omieTitleId: true,
      omieMovementId: true,
      company: { select: { name: true, displayName: true, omieCutoverAt: true } },
      counterparty: { select: { name: true } },
      category: CADASTRO,
      project: CADASTRO,
      costCenter: CADASTRO,
      allocations: { orderBy: { position: "asc" }, select: { amount: true, category: CADASTRO, costCenter: CADASTRO, project: CADASTRO } },
    },
  });
  if (!e) return null;
  return {
    id: e.id,
    tenantId: e.tenantId,
    companyId: e.companyId,
    empresaNome: nomeExibicao(e.company),
    kind: e.kind,
    omieTitleId: e.omieTitleId,
    omieMovementId: e.omieMovementId,
    viradaEm: e.company.omieCutoverAt,
    contraparte: e.counterparty.name,
    valorCentavos: centavosDeDecimal(e.amount),
    vencimentoKey: dia(e.dueDate),
    baixadoCentavos: centavosDeDecimal(e.paidPrincipal),
    status: e.status,
    aprovacao: e.approvalStatus,
    categoria: cadastro(e.category),
    projeto: cadastro(e.project),
    centro: cadastro(e.costCenter),
    rateio: e.allocations.map((l) => ({ categoria: cadastro(l.category), centro: cadastro(l.costCenter), projeto: cadastro(l.project), centavos: centavosDeDecimal(l.amount) })),
  };
}

/** A categoria do código do Omie no plano da empresa — a da empresa vence a do padrão. */
async function categoriaDoCodigo(tx: Prisma.TransactionClient, tenantId: string, companyId: string, kind: LadoDaConta, codigo: string | null): Promise<string | null> {
  if (!codigo) return null;
  const achadas = await tx.financeCategory.findMany({
    where: { ...ondeDaEmpresa(tenantId, companyId, { kind, apenasAtivas: false, incluirOcultas: true }), omieCode: codigo },
    select: { id: true, companyId: true },
  });
  return (achadas.find((c) => c.companyId !== null) ?? achadas[0])?.id ?? null;
}

/**
 * O título relido, no espelho. Atualiza a conta (ou cria a que acabou de
 * nascer no Omie, já com o código de lá); a situação sai das baixas
 * (`recalcularConta`), como em toda porta.
 */
async function espelharTitulo(p: Parameters<DadosDasContasNoOmie["espelharTitulo"]>[0]): Promise<{ entryId: string }> {
  const { tenantId, companyId, kind, consultado: c } = p;
  return getPrisma().$transaction(async (tx) => {
    const categoryId = await categoriaDoCodigo(tx, tenantId, companyId, kind, c.categoriaCodigo);
    const projeto = c.projetoCodigo ? await tx.financeProject.findFirst({ where: { tenantId, companyId, omieCode: c.projetoCodigo }, select: { id: true } }) : null;
    const centros = c.departamentos.length
      ? await tx.costCenter.findMany({ where: { tenantId, companyId, omieCode: { in: c.departamentos.map((d) => d.codigo) } }, select: { id: true, omieCode: true } })
      : [];
    const centroDo = new Map(centros.map((x) => [x.omieCode!, x.id]));
    const conta = c.contaCorrente ? await tx.bankAccount.findFirst({ where: { tenantId, companyId, omieAccountId: c.contaCorrente }, select: { id: true } }) : null;
    const vencimento = c.vencimentoKey ? instanteDaData(c.vencimentoKey) : null;

    // O rateio por departamento: vários viram as linhas (com a categoria e o
    // projeto do título); um só põe o centro na conta.
    const linhas: LinhaDoRateio[] =
      c.departamentos.length >= 2
        ? repartir(c.valorCentavos, c.departamentos.map((d) => Math.round(d.percentual * 100))).map((centavos, i) => ({
            categoriaId: categoryId,
            centroId: centroDo.get(c.departamentos[i]!.codigo) ?? null,
            projetoId: projeto?.id ?? null,
            centavos,
          }))
        : [];
    const resumo = linhas.length ? resumoDoRateio(linhas) : null;
    const unico = c.departamentos.length === 1 ? c.departamentos[0]!.codigo : null;

    const dados = {
      amount: decimalDeCentavos(c.valorCentavos),
      ...(vencimento ? { dueDate: vencimento } : {}),
      ...(categoryId ? { categoryId } : {}),
      ...(projeto ? { projectId: projeto.id } : {}),
      ...(unico ? { costCenterId: centroDo.get(unico) ?? null, omieDepartmentId: unico } : {}),
      ...(resumo ? { costCenterId: resumo.centroId, omieDepartmentId: null } : {}),
      forecastDate: c.previsaoKey && c.previsaoKey !== c.vencimentoKey ? instanteDaData(c.previsaoKey) : null,
      ...(c.emissaoKey ? { issueDate: instanteDaData(c.emissaoKey) } : {}),
      ...(c.numeroDocumento ? { documentNumber: c.numeroDocumento } : {}),
      ...(conta ? { bankAccountId: conta.id } : {}),
      ...(c.situacao === "CANCELADO" ? { status: "CANCELADO" as const } : {}),
    };

    let entryId = p.entryId;
    if (!entryId) {
      // A conta que nasceu no Omie: pelo código de lá, para repetir (o "já
      // existia") e a leitura das 6 horas não criarem outra.
      const ja = await tx.financeEntry.findFirst({ where: { tenantId, companyId, omieTitleId: c.codigoOmie }, select: { id: true } });
      if (ja) entryId = ja.id;
      else {
        if (!p.nova || !vencimento) throw new Error("O título relido veio sem vencimento.");
        const competenciaKey = c.emissaoKey ?? c.vencimentoKey!;
        const criada = await tx.financeEntry.create({
          data: {
            tenantId,
            companyId,
            kind,
            status: "CONFERIDO",
            counterpartyId: p.nova.counterpartyId,
            competence: competenciaKey.slice(0, 7),
            dueDate: vencimento,
            description: p.nova.observacao,
            documentNumber: p.nova.numeroDocumento,
            omieTitleId: c.codigoOmie,
            createdById: p.nova.userId,
            ...dados,
          },
          select: { id: true },
        });
        if (linhas.length) await gravarRateio(tx, { tenantId, entryId: criada.id, linhas });
        await recalcularConta(tx, criada.id);
        return { entryId: criada.id };
      }
    }
    const atualizada = await tx.financeEntry.updateMany({ where: { id: entryId, tenantId, companyId }, data: dados });
    if (atualizada.count !== 1) throw new Error("Lançamento não encontrado no espelho.");
    // Com departamento no Omie, o rateio daqui é o de lá (um só desfaz o rateio);
    // sem, fica como está, como na leitura.
    if (c.departamentos.length > 0) await gravarRateio(tx, { tenantId, entryId, linhas });
    await recalcularConta(tx, entryId);
    return { entryId };
  });
}

export const dadosDoBanco: DadosDasContasNoOmie = {
  titulo,

  async baixa(tenantId, paymentId) {
    const b = await getPrisma().financeEntryPayment.findFirst({
      where: { id: paymentId, tenantId },
      select: {
        id: true,
        entryId: true,
        origin: true,
        omieBaixaId: true,
        principal: true,
        cash: true,
        paidAt: true,
        bankAccount: { select: { nickname: true, accountNumber: true } },
        bankMatch: { select: { id: true } },
      },
    });
    if (!b) return null;
    return {
      id: b.id,
      entryId: b.entryId,
      origem: b.origin,
      omieBaixaId: b.omieBaixaId,
      principalCentavos: centavosDeDecimal(b.principal),
      caixaCentavos: centavosDeDecimal(b.cash),
      dataKey: dia(b.paidAt),
      conta: b.bankAccount ? nomeDaContaBancaria(b.bankAccount) : null,
      conciliada: b.bankMatch !== null,
    };
  },

  async guardarCodigoDaBaixa(tenantId, paymentId, codigo) {
    await getPrisma().financeEntryPayment.updateMany({ where: { id: paymentId, tenantId, omieBaixaId: null }, data: { omieBaixaId: codigo.slice(0, 20) } });
  },

  async contaCorrente(tenantId, companyId, bankAccountId) {
    const c = await getPrisma().bankAccount.findFirst({
      where: { id: bankAccountId, tenantId, companyId, active: true },
      select: { nickname: true, accountNumber: true, type: true, omieAccountId: true },
    });
    return c ? { nome: nomeDaContaBancaria(c), omieAccountId: c.omieAccountId } : null;
  },

  async cadastros(tenantId, companyId, q) {
    const prisma = getPrisma();
    const [categoria, projeto, centros] = await Promise.all([
      q.categoriaId
        ? prisma.financeCategory.findFirst({ where: { id: q.categoriaId, ...ondeDaEmpresa(tenantId, companyId, { apenasAtivas: false, incluirOcultas: true }) }, ...CADASTRO })
        : null,
      q.projetoId ? prisma.financeProject.findFirst({ where: { id: q.projetoId, tenantId, companyId }, ...CADASTRO }) : null,
      q.centroIds?.length ? prisma.costCenter.findMany({ where: { id: { in: q.centroIds }, tenantId, companyId }, ...CADASTRO }) : [],
    ]);
    return { categoria: cadastro(categoria), projeto: cadastro(projeto), centros: new Map(centros.map((c) => [c.id, cadastro(c)!])) };
  },

  async contraparte(tenantId, companyId, id) {
    const c = await getPrisma().financeCounterparty.findFirst({ where: { id, tenantId, companyId }, select: { name: true, document: true, omieCode: true } });
    return c ? { nome: c.name, documento: c.document, omieCode: c.omieCode } : null;
  },

  async empresa(tenantId, companyId) {
    const e = await getPrisma().company.findFirst({ where: { id: companyId, tenantId }, select: { name: true, displayName: true } });
    return e ? { nome: nomeExibicao(e), lidaDoOmie: await empresaLidaDoOmie(tenantId, companyId) } : null;
  },

  espelharTitulo,

  async espelharBaixa(p) {
    await getPrisma().$transaction(async (tx) => {
      const conta = await tx.financeEntry.findFirst({ where: { id: p.entryId, tenantId: p.tenantId }, select: { id: true } });
      if (!conta) throw new Error("Lançamento não encontrado no espelho.");
      // Repetir (a releitura e o "sem releitura" da mesma baixa) não duplica.
      if (p.codigoDaBaixa) {
        const ja = await tx.financeEntryPayment.findFirst({ where: { entryId: p.entryId, tenantId: p.tenantId, omieBaixaId: p.codigoDaBaixa }, select: { id: true } });
        if (ja) return;
      }
      const b = await registrarBaixa(tx, {
        tenantId: p.tenantId,
        entryId: p.entryId,
        paidAt: instanteDaData(p.dataKey),
        principalCentavos: p.principalCentavos,
        jurosCentavos: p.jurosCentavos,
        multaCentavos: p.multaCentavos,
        descontoCentavos: p.descontoCentavos,
        bankAccountId: p.bankAccountId,
        note: p.observacao,
        // A baixa está no Omie: a leitura a acompanha, como as que vieram de lá.
        origin: "OMIE",
        userId: p.userId,
      });
      if (p.codigoDaBaixa) await tx.financeEntryPayment.update({ where: { id: b.paymentId }, data: { omieBaixaId: p.codigoDaBaixa } });
      await sincronizarAcordos(tx, p.tenantId, [p.entryId]);
    });
  },

  async espelharDesfazer(p) {
    await getPrisma().$transaction(async (tx) => {
      const b = await tx.financeEntryPayment.findFirst({ where: { id: p.paymentId, tenantId: p.tenantId }, select: { entryId: true } });
      // Já saiu (a releitura e o "sem releitura" do mesmo cancelamento).
      if (!b) return;
      const apagada = await tx.financeEntryPayment.deleteMany({ where: { id: p.paymentId, tenantId: p.tenantId, bankMatch: { is: null } } });
      if (apagada.count !== 1) throw new Error("A baixa está conciliada no Connect — desfaça a conciliação.");
      await recalcularConta(tx, b.entryId);
      await sincronizarAcordos(tx, p.tenantId, [b.entryId]);
    });
  },
};

/** As dependências de verdade: o banco e o dia de hoje em São Paulo. */
export function dependenciasDasContas(): DependenciasDasContas {
  return { dados: dadosDoBanco, hojeKey: saoPauloParts(new Date()).dateKey };
}
