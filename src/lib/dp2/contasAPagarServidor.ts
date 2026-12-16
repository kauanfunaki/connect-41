// Lança as contas da folha no Contas a pagar da empresa (25/11/2026,
// funcionalidade-770). As regras moram em contasAPagarDaFolha.ts.

import { ehDomestico } from "./categorias";
import { daeDoDomestico } from "./domestico";
import { getPrisma } from "@/lib/prisma";
import { ondeDaEmpresa } from "@/lib/financeiro/planoDeContas";
import { apurarCompetencia } from "./apuracao";
import { regimeDaCategoria } from "./categorias";
import { categoriaDaConta, contasDaFolha, type TipoDaContaDaFolha } from "./contasAPagarDaFolha";
import { rescisoesNaApuracao } from "./rescisaoNaApuracaoServidor";
import { colaboradoresDaCompetencia, configDaEmpresa } from "./servidor";
import type { Encargos, ItemDoHolerite } from "./mensal";

export type ResultadoDasContas =
  | { ok: true; criadas: TipoDaContaDaFolha[]; atualizadas: TipoDaContaDaFolha[]; jaPagas: TipoDaContaDaFolha[]; semCategoria: TipoDaContaDaFolha[] }
  | { ok: false; erro: string };

const n = (v: unknown) => Number(v ?? 0);

export async function lancarContasDaFolha(tenantId: string, competenciaId: string, userId: string): Promise<ResultadoDasContas> {
  const prisma = getPrisma();
  const comp = await prisma.dp2Competencia.findFirst({ where: { id: competenciaId, tenantId } });
  if (!comp) return { ok: false, erro: "Competência não encontrada." };
  if (comp.tipo !== "MENSAL") return { ok: false, erro: "As contas a pagar saem da folha mensal." };
  if (comp.situacao !== "FECHADA") return { ok: false, erro: "Feche a competência antes de lançar as contas a pagar." };

  const [calculos, pessoas, informacoes, cfg, categorias] = await Promise.all([
    prisma.dp2Calculo.findMany({ where: { tenantId, competenciaId } }),
    colaboradoresDaCompetencia(tenantId, comp.companyId, comp.ano, comp.mes, comp.tipo),
    prisma.dp2InformacaoDaApuracao.findMany({ where: { tenantId, competenciaId } }),
    configDaEmpresa(tenantId, comp.companyId),
    prisma.financeCategory.findMany({ where: ondeDaEmpresa(tenantId, comp.companyId, { kind: "PAGAR" }), select: { id: true, name: true, companyId: true } }),
  ]);
  // As rescisões do mês: o INSS e o IRRF delas vão no DARF da competência (FUN-1277).
  const rescisoes = await rescisoesNaApuracao(tenantId, comp.companyId, comp.ano, comp.mes, cfg.empresa);
  if (calculos.length === 0 && rescisoes.calculos.length === 0) return { ok: false, erro: "A competência não tem cálculo." };
  // O doméstico recolhe tudo no DAE do Simples Doméstico, fora da DCTFWeb e da GFD (funcionalidade-777).
  const categoriaDe = (personId: string) => pessoas.find((p) => p.id === personId)?.dp2Vinculo?.categoria;
  const daFolha = calculos.filter((c) => !ehDomestico(categoriaDe(c.personId)));
  const dosDomesticos = calculos.filter((c) => ehDomestico(categoriaDe(c.personId)));
  const dae = daeDoDomestico(
    dosDomesticos.map((c) => ({ nome: "", inss: n(c.inss), irrf: n(c.irrf), fgts: n(c.fgts), encargos: c.encargos as unknown as { inssEmpresa: number; rat: number; indenizacaoCompensatoria?: number } }))
  ).total;
  const apuracao = apurarCompetencia({
    calculos: [...daFolha.map((c) => ({
      proventos: n(c.proventos),
      inss: n(c.inss),
      irrf: n(c.irrf),
      encargos: c.encargos as unknown as Encargos,
      itens: (c.itens as unknown as ItemDoHolerite[]) ?? [],
      empregado: regimeDaCategoria(pessoas.find((p) => p.id === c.personId)?.dp2Vinculo?.categoria) === "CLT",
    })), ...rescisoes.calculos],
    informacoes: informacoes.map((i) => ({ tipo: i.tipo, valor: n(i.valor) })),
    pisSobreFolha: cfg.pisSobreFolha,
    cprb: cfg.empresa.cprbAliquota ? { aliquota: cfg.empresa.cprbAliquota, ano: comp.ano } : null,
    concomitante: cfg.concomitante,
  });
  const contas = contasDaFolha({
    ano: comp.ano,
    mes: comp.mes,
    liquido: calculos.reduce((s, c) => s + n(c.liquido), 0),
    // A CPRB da desonerada vai no mesmo DARF da DCTFWeb (funcionalidade-758), como na conferência da competência.
    inssARecolher: apuracao.inssARecolher + apuracao.cprb,
    irrfARecolher: apuracao.irrfARecolher,
    pisARecolher: apuracao.pisARecolher,
    fgts: daFolha.reduce((s, c) => s + n(c.fgts), 0),
    dae,
  });
  const competence = `${comp.ano}-${String(comp.mes).padStart(2, "0")}`;
  const r = { criadas: [] as TipoDaContaDaFolha[], atualizadas: [] as TipoDaContaDaFolha[], jaPagas: [] as TipoDaContaDaFolha[], semCategoria: [] as TipoDaContaDaFolha[] };

  await prisma.$transaction(async (tx) => {
    for (const conta of contas) {
      const categoryId = categoriaDaConta(conta, categorias);
      if (!categoryId) r.semCategoria.push(conta.tipo);
      const existente = await tx.financeEntry.findFirst({
        where: { tenantId, companyId: comp.companyId, kind: "PAGAR", documentNumber: conta.chave, status: { not: "CANCELADO" } },
        select: { id: true, status: true, paidPrincipal: true, _count: { select: { payments: true } } },
      });
      const dueDate = new Date(`${conta.vencimento}T12:00:00.000Z`);
      if (existente) {
        if (existente.status === "PAGO" || n(existente.paidPrincipal) > 0 || existente._count.payments > 0) {
          r.jaPagas.push(conta.tipo);
          continue;
        }
        await tx.financeEntry.update({ where: { id: existente.id }, data: { amount: conta.valor.toFixed(2), dueDate, description: conta.descricao } });
        r.atualizadas.push(conta.tipo);
        continue;
      }
      const achado = await tx.financeCounterparty.findFirst({
        where: { tenantId, companyId: comp.companyId, ...(conta.credor.documento ? { document: conta.credor.documento } : { name: conta.credor.nome }) },
        select: { id: true },
      });
      const counterpartyId =
        achado?.id ?? (await tx.financeCounterparty.create({ data: { tenantId, companyId: comp.companyId, name: conta.credor.nome, document: conta.credor.documento }, select: { id: true } })).id;
      await tx.financeEntry.create({
        data: {
          tenantId,
          companyId: comp.companyId,
          kind: "PAGAR",
          // Sem categoria a conta fica provisória, para o BPO classificar antes de conferir.
          status: categoryId ? "CONFERIDO" : "PROVISORIO",
          approvalStatus: "NAO_REQUER",
          counterpartyId,
          categoryId,
          competence,
          dueDate,
          amount: conta.valor.toFixed(2),
          description: conta.descricao,
          documentNumber: conta.chave,
          createdById: userId,
          ...(categoryId ? { reviewedById: userId, reviewedAt: new Date() } : {}),
        },
      });
      r.criadas.push(conta.tipo);
    }
  });
  return { ok: true, ...r };
}
