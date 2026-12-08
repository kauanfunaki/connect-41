// As notas de entrada do cliente que opera no Omie, só para consulta (08/12/2026,
// módulo 5 do plano do BPO no jeito do Omie, MEL-1150, fase 2: Compras, a parte
// de leitura; FUN-1019 decisão C1).
//
// No Omie, a NF-e do fornecedor chega pelo "Recebimento de NF-e": cada nota
// passa pelas colunas (etapas) até alguém conferir item por item (produto,
// CFOP, parcelas, categoria, local de estoque) e concluir — aí o Omie dá
// entrada no estoque e cria a conta a pagar. Aqui, a tradução das respostas do
// Omie e as regras da tela "Notas a receber". A leitura e o espelho no banco
// estão em `./recebimentosServidor.ts`; o relatório "Compras por categoria",
// em `src/lib/relatorios/comprasPorCategoria.ts`.
//
// Os nomes vêm da documentação pública (app.omie.com.br/api/v1/produtos/
// recebimentonfe/, lida em 03/12 e de novo em 08/12/2026):
// - ListarRecebimentos (`rcbtoListarRequest`): nPagina, nRegistrosPorPagina
//   (até 100), dtEmissaoDe/dtEmissaoAte, dtAltDe/dtAltAte (inclusão ou
//   alteração), cEtapa e cExibirDetalhes ("S" traz os itens, as parcelas, as
//   categorias e o infoCadastro). Resposta: nPagina, nTotalPaginas,
//   nRegistros, nTotalRegistros e `recebimentos[]` (a forma do
//   ConsultarRecebimento).
// - `cabec`: nIdReceb, nIdFornecedor, cRazaoSocial, cNome, cCNPJ_CPF,
//   cChaveNfe, cEtapa, cNumeroNFe, cSerieNFe, cModeloNFe, dEmissaoNFe,
//   nValorNFe, cNaturezaOperacao.
// - `itensRecebimento[]`: `itensCabec` (nIdItem, nIdPedido, nIdProduto,
//   nSequencia, cCodigoProduto, cDescricaoProduto, cIgnorarItem, cNCM, cCFOP,
//   nQtdeNFe, cUnidadeNfe, nPrecoUnit, vTotalItem), `itensAjustes`
//   (cCFOPEntrada) e `itensInfoAdic` (cCategoriaItem, nNumPedCompra).
// - `infoAdicionais` (cCategCompra, dRegistro), `totais` (vTotalProdutos,
//   vTotalNFe), `parcelas.parcelasLista[]` (dVencimento, nValorParcela) e
//   `infoCadastro` (dInc, dRec e as bandeiras cRecebido, cCancelada,
//   cDenegado, cDevolvido).
//
// **Nada disso foi visto numa resposta real** (nenhuma conta do Omie foi
// aberta; a prévia só leitura do #837 ainda não rodou). A leitura é defensiva,
// como a da Produção: número que falta vira nulo e aparece como "—", e o
// registro sem id sai. Pontos que são suposição (NÃO CONFERIDO):
// - que a listagem com cExibirDetalhes "S" traz os itens de toda nota (a que
//   vier sem itens é consultada uma a uma, com teto);
// - o nome do valor da parcela (`nValorParcela`; a documentação do item da
//   parcela não foi lida campo a campo) — sem ele, a parcela sai sem valor;
// - que o dtAltDe pega também a nota incluída (a documentação diz "inclusão ou
//   alteração"); por segurança, a leitura completa roda uma vez por semana;
// - o nome de cada etapa (cEtapa 40–80): é configurado em cada conta e a API
//   não o devolve — a tela mostra "Etapa 40".
//
// Só leitura: o Connect não grava o recebimento no Omie nesta fase. A
// conferência (AlterarRecebimento, AlterarEtapaRecebimento,
// ConcluirRecebimento) espera o fluxo da Amanda (FUN-1019).
//
// Puro.

import { situacaoDoRecebimento as bandeirasDoRecebimento } from "./previaRecebimento";

/** O módulo da tela (`/notas-a-receber`), no BPO, desligado por padrão. */
export const MODULO_NOTAS_A_RECEBER = "bpo_notas_a_receber";

/** A leitura traz as notas emitidas desde 1º de janeiro de tantos anos atrás (o relatório do BPO vai de 2024 a 2026). */
export const ANOS_DA_JANELA = 2;
/** A leitura completa (a janela inteira) roda de tantos em tantos dias; nos outros, só o que mudou. */
export const DIAS_ENTRE_LEITURAS_COMPLETAS = 7;
/** A nota a conferir emitida há mais de tantos dias pede atenção. */
export const DIAS_PARA_NOTA_PARADA = 10;
/** As concluídas que o cartão do resumo conta: as recebidas nos últimos tantos dias. */
export const DIAS_DAS_CONCLUIDAS = 30;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : v && typeof v === "object" ? [v] : []);
/** Objeto, ou o primeiro objeto de uma lista (a documentação chama de lista o que às vezes vem objeto). */
const umObjeto = (v: unknown): Obj => (Array.isArray(v) ? obj(v.find((x) => x && typeof x === "object")) : obj(v));
const texto = (v: unknown): string => (v === null || v === undefined ? "" : String(v).trim());

function numero(v: unknown): number | null {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const t = texto(v);
  if (!t) return null;
  const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t);
  return Number.isFinite(n) ? n : null;
}

/** Id numérico do Omie como texto ("0" e vazio contam como sem id). */
function idDoOmie(v: unknown): string | null {
  const t = texto(v);
  return t && t !== "0" ? t.slice(0, 30) : null;
}

const sim = (v: unknown) => (typeof v === "boolean" ? v : texto(v).toUpperCase() === "S");
const curto = (v: unknown, n: number) => texto(v).slice(0, n) || null;

/** "dd/mm/aaaa" do Omie → "aaaa-mm-dd", ou `null`. */
export function diaDoOmie(v: unknown): string | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto(v));
  if (!m || m[1] === "00" || m[2] === "00" || m[3] === "0000") return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

/** "aaaa-mm-dd" → "dd/mm/aaaa", como o Omie pede. */
export function diaParaOOmie(key: string): string {
  return `${key.slice(8, 10)}/${key.slice(5, 7)}/${key.slice(0, 4)}`;
}

/** Sem acento, sem caixa, espaço colapsado: para comparar na busca. */
function chaveDeTexto(t: string): string {
  return t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

// ─── A situação ─────────────────────────────────────────────────────────────

/**
 * A situação do recebimento pelas bandeiras do `infoCadastro`: concluído
 * (`cRecebido` "S"), cancelado (cancelada ou denegada), devolvido, ou a
 * conferir (nenhuma delas). A nota que veio sem `infoCadastro` (não deveria,
 * com cExibirDetalhes "S") conta como a conferir: é o que pede olho.
 */
export type SituacaoDoRecebimento = "a-conferir" | "concluido" | "cancelado" | "devolvido";

export const SITUACOES_DO_RECEBIMENTO: readonly SituacaoDoRecebimento[] = ["a-conferir", "concluido", "devolvido", "cancelado"];

export const ROTULO_DA_SITUACAO_DO_RECEBIMENTO: Record<SituacaoDoRecebimento, string> = {
  "a-conferir": "A conferir",
  concluido: "Concluída",
  devolvido: "Devolvida",
  cancelado: "Cancelada",
};

export function situacaoDaNota(bruto: unknown): SituacaoDoRecebimento {
  const s = bandeirasDoRecebimento(bruto);
  return s === "concluido" ? "concluido" : s === "cancelado" ? "cancelado" : s === "devolvido" ? "devolvido" : "a-conferir";
}

export const lerSituacaoGravada = (v: string): SituacaoDoRecebimento =>
  (SITUACOES_DO_RECEBIMENTO as readonly string[]).includes(v) ? (v as SituacaoDoRecebimento) : "a-conferir";

/** O nome da etapa: a API não devolve o nome configurado na conta. */
export const rotuloDaEtapa = (etapa: string | null) => (etapa ? `Etapa ${etapa}` : "Sem etapa");

// ─── A resposta do Omie ─────────────────────────────────────────────────────

export type ParcelaDoRecebimento = { vencimento: string | null; centavos: number | null };

export type ItemDoRecebimento = {
  /** `itensCabec.nIdItem`, ou "seq-N" quando não vier. */
  id: string;
  /** `itensCabec.nSequencia` (a posição do item na nota). */
  sequencia: number;
  /** `itensCabec.nIdProduto`: o produto do Omie ligado ao item; nulo enquanto não associado. */
  produtoId: string | null;
  codigo: string;
  descricao: string;
  ncm: string | null;
  cfop: string | null;
  cfopDeEntrada: string | null;
  unidade: string | null;
  quantidade: number | null;
  precoUnitario: number | null;
  /** `vTotalItem`, em reais. */
  valor: number | null;
  /** `itensInfoAdic.cCategoriaItem`: o código da categoria do item. */
  categoria: string | null;
  /** `itensCabec.nIdPedido` (o `nCodPed` do pedido de compra) e `itensInfoAdic.nNumPedCompra`. */
  pedidoId: string | null;
  pedidoNumero: string | null;
  /** `itensCabec.cIgnorarItem` "S": o item não entra no recebimento. */
  ignorado: boolean;
};

export type Recebimento = {
  /** `cabec.nIdReceb`. */
  id: string;
  etapa: string | null;
  situacao: SituacaoDoRecebimento;
  fornecedorId: string | null;
  fornecedor: string;
  /** `cabec.cCNPJ_CPF`, só os dígitos. */
  documento: string | null;
  chave: string | null;
  numero: string;
  serie: string | null;
  modelo: string | null;
  emissao: string | null;
  /** `cabec.nValorNFe` (ou `totais.vTotalNFe`), em reais. */
  valor: number | null;
  totalDosProdutos: number | null;
  natureza: string | null;
  /** `infoAdicionais.cCategCompra`: o código da categoria da compra. */
  categoria: string | null;
  registro: string | null;
  incluidaEm: string | null;
  /** `infoCadastro.dRec`: o dia em que o recebimento foi concluído. */
  recebidaEm: string | null;
  parcelas: ParcelaDoRecebimento[];
  itens: ItemDoRecebimento[];
  /** A resposta trouxe `itensRecebimento` (mesmo vazio). */
  itensVieram: boolean;
};

export function lerItemDoRecebimento(bruto: unknown, posicao: number): ItemDoRecebimento {
  const i = obj(bruto);
  const cabec = umObjeto(i.itensCabec);
  const ajustes = umObjeto(i.itensAjustes);
  const adic = umObjeto(i.itensInfoAdic);
  const sequencia = Math.max(1, Math.round(numero(cabec.nSequencia) ?? posicao + 1));
  const codigo = texto(cabec.cCodigoProduto).slice(0, 60);
  return {
    id: idDoOmie(cabec.nIdItem) ?? `seq-${sequencia}`,
    sequencia,
    produtoId: idDoOmie(cabec.nIdProduto),
    codigo,
    descricao: (texto(cabec.cDescricaoProduto) || codigo || `Item ${sequencia}`).slice(0, 120),
    ncm: curto(cabec.cNCM, 13),
    cfop: curto(cabec.cCFOP, 10),
    cfopDeEntrada: curto(ajustes.cCFOPEntrada, 10),
    unidade: curto(cabec.cUnidadeNfe, 10),
    quantidade: numero(cabec.nQtdeNFe),
    precoUnitario: numero(cabec.nPrecoUnit),
    valor: numero(cabec.vTotalItem),
    categoria: curto(adic.cCategoriaItem, 20),
    pedidoId: idDoOmie(cabec.nIdPedido),
    pedidoNumero: idDoOmie(adic.nNumPedCompra)?.slice(0, 20) ?? null,
    ignorado: sim(cabec.cIgnorarItem),
  };
}

/** Um item de `recebimentos` (ListarRecebimentos) ou a resposta do ConsultarRecebimento. Sem id, sai. */
export function lerRecebimentoDoOmie(bruto: unknown): Recebimento | null {
  const r = obj(bruto);
  const cabec = umObjeto(r.cabec);
  const id = idDoOmie(cabec.nIdReceb);
  if (!id) return null;
  const totais = umObjeto(r.totais);
  const adicionais = umObjeto(r.infoAdicionais);
  const cadastro = umObjeto(r.infoCadastro);
  const parcelas = lista(umObjeto(r.parcelas).parcelasLista).map((p) => {
    const o = obj(p);
    const valor = numero(o.nValorParcela ?? o.nValor);
    return { vencimento: diaDoOmie(o.dVencimento), centavos: valor === null ? null : Math.round(valor * 100) };
  });
  const documento = texto(cabec.cCNPJ_CPF).replace(/\D/g, "");
  return {
    id,
    etapa: curto(cabec.cEtapa, 4),
    situacao: situacaoDaNota(r),
    fornecedorId: idDoOmie(cabec.nIdFornecedor),
    fornecedor: (texto(cabec.cRazaoSocial) || texto(cabec.cNome) || "Fornecedor sem nome").slice(0, 180),
    documento: documento ? documento.slice(0, 14) : null,
    chave: /^\d{44}$/.test(texto(cabec.cChaveNfe)) ? texto(cabec.cChaveNfe) : null,
    numero: (texto(cabec.cNumeroNFe) || id).slice(0, 20),
    serie: curto(cabec.cSerieNFe, 10),
    modelo: curto(cabec.cModeloNFe, 4),
    emissao: diaDoOmie(cabec.dEmissaoNFe),
    valor: numero(cabec.nValorNFe) ?? numero(totais.vTotalNFe),
    totalDosProdutos: numero(totais.vTotalProdutos),
    natureza: curto(cabec.cNaturezaOperacao, 60),
    categoria: curto(adicionais.cCategCompra, 20),
    registro: diaDoOmie(adicionais.dRegistro),
    incluidaEm: diaDoOmie(cadastro.dInc),
    recebidaEm: diaDoOmie(cadastro.dRec),
    parcelas,
    itens: lista(r.itensRecebimento).map(lerItemDoRecebimento),
    itensVieram: "itensRecebimento" in r,
  };
}

/** Uma página do ListarRecebimentos: os recebimentos e quantas páginas há. */
export function lerPaginaDeRecebimentos(corpo: unknown): { recebimentos: Recebimento[]; totalDePaginas: number } {
  const o = obj(corpo);
  const paginas = Number(o.nTotalPaginas ?? 1);
  return {
    recebimentos: lista(o.recebimentos)
      .map(lerRecebimentoDoOmie)
      .filter((r): r is Recebimento => r !== null),
    totalDePaginas: Number.isFinite(paginas) && paginas > 0 ? paginas : 1,
  };
}

// ─── A leitura: a janela e o modo ───────────────────────────────────────────

/** O primeiro dia da janela da leitura: 1º de janeiro de `ANOS_DA_JANELA` anos atrás. */
export function inicioDaJanela(hojeKey: string): string {
  return `${Number(hojeKey.slice(0, 4)) - ANOS_DA_JANELA}-01-01`;
}

/** A leitura completa: nunca houve uma, ou a última é de uma semana ou mais. */
export function precisaDeLeituraCompleta(ultimaCompleta: Date | null, agora: Date): boolean {
  return !ultimaCompleta || agora.getTime() - ultimaCompleta.getTime() >= DIAS_ENTRE_LEITURAS_COMPLETAS * 86_400_000;
}

/**
 * O filtro do ListarRecebimentos. Completa: as notas emitidas na janela. Só o
 * que mudou: as incluídas ou alteradas desde o dia anterior à última leitura
 * que deu certo (o dia a mais cobre o fuso e a leitura que pegou o meio do dia).
 */
export function filtroDaLeitura(
  modo: { completa: true; hojeKey: string } | { completa: false; hojeKey: string; desdeKey: string }
): Record<string, string> {
  if (modo.completa) return { dtEmissaoDe: diaParaOOmie(inicioDaJanela(modo.hojeKey)), dtEmissaoAte: diaParaOOmie(modo.hojeKey) };
  return { dtAltDe: diaParaOOmie(modo.desdeKey), dtAltAte: diaParaOOmie(modo.hojeKey) };
}

/** "aaaa-mm-dd" menos `dias`. */
export function diasAntes(key: string, dias: number): string {
  const d = new Date(`${key}T12:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() - dias);
  return d.toISOString().slice(0, 10);
}

/** Dias inteiros de "aaaa-mm-dd" até `hojeKey`. */
export function diasEntre(deKey: string, hojeKey: string): number {
  return Math.round((Date.parse(`${hojeKey}T12:00:00Z`) - Date.parse(`${deKey}T12:00:00Z`)) / 86_400_000);
}

// ─── A conta em dobro (a trava do #838) ─────────────────────────────────────

/**
 * A mesma nota no acervo do Fiscal, pela chave de acesso: quantas contas a
 * pagar o Connect lançou por ela (as do botão "Lançar" da ficha, que não vêm
 * do Omie — sem `omieTitleId`), fora as canceladas.
 */
export type NotaNoAcervo = { documentoId: string; contasDoConnect: number };

export type AvisoDeDobro = { tom: "perigo" | "atencao"; texto: string };

/**
 * O aviso de conta que sairia em dobro (FUN-1019, C3, trava do #838). Desde a
 * trava, a nota de compra de empresa lida do Omie não se lança mais no
 * Connect: a conta nasce no Omie ao concluir o recebimento e a leitura do
 * financeiro a traz. A nota lançada antes da trava (ou antes de a empresa
 * ligar a leitura) ficou com uma conta do Connect — e o recebimento concluído
 * no Omie cria outra. Na empresa que já virou, o Omie não é lido: sem aviso.
 */
export function avisoDeContaEmDobro(situacao: SituacaoDoRecebimento, noAcervo: NotaNoAcervo | null, empresaLidaDoOmie: boolean): AvisoDeDobro | null {
  if (!empresaLidaDoOmie || !noAcervo || noAcervo.contasDoConnect === 0) return null;
  if (situacao === "a-conferir") {
    return {
      tom: "perigo",
      texto:
        "Esta nota já tem conta a pagar lançada no Connect, pela nota que chegou pelo SPED. Ao concluir o recebimento no Omie, o Omie cria outra conta e a leitura traz para cá: a conta sairia em dobro. Estorne a conta do Connect antes de concluir.",
    };
  }
  if (situacao === "concluido") {
    return {
      tom: "atencao",
      texto: "Esta nota tem conta a pagar lançada no Connect pela nota do SPED, e o recebimento já foi concluído no Omie, que cria a dele. Confira em Contas a pagar se a conta não está em dobro.",
    };
  }
  return null;
}

// ─── A tela ─────────────────────────────────────────────────────────────────

export type NotaNaTela = Recebimento & {
  /** Dias desde a emissão (nulo sem emissão). */
  dias: number | null;
  /** A conferir há mais de `DIAS_PARA_NOTA_PARADA` dias. */
  parada: boolean;
  /** Itens que entram no recebimento e ainda não estão ligados a produto do Omie. */
  semProduto: number;
  /** Os pedidos de compra ligados aos itens: o número e se ainda está entre os em aberto lidos. */
  pedidos: { id: string | null; numero: string; emAberto: boolean }[];
  aviso: AvisoDeDobro | null;
  /** A nota também está no acervo do Fiscal (pelo SPED ou pelo Omie). */
  noAcervo: NotaNoAcervo | null;
};

export type ContextoDasNotas = {
  hojeKey: string;
  /** Pela chave de acesso. */
  acervo: ReadonlyMap<string, NotaNoAcervo>;
  empresaLidaDoOmie: boolean;
  /** Os pedidos de compra em aberto lidos (`purchaseOrder`): o `nCodPed` → o número da tela do Omie. */
  pedidosEmAberto: ReadonlyMap<string, string>;
};

const ORDEM_DA_SITUACAO = new Map(SITUACOES_DO_RECEBIMENTO.map((s, i) => [s, i]));

/**
 * As notas como a tela mostra: a fila a conferir primeiro, da mais antiga para
 * a mais nova (quem chega antes é conferido antes), depois as outras, da mais
 * nova para a mais antiga.
 */
export function notasNaTela(recebimentos: readonly Recebimento[], ctx: ContextoDasNotas): NotaNaTela[] {
  const notas = recebimentos.map((r): NotaNaTela => {
    const dias = r.emissao ? Math.max(0, diasEntre(r.emissao, ctx.hojeKey)) : null;
    const pedidos = new Map<string, { id: string | null; numero: string; emAberto: boolean }>();
    for (const i of r.itens) {
      if (!i.pedidoId && !i.pedidoNumero) continue;
      const doEspelho = i.pedidoId ? ctx.pedidosEmAberto.get(i.pedidoId) : undefined;
      const numeroDoPedido = doEspelho ?? i.pedidoNumero ?? i.pedidoId!;
      pedidos.set(i.pedidoId ?? `n:${numeroDoPedido}`, { id: i.pedidoId, numero: numeroDoPedido, emAberto: doEspelho !== undefined });
    }
    const noAcervo = r.chave ? (ctx.acervo.get(r.chave) ?? null) : null;
    return {
      ...r,
      dias,
      parada: r.situacao === "a-conferir" && dias !== null && dias > DIAS_PARA_NOTA_PARADA,
      semProduto: r.itens.filter((i) => !i.ignorado && !i.produtoId).length,
      pedidos: [...pedidos.values()],
      aviso: avisoDeContaEmDobro(r.situacao, noAcervo, ctx.empresaLidaDoOmie),
      noAcervo,
    };
  });
  return notas.sort((a, b) => {
    const s = ORDEM_DA_SITUACAO.get(a.situacao)! - ORDEM_DA_SITUACAO.get(b.situacao)!;
    if (s !== 0) return s;
    const ea = a.emissao ?? "9999-99-99";
    const eb = b.emissao ?? "9999-99-99";
    const porData = a.situacao === "a-conferir" ? ea.localeCompare(eb) : eb.localeCompare(ea);
    return porData || a.numero.localeCompare(b.numero, "pt-BR", { numeric: true }) || a.id.localeCompare(b.id);
  });
}

/** O alerta da faixa "Pedem atenção" que também é filtro da lista. */
export type AlertaDasNotas = "dobro" | "sem-produto" | "parada";
const ALERTAS: readonly AlertaDasNotas[] = ["dobro", "sem-produto", "parada"];

export const ROTULO_DO_ALERTA: Record<AlertaDasNotas, string> = {
  dobro: "Conta em dobro",
  "sem-produto": "Item sem produto do Omie",
  parada: `A conferir há mais de ${DIAS_PARA_NOTA_PARADA} dias`,
};

const temAlerta = (n: NotaNaTela, a: AlertaDasNotas) =>
  a === "dobro" ? n.aviso !== null : a === "sem-produto" ? n.situacao === "a-conferir" && n.semProduto > 0 : n.parada;

export type RecorteDasNotas = {
  /** A aba da situação; vazio na URL é "a-conferir", o padrão da tela. */
  situacao: SituacaoDoRecebimento | "todas";
  etapa: string | null;
  alerta: AlertaDasNotas | null;
};

export function lerRecorteDasNotas(p: { situacao?: string; etapa?: string; alerta?: string }): RecorteDasNotas {
  const s = p.situacao ?? "";
  return {
    situacao: s === "todas" ? "todas" : (SITUACOES_DO_RECEBIMENTO as readonly string[]).includes(s) ? (s as SituacaoDoRecebimento) : "a-conferir",
    etapa: p.etapa && /^\w{1,4}$/.test(p.etapa) ? p.etapa : null,
    alerta: (ALERTAS as readonly string[]).includes(p.alerta ?? "") ? (p.alerta as AlertaDasNotas) : null,
  };
}

/**
 * O recorte: a situação, a etapa e o alerta. A conta em dobro também aparece
 * na nota concluída: o atalho dela leva junto a situação "todas".
 */
export function recortarNotas(notas: readonly NotaNaTela[], r: RecorteDasNotas): NotaNaTela[] {
  return notas.filter((n) => {
    if (r.situacao !== "todas" && n.situacao !== r.situacao) return false;
    if (r.etapa && n.etapa !== r.etapa) return false;
    if (r.alerta && !temAlerta(n, r.alerta)) return false;
    return true;
  });
}

/** A busca: número da nota, fornecedor (nome ou CNPJ), chave, produto ou número do pedido. */
export function buscarNotas(notas: readonly NotaNaTela[], q: string): NotaNaTela[] {
  const k = chaveDeTexto(q);
  if (!k) return [...notas];
  const digitos = q.replace(/\D/g, "");
  return notas.filter(
    (n) =>
      chaveDeTexto(n.numero).includes(k) ||
      chaveDeTexto(n.fornecedor).includes(k) ||
      (digitos.length >= 4 && ((n.documento ?? "").includes(digitos) || (n.chave ?? "").includes(digitos))) ||
      n.pedidos.some((p) => chaveDeTexto(p.numero).includes(k)) ||
      n.itens.some((i) => chaveDeTexto(i.descricao).includes(k) || chaveDeTexto(i.codigo).includes(k))
  );
}

export type TotalDeNotas = { n: number; centavos: number };
const somar = (t: TotalDeNotas, n: Pick<NotaNaTela, "valor">) => {
  t.n += 1;
  t.centavos += Math.round((n.valor ?? 0) * 100);
};

export type ResumoDasNotas = {
  aConferir: TotalDeNotas;
  /** A fila a conferir por etapa, na ordem do código — as colunas do Omie. */
  porEtapa: ({ etapa: string | null } & TotalDeNotas)[];
  /** Concluídas nos últimos `DIAS_DAS_CONCLUIDAS` dias (pela data do recebimento, ou a emissão). */
  concluidas: TotalDeNotas;
  alertas: Record<AlertaDasNotas, number>;
};

export function resumoDasNotas(notas: readonly NotaNaTela[], hojeKey: string): ResumoDasNotas {
  const aConferir = { n: 0, centavos: 0 };
  const concluidas = { n: 0, centavos: 0 };
  const etapas = new Map<string | null, TotalDeNotas>();
  const alertas: Record<AlertaDasNotas, number> = { dobro: 0, "sem-produto": 0, parada: 0 };
  const desde = diasAntes(hojeKey, DIAS_DAS_CONCLUIDAS - 1);
  for (const n of notas) {
    for (const a of ALERTAS) if (temAlerta(n, a)) alertas[a] += 1;
    if (n.situacao === "a-conferir") {
      somar(aConferir, n);
      const t = etapas.get(n.etapa) ?? { n: 0, centavos: 0 };
      somar(t, n);
      etapas.set(n.etapa, t);
    } else if (n.situacao === "concluido") {
      const dia = n.recebidaEm ?? n.emissao;
      if (dia && dia >= desde) somar(concluidas, n);
    }
  }
  return {
    aConferir,
    porEtapa: [...etapas.entries()]
      .sort(([a], [b]) => (a === null ? 1 : b === null ? -1 : a.localeCompare(b, "pt-BR", { numeric: true })))
      .map(([etapa, t]) => ({ etapa, ...t })),
    concluidas,
    alertas,
  };
}

/** As contagens do painel de Filtros: por situação (as abas) e, dentro da situação escolhida, por etapa. */
export function contagemDasNotas(notas: readonly NotaNaTela[], situacao: RecorteDasNotas["situacao"]) {
  const porSituacao: Record<SituacaoDoRecebimento, number> = { "a-conferir": 0, concluido: 0, devolvido: 0, cancelado: 0 };
  const porEtapa = new Map<string, number>();
  for (const n of notas) {
    porSituacao[n.situacao] += 1;
    if ((situacao === "todas" || n.situacao === situacao) && n.etapa) porEtapa.set(n.etapa, (porEtapa.get(n.etapa) ?? 0) + 1);
  }
  return {
    porSituacao,
    todas: notas.length,
    etapas: [...porEtapa.entries()].sort(([a], [b]) => a.localeCompare(b, "pt-BR", { numeric: true })),
  };
}
