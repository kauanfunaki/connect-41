// O contrato do honorário no banco (06/12/2026, MEL-1149). As regras estão em
// regras.ts; aqui, a leitura e a gravação, presas ao escritório da chamada
// (`noEscritorio`, como o resto dos Honorários).

import { Prisma } from "@/generated/prisma/client";
import { AppError } from "@/lib/honorarios/servidor/erros";
import { db, tenantAtual } from "@/lib/honorarios/servidor/contexto";
import {
  centavos,
  hojeEmBrasilia,
  INDICES,
  lerServicos,
  MOTIVOS_DA_VIGENCIA,
  valorVigente,
  type ContratoDoHonorario,
  type EntradaDaVigencia,
  type IndiceDoReajuste,
  type MotivoDaVigencia,
  type ServicoDoContrato,
  type Vigencia,
} from "./regras";
import { dataDoReajuste, podeGravar, previaDoReajuste, type LinhaDoReajuste, type PedidoDeReajuste, type Percentuais } from "./reajuste";

export type ContratoNaTela = {
  id: string;
  companyId: string;
  mesDataBase: number;
  indice: IndiceDoReajuste;
  diaVencimento: number | null;
  decimoTerceiro: boolean;
  servicos: ServicoDoContrato[];
  funcionariosInclusos: number | null;
  adicionalFuncionario: number | null;
  inicioEm: string | null;
  observacao: string | null;
  atualizadoPor: string;
  updatedAt: Date;
  vigencias: Vigencia[];
  atual: Vigencia | null;
  proxima: Vigencia | null;
};

const dataDoBanco = (d: Date) => d.toISOString().slice(0, 10);
const paraBanco = (s: string) => new Date(`${s}T00:00:00Z`);
const decimal = (v: number) => new Prisma.Decimal(centavos(v).toFixed(2));

const umDos = <T extends string>(lista: readonly T[], v: string | null, padrao: T): T =>
  v !== null && (lista as readonly string[]).includes(v) ? (v as T) : padrao;

type VigenciaDoBanco = {
  id: string;
  valor: Prisma.Decimal;
  desde: Date;
  motivo: string;
  indice: string | null;
  percentual: Prisma.Decimal | null;
  documento: string | null;
  observacao: string | null;
  registradoPor: string;
  registradoEm: Date;
};

function paraVigencia(v: VigenciaDoBanco): Vigencia {
  return {
    id: v.id,
    valor: Number(v.valor),
    desde: dataDoBanco(v.desde),
    motivo: umDos<MotivoDaVigencia>(MOTIVOS_DA_VIGENCIA, v.motivo, "correcao"),
    indice: v.indice === null ? null : umDos<IndiceDoReajuste>(INDICES, v.indice, "NENHUM"),
    percentual: v.percentual === null ? null : Number(v.percentual),
    documento: v.documento,
    observacao: v.observacao,
    registradoPor: v.registradoPor,
    registradoEm: v.registradoEm,
  };
}

const COM_VIGENCIAS = { vigencias: true } as const;

type ContratoDoBanco = Prisma.HonorarioContratoGetPayload<{ include: typeof COM_VIGENCIAS }>;

function paraTela(c: ContratoDoBanco, hoje: string): ContratoNaTela {
  const vigencias = c.vigencias.map(paraVigencia);
  const { atual, proxima, historico } = valorVigente(vigencias, hoje);
  return {
    id: c.id,
    companyId: c.companyId,
    mesDataBase: c.mesDataBase,
    indice: umDos<IndiceDoReajuste>(INDICES, c.indice, "NENHUM"),
    diaVencimento: c.diaVencimento,
    decimoTerceiro: c.decimoTerceiro,
    servicos: lerServicos(c.servicos),
    funcionariosInclusos: c.funcionariosInclusos,
    adicionalFuncionario: c.adicionalFuncionario === null ? null : Number(c.adicionalFuncionario),
    inicioEm: c.inicioEm ? dataDoBanco(c.inicioEm) : null,
    observacao: c.observacao,
    atualizadoPor: c.atualizadoPor,
    updatedAt: c.updatedAt,
    vigencias: historico,
    atual,
    proxima,
  };
}

/** Todos os contratos do escritório, com as vigências (poucas por empresa). */
export async function listarContratos(hoje = hojeEmBrasilia()): Promise<ContratoNaTela[]> {
  const lista = await db().honorarioContrato.findMany({ where: { tenantId: tenantAtual() }, include: COM_VIGENCIAS });
  return lista.map((c) => paraTela(c, hoje));
}

/** O contrato da empresa, ou null se ela ainda não tem. */
export async function contratoDaEmpresa(companyId: string, hoje = hojeEmBrasilia()): Promise<ContratoNaTela | null> {
  const c = await db().honorarioContrato.findFirst({ where: { companyId, tenantId: tenantAtual() }, include: COM_VIGENCIAS });
  return c ? paraTela(c, hoje) : null;
}

async function exigirEmpresaAtiva(companyId: string) {
  const e = await db().company.findFirst({
    where: { id: companyId, tenantId: tenantAtual(), status: "ACTIVE" },
    select: { id: true },
  });
  if (!e) throw new AppError(404, "Empresa não encontrada (ou inativa).");
}

/** Cria ou atualiza o contrato da empresa (sem mexer nas vigências). */
export async function salvarContrato(conta: string, d: ContratoDoHonorario): Promise<{ criado: boolean }> {
  await exigirEmpresaAtiva(d.companyId);
  const tenantId = tenantAtual();
  const dados = {
    mesDataBase: d.mesDataBase,
    indice: d.indice,
    diaVencimento: d.diaVencimento,
    decimoTerceiro: d.decimoTerceiro,
    servicos: d.servicos as Prisma.InputJsonValue,
    funcionariosInclusos: d.funcionariosInclusos,
    adicionalFuncionario: d.adicionalFuncionario === null ? null : decimal(d.adicionalFuncionario),
    inicioEm: d.inicioEm ? paraBanco(d.inicioEm) : null,
    observacao: d.observacao,
    atualizadoPor: conta.slice(0, 150),
  };
  const antes = await db().honorarioContrato.findFirst({ where: { companyId: d.companyId, tenantId }, select: { id: true } });
  if (antes) {
    await db().honorarioContrato.update({ where: { id: antes.id }, data: dados });
    return { criado: false };
  }
  await db().honorarioContrato.create({ data: { tenantId, companyId: d.companyId, ...dados } });
  return { criado: true };
}

/**
 * Registra um valor do honorário a partir de `desde`. Na mesma data, corrige o
 * valor que já estava lá (uma vigência por dia de início). Pede o contrato.
 */
export async function registrarVigencia(
  conta: string,
  d: EntradaDaVigencia & { indice?: IndiceDoReajuste | null; percentual?: number | null },
): Promise<{ id: string; corrigiu: boolean }> {
  const tenantId = tenantAtual();
  const contrato = await db().honorarioContrato.findFirst({ where: { companyId: d.companyId, tenantId }, select: { id: true } });
  if (!contrato) throw new AppError(409, "Cadastre o contrato do honorário antes de registrar o valor.");
  const desde = paraBanco(d.desde);
  const dados = {
    valor: decimal(d.valor),
    motivo: d.motivo,
    indice: d.indice ?? null,
    percentual: d.percentual === null || d.percentual === undefined ? null : new Prisma.Decimal(d.percentual.toFixed(4)),
    documento: d.documento,
    observacao: d.observacao,
    registradoPor: conta.slice(0, 150),
    registradoEm: new Date(),
  };
  const antes = await db().honorarioVigencia.findFirst({ where: { contratoId: contrato.id, desde, tenantId }, select: { id: true } });
  if (antes) {
    await db().honorarioVigencia.update({ where: { id: antes.id }, data: dados });
    return { id: antes.id, corrigiu: true };
  }
  const nova = await db().honorarioVigencia.create({ data: { tenantId, contratoId: contrato.id, desde, ...dados }, select: { id: true } });
  return { id: nova.id, corrigiu: false };
}

/** Tira uma vigência registrada por engano. O contrato fica com ao menos um valor. */
export async function apagarVigencia(vigenciaId: string): Promise<{ companyId: string }> {
  const tenantId = tenantAtual();
  const v = await db().honorarioVigencia.findFirst({
    where: { id: vigenciaId, tenantId },
    select: { id: true, contratoId: true, contrato: { select: { companyId: true } } },
  });
  if (!v) throw new AppError(404, "Valor não encontrado.");
  const quantas = await db().honorarioVigencia.count({ where: { contratoId: v.contratoId, tenantId } });
  if (quantas <= 1) throw new AppError(409, "É o único valor do contrato: registre o valor certo na mesma data para corrigir.");
  await db().honorarioVigencia.delete({ where: { id: v.id } });
  return { companyId: v.contrato.companyId };
}

/** As vigências do contrato da empresa, com o escritório explícito (o termo aditivo roda fora de `noEscritorio`). */
export async function listarVigenciasDoContrato(tenantId: string, companyId: string): Promise<Vigencia[]> {
  const vigencias = await db().honorarioVigencia.findMany({ where: { tenantId, contrato: { companyId, tenantId } } });
  return vigencias.map(paraVigencia);
}

/** O valor vigente de cada empresa com contrato, para a auditoria e o envio ao Acessórias. */
export async function valoresVigentesPorEmpresa(hoje = hojeEmBrasilia()): Promise<Map<string, Vigencia>> {
  const contratos = await listarContratos(hoje);
  const mapa = new Map<string, Vigencia>();
  for (const c of contratos) if (c.atual) mapa.set(c.companyId, c.atual);
  return mapa;
}

// ── Reajuste do ano ────────────────────────────────────────────────

/** A prévia do reajuste de todas as empresas ativas da data-base, com o nome de cada uma. */
export async function previaDoReajusteDoEscritorio(ano: number, mes: number, percentuais: Percentuais): Promise<LinhaDoReajuste[]> {
  const contratos = await db().honorarioContrato.findMany({
    where: { tenantId: tenantAtual(), mesDataBase: mes, company: { status: "ACTIVE" } },
    include: { ...COM_VIGENCIAS, company: { select: { name: true } } },
  });
  return previaDoReajuste(
    contratos.map((c) => ({
      companyId: c.companyId,
      nome: c.company.name,
      indice: umDos<IndiceDoReajuste>(INDICES, c.indice, "NENHUM"),
      mesDataBase: c.mesDataBase,
      vigencias: c.vigencias.map(paraVigencia),
    })),
    ano,
    mes,
    percentuais,
  );
}

/**
 * Grava o reajuste das empresas escolhidas. A prévia é refeita aqui, com o
 * banco de agora: só entra quem ainda pode ser reajustado no ano.
 */
export async function aplicarReajuste(conta: string, pedido: PedidoDeReajuste): Promise<{ gravados: number; ignorados: number }> {
  const linhas = await previaDoReajusteDoEscritorio(pedido.ano, pedido.mes, pedido.percentuais);
  const escolhidas = new Set(pedido.companyIds);
  const desde = dataDoReajuste(pedido.ano, pedido.mes);
  let gravados = 0;
  for (const l of linhas) {
    if (!escolhidas.has(l.companyId) || !podeGravar(l) || l.novo === null) continue;
    await registrarVigencia(conta, {
      companyId: l.companyId,
      valor: l.novo,
      desde,
      motivo: "reajuste",
      documento: null,
      observacao: `Reajuste de ${desde.slice(5, 7)}/${pedido.ano}`,
      indice: l.indice,
      percentual: l.percentual,
    });
    gravados++;
  }
  return { gravados, ignorados: escolhidas.size - gravados };
}
