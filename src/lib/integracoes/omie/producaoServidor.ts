// O espelho da Produção do Omie (08/12/2026, FUN-1227, módulo 7 do plano do
// BPO, MEL-1150, fase 4: a parte de leitura). A tradução das respostas e as
// regras da tela estão em ./producao.ts.
//
// No jeito do espelho do Estoque do cliente (`estoqueServidor.ts`, MEL-1145):
// a última leitura fica no banco — as ordens de produção e as estruturas de
// cada produto — e a tela lê de lá, sempre na hora. A leitura do Omie roda por
// fora da tela, pela fila (`chamarOmieNaFila`):
//
// - de madrugada, pela rota de cron do Omie (`/api/cron/omie-notas`), entre 2h
//   e 6h, depois do estoque: as empresas que ainda não foram lidas no dia;
// - pelo "Atualizar do Omie", em segundo plano;
// - na primeira abertura da empresa, que também a põe na fila da madrugada.
//
// Só leitura no Omie: `produtos/op` › ListarOrdemProducao (as em aberto, e as
// concluídas dos últimos 90 dias) e `geral/malha` › ListarEstruturas, com o
// ConsultarEstrutura só para o produto que a lista mandar sem os itens. O
// ConsultarOrdemProducao não é chamado: a lista já traz os mesmos campos
// (documentação pública, 08/12/2026), e uma consulta por ordem multiplicaria
// as chamadas sem trazer nada novo. Nada volta para o Omie.
//
// O saldo do "Falta comprar" é o do espelho do estoque (`OmieStockPosition`):
// a Produção não lê o estoque de novo.
//
// Uma leitura por vez por empresa: quem pede no meio recebe a que já está
// andando. O botão espera um minuto depois da última (a mesma consulta em
// menos de 60 s não traz dado no Omie).

import { getPrisma } from "@/lib/prisma";
import { saoPauloParts } from "@/lib/agenda";
import { inicioDoDiaEmSaoPaulo } from "@/lib/ia/chat/regras";
import { ErroDoOmie } from "./cliente";
import { ehPaginaVazia } from "./emissao";
import { contaDaEmpresa } from "./emissaoServidor";
import { dataParaOOmie } from "./estoque";
import { chamarOmieNaFila, pausaPedidaPeloOmie } from "./fila";
import { INTERVALO_DO_OMIE_MS, type ComoComecou } from "./atualizacaoDoEstoque";
import { DIAS_DAS_CONCLUIDAS, lerEstrutura, lerPaginaDeEstruturas, lerPaginaDeOrdens, type EstruturaDoProduto, type NomeDoProduto, type OrdemDeProducao } from "./producao";

type Credencial = Parameters<typeof chamarOmieNaFila>[0];

/** O `ListarOrdemProducao` devolve no máximo 100 por página (documentação). */
const ORDENS_POR_PAGINA = 100;
/** Páginas de ordens em cada passada (em aberto e concluídas): até 3.000 ordens cada. */
const MAXIMO_DE_PAGINAS_DE_ORDENS = 30;
/** O `ListarEstruturas` devolve no máximo 50 por página (documentação). */
const ESTRUTURAS_POR_PAGINA = 50;
/** Até 3.000 produtos com estrutura. */
const MAXIMO_DE_PAGINAS_DE_ESTRUTURAS = 60;
/** Produtos que a lista mandou sem os itens e que a leitura consulta um a um. */
const MAXIMO_DE_CONSULTAS_DE_ESTRUTURA = 40;
/** O prazo da leitura inteira, em segundo plano. */
export const PRAZO_DA_LEITURA_MS = 10 * 60_000;
const PRAZO_DA_CHAMADA_MS = 30_000;
/** "lendo" mais velho que isso é leitura que morreu com o processo (deploy, reinício). */
const LEITURA_PRESA_MS = PRAZO_DA_LEITURA_MS + 5 * 60_000;
/** Empresas lidas por chamada do cron, de madrugada. */
const EMPRESAS_POR_RODADA = 4;

export type Gatilho = ComoComecou;

/** O que a tela precisa saber da leitura da empresa. */
export type SituacaoDaLeituraDaProducao = {
  lendo: boolean;
  comecouEm: Date | null;
  /** O início da última leitura que deu certo — a hora dos números na tela. */
  lidaEm: Date | null;
  /** O fim da leitura mais recente que terminou, tenha dado certo ou não. */
  terminouEm: Date | null;
  /** A última leitura falhou (as ordens na tela, se houver, são as anteriores). */
  erro: string | null;
  cortada: boolean;
  gatilho: Gatilho;
};

/** O espelho da empresa para a tela. */
export type EspelhoDaProducao = {
  /** `null`: a empresa nunca foi lida. */
  leitura: SituacaoDaLeituraDaProducao | null;
  ordens: OrdemDeProducao[];
  estruturas: EstruturaDoProduto[];
  /** O código e a descrição dos produtos das ordens, das estruturas e do estoque já lidos. */
  nomes: Map<string, NomeDoProduto>;
  /** O saldo de cada produto na última leitura do estoque, somado nos locais. */
  saldos: Map<string, number | null>;
  /** O estoque da empresa já foi lido alguma vez (sem ele, o "Falta comprar" não tem saldo). */
  estoqueLidoEm: Date | null;
};

export type ResultadoDaLeitura = { ok: true; ordens: number; estruturas: number } | { ok: false; erro: string };

export type PedidoDeLeitura =
  | { ok: true; jaLendo: boolean; leitura: Promise<ResultadoDaLeitura> }
  | { ok: false; erro: string; semConta?: boolean };

const emAndamento = new Map<string, Promise<ResultadoDaLeitura>>();

/** Só para teste. */
export function esquecerLeiturasDaProducao(): void {
  emAndamento.clear();
}

class PrazoDaLeitura extends Error {
  constructor() {
    super(`O Omie não terminou de mandar a produção em ${PRAZO_DA_LEITURA_MS / 60_000} minutos. As ordens anteriores continuam na tela; tente de novo mais tarde.`);
  }
}

function restanteDoPrazo(limite: number): number {
  const restante = limite - Date.now();
  if (restante <= 0) throw new PrazoDaLeitura();
  return Math.min(PRAZO_DA_CHAMADA_MS, restante);
}

/**
 * Lista sem nada. A documentação diz que o `ListarOrdemProducao` sem ordem que
 * atenda ao filtro "recusa a listagem" em vez de devolver lista vazia; a
 * mensagem exata NÃO FOI CONFERIDA numa resposta real — vale a do estoque
 * ("Não existem registros para a página [1]!") e as frases de "nenhum
 * encontrado".
 */
export function semRegistros(err: unknown): boolean {
  if (ehPaginaVazia(err)) return true;
  return err instanceof ErroDoOmie && /(nenhum[a]?\s.*encontrad|n[aã]o\s+(foi|foram)\s+encontrad|n[aã]o\s+h[aá]\s+registros)/i.test(err.message);
}

type LidoDoOmie = { ordens: OrdemDeProducao[]; estruturas: EstruturaDoProduto[]; cortada: boolean };

function somarDias(key: string, dias: number): string {
  const d = new Date(`${key}T12:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

async function lerOrdens(cred: Credencial, filtro: Record<string, unknown>, limite: number): Promise<{ ordens: OrdemDeProducao[]; cortada: boolean }> {
  const ordens: OrdemDeProducao[] = [];
  for (let pagina = 1; pagina <= MAXIMO_DE_PAGINAS_DE_ORDENS; pagina++) {
    let corpo: unknown;
    try {
      corpo = await chamarOmieNaFila(
        cred,
        "produtos/op",
        "ListarOrdemProducao",
        { pagina, registros_por_pagina: ORDENS_POR_PAGINA, apenas_importado_api: "N", ...filtro },
        { timeoutMs: restanteDoPrazo(limite) }
      );
    } catch (err) {
      if (semRegistros(err)) break;
      if (Date.now() >= limite) throw new PrazoDaLeitura();
      throw err;
    }
    const lida = lerPaginaDeOrdens(corpo);
    ordens.push(...lida.ordens);
    if (pagina >= lida.totalDePaginas) return { ordens, cortada: false };
  }
  return { ordens, cortada: ordens.length >= ORDENS_POR_PAGINA * MAXIMO_DE_PAGINAS_DE_ORDENS };
}

async function lerEstruturas(cred: Credencial, limite: number): Promise<{ estruturas: EstruturaDoProduto[]; cortada: boolean }> {
  const estruturas: EstruturaDoProduto[] = [];
  const semItens: string[] = [];
  let cortada = true;
  for (let pagina = 1; pagina <= MAXIMO_DE_PAGINAS_DE_ESTRUTURAS; pagina++) {
    let corpo: unknown;
    try {
      corpo = await chamarOmieNaFila(cred, "geral/malha", "ListarEstruturas", { nPagina: pagina, nRegPorPagina: ESTRUTURAS_POR_PAGINA }, { timeoutMs: restanteDoPrazo(limite) });
    } catch (err) {
      if (semRegistros(err)) {
        cortada = false;
        break;
      }
      if (Date.now() >= limite) throw new PrazoDaLeitura();
      throw err;
    }
    const lida = lerPaginaDeEstruturas(corpo);
    for (const e of lida.estruturas) {
      if (e.itensVieram) estruturas.push(e);
      else semItens.push(e.produtoId);
    }
    if (pagina >= lida.totalDePaginas) {
      cortada = false;
      break;
    }
  }

  // A lista sem os itens de um produto: o ConsultarEstrutura dele, com teto.
  // Um produto que falhar fica sem estrutura (a tela conta a ordem como "sem
  // estrutura"), sem derrubar a leitura.
  for (const produtoId of semItens.slice(0, MAXIMO_DE_CONSULTAS_DE_ESTRUTURA)) {
    try {
      const corpo = await chamarOmieNaFila(cred, "geral/malha", "ConsultarEstrutura", { idProduto: Number(produtoId) }, { timeoutMs: restanteDoPrazo(limite) });
      const lida = lerEstrutura(corpo);
      if (lida && lida.itens.length > 0) estruturas.push(lida);
    } catch (err) {
      if (err instanceof PrazoDaLeitura || pausaPedidaPeloOmie(err)) throw err;
    }
  }
  return { estruturas, cortada: cortada || semItens.length > MAXIMO_DE_CONSULTAS_DE_ESTRUTURA };
}

async function lerDoOmie(cred: Credencial, agora: Date, limite: number): Promise<LidoDoOmie> {
  const hoje = saoPauloParts(agora).dateKey;
  const abertas = await lerOrdens(cred, { cConcluida: "N" }, limite);
  const concluidas = await lerOrdens(cred, { dDtConclusaoDe: dataParaOOmie(somarDias(hoje, -(DIAS_DAS_CONCLUIDAS - 1))), dDtConclusaoAte: dataParaOOmie(hoje) }, limite);
  // A mesma ordem nas duas passadas (a data de conclusão planejada cai na janela): vale uma.
  const porId = new Map<string, OrdemDeProducao>();
  for (const o of [...abertas.ordens, ...concluidas.ordens]) porId.set(o.id, o);
  const estruturas = await lerEstruturas(cred, limite);
  return { ordens: [...porId.values()], estruturas: estruturas.estruturas, cortada: abertas.cortada || concluidas.cortada || estruturas.cortada };
}

const LOTE = 1000;
const dataDoBanco = (key: string | null) => (key ? new Date(`${key}T00:00:00.000Z`) : null);

async function gravar(tenantId: string, companyId: string, lido: LidoDoOmie, agora: Date, terminouEm: Date): Promise<void> {
  const prisma = getPrisma();
  const linhasDaEstrutura = lido.estruturas.flatMap((e) =>
    e.itens.map((i) => ({
      tenantId,
      companyId,
      omieProductId: e.produtoId,
      productCode: e.codigo,
      productDescription: e.descricao,
      productUnit: e.unidade,
      productFamily: e.familia,
      omieItemId: i.id.slice(0, 40),
      omieComponentId: i.componenteId,
      componentCode: i.codigo,
      componentDescription: i.descricao,
      componentUnit: i.unidade,
      quantity: i.quantidade,
      lossPercent: i.perda,
      fetchedAt: agora,
    }))
  );
  await prisma.$transaction(
    async (tx) => {
      await tx.omieProductionOrder.deleteMany({ where: { tenantId, companyId } });
      for (let i = 0; i < lido.ordens.length; i += LOTE) {
        await tx.omieProductionOrder.createMany({
          data: lido.ordens.slice(i, i + LOTE).map((o) => ({
            tenantId,
            companyId,
            omieOrderId: o.id,
            number: o.numero,
            omieProductId: o.produtoId,
            quantity: o.quantidade,
            stage: o.etapaDoOmie,
            concluded: o.concluida,
            forecastDate: dataDoBanco(o.previsao),
            startDate: dataDoBanco(o.inicio),
            concludedDate: dataDoBanco(o.concluidaEm),
            includedDate: dataDoBanco(o.incluidaEm),
            omieLocationId: o.local,
            reserved: o.reservada,
            notes: o.observacao,
            fetchedAt: agora,
          })),
          skipDuplicates: true,
        });
      }
      await tx.omieProductStructureItem.deleteMany({ where: { tenantId, companyId } });
      for (let i = 0; i < linhasDaEstrutura.length; i += LOTE) {
        await tx.omieProductStructureItem.createMany({ data: linhasDaEstrutura.slice(i, i + LOTE), skipDuplicates: true });
      }
      await tx.omieProductionRead.update({
        where: { companyId },
        data: {
          status: "ok",
          finishedAt: terminouEm,
          lastSuccessAt: agora,
          orderCount: lido.ordens.length,
          structureCount: lido.estruturas.length,
          truncated: lido.cortada,
          error: null,
        },
      });
    },
    { timeout: 120_000 }
  );
}

function mensagemDoErro(err: unknown): string {
  if (err instanceof PrazoDaLeitura) return err.message;
  const m = err instanceof ErroDoOmie || err instanceof Error ? err.message : "erro desconhecido";
  return `Não deu para ler a produção no Omie: ${m}`;
}

async function executar(p: { tenantId: string; companyId: string; cred: Credencial; agora: Date }): Promise<ResultadoDaLeitura> {
  const limite = Date.now() + PRAZO_DA_LEITURA_MS;
  try {
    const lido = await lerDoOmie(p.cred, p.agora, limite);
    await gravar(p.tenantId, p.companyId, lido, p.agora, new Date());
    return { ok: true, ordens: lido.ordens.length, estruturas: lido.estruturas.length };
  } catch (err) {
    const erro = mensagemDoErro(err);
    await getPrisma()
      .omieProductionRead.update({ where: { companyId: p.companyId }, data: { status: "erro", finishedAt: new Date(), error: erro.slice(0, 500) } })
      .catch(() => undefined);
    return { ok: false, erro };
  }
}

async function preparar(tenantId: string, companyId: string, gatilho: Gatilho, agora: Date): Promise<{ ok: true; cred: Credencial } | { ok: false; erro: string; semConta?: boolean }> {
  const prisma = getPrisma();
  const [c, anterior] = await Promise.all([
    contaDaEmpresa(tenantId, companyId),
    prisma.omieProductionRead.findUnique({ where: { companyId }, select: { tenantId: true, finishedAt: true } }),
  ]);
  if (anterior && anterior.tenantId !== tenantId) return { ok: false, erro: "Empresa não encontrada." };
  if (!c.ok) {
    if (anterior) await prisma.omieProductionRead.update({ where: { companyId }, data: { status: "erro", finishedAt: agora, error: c.erro.slice(0, 500) } });
    return { ok: false, erro: c.erro, semConta: true };
  }
  if (gatilho === "botao" && anterior?.finishedAt && agora.getTime() - anterior.finishedAt.getTime() < INTERVALO_DO_OMIE_MS) {
    const libera = new Date(anterior.finishedAt.getTime() + INTERVALO_DO_OMIE_MS);
    const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(libera);
    return { ok: false, erro: `O Omie só responde a mesma consulta depois de um minuto. Tente de novo às ${hora}.` };
  }
  await prisma.omieProductionRead.upsert({
    where: { companyId },
    create: { tenantId, companyId, status: "lendo", trigger: gatilho, startedAt: agora },
    update: { status: "lendo", trigger: gatilho, startedAt: agora, error: null },
  });
  return { ok: true, cred: c.conta.cred };
}

/**
 * Pede a leitura da produção da empresa e devolve sem esperar o Omie: a
 * situação já está "lendo" no banco quando esta função volta, e `leitura` é a
 * promessa do fim (que nunca rejeita). Com uma leitura da empresa andando,
 * devolve a mesma.
 */
export function pedirLeituraDaProducao(tenantId: string, companyId: string, gatilho: Gatilho, opcoes: { agora?: Date } = {}): Promise<PedidoDeLeitura> {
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
      void executar({ tenantId, companyId, cred: prep.cred, agora }).then(soltar);
      return { ok: true, jaLendo: false, leitura };
    },
    (err): PedidoDeLeitura => {
      const erro = mensagemDoErro(err);
      soltar({ ok: false, erro });
      return { ok: false, erro };
    }
  );
}

/** Pede e espera o fim — para o cron e os testes. */
export async function lerProducaoDoOmie(tenantId: string, companyId: string, gatilho: Gatilho, opcoes: { agora?: Date } = {}): Promise<ResultadoDaLeitura> {
  const pedido = await pedirLeituraDaProducao(tenantId, companyId, gatilho, opcoes);
  return pedido.ok ? pedido.leitura : { ok: false, erro: pedido.erro };
}

export type ResumoDaMadrugada = { foraDoHorario: true } | { foraDoHorario: false; lidas: { companyId: string; ok: boolean }[] };

/**
 * A rodada da madrugada (pelo cron, a cada 30 minutos, depois do estoque):
 * entre 2h e 6h de Brasília, as empresas cuja última tentativa foi antes de
 * hoje — as que alguém já abriu na Produção. Poucas por rodada.
 */
export async function lerProducoesDaMadrugada(agora = new Date()): Promise<ResumoDaMadrugada> {
  const { hour } = saoPauloParts(agora);
  if (hour < 2 || hour >= 6) return { foraDoHorario: true };
  const inicioDoDia = inicioDoDiaEmSaoPaulo(agora);
  const presa = new Date(agora.getTime() - LEITURA_PRESA_MS);
  const fila = await getPrisma().omieProductionRead.findMany({
    where: {
      AND: [
        { OR: [{ finishedAt: null }, { finishedAt: { lt: inicioDoDia } }] },
        { OR: [{ status: { not: "lendo" } }, { startedAt: { lt: presa } }] },
      ],
    },
    orderBy: { finishedAt: "asc" },
    take: EMPRESAS_POR_RODADA,
    select: { tenantId: true, companyId: true },
  });
  const lidas: { companyId: string; ok: boolean }[] = [];
  for (const e of fila) {
    const r = await lerProducaoDoOmie(e.tenantId, e.companyId, "madrugada", { agora });
    lidas.push({ companyId: e.companyId, ok: r.ok });
  }
  return { foraDoHorario: false, lidas };
}

const numeroOuNulo = (d: { toString(): string } | null) => (d === null ? null : Number(d.toString()));
const chaveDaData = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

/**
 * O espelho da empresa para a tela: a situação da leitura, as ordens, as
 * estruturas, o nome de cada produto e o saldo do estoque já lido. Só o
 * banco — o Omie não é chamado aqui.
 */
export async function espelhoDaProducao(tenantId: string, companyId: string, agora = new Date()): Promise<EspelhoDaProducao> {
  const prisma = getPrisma();
  const [leitura, ordens, itens, produtos, posicoes, leituraDoEstoque] = await Promise.all([
    prisma.omieProductionRead.findFirst({ where: { tenantId, companyId } }),
    prisma.omieProductionOrder.findMany({ where: { tenantId, companyId } }),
    prisma.omieProductStructureItem.findMany({ where: { tenantId, companyId }, orderBy: [{ productDescription: "asc" }, { componentDescription: "asc" }] }),
    prisma.omieStockProduct.findMany({ where: { tenantId, companyId }, select: { omieProductId: true, code: true, description: true, unit: true } }),
    prisma.omieStockPosition.findMany({ where: { tenantId, companyId }, select: { omieProductId: true, code: true, description: true, balance: true } }),
    prisma.omieStockRead.findFirst({ where: { tenantId, companyId }, select: { lastSuccessAt: true } }),
  ]);

  // Os nomes: o cadastro do estoque, por cima a posição, por cima a estrutura (a mais completa).
  const nomes = new Map<string, NomeDoProduto>();
  for (const p of produtos) nomes.set(p.omieProductId, { codigo: p.code, descricao: p.description || p.code, unidade: p.unit });
  const saldos = new Map<string, number | null>();
  for (const p of posicoes) {
    if (!nomes.has(p.omieProductId)) nomes.set(p.omieProductId, { codigo: p.code, descricao: p.description || p.code, unidade: null });
    const saldo = numeroOuNulo(p.balance);
    const antes = saldos.has(p.omieProductId) ? (saldos.get(p.omieProductId) ?? null) : null;
    saldos.set(p.omieProductId, antes === null ? saldo : saldo === null ? antes : antes + saldo);
  }

  const porProduto = new Map<string, EstruturaDoProduto>();
  for (const i of itens) {
    let e = porProduto.get(i.omieProductId);
    if (!e) {
      e = { produtoId: i.omieProductId, codigo: i.productCode, descricao: i.productDescription, unidade: i.productUnit, familia: i.productFamily, itens: [] };
      porProduto.set(i.omieProductId, e);
      nomes.set(i.omieProductId, { codigo: i.productCode, descricao: i.productDescription, unidade: i.productUnit });
    }
    e.itens.push({
      id: i.omieItemId,
      componenteId: i.omieComponentId,
      codigo: i.componentCode,
      descricao: i.componentDescription,
      unidade: i.componentUnit,
      quantidade: numeroOuNulo(i.quantity),
      perda: numeroOuNulo(i.lossPercent),
    });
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
    ordens: ordens.map((o) => ({
      id: o.omieOrderId,
      numero: o.number,
      produtoId: o.omieProductId,
      quantidade: numeroOuNulo(o.quantity),
      etapaDoOmie: o.stage,
      concluida: o.concluded,
      previsao: chaveDaData(o.forecastDate),
      inicio: chaveDaData(o.startDate),
      concluidaEm: chaveDaData(o.concludedDate),
      incluidaEm: chaveDaData(o.includedDate),
      local: o.omieLocationId,
      reservada: o.reserved,
      observacao: o.notes,
    })),
    estruturas: [...porProduto.values()].sort((a, b) => a.descricao.localeCompare(b.descricao, "pt-BR") || a.codigo.localeCompare(b.codigo, "pt-BR")),
    nomes,
    saldos,
    estoqueLidoEm: leituraDoEstoque?.lastSuccessAt ?? null,
  };
}
