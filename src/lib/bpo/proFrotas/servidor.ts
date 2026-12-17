// A validação da Pro Frotas no banco (17/12/2026, FUN-1437): as NF-e dos postos
// no acervo, as chaves já cobradas e as validações salvas.

import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { saoPauloParts } from "@/lib/agenda";
import { nomeExibicao } from "@/lib/companyName";
import { somarDias } from "@/lib/controladoria/datas";
import { chavesCobradas, resultadoSchema, type JaCobradas, type ResultadoNoConnect } from "./conectado";
import { separarPendentes, somar } from "./tela";
import { CATEGORIES, type Category, type XmlNote } from "./tipos";

const instante = (dia: string) => new Date(`${dia}T00:00:00Z`);
const doBanco = (d: Date) => d.toISOString().slice(0, 10);
const digitos = (t: string | null) => (t ?? "").replace(/[^0-9A-Za-z]/g, "").toUpperCase();

/** Uma quinzena de uma transportadora grande tem umas 5 mil notas; a janela pega uns quatro meses. */
const TETO = 60_000;

export type NotasDoAcervo = {
  notas: XmlNote[];
  /** Notas que o Connect conhece sem o valor (só o índice): não dá para conferir. */
  semValor: number;
  jaCobradas: JaCobradas;
  cortado: boolean;
};

/**
 * As NF-e recebidas pelas empresas na janela, no formato do motor. A nota que a
 * própria empresa emitiu fica de fora. O acervo não guarda os itens: a tela
 * mostra a nota sem eles.
 */
export async function notasDoAcervo(tenantId: string, empresaId: string, outras: readonly string[], janela: { de: string; ate: string }, periodEnd: string): Promise<NotasDoAcervo> {
  const prisma = getPrisma();
  const empresas = await prisma.company.findMany({ where: { tenantId, id: { in: [empresaId, ...outras] } }, select: { id: true, name: true, displayName: true, cnpj: true } });
  const porId = new Map(empresas.map((e) => [e.id, e]));
  const [docs, validacoes] = await Promise.all([
    prisma.fiscalDocument.findMany({
      where: { tenantId, companyId: { in: [...porId.keys()] }, type: "NFE", removedAtOrigin: false, issuedAt: { gte: instante(janela.de), lt: instante(somarDias(janela.ate, 2)) } },
      select: { companyId: true, accessKey: true, number: true, series: true, issuerName: true, issuerDocument: true, recipientName: true, recipientDocument: true, amount: true, issuedAt: true, situation: true },
      orderBy: { issuedAt: "asc" },
      take: TETO + 1,
    }),
    prisma.proFrotasValidacao.findMany({ where: { tenantId, companyId: empresaId, periodEnd: { gte: instante(janela.de), not: instante(periodEnd) } }, select: { periodEnd: true, chaves: true } }),
  ]);

  let semValor = 0;
  const notas: XmlNote[] = [];
  for (const d of docs.slice(0, TETO)) {
    const empresa = porId.get(d.companyId)!;
    const cnpj = digitos(empresa.cnpj);
    const emitente = digitos(d.issuerDocument);
    if (emitente === cnpj) continue;
    if (d.amount === null) {
      semValor++;
      continue;
    }
    const emissao = saoPauloParts(d.issuedAt).dateKey;
    if (emissao < janela.de || emissao > janela.ate) continue;
    const cancelada = d.situation === "CANCELADA";
    notas.push({
      key: d.accessKey ?? "",
      number: d.number.replace(/\D/g, "").replace(/^0+/, ""),
      series: d.series ?? "",
      type: 1,
      issueDate: emissao,
      issuerCnpj: emitente,
      issuerName: d.issuerName,
      recipientCnpj: digitos(d.recipientDocument) || cnpj,
      recipientName: d.recipientName ?? nomeExibicao(empresa),
      amount: Number(d.amount),
      fileName: "",
      items: [],
      cancelled: cancelada,
      cancelledAt: null,
    });
  }

  const jaCobradas: Record<string, string> = {};
  for (const v of validacoes) {
    if (!Array.isArray(v.chaves)) continue;
    const ate = doBanco(v.periodEnd);
    for (const k of v.chaves) if (typeof k === "string" && !(jaCobradas[k] > ate)) jaCobradas[k] = ate;
  }
  return { notas, semValor, jaCobradas, cortado: docs.length > TETO };
}

export type ResumoDaValidacao = Record<Category, { notas: number; valor: number }> & { total: number; pendentes: number };

export function resumirValidacao(r: ResultadoNoConnect): ResumoDaValidacao {
  const resumo = Object.fromEntries(CATEGORIES.map((c) => [c, { notas: 0, valor: 0 }])) as Record<Category, { notas: number; valor: number }>;
  for (const n of r.notes) {
    resumo[n.category].notas++;
    resumo[n.category].valor += n.sheetAmount;
  }
  for (const c of CATEGORIES) resumo[c].valor = Math.round(resumo[c].valor * 100) / 100;
  // O total é a soma das notas, e não a das situações já arredondadas: a planilha traz valor com 3 casas.
  return { ...resumo, total: somar(r.notes.map((n) => n.sheetAmount)), pendentes: separarPendentes(r.pending, r.notes).dosPostos.length };
}

export type ValidacaoNaLista = { id: string; periodEnd: string; planilhas: string; resumo: ResumoDaValidacao; salvaEm: Date; por: string | null };

export async function listarValidacoes(tenantId: string, companyId: string): Promise<ValidacaoNaLista[]> {
  const prisma = getPrisma();
  const lista = await prisma.proFrotasValidacao.findMany({
    where: { tenantId, companyId },
    orderBy: { periodEnd: "desc" },
    take: 100,
    select: { id: true, periodEnd: true, planilhas: true, resumo: true, updatedAt: true, criadoPorId: true },
  });
  const ids = [...new Set(lista.map((v) => v.criadoPorId).filter((x): x is string => x !== null))];
  const nomes = new Map((ids.length > 0 ? await prisma.user.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, name: true } }) : []).map((u) => [u.id, u.name]));
  return lista.map((v) => ({
    id: v.id,
    periodEnd: doBanco(v.periodEnd),
    planilhas: v.planilhas,
    resumo: v.resumo as unknown as ResumoDaValidacao,
    salvaEm: v.updatedAt,
    por: v.criadoPorId ? nomes.get(v.criadoPorId) ?? null : null,
  }));
}

/** O resultado salvo, ou nulo se não é deste escritório (ou foi gravado num formato que esta versão não lê). */
export async function abrirValidacao(tenantId: string, id: string): Promise<{ companyId: string; resultado: ResultadoNoConnect } | null> {
  const v = await getPrisma().proFrotasValidacao.findFirst({ where: { id, tenantId }, select: { companyId: true, resultado: true } });
  const lido = resultadoSchema.safeParse(v?.resultado);
  return v && lido.success ? { companyId: v.companyId, resultado: lido.data } : null;
}

/** Salva (ou substitui) a validação do período. */
export async function gravarValidacao(p: { tenantId: string; userId: string; companyId: string; planilhas: string; resultado: ResultadoNoConnect }): Promise<{ id: string; substituiu: boolean }> {
  const prisma = getPrisma();
  const periodEnd = instante(p.resultado.settings.periodEnd);
  const dados = {
    planilhas: p.planilhas.slice(0, 500),
    resumo: resumirValidacao(p.resultado) as unknown as Prisma.InputJsonValue,
    resultado: p.resultado as unknown as Prisma.InputJsonValue,
    chaves: chavesCobradas(p.resultado),
    criadoPorId: p.userId,
  };
  const antes = await prisma.proFrotasValidacao.findFirst({ where: { tenantId: p.tenantId, companyId: p.companyId, periodEnd }, select: { id: true } });
  if (antes) {
    await prisma.proFrotasValidacao.updateMany({ where: { id: antes.id, tenantId: p.tenantId }, data: dados });
    return { id: antes.id, substituiu: true };
  }
  const nova = await prisma.proFrotasValidacao.create({ data: { tenantId: p.tenantId, companyId: p.companyId, periodEnd, ...dados }, select: { id: true } });
  return { id: nova.id, substituiu: false };
}
