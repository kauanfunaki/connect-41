// O lado servidor do De-para e lançamentos (29/10/2026): lê as entradas do
// acervo, as regras, o plano e as contas-modelo da empresa base, e entrega à
// tela o relatório pronto. Tudo processado aqui, no Connect — o motor do SPED
// não participa desta parte.

import "server-only";
import { getPrisma } from "@/lib/prisma";
import { saoPauloParts } from "@/lib/agenda";
import { centavosDeDecimal } from "@/lib/financeiro/contas";
import type { LinhaDaDominio } from "@/lib/financeiro/dominio/planilha";
import {
  CTE, NFE, NFSE, MODELOS_VAZIOS, TIPOS_DA_ENTRADA, contaNoPlano, montarRelatorio,
  type ContaDoPlano, type Entrada, type Lancamento, type Modelos, type Pendencia, type Regra, type Relatorio, type TipoDaEntrada,
} from "./lancamentos";
import { criarSugestor, type Sugestao } from "./sugestao";
import { codigoDaFilial } from "./historicos";
export { codigoDaFilial };
import { compararComADominio, contaFecha, mesConferivel, numeroSemZeros, type ContaDoMes, type DocumentoDaDominio, type OrigemNaDominio } from "./dominio";
import { contasDaEmpresa, linhasDasSaidas, saidasPorDia, type ContasDasSaidas, type DiaDeSaidas, type TipoDeSaida } from "./saidas";
import type { AuthContext } from "@/lib/auth/context";
import { scopedCompanyWhere } from "@/lib/auth/scope";
import { SEM_AJUSTE_IBS_CBS } from "@/lib/fiscal/finalidade";

const TIPO_DO_ACERVO = { NFE, CTE, NFSE } as const;

/** A empresa da tela e a base dela (a matriz, ou ela mesma), onde moram regras, plano e modelos. */
export async function empresaDoContabil(tenantId: string, companyId: string) {
  const c = await getPrisma().company.findFirst({ where: { id: companyId, tenantId }, select: { id: true, cnpj: true, parentCompanyId: true } });
  if (!c) return null;
  if (c.parentCompanyId && !await getPrisma().company.findFirst({ where: { id: c.parentCompanyId, tenantId }, select: { id: true } })) return null;
  return { id: c.id, cnpj: (c.cnpj ?? "").replace(/\D/g, ""), baseId: c.parentCompanyId ?? c.id };
}
export type EmpresaDoContabil = NonNullable<Awaited<ReturnType<typeof empresaDoContabil>>>;

export async function empresaContabilVisivel(ctx: AuthContext, id: string) {
  const c = await getPrisma().company.findFirst({ where: { ...(await scopedCompanyWhere(ctx)), id }, select: { id: true } });
  return c ? empresaDoContabil(ctx.tenantId, c.id) : null;
}

/**
 * As entradas da empresa no mês: notas do acervo em que ela é a destinatária (a tomadora, no CT-e).
 * Sem as notas de crédito/débito da reforma (finNFe 5/6, 19/11/2026): ajustam só IBS/CBS e não são compra.
 */
export async function entradasDoMes(tenantId: string, empresa: EmpresaDoContabil, competencia: string, fornecedor?: string): Promise<Entrada[]> {
  if (!empresa.cnpj) return [];
  const docs = await getPrisma().fiscalDocument.findMany({
    where: { tenantId, companyId: empresa.id, competence: competencia, recipientDocument: empresa.cnpj, ...(fornecedor ? { issuerDocument: fornecedor } : {}), type: { in: ["NFE", "CTE", "NFSE"] }, removedAtOrigin: false, AND: [SEM_AJUSTE_IBS_CBS] },
    select: { id: true, type: true, accessKey: true, number: true, series: true, issuerName: true, issuerDocument: true, amount: true, issuedAt: true, situation: true, cfops: true },
  });
  return docs.map((d) => ({
    documentoId: d.id, chave: d.accessKey ?? d.id,
    tipo: TIPO_DO_ACERVO[d.type as keyof typeof TIPO_DO_ACERVO],
    cnpj: d.issuerDocument.replace(/\D/g, ""),
    nome: d.issuerName.trim() === "—" ? "" : d.issuerName.trim(),
    numero: d.number,
    serie: d.series ?? "",
    data: saoPauloParts(d.issuedAt).dateKey,
    centavos: d.amount === null ? 0 : centavosDeDecimal(d.amount),
    cfops: (d.cfops ?? "").split(",").filter(Boolean).sort(),
    cancelada: d.situation === "CANCELADA",
  }));
}

export type ConfiguracaoDoContabil = {
  /** `codigoFilial` é o da empresa (cadastro › SPED), um campo só desde 18/12/2026 (MIG-1085). */
  modelos: Modelos & { prefixoFornecedores: string; codigoFilial: string };
  planoCarregadoEm: Date | null;
  contasNoPlano: number;
  /** De onde veio o código da filial: o cadastro da empresa ou, enquanto ele não tem, o que o Contábil guardava antes. */
  origemDoCodigoFilial: "empresa" | "contabil" | null;
  historicosCarregadosEm: Date | null;
  incluirOQueADominioTem: boolean;
};

async function lerBase(tenantId: string, baseId: string) {
  const prisma = getPrisma();
  const [regras, contas, modelo, cfopContas, historicos] = await Promise.all([
    prisma.contabilRegra.findMany({ where: { tenantId, companyId: baseId }, orderBy: [{ nomeFornecedor: "asc" }, { cfop: "asc" }] }),
    prisma.contabilConta.findMany({ where: { tenantId, companyId: baseId }, select: { reduzido: true, classificacao: true, nome: true, analitica: true }, orderBy: { classificacao: "asc" } }),
    prisma.contabilModelo.findUnique({ where: { companyId: baseId } }),
    prisma.contabilCfopConta.findMany({ where: { tenantId, companyId: baseId }, orderBy: { cfop: "asc" } }),
    prisma.contabilHistorico.findMany({ where: { tenantId, companyId: baseId }, select: { codigo: true, descricao: true } }),
  ]);
  return { regras, contas, modelo, cfopContas, historicos: historicos.sort((a, b) => Number(a.codigo) - Number(b.codigo)) };
}

export type LancamentoNaTela = Lancamento & { debitoNome: string; creditoNome: string };
export type PendenciaNaTela = Pendencia & { sugestao: Sugestao | null };
export type RegraNaTela = Regra & { id: string; debitoNome: string; creditoNome: string; foraDoPlano: boolean; atualizadaEm: string; atualizadaPor: string };

/** Um arquivo da Domínio enviado pela tela, como a tela o mostra. */
export type ArquivoDaDominioNaTela = { id: string; nome: string; enviadoEm: string; documentos: number; de: string; ate: string };

/** O que a Domínio já tem no mês (passo 1, MIG-1085): a comparação e os arquivos que a sustentam. */
export type DominioDoMes = {
  incluirOQueADominioTem: boolean;
  origem: Record<string, OrigemNaDominio>;
  soDominio: DocumentoDaDominio[];
  sped: ArquivoDaDominioNaTela | null;
  relatorio: ArquivoDaDominioNaTela | null;
  conferivel: boolean;
};

const CAMPOS_DO_DOCUMENTO_DA_DOMINIO = { chave: true, numero: true, serie: true, valor: true, competencia: true, fornecedor: true, cfop: true, data: true } as const;
const documentoDaDominio = (d: { chave: string; numero: string; serie: string; valor: Parameters<typeof centavosDeDecimal>[0]; competencia: string; fornecedor: string; cfop: string; data: string }): DocumentoDaDominio => ({
  chave: d.chave, numero: d.numero, serie: d.serie, centavos: centavosDeDecimal(d.valor), competencia: d.competencia, fornecedor: d.fornecedor, cfop: d.cfop, data: d.data,
});

/**
 * O SPED da Domínio do mês e as linhas do relatório de entradas dela que podem
 * casar com as nossas (pelo número). Ficam no estabelecimento, não na matriz:
 * cada um tem o seu SPED e o seu relatório.
 */
export async function dominioDoMes(tenantId: string, empresa: EmpresaDoContabil, competencia: string, entradas: readonly Entrada[], incluirOQueADominioTem: boolean): Promise<DominioDoMes> {
  const prisma = getPrisma();
  const numeros = [...new Set(entradas.map((e) => numeroSemZeros(e.numero)))];
  const lotes: string[][] = [];
  for (let i = 0; i < numeros.length; i += 1000) lotes.push(numeros.slice(i, i + 1000));
  const arquivo = (tipo: "sped" | "entradas") => prisma.contabilDominioArquivo.findFirst({
    where: { tenantId, companyId: empresa.id, tipo, ...(tipo === "sped" ? { competencia } : {}) },
    orderBy: { createdAt: "desc" }, select: { id: true, nome: true, createdAt: true, documentos: true },
  });
  const [doSped, doRelatorio, sped, relatorio, faixa] = await Promise.all([
    prisma.contabilDominioDocumento.findMany({ where: { tenantId, companyId: empresa.id, tipo: "sped", competencia }, select: CAMPOS_DO_DOCUMENTO_DA_DOMINIO }),
    Promise.all(lotes.map((numero) => prisma.contabilDominioDocumento.findMany({ where: { tenantId, companyId: empresa.id, tipo: "entradas", numero: { in: numero } }, select: CAMPOS_DO_DOCUMENTO_DA_DOMINIO }))).then((l) => l.flat()),
    arquivo("sped"),
    arquivo("entradas"),
    prisma.contabilDominioDocumento.aggregate({ where: { tenantId, companyId: empresa.id, tipo: "entradas" }, _min: { competencia: true }, _max: { competencia: true }, _count: { _all: true } }),
  ]);
  const comparacao = compararComADominio(entradas, doSped.map(documentoDaDominio), doRelatorio.map(documentoDaDominio));
  const temRelatorio = faixa._count._all > 0;
  return {
    incluirOQueADominioTem,
    ...comparacao,
    sped: sped ? { id: sped.id, nome: sped.nome, enviadoEm: sped.createdAt.toISOString(), documentos: sped.documentos, de: competencia, ate: competencia } : null,
    relatorio: relatorio && temRelatorio ? { id: relatorio.id, nome: relatorio.nome, enviadoEm: relatorio.createdAt.toISOString(), documentos: faixa._count._all, de: faixa._min.competencia ?? "", ate: faixa._max.competencia ?? "" } : null,
    conferivel: mesConferivel({ incluirOQueADominioTem, temSpedDoMes: !!sped, temRelatorio }),
  };
}

export type PainelDoContabil = Omit<Relatorio, "lancamentos" | "pendencias"> & {
  entradas: Entrada[];
  contas: (ContaDoPlano & { analitica: boolean })[];
  cfopContas: { id: string; cfop: string; contaDebito: string; observacao: string }[];
  lancamentos: LancamentoNaTela[];
  pendencias: PendenciaNaTela[];
  regras: RegraNaTela[];
  configuracao: ConfiguracaoDoContabil;
  /** A relação de históricos da Domínio enviada (MIG-1085). */
  historicos: { codigo: string; descricao: string }[];
  /** A conta das notas, que fecha por construção: entradas = lançadas + pendentes + fora. */
  conferencia: { entradas: number; centavos: number; porTipo: Record<TipoDaEntrada, number>; lancadas: number; pendentes: number; fora: number; semCfop: number };
  /** O que a Domínio já tem (passo 1, MIG-1085). */
  dominio: DominioDoMes;
  /** A conta do passo 1, com o que a Domínio tem: entradas = já na Domínio + vão subir + não vão subir + fora. */
  conta: ContaDoMes & { fecha: boolean };
};

/** Tudo o que a tela do De-para e lançamentos mostra de uma empresa e um mês. */
export async function painelDoContabil(tenantId: string, empresa: EmpresaDoContabil, competencia: string, opcoes: { entradas?: boolean; sugestoes?: boolean } = {}): Promise<PainelDoContabil> {
  const [entradas, base, daEmpresa] = await Promise.all([
    opcoes.entradas === false ? Promise.resolve([] as Entrada[]) : entradasDoMes(tenantId, empresa, competencia),
    lerBase(tenantId, empresa.baseId),
    getPrisma().company.findFirst({ where: { id: empresa.id, tenantId }, select: { dominioBranchCode: true } }),
  ]);
  const filial = codigoDaFilial(daEmpresa?.dominioBranchCode, base.modelo?.codigoFilial);
  // Quem gravou cada regra é quem estava logado (não há "Informado por" digitado).
  const autores = [...new Set(base.regras.map((r) => r.updatedById).filter((id): id is string => !!id))];
  const nomesDosAutores = new Map((autores.length ? await getPrisma().user.findMany({ where: { id: { in: autores } }, select: { id: true, name: true } }) : []).map((u) => [u.id, u.name ?? ""]));
  // Sobe tudo por padrão, como no SPED Generator desde 02/10/2026: quem migra não
  // perde lançamento por não saber que precisava marcar. Desmarcado em Contra a
  // Domínio, o que ela já tem fica fora dos lançamentos, para não duplicar lá.
  const incluirOQueADominioTem = base.modelo?.incluirOQueADominioTem ?? true;
  const dominio = await dominioDoMes(tenantId, empresa, competencia, entradas, incluirOQueADominioTem);
  const paraLancar = incluirOQueADominioTem ? entradas : entradas.filter((e) => !dominio.origem[e.chave]);
  const regras = base.regras.map((r) => ({ ...r, valorCentavos: r.valor === null ? null : centavosDeDecimal(r.valor) }));
  const modelos = base.modelo ?? { ...MODELOS_VAZIOS, prefixoFornecedores: "", codigoFilial: "", planoCarregadoEm: null };
  const prefixo = modelos.prefixoFornecedores.trim();
  // As analíticas de fornecedor dão o crédito do CT-e e da NFS-e sem regra e a
  // sugestão das pendências. Sem o prefixo, nenhuma das duas: casar nome contra
  // o plano inteiro acharia conta de despesa com nome de gente.
  const fornecedores: ContaDoPlano[] = prefixo ? base.contas.filter((c) => c.analitica && c.classificacao.startsWith(prefixo)) : [];
  const montado = montarRelatorio(paraLancar, regras, modelos, fornecedores.length ? contaNoPlano(fornecedores) : undefined);
  const situacoes = { ...montado.situacoes };
  if (!incluirOQueADominioTem) for (const chave of Object.keys(dominio.origem)) situacoes[chave] = "dominio";
  const relatorio = { ...montado, situacoes };
  const nomes = new Map(base.contas.map((c) => [c.reduzido, `${c.classificacao} — ${c.nome}`]));
  const nomeDa = (conta: string) => nomes.get(conta) ?? "";
  const sugerir = opcoes.sugestoes === false ? () => null : criarSugestor(fornecedores);
  const comPlano = base.contas.length > 0;
  const porTipo = Object.fromEntries(TIPOS_DA_ENTRADA.map((t) => [t, entradas.filter((e) => e.tipo === t).length])) as Record<TipoDaEntrada, number>;
  const origens = Object.values(dominio.origem);
  const conta: ContaDoMes = {
    entradas: entradas.length,
    naDominioPeloSped: origens.filter((o) => o === "sped").length,
    naDominioPeloRelatorio: origens.filter((o) => o === "relatorio").length,
    vaoSubir: relatorio.lancamentos.length,
    naoVaoSubir: relatorio.pendencias.reduce((s, p) => s + p.qtd, 0),
    fornecedoresSemDePara: relatorio.pendencias.length,
    fora: relatorio.descartados.reduce((s, d) => s + d.qtd, 0),
    incluirOQueADominioTem,
  };
  return {
    ...relatorio,
    entradas, contas: base.contas, cfopContas: base.cfopContas.map(({ id, cfop, contaDebito, observacao }) => ({ id, cfop, contaDebito, observacao })),
    lancamentos: relatorio.lancamentos.map((l) => ({ ...l, debitoNome: nomeDa(l.debito), creditoNome: nomeDa(l.credito) })),
    pendencias: relatorio.pendencias.map((p) => ({ ...p, sugestao: sugerir(p.nomeFornecedor) })),
    regras: regras.map((r) => ({
      id: r.id, cnpjFornecedor: r.cnpjFornecedor, cfop: r.cfop, nomeFornecedor: r.nomeFornecedor, contaDebito: r.contaDebito, contaCredito: r.contaCredito,
      codigoHistorico: r.codigoHistorico, historico: r.historico, desconsiderar: r.desconsiderar, motivoDesconsiderar: r.motivoDesconsiderar,
      observacao: r.observacao, dataLancamento: r.dataLancamento, valorCentavos: r.valorCentavos,
      iniciaLote: r.iniciaLote, codigoFilial: r.codigoFilial, centroCustoDebito: r.centroCustoDebito, centroCustoCredito: r.centroCustoCredito,
      debitoNome: nomeDa(r.contaDebito), creditoNome: nomeDa(r.contaCredito),
      // A conta fora do plano vira marca na regra, não recusa no cadastro: some sozinha quando o plano é recarregado.
      foraDoPlano: comPlano && [r.contaDebito, r.contaCredito].some((c) => c && !nomes.has(c)),
      atualizadaEm: r.updatedAt.toISOString(),
      atualizadaPor: (r.updatedById && nomesDosAutores.get(r.updatedById)) || "",
    })),
    historicos: base.historicos,
    configuracao: {
      modelos: {
        debitoCte: modelos.debitoCte, debitoNfse: modelos.debitoNfse, contaImobilizado: modelos.contaImobilizado,
        historicoImobilizado: modelos.historicoImobilizado, prefixoFornecedores: modelos.prefixoFornecedores, codigoFilial: filial.codigo,
      },
      planoCarregadoEm: modelos.planoCarregadoEm,
      contasNoPlano: base.contas.length,
      origemDoCodigoFilial: filial.origem,
      historicosCarregadosEm: base.modelo?.historicosCarregadosEm ?? null,
      incluirOQueADominioTem,
    },
    conferencia: {
      entradas: entradas.length,
      centavos: entradas.reduce((s, e) => s + e.centavos, 0),
      porTipo,
      lancadas: relatorio.lancamentos.length,
      pendentes: relatorio.pendencias.reduce((s, p) => s + p.qtd, 0),
      fora: relatorio.descartados.reduce((s, d) => s + d.qtd, 0),
      semCfop: entradas.filter((e) => e.tipo !== NFSE && !e.cfops.length).length,
    },
    dominio,
    conta: { ...conta, fecha: contaFecha(conta) },
  };
}

/** As linhas da planilha de importação de um tipo de documento: um arquivo por tipo, para não duplicar na Domínio as NF-e já importadas. */
export function linhasParaADominio(lancamentos: readonly Lancamento[], tipo: TipoDaEntrada, codigoFilial: string): LinhaDaDominio[] {
  return lancamentos.filter((l) => l.tipo === tipo).map((l) => ({
    dataKey: l.data, debito: l.debito, credito: l.credito, centavos: l.centavos,
    codigoHistorico: l.codigoHistorico, complemento: l.historico, codigoFilial: l.codigoFilial || codigoFilial,
    iniciaLote: l.iniciaLote, centroCustoDebito: l.centroCustoDebito, centroCustoCredito: l.centroCustoCredito,
  }));
}

export type PainelDasSaidas = { dias: DiaDeSaidas[]; contas: ContasDasSaidas; gravadas: TipoDeSaida[]; codigoFilial: string; linhas: LinhaDaDominio[] };

/**
 * As saídas da empresa no mês (passo 6, 03/11/2026): CT-e e NFS-e em que ela é
 * a emitente, somados por dia. A filial é a da própria empresa na Domínio,
 * como no motor; sem ela, a do Contábil da matriz.
 */
export async function painelDasSaidas(tenantId: string, empresa: EmpresaDoContabil, competencia: string): Promise<PainelDasSaidas> {
  const prisma = getPrisma();
  const [docs, gravadas, modelo, company] = await Promise.all([
    empresa.cnpj ? prisma.fiscalDocument.findMany({
      where: { tenantId, companyId: empresa.id, competence: competencia, issuerDocument: empresa.cnpj, type: { in: ["CTE", "NFSE"] }, removedAtOrigin: false },
      select: { type: true, amount: true, issuedAt: true, situation: true },
    }) : Promise.resolve([]),
    prisma.contabilContaSaida.findMany({ where: { tenantId, companyId: empresa.baseId }, select: { chave: true, debito: true, credito: true, historico: true } }),
    prisma.contabilModelo.findUnique({ where: { companyId: empresa.baseId }, select: { codigoFilial: true } }),
    prisma.company.findFirst({ where: { id: empresa.id, tenantId }, select: { dominioBranchCode: true } }),
  ]);
  const dias = saidasPorDia(docs.map((d) => ({
    tipo: d.type === "CTE" ? "cte" : "nfse",
    data: saoPauloParts(d.issuedAt).dateKey,
    centavos: d.amount === null ? 0 : centavosDeDecimal(d.amount),
    cancelada: d.situation === "CANCELADA",
  })));
  const contas = contasDaEmpresa(gravadas);
  const codigoFilial = codigoDaFilial(company?.dominioBranchCode, modelo?.codigoFilial).codigo;
  return { dias, contas, gravadas: gravadas.map((g) => g.chave).filter((c): c is TipoDeSaida => c === "cte" || c === "nfse"), codigoFilial, linhas: linhasDasSaidas(dias, contas, codigoFilial) };
}
