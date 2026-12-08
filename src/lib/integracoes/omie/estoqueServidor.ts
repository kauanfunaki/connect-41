// O espelho do estoque do Omie (06/12/2026, MEL-1145, alternativa A do ponto
// 14 dos Ajustes Connect). A tradução das respostas está em ./estoque.ts.
//
// Até aqui (FUN-1001 e BUG-1146) a tela lia o Omie inteiro na hora, guardava a
// leitura em memória por 10 minutos e, a cada deploy, a primeira abertura de
// cada empresa esperava o Omie de novo. Agora a última leitura fica no banco —
// os locais, a posição por produto e local e o cadastro resumido — e a tela lê
// de lá, sempre na hora. A leitura do Omie roda por fora da tela:
//
// - de madrugada, pela rota de cron do Omie que o n8n já chama a cada 30
//   minutos (`/api/cron/omie-notas`): entre 2h e 6h, as empresas que ainda não
//   foram lidas no dia, algumas por chamada;
// - pelo "Atualizar do Omie" (o "Ler de novo" até 08/12/2026), em segundo plano: o botão pede, a tela mostra
//   "lendo…" com a posição anterior à vista, e se atualiza quando termina;
// - na primeira abertura da empresa, que também a põe na fila da madrugada.
//
// Só leitura no Omie (K1/K5): `ListarLocaisEstoque`, `ListarPosEstoque` por
// local e `ListarProdutos`, pela fila (`chamarOmieNaFila`). Nada volta para lá.
//
// Uma leitura por vez por empresa, como no BUG-1146: quem pede no meio recebe
// a que já está andando. A mesma consulta repetida em menos de 60 s não traz
// dado no Omie, por isso o botão espera um minuto depois da última.

import { getPrisma } from "@/lib/prisma";
import { saoPauloParts } from "@/lib/agenda";
import { inicioDoDiaEmSaoPaulo } from "@/lib/ia/chat/regras";
import { ErroDoOmie } from "./cliente";
import { ehPaginaVazia } from "./emissao";
import { contaDaEmpresa } from "./emissaoServidor";
import {
  dataParaOOmie,
  lerPaginaDeLocais,
  lerPaginaDeMovimentos,
  lerPaginaDeProdutos,
  lerPaginaDoEstoque,
  type ItemDoEstoque,
  type LinhaDoEspelho,
  type LocalDoEstoque,
  type MovimentoDoEstoque,
  type ProdutoDoCadastro,
} from "./estoque";
import { chamarOmieNaFila, idDaConta, pausaPedidaPeloOmie } from "./fila";
import { INTERVALO_DO_OMIE_MS } from "./atualizacaoDoEstoque";

type Credencial = Parameters<typeof chamarOmieNaFila>[0];

/**
 * Registros por página do `ListarPosEstoque`. Suposto: a documentação do
 * método não diz o máximo, e 500 é o teto das listagens de cadastro do Omie —
 * não foi conferido numa resposta real (06/12/2026, BUG-1146).
 */
const POSICAO_POR_PAGINA = 500;
/** Páginas de posição numa leitura, somando todos os locais: até 30.000 linhas. */
const MAXIMO_DE_PAGINAS_DA_POSICAO = 60;
/** O Omie aceita até 200 locais por empresa. */
const LOCAIS_POR_PAGINA = 50;
const MAXIMO_DE_PAGINAS_DE_LOCAIS = 4;
/** O `ListarProdutos` devolve no máximo 100 por página (documentação). */
const PRODUTOS_POR_PAGINA = 100;
const MAXIMO_DE_PAGINAS_DE_PRODUTOS = 100;
/** O cadastro resumido muda pouco: relido no máximo uma vez a cada 20 horas. */
const VALIDADE_DO_CADASTRO_MS = 20 * 60 * 60_000;
/** O prazo da leitura inteira, em segundo plano. */
export const PRAZO_DA_LEITURA_MS = 10 * 60_000;
/** O prazo de cada chamada, o mesmo padrão do `chamarOmie`. */
const PRAZO_DA_CHAMADA_MS = 30_000;
/** A mesma consulta em menos de 60 s não traz dado (ajuda do Omie); a tela usa a mesma conta. */
const INTERVALO_MINIMO_MS = INTERVALO_DO_OMIE_MS;
/** "lendo" mais velho que isso é leitura que morreu com o processo (deploy, reinício). */
const LEITURA_PRESA_MS = PRAZO_DA_LEITURA_MS + 5 * 60_000;
/** Empresas lidas por chamada do cron, de madrugada. */
const EMPRESAS_POR_RODADA = 4;

export type Gatilho = "tela" | "botao" | "madrugada";

/** O que a tela precisa saber da leitura da empresa. */
export type SituacaoDaLeitura = {
  /** Há uma leitura andando agora. */
  lendo: boolean;
  comecouEm: Date | null;
  /** A hora da última leitura que deu certo — a da posição na tela. */
  lidaEm: Date | null;
  /**
   * O fim da leitura mais recente que terminou, tenha dado certo ou não
   * (08/12/2026, BUG-1200): o minuto de espera do Omie e a duração da
   * anterior, no "Atualizado há X".
   */
  terminouEm: Date | null;
  /** A data da posição da última leitura que deu certo, "AAAA-MM-DD". */
  dataDaPosicao: string | null;
  /** A última leitura falhou (a posição na tela, se houver, é a anterior). */
  erro: string | null;
  cortada: boolean;
  gatilho: Gatilho;
};

export type EspelhoDaEmpresa = {
  /** `null`: a empresa nunca foi lida. */
  leitura: SituacaoDaLeitura | null;
  locais: LocalDoEstoque[];
  linhas: LinhaDoEspelho[];
};

export type ResultadoDaLeitura = { ok: true; produtos: number; locais: number } | { ok: false; erro: string };

/**
 * `semConta`: a empresa não tem conta do Omie utilizável. `jaLendo`: havia uma
 * leitura andando, e `leitura` é ela.
 */
export type PedidoDeLeitura =
  | { ok: true; jaLendo: boolean; leitura: Promise<ResultadoDaLeitura> }
  | { ok: false; erro: string; semConta?: boolean };

const emAndamento = new Map<string, Promise<ResultadoDaLeitura>>();

/** Só para teste. */
export function esquecerLeiturasEmAndamento(): void {
  emAndamento.clear();
}

class PrazoDaLeitura extends Error {
  constructor() {
    super(`O Omie não terminou de mandar o estoque em ${PRAZO_DA_LEITURA_MS / 60_000} minutos. A posição anterior continua na tela; tente de novo mais tarde.`);
  }
}

/** O lido do Omie, antes de gravar. `produtos` nulo: o cadastro não foi relido. */
type LidoDoOmie = {
  locais: LocalDoEstoque[];
  linhas: (ItemDoEstoque & { local: string })[];
  dataDaPosicao: string;
  cortada: boolean;
  produtos: ProdutoDoCadastro[] | null;
};

function restanteDoPrazo(limite: number): number {
  const restante = limite - Date.now();
  if (restante <= 0) throw new PrazoDaLeitura();
  return Math.min(PRAZO_DA_CHAMADA_MS, restante);
}

async function lerLocais(cred: Credencial, limite: number): Promise<LocalDoEstoque[]> {
  const locais: LocalDoEstoque[] = [];
  for (let pagina = 1; pagina <= MAXIMO_DE_PAGINAS_DE_LOCAIS; pagina++) {
    let corpo: unknown;
    try {
      corpo = await chamarOmieNaFila(cred, "estoque/local", "ListarLocaisEstoque", { nPagina: pagina, nRegPorPagina: LOCAIS_POR_PAGINA }, { timeoutMs: restanteDoPrazo(limite) });
    } catch (err) {
      if (ehPaginaVazia(err)) break;
      throw err;
    }
    const lida = lerPaginaDeLocais(corpo);
    locais.push(...lida.locais);
    if (pagina >= lida.totalDePaginas) break;
  }
  return locais;
}

async function lerCadastro(cred: Credencial, limite: number): Promise<ProdutoDoCadastro[]> {
  const produtos: ProdutoDoCadastro[] = [];
  for (let pagina = 1; pagina <= MAXIMO_DE_PAGINAS_DE_PRODUTOS; pagina++) {
    let corpo: unknown;
    try {
      corpo = await chamarOmieNaFila(
        cred,
        "geral/produtos",
        "ListarProdutos",
        { pagina, registros_por_pagina: PRODUTOS_POR_PAGINA, apenas_importado_api: "N", filtrar_apenas_omiepdv: "N", exibir_caracteristicas: "N" },
        { timeoutMs: restanteDoPrazo(limite) }
      );
    } catch (err) {
      if (ehPaginaVazia(err)) break;
      throw err;
    }
    const lida = lerPaginaDeProdutos(corpo);
    produtos.push(...lida.produtos);
    if (pagina >= lida.totalDePaginas) break;
  }
  return produtos;
}

async function lerDoOmie(cred: Credencial, agora: Date, limite: number, comCadastro: boolean): Promise<LidoDoOmie> {
  const hoje = saoPauloParts(agora).dateKey;

  // Os locais primeiro. Conta sem a lista de locais (erro que não é pausa
  // nem prazo) ainda tem posição: lida sem local, como era até 06/12.
  let locais: LocalDoEstoque[] = [];
  try {
    locais = await lerLocais(cred, limite);
  } catch (err) {
    if (err instanceof PrazoDaLeitura || pausaPedidaPeloOmie(err)) throw err;
    locais = [];
  }
  const ativos = locais.filter((l) => !l.inativo);
  const alvos: (string | null)[] = ativos.length > 0 ? ativos.map((l) => l.id) : [null];

  const porChave = new Map<string, ItemDoEstoque & { local: string }>();
  let dataDaPosicao = hoje;
  let cortada = false;
  let paginasLidas = 0;
  for (const alvo of alvos) {
    for (let pagina = 1; ; pagina++) {
      if (paginasLidas >= MAXIMO_DE_PAGINAS_DA_POSICAO) {
        cortada = true;
        break;
      }
      let corpo: unknown;
      try {
        corpo = await chamarOmieNaFila(
          cred,
          "estoque/consulta",
          "ListarPosEstoque",
          {
            nPagina: pagina,
            nRegPorPagina: POSICAO_POR_PAGINA,
            dDataPosicao: dataParaOOmie(hoje),
            cExibeTodos: "N",
            ...(alvo ? { codigo_local_estoque: Number(alvo) } : {}),
          },
          { timeoutMs: restanteDoPrazo(limite) }
        );
      } catch (err) {
        // "Não existem registros para a página [1]!": local sem produto, não erro.
        if (ehPaginaVazia(err)) break;
        if (Date.now() >= limite) throw new PrazoDaLeitura();
        throw err;
      }
      paginasLidas++;
      const lida = lerPaginaDoEstoque(corpo);
      for (const item of lida.itens) {
        const local = item.local ?? alvo ?? "0";
        porChave.set(`${local}|${item.id}`, { ...item, local });
      }
      if (lida.dataDaPosicao) dataDaPosicao = lida.dataDaPosicao;
      if (pagina >= lida.totalDePaginas) break;
    }
    if (cortada) break;
  }

  // O cadastro é complemento (família e unidade): se falhar, a posição vale
  // assim mesmo e o cadastro anterior fica.
  let produtos: ProdutoDoCadastro[] | null = null;
  if (comCadastro) {
    try {
      produtos = await lerCadastro(cred, limite);
    } catch (err) {
      if (err instanceof PrazoDaLeitura) throw err;
      produtos = null;
    }
  }

  return { locais, linhas: [...porChave.values()], dataDaPosicao, cortada, produtos };
}

const LOTE = 1000;
const dataDoBanco = (key: string) => new Date(`${key}T00:00:00.000Z`);

async function gravar(tenantId: string, companyId: string, lido: LidoDoOmie, agora: Date, terminouEm: Date): Promise<void> {
  const prisma = getPrisma();
  const positionDate = dataDoBanco(lido.dataDaPosicao);
  const produtosDistintos = new Set(lido.linhas.map((l) => l.id)).size;
  await prisma.$transaction(
    async (tx) => {
      await tx.omieStockPosition.deleteMany({ where: { tenantId, companyId } });
      for (let i = 0; i < lido.linhas.length; i += LOTE) {
        await tx.omieStockPosition.createMany({
          data: lido.linhas.slice(i, i + LOTE).map((l) => ({
            tenantId,
            companyId,
            omieLocationId: l.local,
            omieProductId: l.id.slice(0, 30),
            code: l.codigo,
            description: l.descricao,
            balance: l.saldo,
            reserved: l.reservado,
            physical: l.fisico,
            minimum: l.estoqueMinimo,
            pending: l.pendente,
            averageCost: l.cmc,
            positionDate,
            fetchedAt: agora,
          })),
          skipDuplicates: true,
        });
      }
      await tx.omieStockLocation.deleteMany({ where: { tenantId, companyId } });
      if (lido.locais.length > 0) {
        await tx.omieStockLocation.createMany({
          data: lido.locais.map((l) => ({
            tenantId,
            companyId,
            omieLocationId: l.id,
            code: l.codigo,
            description: l.descricao,
            kind: l.tipo,
            isDefault: l.padrao,
            inactive: l.inativo,
            fetchedAt: agora,
          })),
          skipDuplicates: true,
        });
      }
      if (lido.produtos) {
        await tx.omieStockProduct.deleteMany({ where: { tenantId, companyId } });
        for (let i = 0; i < lido.produtos.length; i += LOTE) {
          await tx.omieStockProduct.createMany({
            data: lido.produtos.slice(i, i + LOTE).map((p) => ({
              tenantId,
              companyId,
              omieProductId: p.id,
              code: p.codigo,
              description: p.descricao,
              unit: p.unidade,
              family: p.familia,
              ncm: p.ncm,
              inactive: p.inativo,
              fetchedAt: agora,
            })),
            skipDuplicates: true,
          });
        }
      }
      await tx.omieStockRead.update({
        where: { companyId },
        data: {
          status: "ok",
          finishedAt: terminouEm,
          lastSuccessAt: agora,
          positionDate,
          productCount: produtosDistintos,
          locationCount: lido.locais.filter((l) => !l.inativo).length,
          truncated: lido.cortada,
          error: null,
          ...(lido.produtos ? { productsFetchedAt: agora } : {}),
        },
      });
    },
    { timeout: 120_000 }
  );
}

function mensagemDoErro(err: unknown): string {
  if (err instanceof PrazoDaLeitura) return err.message;
  const m = err instanceof ErroDoOmie || err instanceof Error ? err.message : "erro desconhecido";
  return `Não deu para ler o estoque no Omie: ${m}`;
}

async function executar(p: { tenantId: string; companyId: string; cred: Credencial; agora: Date; comCadastro: boolean }): Promise<ResultadoDaLeitura> {
  const limite = Date.now() + PRAZO_DA_LEITURA_MS;
  try {
    const lido = await lerDoOmie(p.cred, p.agora, limite, p.comCadastro);
    await gravar(p.tenantId, p.companyId, lido, p.agora, new Date());
    return { ok: true, produtos: new Set(lido.linhas.map((l) => l.id)).size, locais: lido.locais.length };
  } catch (err) {
    const erro = mensagemDoErro(err);
    await getPrisma()
      .omieStockRead.update({ where: { companyId: p.companyId }, data: { status: "erro", finishedAt: new Date(), error: erro.slice(0, 500) } })
      .catch(() => undefined);
    return { ok: false, erro };
  }
}

async function preparar(
  tenantId: string,
  companyId: string,
  gatilho: Gatilho,
  agora: Date
): Promise<{ ok: true; cred: Credencial; comCadastro: boolean } | { ok: false; erro: string; semConta?: boolean }> {
  const prisma = getPrisma();
  const [c, anterior] = await Promise.all([
    contaDaEmpresa(tenantId, companyId),
    prisma.omieStockRead.findUnique({ where: { companyId }, select: { tenantId: true, status: true, finishedAt: true, productsFetchedAt: true } }),
  ]);
  if (anterior && anterior.tenantId !== tenantId) return { ok: false, erro: "Empresa não encontrada." };
  if (!c.ok) {
    // A conta sumiu ou desligou: a fila da madrugada não insiste hoje.
    if (anterior) await prisma.omieStockRead.update({ where: { companyId }, data: { status: "erro", finishedAt: agora, error: c.erro.slice(0, 500) } });
    return { ok: false, erro: c.erro, semConta: true };
  }
  if (gatilho === "botao" && anterior?.finishedAt && agora.getTime() - anterior.finishedAt.getTime() < INTERVALO_MINIMO_MS) {
    const libera = new Date(anterior.finishedAt.getTime() + INTERVALO_MINIMO_MS);
    const hora = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }).format(libera);
    return { ok: false, erro: `O Omie só responde a mesma consulta depois de um minuto. Tente de novo às ${hora}.` };
  }
  const comCadastro = !anterior?.productsFetchedAt || agora.getTime() - anterior.productsFetchedAt.getTime() >= VALIDADE_DO_CADASTRO_MS;
  await prisma.omieStockRead.upsert({
    where: { companyId },
    create: { tenantId, companyId, status: "lendo", trigger: gatilho, startedAt: agora },
    update: { status: "lendo", trigger: gatilho, startedAt: agora, error: null },
  });
  return { ok: true, cred: c.conta.cred, comCadastro };
}

/**
 * Pede a leitura do estoque da empresa e devolve sem esperar o Omie: a
 * situação já está "lendo" no banco quando esta função volta, e `leitura` é a
 * promessa do fim (que nunca rejeita). Com uma leitura da empresa andando,
 * devolve a mesma.
 */
export function pedirLeituraDoEstoque(tenantId: string, companyId: string, gatilho: Gatilho, opcoes: { agora?: Date } = {}): Promise<PedidoDeLeitura> {
  const andando = emAndamento.get(companyId);
  if (andando) return Promise.resolve({ ok: true, jaLendo: true, leitura: andando });

  // A vaga é tomada antes de qualquer espera: quem chega no meio da preparação já a encontra.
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
      void executar({ tenantId, companyId, cred: prep.cred, agora, comCadastro: prep.comCadastro }).then(soltar);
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
export async function lerEstoqueDoOmie(tenantId: string, companyId: string, gatilho: Gatilho, opcoes: { agora?: Date } = {}): Promise<ResultadoDaLeitura> {
  const pedido = await pedirLeituraDoEstoque(tenantId, companyId, gatilho, opcoes);
  return pedido.ok ? pedido.leitura : { ok: false, erro: pedido.erro };
}

export type ResumoDaMadrugada = { foraDoHorario: true } | { foraDoHorario: false; lidas: { companyId: string; ok: boolean }[] };

/**
 * A rodada da madrugada (chamada pelo cron a cada 30 minutos): entre 2h e 6h
 * de Brasília, lê as empresas cuja última tentativa foi antes de hoje — as que
 * alguém já abriu na tela, que é quando a linha da leitura nasce. Poucas por
 * rodada, uma depois da outra, para não ocupar a fila do Omie da noite toda.
 */
export async function lerEstoquesDaMadrugada(agora = new Date()): Promise<ResumoDaMadrugada> {
  const { hour } = saoPauloParts(agora);
  if (hour < 2 || hour >= 6) return { foraDoHorario: true };
  const inicioDoDia = inicioDoDiaEmSaoPaulo(agora);
  const presa = new Date(agora.getTime() - LEITURA_PRESA_MS);
  const fila = await getPrisma().omieStockRead.findMany({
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
    const r = await lerEstoqueDoOmie(e.tenantId, e.companyId, "madrugada", { agora });
    lidas.push({ companyId: e.companyId, ok: r.ok });
  }
  return { foraDoHorario: false, lidas };
}

const numeroOuNulo = (d: { toString(): string } | null) => (d === null ? null : Number(d.toString()));
const chaveDaData = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

/**
 * O espelho da empresa para a tela: a situação da leitura, os locais e a
 * posição por produto e local, com a família e a unidade do cadastro. Só o
 * banco — o Omie não é chamado aqui.
 */
export async function espelhoDaEmpresa(tenantId: string, companyId: string, agora = new Date()): Promise<EspelhoDaEmpresa> {
  const prisma = getPrisma();
  const [leitura, locais, posicoes, produtos] = await Promise.all([
    prisma.omieStockRead.findFirst({ where: { tenantId, companyId } }),
    prisma.omieStockLocation.findMany({ where: { tenantId, companyId }, orderBy: [{ isDefault: "desc" }, { description: "asc" }] }),
    prisma.omieStockPosition.findMany({
      where: { tenantId, companyId },
      select: {
        omieLocationId: true,
        omieProductId: true,
        code: true,
        description: true,
        balance: true,
        reserved: true,
        physical: true,
        minimum: true,
        pending: true,
        averageCost: true,
      },
    }),
    prisma.omieStockProduct.findMany({ where: { tenantId, companyId }, select: { omieProductId: true, unit: true, family: true } }),
  ]);
  const cadastro = new Map(produtos.map((p) => [p.omieProductId, p]));
  const linhas: LinhaDoEspelho[] = posicoes.map((p) => {
    const c = cadastro.get(p.omieProductId);
    return {
      id: p.omieProductId,
      codigo: p.code,
      descricao: p.description,
      saldo: numeroOuNulo(p.balance),
      reservado: numeroOuNulo(p.reserved),
      fisico: numeroOuNulo(p.physical),
      estoqueMinimo: numeroOuNulo(p.minimum),
      pendente: numeroOuNulo(p.pending),
      cmc: numeroOuNulo(p.averageCost),
      local: p.omieLocationId,
      unidade: c?.unit ?? null,
      familia: c?.family ?? null,
    };
  });
  return {
    leitura: leitura
      ? {
          lendo: leitura.status === "lendo" && !!leitura.startedAt && agora.getTime() - leitura.startedAt.getTime() < LEITURA_PRESA_MS,
          comecouEm: leitura.startedAt,
          lidaEm: leitura.lastSuccessAt,
          terminouEm: leitura.finishedAt,
          dataDaPosicao: chaveDaData(leitura.positionDate),
          erro: leitura.status === "erro" ? leitura.error : null,
          cortada: leitura.truncated,
          gatilho: (["tela", "botao", "madrugada"].includes(leitura.trigger) ? leitura.trigger : "tela") as Gatilho,
        }
      : null,
    locais: locais.map((l) => ({ id: l.omieLocationId, codigo: l.code, descricao: l.description, tipo: l.kind, padrao: l.isDefault, inativo: l.inactive })),
    linhas,
  };
}

// ─── O extrato do produto (06/12/2026, MEL-1145, passo 3) ───────────────────
//
// O extrato (Kardex) não vai para o banco: é lido na hora, um produto e um
// período por vez, como a tela "Consultar e Movimentar Estoque" do Omie. Uma
// leitura por vez por consulta, e guardada em memória por 2 minutos — abrir a
// gaveta do mesmo produto duas vezes em menos de 60 s pediria a mesma consulta,
// que o Omie recusa ("consumo redundante") e pausa o método por um minuto.

const MOVIMENTOS_POR_PAGINA = 100;
const MAXIMO_DE_PAGINAS_DE_MOVIMENTOS = 5;
const VALIDADE_DO_EXTRATO_MS = 2 * 60_000;
const PRAZO_DO_EXTRATO_MS = 45_000;

export type ExtratoDoProduto = { movimentos: MovimentoDoEstoque[]; cortado: boolean; lidoEm: Date };
export type LeituraDoExtrato = { ok: true; extrato: ExtratoDoProduto } | { ok: false; erro: string; semConta?: boolean };

const extratosGuardados = new Map<string, ExtratoDoProduto>();
const extratosEmAndamento = new Map<string, Promise<ExtratoDoProduto>>();

/** Só para teste. */
export function esquecerExtratos(): void {
  extratosGuardados.clear();
  extratosEmAndamento.clear();
}

async function lerExtratoDoOmie(cred: Credencial, produtoId: string, de: string, ate: string, local: string | null): Promise<ExtratoDoProduto> {
  const limite = Date.now() + PRAZO_DO_EXTRATO_MS;
  const movimentos: MovimentoDoEstoque[] = [];
  let cortado = false;
  for (let pagina = 1; pagina <= MAXIMO_DE_PAGINAS_DE_MOVIMENTOS; pagina++) {
    let corpo: unknown;
    try {
      corpo = await chamarOmieNaFila(
        cred,
        "estoque/consulta",
        "ListarMovimentoEstoque",
        {
          nPagina: pagina,
          nRegPorPagina: MOVIMENTOS_POR_PAGINA,
          idProd: Number(produtoId),
          dDtInicial: dataParaOOmie(de),
          dDtFinal: dataParaOOmie(ate),
          ...(local ? { codigo_local_estoque: Number(local) } : {}),
        },
        { timeoutMs: restanteDoPrazo(limite) }
      );
    } catch (err) {
      if (ehPaginaVazia(err)) break;
      throw err;
    }
    const lida = lerPaginaDeMovimentos(corpo, movimentos.length);
    movimentos.push(...lida.movimentos);
    if (pagina >= lida.totalDePaginas) break;
    if (pagina === MAXIMO_DE_PAGINAS_DE_MOVIMENTOS) cortado = true;
  }
  return { movimentos, cortado, lidoEm: new Date() };
}

/**
 * O extrato de um produto no período ("AAAA-MM-DD"), num local ou em todos.
 * O produto precisa estar no espelho da empresa: é o que prova que o id é
 * dela antes de ir ao Omie.
 */
export async function extratoDoProduto(
  tenantId: string,
  companyId: string,
  produtoId: string,
  periodo: { de: string; ate: string },
  local: string | null,
  agora = new Date()
): Promise<LeituraDoExtrato> {
  if (!/^\d{1,30}$/.test(produtoId) || (local !== null && !/^\d{1,30}$/.test(local))) return { ok: false, erro: "Este produto não tem extrato no Omie." };
  const [c, doEspelho] = await Promise.all([
    contaDaEmpresa(tenantId, companyId),
    getPrisma().omieStockPosition.findFirst({ where: { tenantId, companyId, omieProductId: produtoId }, select: { id: true } }),
  ]);
  if (!c.ok) return { ok: false, erro: c.erro, semConta: true };
  if (!doEspelho) return { ok: false, erro: "Este produto não está na última leitura do estoque desta empresa." };

  const chave = `${idDaConta(c.conta.cred)}|${companyId}|${produtoId}|${local ?? ""}|${periodo.de}|${periodo.ate}`;
  const guardado = extratosGuardados.get(chave);
  if (guardado && agora.getTime() - guardado.lidoEm.getTime() < VALIDADE_DO_EXTRATO_MS) return { ok: true, extrato: guardado };

  let leitura = extratosEmAndamento.get(chave);
  if (!leitura) {
    leitura = lerExtratoDoOmie(c.conta.cred, produtoId, periodo.de, periodo.ate, local).then((e) => {
      extratosGuardados.set(chave, e);
      return e;
    });
    const esta = leitura;
    extratosEmAndamento.set(chave, esta);
    void esta
      .catch(() => undefined)
      .finally(() => {
        if (extratosEmAndamento.get(chave) === esta) extratosEmAndamento.delete(chave);
      });
  }
  try {
    return { ok: true, extrato: await leitura };
  } catch (err) {
    if (err instanceof PrazoDaLeitura) return { ok: false, erro: "O Omie não mandou o extrato a tempo. Tente de novo em alguns minutos." };
    return { ok: false, erro: mensagemDoErro(err).replace("ler o estoque", "ler o extrato") };
  }
}
