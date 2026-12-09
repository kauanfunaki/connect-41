// O espelho dos Contratos de Serviço do Omie (08/12/2026, FUN-1262, módulo 8
// do plano do BPO, MEL-1150) e o banco do Connect das gravações. A tradução e
// as regras estão em ./contratos.ts; o fluxo das gravações, em
// ./contratosNoOmieFluxo.ts.
//
// No jeito do espelho da Produção (`producaoServidor.ts`): a última leitura
// fica no banco e a tela lê de lá, sempre na hora. A leitura do Omie roda por
// fora da tela, pela fila (`chamarOmieNaFila`):
//
// - na leitura de sempre das contas (de 6 em 6 horas, e no "Ler agora" da
//   faixa), com a tela Contratos ligada — `sincronizacaoFinanceiro.ts`;
// - pelo "Atualizar do Omie" da tela, em segundo plano;
// - na primeira abertura da empresa.
//
// Só leitura no Omie: `servicos/contrato` › ListarContratos, `servicos/
// contratotpfat` › ListarTipoFatContrato (o nome da frequência),
// `servicos/contratofat` › ObterContratos (etapa 30: os já faturados no mês) e,
// sem os nomes da leitura das contas, `geral/clientes` › ListarClientesResumido.
//
// Os títulos que o contrato gerou vêm da leitura das contas, pelo `nCodCtr`
// guardado em cada conta (`FinanceEntry.omieContractId`).

import { getPrisma } from "@/lib/prisma";
import { saoPauloParts } from "@/lib/agenda";
import { nomeExibicao } from "@/lib/companyName";
import { centavosDeDecimal } from "@/lib/financeiro/contas";
import { nomeDaContaBancaria } from "@/lib/financeiro/contaPrevista";
import { ondeDaEmpresa } from "@/lib/financeiro/planoDeContas";
import type { Prisma } from "@/generated/prisma/client";
import { ErroDoOmie, type CredencialOmie } from "./cliente";
import { ehPaginaVazia, servicosDaPagina } from "./emissao";
import { contaDaEmpresa } from "./emissaoServidor";
import { chamarOmieNaFila, idDaConta } from "./fila";
import { INTERVALO_DO_OMIE_MS, type ComoComecou } from "./atualizacaoDoEstoque";
import { dadosDoBanco } from "./contasNoOmieServidor";
import {
  contratoNaTela,
  contratosDaEtapa,
  FATURAR_CONTRATOS_NO_OMIE,
  FREQUENCIAS_PADRAO,
  lerPaginaDeContratos,
  lerTiposDeFaturamento,
  type ContratoDoOmie,
  type ContratoNaTela,
  type DepartamentoDoContrato,
  type ItemDoContrato,
} from "./contratos";
import type { ContratoNoConnect, DadosDosContratos, DependenciasDosContratos, NomesPorCodigo } from "./contratosNoOmieFluxo";
import { CHAVE_DO_OMIE_SIMULADO } from "./simulado";

/** O `ListarContratos` não diz o máximo por página; 50, como o resto dos serviços. */
const CONTRATOS_POR_PAGINA = 50;
/** Até 2.000 contratos por empresa. */
const MAXIMO_DE_PAGINAS = 40;
const MAXIMO_DE_PAGINAS_DE_CLIENTES = 10;
export const PRAZO_DA_LEITURA_MS = 5 * 60_000;
const PRAZO_DA_CHAMADA_MS = 30_000;
const LEITURA_PRESA_MS = PRAZO_DA_LEITURA_MS + 5 * 60_000;

export type Gatilho = ComoComecou;

export type SituacaoDaLeituraDosContratos = {
  lendo: boolean;
  comecouEm: Date | null;
  lidaEm: Date | null;
  terminouEm: Date | null;
  erro: string | null;
  cortada: boolean;
  gatilho: Gatilho;
};

/** Um título que o contrato gerou, como a gaveta mostra. */
export type TituloDoContrato = {
  id: string;
  contratoId: string;
  vencimentoKey: string;
  emissaoKey: string | null;
  valorCentavos: number;
  situacao: "PROVISORIO" | "CONFERIDO" | "PAGO" | "CANCELADO";
  documento: string | null;
  descricao: string | null;
};

export type EspelhoDosContratos = {
  leitura: SituacaoDaLeituraDosContratos | null;
  contratos: ContratoNaTela[];
  /** Os títulos ligados a cada contrato, do mais novo para o mais velho. */
  titulos: Map<string, TituloDoContrato[]>;
  nomes: NomesPorCodigo;
};

export type ResultadoDaLeitura = { ok: true; contratos: number } | { ok: false; erro: string };
export type PedidoDeLeitura = { ok: true; jaLendo: boolean; leitura: Promise<ResultadoDaLeitura> } | { ok: false; erro: string; semConta?: boolean };

type Clientes = Map<string, { nome: string; documento: string | null }>;

const emAndamento = new Map<string, Promise<ResultadoDaLeitura>>();

/** Só para teste. */
export function esquecerLeiturasDosContratos(): void {
  emAndamento.clear();
}

class PrazoDaLeitura extends Error {
  constructor() {
    super(`O Omie não terminou de mandar os contratos em ${PRAZO_DA_LEITURA_MS / 60_000} minutos. Os contratos anteriores continuam na tela; tente de novo mais tarde.`);
  }
}

function restanteDoPrazo(limite: number): number {
  const restante = limite - Date.now();
  if (restante <= 0) throw new PrazoDaLeitura();
  return Math.min(PRAZO_DA_CHAMADA_MS, restante);
}

/** Lista sem nada: "Não existem registros…" e as frases de "nenhum encontrado". NÃO CONFERIDO para os contratos. */
function semRegistros(err: unknown): boolean {
  if (ehPaginaVazia(err)) return true;
  return err instanceof ErroDoOmie && /(nenhum[a]?\s.*encontrad|n[aã]o\s+(foi|foram)\s+encontrad|n[aã]o\s+h[aá]\s+registros)/i.test(err.message);
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const texto = (v: unknown): string => (v === null || v === undefined ? "" : String(v).trim());

async function lerClientes(cred: CredencialOmie, limite: number): Promise<Clientes> {
  const mapa: Clientes = new Map();
  for (let pagina = 1; pagina <= MAXIMO_DE_PAGINAS_DE_CLIENTES; pagina++) {
    let corpo: unknown;
    try {
      corpo = await chamarOmieNaFila(cred, "geral/clientes", "ListarClientesResumido", { pagina, registros_por_pagina: 500 }, { timeoutMs: restanteDoPrazo(limite) });
    } catch (err) {
      if (semRegistros(err)) break;
      throw err;
    }
    const o = obj(corpo);
    const lista = Array.isArray(o.clientes_cadastro_resumido) ? o.clientes_cadastro_resumido : [];
    for (const i of lista.map(obj)) {
      const codigo = texto(i.codigo_cliente) || texto(i.codigo_cliente_omie);
      const nome = texto(i.razao_social) || texto(i.nome_fantasia);
      const doc = texto(i.cnpj_cpf).replace(/\D/g, "");
      if (codigo && nome) mapa.set(codigo, { nome: nome.slice(0, 180), documento: doc.length === 11 || doc.length === 14 ? doc : null });
    }
    const total = Number(o.total_de_paginas);
    if (!Number.isFinite(total) || pagina >= total || lista.length === 0) break;
  }
  return mapa;
}

type LidoDoOmie = { contratos: ContratoDoOmie[]; tipos: Map<string, string>; faturados: string[] | null; clientes: Clientes; cortada: boolean };

async function lerDoOmie(cred: CredencialOmie, limite: number, clientesDaLeitura: Clientes | undefined): Promise<LidoDoOmie> {
  const contratos: ContratoDoOmie[] = [];
  let cortada = true;
  for (let pagina = 1; pagina <= MAXIMO_DE_PAGINAS; pagina++) {
    let corpo: unknown;
    try {
      corpo = await chamarOmieNaFila(
        cred,
        "servicos/contrato",
        "ListarContratos",
        { pagina, registros_por_pagina: CONTRATOS_POR_PAGINA, apenas_importado_api: "N", cExibeObs: "S" },
        { timeoutMs: restanteDoPrazo(limite) }
      );
    } catch (err) {
      if (semRegistros(err)) {
        cortada = false;
        break;
      }
      if (Date.now() >= limite) throw new PrazoDaLeitura();
      throw err;
    }
    const lida = lerPaginaDeContratos(corpo);
    contratos.push(...lida.contratos);
    if (pagina >= lida.totalDePaginas) {
      cortada = false;
      break;
    }
  }

  // O nome de cada frequência, como a empresa a chama. Falhou: fica o padrão.
  const tipos = new Map<string, string>();
  if (contratos.length > 0) {
    try {
      for (let pagina = 1; pagina <= 5; pagina++) {
        const r = lerTiposDeFaturamento(
          await chamarOmieNaFila(cred, "servicos/contratotpfat", "ListarTipoFatContrato", { pagina, registros_por_pagina: 50 }, { timeoutMs: restanteDoPrazo(limite) })
        );
        for (const [k, v] of r.tipos) tipos.set(k, v);
        if (pagina >= r.totalDePaginas) break;
      }
    } catch (err) {
      if (err instanceof PrazoDaLeitura) throw err;
    }
  }

  // Os já faturados no mês. Falhou: fica o que o espelho sabia.
  let faturados: string[] | null = null;
  if (contratos.length > 0) {
    try {
      faturados = contratosDaEtapa(await chamarOmieNaFila(cred, "servicos/contratofat", "ObterContratos", { cEtapa: "30" }, { timeoutMs: restanteDoPrazo(limite) }));
    } catch (err) {
      if (err instanceof PrazoDaLeitura) throw err;
      if (semRegistros(err)) faturados = [];
    }
  }

  const clientes = clientesDaLeitura ?? (contratos.length > 0 ? await lerClientes(cred, limite) : new Map());
  return { contratos, tipos, faturados, clientes, cortada };
}

const dataDoBanco = (key: string | null) => (key ? new Date(`${key}T00:00:00.000Z`) : null);
const chaveDaData = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const json = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;

function linhaDoContrato(
  tenantId: string,
  companyId: string,
  c: ContratoDoOmie,
  extra: { cliente: { nome: string; documento: string | null } | null; frequencia: string | null; faturadoNoMes: string | null; agora: Date }
) {
  return {
    tenantId,
    companyId,
    omieContractId: c.id,
    integrationCode: c.codigoDeIntegracao,
    number: c.numero,
    omieCustomerId: c.clienteCodigo,
    customerName: (extra.cliente?.nome ?? `Cliente ${c.clienteCodigo ?? "sem código"} do Omie`).slice(0, 180),
    customerDocument: extra.cliente?.documento ?? null,
    status: c.situacaoCodigo,
    startDate: dataDoBanco(c.vigenciaInicio),
    endDate: dataDoBanco(c.vigenciaFim),
    billingDay: c.diaDoFaturamento,
    frequency: c.frequencia,
    frequencyLabel: extra.frequencia?.slice(0, 40) ?? null,
    monthlyAmount: c.valorMensalCentavos === null ? null : (c.valorMensalCentavos / 100).toFixed(2),
    categoryCode: c.categoria,
    omieProjectId: c.projetoCodigo,
    omieAccountId: c.contaCorrente,
    dueType: c.vencimento.tipo === "dias" ? "001" : c.vencimento.tipo === "fixo" ? "002" : null,
    dueDays: c.vencimento.dias,
    dueFixedDay: c.vencimento.diaFixo,
    departments: json(c.departamentos),
    items: json(c.itens),
    sendBoleto: c.email.boleto,
    sendPix: c.email.pix,
    sendNfseLink: c.email.linkNfse,
    sendReceipt: c.email.recibo,
    emails: c.email.enderecos,
    notes: c.observacao,
    lastBilledMonth: extra.faturadoNoMes,
    fetchedAt: extra.agora,
  };
}

async function gravar(tenantId: string, companyId: string, lido: LidoDoOmie, agora: Date, terminouEm: Date): Promise<void> {
  const prisma = getPrisma();
  const mes = saoPauloParts(agora).dateKey.slice(0, 7);
  const anteriores = await prisma.omieServiceContract.findMany({ where: { tenantId, companyId }, select: { omieContractId: true, lastBilledMonth: true, customerName: true, customerDocument: true } });
  const antes = new Map(anteriores.map((a) => [a.omieContractId, a]));
  const faturados = lido.faturados ? new Set(lido.faturados) : null;
  const linhas = lido.contratos.map((c) => {
    const a = antes.get(c.id);
    const cliente = (c.clienteCodigo ? lido.clientes.get(c.clienteCodigo) : undefined) ?? (a ? { nome: a.customerName, documento: a.customerDocument } : null);
    return linhaDoContrato(tenantId, companyId, c, {
      cliente,
      frequencia: c.frequencia ? (lido.tipos.get(c.frequencia) ?? FREQUENCIAS_PADRAO[c.frequencia] ?? null) : null,
      faturadoNoMes: faturados?.has(c.id) ? mes : (a?.lastBilledMonth ?? null),
      agora,
    });
  });
  await prisma.$transaction(
    async (tx) => {
      await tx.omieServiceContract.deleteMany({ where: { tenantId, companyId } });
      for (let i = 0; i < linhas.length; i += 500) await tx.omieServiceContract.createMany({ data: linhas.slice(i, i + 500), skipDuplicates: true });
      await tx.omieServiceContractRead.update({
        where: { companyId },
        data: { status: "ok", finishedAt: terminouEm, lastSuccessAt: agora, contractCount: linhas.length, truncated: lido.cortada, error: null },
      });
    },
    { timeout: 60_000 }
  );
}

function mensagemDoErro(err: unknown): string {
  if (err instanceof PrazoDaLeitura) return err.message;
  const m = err instanceof Error ? err.message : "erro desconhecido";
  return `Não deu para ler os contratos no Omie: ${m}`;
}

async function executar(p: { tenantId: string; companyId: string; cred: CredencialOmie; agora: Date; clientes?: Clientes }): Promise<ResultadoDaLeitura> {
  const limite = Date.now() + PRAZO_DA_LEITURA_MS;
  try {
    const lido = await lerDoOmie(p.cred, limite, p.clientes);
    await gravar(p.tenantId, p.companyId, lido, p.agora, new Date());
    return { ok: true, contratos: lido.contratos.length };
  } catch (err) {
    const erro = mensagemDoErro(err);
    await getPrisma()
      .omieServiceContractRead.update({ where: { companyId: p.companyId }, data: { status: "erro", finishedAt: new Date(), error: erro.slice(0, 500) } })
      .catch(() => undefined);
    return { ok: false, erro };
  }
}

async function preparar(tenantId: string, companyId: string, gatilho: Gatilho, agora: Date): Promise<{ ok: true; cred: CredencialOmie } | { ok: false; erro: string; semConta?: boolean }> {
  const prisma = getPrisma();
  const [c, anterior] = await Promise.all([
    contaDaEmpresa(tenantId, companyId),
    prisma.omieServiceContractRead.findUnique({ where: { companyId }, select: { tenantId: true, finishedAt: true } }),
  ]);
  if (anterior && anterior.tenantId !== tenantId) return { ok: false, erro: "Empresa não encontrada." };
  if (!c.ok) {
    if (anterior) await prisma.omieServiceContractRead.update({ where: { companyId }, data: { status: "erro", finishedAt: agora, error: c.erro.slice(0, 500) } });
    return { ok: false, erro: c.erro, semConta: true };
  }
  if (gatilho === "botao" && anterior?.finishedAt && agora.getTime() - anterior.finishedAt.getTime() < INTERVALO_DO_OMIE_MS) {
    const libera = new Date(anterior.finishedAt.getTime() + INTERVALO_DO_OMIE_MS);
    const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(libera);
    return { ok: false, erro: `O Omie só responde a mesma consulta depois de um minuto. Tente de novo às ${hora}.` };
  }
  await prisma.omieServiceContractRead.upsert({
    where: { companyId },
    create: { tenantId, companyId, status: "lendo", trigger: gatilho, startedAt: agora },
    update: { status: "lendo", trigger: gatilho, startedAt: agora, error: null },
  });
  return { ok: true, cred: c.conta.cred };
}

/**
 * Pede a leitura dos contratos da empresa e devolve sem esperar o Omie: a
 * situação já está "lendo" no banco quando esta função volta, e `leitura` é a
 * promessa do fim (que nunca rejeita). Com uma leitura da empresa andando,
 * devolve a mesma.
 */
export function pedirLeituraDosContratos(
  tenantId: string,
  companyId: string,
  gatilho: Gatilho,
  opcoes: { agora?: Date; clientes?: Clientes } = {}
): Promise<PedidoDeLeitura> {
  const andando = emAndamento.get(companyId);
  if (andando) return Promise.resolve({ ok: true, jaLendo: true, leitura: andando });

  let soltar: (r: ResultadoDaLeitura) => void = () => undefined;
  const leitura = new Promise<ResultadoDaLeitura>((resolve) => (soltar = resolve));
  emAndamento.set(companyId, leitura);
  void leitura.finally(() => {
    if (emAndamento.get(companyId) === leitura) emAndamento.delete(companyId);
  });

  const agora = opcoes.agora ?? new Date();
  return preparar(tenantId, companyId, gatilho, agora).then(
    (prep): PedidoDeLeitura => {
      if (!prep.ok) {
        soltar({ ok: false, erro: prep.erro });
        return prep;
      }
      void executar({ tenantId, companyId, cred: prep.cred, agora, clientes: opcoes.clientes }).then(soltar);
      return { ok: true, jaLendo: false, leitura };
    },
    (err): PedidoDeLeitura => {
      const erro = mensagemDoErro(err);
      soltar({ ok: false, erro });
      return { ok: false, erro };
    }
  );
}

/** Pede e espera o fim — para a leitura das contas e os testes. */
export async function lerContratosDoOmie(tenantId: string, companyId: string, gatilho: Gatilho, opcoes: { agora?: Date; clientes?: Clientes } = {}): Promise<ResultadoDaLeitura> {
  const pedido = await pedirLeituraDosContratos(tenantId, companyId, gatilho, opcoes);
  return pedido.ok ? pedido.leitura : { ok: false, erro: pedido.erro };
}

// ─── O espelho para a tela ──────────────────────────────────────────────────

type LinhaDoBanco = Awaited<ReturnType<ReturnType<typeof getPrisma>["omieServiceContract"]["findMany"]>>[number];

const arr = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

/** A linha do banco de volta em `ContratoDoOmie` (o JSON dos itens e departamentos, conferido). */
export function contratoDaLinha(l: Pick<LinhaDoBanco, Exclude<keyof LinhaDoBanco, "id" | "tenantId" | "companyId" | "createdAt" | "updatedAt" | "fetchedAt">>): ContratoDoOmie {
  const itens: ItemDoContrato[] = arr(l.items).map((i, n) => ({
    codigo: str(i.codigo),
    seq: num(i.seq) ?? n + 1,
    servico: str(i.servico),
    descricao: str(i.descricao) ?? "Serviço sem descrição",
    quantidade: num(i.quantidade) ?? 1,
    valorUnitarioCentavos: num(i.valorUnitarioCentavos) ?? 0,
    valorTotalCentavos: num(i.valorTotalCentavos) ?? 0,
  }));
  const departamentos: DepartamentoDoContrato[] = arr(l.departments)
    .filter((d) => str(d.codigo))
    .map((d) => ({ codigo: str(d.codigo)!, descricao: str(d.descricao), percentual: num(d.percentual), valorCentavos: num(d.valorCentavos) }));
  return {
    id: l.omieContractId,
    codigoDeIntegracao: l.integrationCode,
    numero: l.number,
    clienteCodigo: l.omieCustomerId,
    situacaoCodigo: l.status,
    vigenciaInicio: chaveDaData(l.startDate),
    vigenciaFim: chaveDaData(l.endDate),
    diaDoFaturamento: l.billingDay,
    frequencia: l.frequency,
    valorMensalCentavos: l.monthlyAmount === null ? null : centavosDeDecimal(l.monthlyAmount),
    categoria: l.categoryCode,
    projetoCodigo: l.omieProjectId,
    contaCorrente: l.omieAccountId,
    vencimento: { tipo: l.dueType === "001" ? "dias" : l.dueType === "002" ? "fixo" : null, dias: l.dueDays, diaFixo: l.dueFixedDay },
    departamentos,
    itens,
    email: { boleto: l.sendBoleto, pix: l.sendPix, linkNfse: l.sendNfseLink, recibo: l.sendReceipt, enderecos: l.emails },
    observacao: l.notes,
  };
}

async function nomesPorCodigo(tenantId: string, companyId: string): Promise<NomesPorCodigo> {
  const prisma = getPrisma();
  const [categorias, projetos, centros, contas] = await Promise.all([
    prisma.financeCategory.findMany({
      where: { ...ondeDaEmpresa(tenantId, companyId, { kind: "RECEBER", apenasAtivas: false, incluirOcultas: true }), omieCode: { not: null } },
      select: { name: true, omieCode: true, companyId: true },
    }),
    prisma.financeProject.findMany({ where: { tenantId, companyId, omieCode: { not: null } }, select: { name: true, omieCode: true } }),
    prisma.costCenter.findMany({ where: { tenantId, companyId, omieCode: { not: null } }, select: { name: true, omieCode: true } }),
    prisma.bankAccount.findMany({ where: { tenantId, companyId, omieAccountId: { not: null } }, select: { nickname: true, accountNumber: true, type: true, omieAccountId: true } }),
  ]);
  // A categoria da empresa vence a do padrão com o mesmo código.
  const cats = new Map<string, string>();
  for (const c of [...categorias].sort((a, b) => Number(a.companyId !== null) - Number(b.companyId !== null))) cats.set(c.omieCode!, c.name);
  return {
    categorias: cats,
    projetos: new Map(projetos.map((p) => [p.omieCode!, p.name])),
    centros: new Map(centros.map((c) => [c.omieCode!, c.name])),
    contas: new Map(contas.map((c) => [c.omieAccountId!, nomeDaContaBancaria(c)])),
  };
}

/**
 * O espelho da empresa para a tela: a situação da leitura, os contratos com o
 * próximo faturamento, os títulos de cada um e os nomes dos cadastros. Só o
 * banco — o Omie não é chamado aqui.
 */
export async function espelhoDosContratos(tenantId: string, companyId: string, agora = new Date()): Promise<EspelhoDosContratos> {
  const prisma = getPrisma();
  const hojeKey = saoPauloParts(agora).dateKey;
  const [leitura, linhas, contas, nomes] = await Promise.all([
    prisma.omieServiceContractRead.findFirst({ where: { tenantId, companyId } }),
    prisma.omieServiceContract.findMany({ where: { tenantId, companyId } }),
    prisma.financeEntry.findMany({
      where: { tenantId, companyId, kind: "RECEBER", omieContractId: { not: null } },
      select: { id: true, omieContractId: true, dueDate: true, issueDate: true, amount: true, status: true, documentNumber: true, description: true },
      orderBy: { dueDate: "desc" },
      take: 3000,
    }),
    nomesPorCodigo(tenantId, companyId),
  ]);
  const titulos = new Map<string, TituloDoContrato[]>();
  for (const e of contas) {
    const id = e.omieContractId!;
    const t: TituloDoContrato = {
      id: e.id,
      contratoId: id,
      vencimentoKey: saoPauloParts(e.dueDate).dateKey,
      emissaoKey: e.issueDate ? saoPauloParts(e.issueDate).dateKey : null,
      valorCentavos: centavosDeDecimal(e.amount),
      situacao: e.status,
      documento: e.documentNumber,
      descricao: e.description,
    };
    titulos.set(id, [...(titulos.get(id) ?? []), t]);
  }
  return {
    leitura: leitura
      ? {
          lendo: leitura.status === "lendo" && !!leitura.startedAt && agora.getTime() - leitura.startedAt.getTime() < LEITURA_PRESA_MS,
          comecouEm: leitura.startedAt,
          lidaEm: leitura.lastSuccessAt,
          terminouEm: leitura.finishedAt,
          erro: leitura.status === "erro" ? leitura.error : null,
          cortada: leitura.truncated,
          gatilho: (["tela", "botao", "madrugada"].includes(leitura.trigger) ? leitura.trigger : "tela") as Gatilho,
        }
      : null,
    contratos: linhas.map((l) =>
      contratoNaTela(contratoDaLinha(l), { cliente: l.customerName, clienteDocumento: l.customerDocument, frequenciaRotulo: l.frequencyLabel, faturadoNoMes: l.lastBilledMonth }, hojeKey)
    ),
    titulos,
    nomes,
  };
}

// ─── Os serviços do cadastro do Omie, para o formulário ─────────────────────

export type ServicoDoCadastro = { codigo: string; descricao: string; precoUnitarioCentavos: number | null };

const VALIDADE_DOS_SERVICOS_MS = 10 * 60_000;
const servicosGuardados = new Map<string, { em: number; servicos: ServicoDoCadastro[] }>();

/** Só para teste. */
export function esquecerServicos(): void {
  servicosGuardados.clear();
}

/** Os serviços ativos do cadastro do Omie da empresa (`servicos/servico` › ListarCadastroServico), guardados 10 min por conta. Só leitura. */
export async function servicosDoCadastro(tenantId: string, companyId: string): Promise<{ ok: true; servicos: ServicoDoCadastro[] } | { ok: false; erro: string }> {
  const c = await contaDaEmpresa(tenantId, companyId);
  if (!c.ok) return c;
  const chave = idDaConta(c.conta.cred);
  const guardado = servicosGuardados.get(chave);
  if (guardado && Date.now() - guardado.em < VALIDADE_DOS_SERVICOS_MS) return { ok: true, servicos: guardado.servicos };
  const servicos: ServicoDoCadastro[] = [];
  try {
    for (let pagina = 1; pagina <= 10; pagina++) {
      let corpo: unknown;
      try {
        corpo = await chamarOmieNaFila(c.conta.cred, "servicos/servico", "ListarCadastroServico", { nPagina: pagina, nRegPorPagina: 50 });
      } catch (err) {
        if (semRegistros(err)) break;
        throw err;
      }
      const r = servicosDaPagina(corpo);
      servicos.push(...r.servicos.map((s) => ({ codigo: s.codigo, descricao: s.descricao, precoUnitarioCentavos: s.precoUnitario === null ? null : Math.round(s.precoUnitario * 100) })));
      if (pagina >= r.totalDePaginas) break;
    }
  } catch (err) {
    return { ok: false, erro: `Não deu para ler os serviços do Omie: ${err instanceof Error ? err.message : "erro desconhecido"}` };
  }
  servicos.sort((a, b) => a.descricao.localeCompare(b.descricao, "pt-BR"));
  servicosGuardados.set(chave, { em: Date.now(), servicos });
  return { ok: true, servicos };
}

// ─── As opções do formulário ────────────────────────────────────────────────

export type OpcaoDoContrato = { id: string; nome: string; omieCode: string };

export type OpcoesDoContrato =
  | {
      ok: true;
      empresaNome: string;
      categorias: OpcaoDoContrato[];
      centros: OpcaoDoContrato[];
      projetos: OpcaoDoContrato[];
      contas: OpcaoDoContrato[];
      clientes: { id: string; nome: string; documento: string }[];
      servicos: ServicoDoCadastro[];
      /** A lista de serviços do Omie não veio: o formulário diz por quê. */
      erroDosServicos: string | null;
    }
  | { ok: false; erro: string };

/**
 * O que o formulário oferece: só os cadastros que o Omie da empresa conhece
 * (com o código do Omie) — categorias de receita, departamentos, projetos,
 * contas correntes ligadas —, os clientes com CNPJ/CPF (é por ele que o
 * Connect acha o cliente no Omie) e os serviços do cadastro do Omie.
 */
export async function opcoesDoFormulario(tenantId: string, companyId: string): Promise<OpcoesDoContrato> {
  const prisma = getPrisma();
  const empresa = await prisma.company.findFirst({ where: { id: companyId, tenantId }, select: { name: true, displayName: true } });
  if (!empresa) return { ok: false, erro: "Empresa não encontrada." };
  const [categorias, centros, projetos, contas, clientes, servicos] = await Promise.all([
    prisma.financeCategory.findMany({
      where: { ...ondeDaEmpresa(tenantId, companyId, { kind: "RECEBER" }), omieCode: { not: null } },
      select: { id: true, name: true, omieCode: true },
      orderBy: { name: "asc" },
    }),
    prisma.costCenter.findMany({ where: { tenantId, companyId, active: true, omieCode: { not: null } }, select: { id: true, name: true, omieCode: true }, orderBy: { name: "asc" } }),
    prisma.financeProject.findMany({ where: { tenantId, companyId, active: true, omieCode: { not: null } }, select: { id: true, name: true, omieCode: true }, orderBy: { name: "asc" } }),
    prisma.bankAccount.findMany({
      where: { tenantId, companyId, active: true, omieAccountId: { not: null } },
      select: { id: true, nickname: true, accountNumber: true, type: true, omieAccountId: true },
      orderBy: { nickname: "asc" },
    }),
    prisma.financeCounterparty.findMany({
      where: { tenantId, companyId, active: true, document: { not: null } },
      select: { id: true, name: true, document: true },
      orderBy: { name: "asc" },
      take: 2000,
    }),
    servicosDoCadastro(tenantId, companyId),
  ]);
  return {
    ok: true,
    empresaNome: nomeExibicao(empresa),
    categorias: categorias.map((c) => ({ id: c.id, nome: c.name, omieCode: c.omieCode! })),
    centros: centros.map((c) => ({ id: c.id, nome: c.name, omieCode: c.omieCode! })),
    projetos: projetos.map((p) => ({ id: p.id, nome: p.name, omieCode: p.omieCode! })),
    contas: contas.map((c) => ({ id: c.id, nome: nomeDaContaBancaria(c), omieCode: c.omieAccountId! })),
    clientes: clientes.map((c) => ({ id: c.id, nome: c.name, documento: c.document! })),
    servicos: servicos.ok ? servicos.servicos : [],
    erroDosServicos: servicos.ok ? null : servicos.erro,
  };
}

// ─── O banco das gravações ──────────────────────────────────────────────────

export const dadosDosContratos: DadosDosContratos = {
  async empresa(tenantId, companyId) {
    const e = await getPrisma().company.findFirst({ where: { id: companyId, tenantId }, select: { name: true, displayName: true } });
    return e ? { nome: nomeExibicao(e) } : null;
  },

  async contrato(tenantId, companyId, contratoId): Promise<ContratoNoConnect | null> {
    const prisma = getPrisma();
    const [l, e] = await Promise.all([
      prisma.omieServiceContract.findFirst({ where: { tenantId, companyId, omieContractId: contratoId } }),
      prisma.company.findFirst({ where: { id: companyId, tenantId }, select: { name: true, displayName: true } }),
    ]);
    if (!l || !e) return null;
    const contrato = contratoDaLinha(l);
    return {
      companyId,
      empresaNome: nomeExibicao(e),
      contrato,
      cliente: l.customerName,
      clienteDocumento: l.customerDocument,
      frequenciaRotulo: l.frequencyLabel ?? (l.frequency ? (FREQUENCIAS_PADRAO[l.frequency] ?? `Tipo ${l.frequency}`) : "—"),
      faturadoNoMes: l.lastBilledMonth,
    };
  },

  cadastros: (t, c, q) => dadosDoBanco.cadastros(t, c, q),
  contaCorrente: (t, c, id) => dadosDoBanco.contaCorrente(t, c, id),
  contraparte: (t, c, id) => dadosDoBanco.contraparte(t, c, id),
  nomesPorCodigo,

  async espelharContrato(p) {
    const prisma = getPrisma();
    const atual = await prisma.omieServiceContract.findFirst({
      where: { tenantId: p.tenantId, companyId: p.companyId, omieContractId: p.contrato.id },
      select: { customerName: true, customerDocument: true, frequency: true, frequencyLabel: true, lastBilledMonth: true },
    });
    // O nome da frequência da última leitura vale enquanto a frequência for a mesma.
    const freq = p.contrato.frequencia;
    const linha = linhaDoContrato(p.tenantId, p.companyId, p.contrato, {
      cliente: p.cliente ?? (atual ? { nome: atual.customerName, documento: atual.customerDocument } : null),
      frequencia: !freq ? null : atual?.frequency === freq && atual.frequencyLabel ? atual.frequencyLabel : (FREQUENCIAS_PADRAO[freq] ?? null),
      faturadoNoMes: atual?.lastBilledMonth ?? null,
      agora: new Date(),
    });
    await prisma.omieServiceContract.upsert({
      where: { companyId_omieContractId: { companyId: p.companyId, omieContractId: p.contrato.id } },
      create: linha,
      update: linha,
    });
  },

  async marcarFaturados(p) {
    if (p.ids.length === 0) return;
    await getPrisma().omieServiceContract.updateMany({ where: { tenantId: p.tenantId, companyId: p.companyId, omieContractId: { in: p.ids } }, data: { lastBilledMonth: p.mes } });
  },
};

/** O Omie simulado do localhost está ligado neste servidor (`OMIE_SIMULADO`, só com banco local). */
export function omieSimuladoLigado(): boolean {
  return typeof (globalThis as Record<string, unknown>)[CHAVE_DO_OMIE_SIMULADO] === "function";
}

/** As dependências de verdade: o banco, o dia de hoje em São Paulo e o faturamento (desligado, salvo no Omie simulado). */
export function dependenciasDosContratos(): DependenciasDosContratos {
  return { dados: dadosDosContratos, hojeKey: saoPauloParts(new Date()).dateKey, faturarLigado: FATURAR_CONTRATOS_NO_OMIE || omieSimuladoLigado() };
}
