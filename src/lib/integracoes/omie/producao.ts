// A Produção do cliente que fabrica, só para consulta (08/12/2026, FUN-1227;
// módulo 7 do plano do BPO no jeito do Omie, MEL-1150, fase 4, parte de
// leitura).
//
// No Omie, quem fabrica cadastra a estrutura de cada produto (a receita: as
// matérias-primas, quanto de cada e a perda) e abre ordens de produção;
// concluída a ordem, o produto pronto entra no estoque e a matéria-prima sai.
// Aqui, a tradução das respostas do Omie e as regras da tela — as etapas das
// ordens e o "Falta comprar". A leitura e o espelho no banco estão em
// `./producaoServidor.ts`.
//
// Os nomes vêm da documentação pública, lida em 08/12/2026:
// - `produtos/op` › ListarOrdemProducao (app.omie.com.br/api/v1/produtos/op/):
//   `cadastros[]` com `identificacao` (nCodOP, cNumOP, nCodProduto, nQtde,
//   dDtPrevisao, codigo_local_estoque, cReservado), `infAdicionais` (dDtInicio,
//   dDtConclusao, cEtapa), `observacoes` (cObs) e `outrasInf` (cConcluida,
//   dConclusao, dInclusao); paginação `pagina`/`total_de_paginas`.
// - `geral/malha` › ListarEstruturas e ConsultarEstrutura
//   (app.omie.com.br/api/v1/geral/malha/): `produtosEncontrados[]` com `ident`
//   (idProduto, codProduto, descrProduto, unidProduto, descrFamilia,
//   tipoProduto) e `itens[]` (idMalha, idProdMalha, codProdMalha,
//   descrProdMalha, quantProdMalha, unidProdMalha, percPerdaProdMalha);
//   paginação `nPagina`/`nTotPaginas`.
//
// **Nada disso foi visto numa resposta real** (nenhuma conta do Omie foi
// aberta). A leitura é defensiva, como a do estoque: número que falta vira
// nulo e aparece como "—", e o registro sem id sai. Dois pontos são suposição
// e estão marcados onde valem (NÃO CONFERIDO):
// - o significado de cada `cEtapa` (a documentação lista 10, 20, 30, 40, 60 e
//   80 e diz só que 60 em diante vêm da conclusão);
// - se a perda (`percPerdaProdMalha`) soma na quantidade que a ordem consome.
//
// Só leitura: o Connect não grava a produção no Omie nesta fase. A gravação
// (IncluirOrdemProducao, AlterarOrdemProducao, ConcluirOrdemProducao,
// ReverterOrdemProducao, IncluirEstrutura, AlterarEstrutura) vem depois do
// piloto e da base de gravação (módulo 1 do plano).
//
// Puro.

import { dataDoExtrato } from "./extrato";

/** O módulo da tela (`/producao`), no BPO, desligado por padrão. */
export const MODULO_PRODUCAO_OMIE = "bpo_producao";

/** As ordens concluídas que a leitura traz: as dos últimos 90 dias (as abertas vêm todas). */
export const DIAS_DAS_CONCLUIDAS = 90;

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const lista = (v: unknown): unknown[] => (Array.isArray(v) ? v : v && typeof v === "object" ? [v] : []);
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

/** "S"/"N", true/false: o jeito do Omie de dizer sim. */
function sim(v: unknown): boolean {
  if (typeof v === "boolean") return v;
  return texto(v).toUpperCase() === "S";
}

const paginas = (v: unknown) => {
  const n = Number(v ?? 1);
  return Number.isFinite(n) && n > 0 ? n : 1;
};

/** Sem acento, sem caixa, espaço colapsado: para comparar na busca. */
function chaveDeTexto(t: string): string {
  return t
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

// ─── As ordens de produção ──────────────────────────────────────────────────

export type OrdemDeProducao = {
  /** `identificacao.nCodOP`: o id da ordem no Omie. */
  id: string;
  /** `identificacao.cNumOP`: o número da tela do Omie ("2026/00026"). */
  numero: string;
  /** `identificacao.nCodProduto`: o produto a fabricar (o `codigo_produto` do cadastro). */
  produtoId: string;
  /** `identificacao.nQtde`: quanto fabricar. */
  quantidade: number | null;
  /** `infAdicionais.cEtapa`, como o Omie manda ("10", "20"…). */
  etapaDoOmie: string | null;
  /** `outrasInf.cConcluida`. */
  concluida: boolean;
  /** `identificacao.dDtPrevisao`, "AAAA-MM-DD". */
  previsao: string | null;
  /** `infAdicionais.dDtInicio`. */
  inicio: string | null;
  /** `outrasInf.dConclusao`: o dia em que a conclusão foi registrada. */
  concluidaEm: string | null;
  /** `outrasInf.dInclusao`. */
  incluidaEm: string | null;
  /** `identificacao.codigo_local_estoque`: onde o produto pronto entra. */
  local: string | null;
  /** `identificacao.cReservado`: os itens estão reservados no estoque. */
  reservada: boolean;
  /** `observacoes.cObs`. */
  observacao: string | null;
};

/** Um item de `cadastros` (ListarOrdemProducao) ou a resposta do ConsultarOrdemProducao. Sem id, sai. */
export function lerOrdemDeProducao(item: unknown): OrdemDeProducao | null {
  const o = obj(item);
  const ident = obj(o.identificacao);
  const adicionais = obj(o.infAdicionais);
  const outras = obj(o.outrasInf);
  const id = idDoOmie(ident.nCodOP);
  const produtoId = idDoOmie(ident.nCodProduto);
  if (!id || !produtoId) return null;
  const etapa = texto(adicionais.cEtapa).slice(0, 4);
  const observacao = texto(obj(o.observacoes).cObs);
  return {
    id,
    numero: (texto(ident.cNumOP) || texto(ident.cCodIntOP) || id).slice(0, 30),
    produtoId,
    quantidade: numero(ident.nQtde),
    etapaDoOmie: etapa || null,
    concluida: sim(outras.cConcluida),
    previsao: dataDoExtrato(ident.dDtPrevisao),
    inicio: dataDoExtrato(adicionais.dDtInicio),
    concluidaEm: dataDoExtrato(outras.dConclusao),
    incluidaEm: dataDoExtrato(outras.dInclusao),
    local: idDoOmie(ident.codigo_local_estoque),
    reservada: sim(ident.cReservado),
    observacao: observacao ? observacao.slice(0, 300) : null,
  };
}

/** Uma página do `ListarOrdemProducao`. */
export function lerPaginaDeOrdens(corpo: unknown): { ordens: OrdemDeProducao[]; totalDePaginas: number } {
  const o = obj(corpo);
  const ordens: OrdemDeProducao[] = [];
  for (const i of lista(o.cadastros)) {
    const lida = lerOrdemDeProducao(i);
    if (lida) ordens.push(lida);
  }
  return { ordens, totalDePaginas: paginas(o.total_de_paginas) };
}

/**
 * A etapa da ordem no quadro da tela, como o quadro de ordens do Omie: aberta,
 * em produção ou concluída.
 *
 * NÃO CONFERIDO numa resposta real: a documentação lista as etapas 10, 20, 30,
 * 40, 60 e 80 e só diz que 60 em diante vêm da conclusão. A leitura aqui é:
 * concluída quando o Omie diz `cConcluida` = "S" ou a etapa é 60 ou mais;
 * aberta na etapa 10 (ou sem etapa); em produção nas etapas de 20 a 59. Se a
 * primeira empresa real mostrar outra coisa, é só esta função que muda.
 */
export type EtapaDaOrdem = "aberta" | "em-producao" | "concluida";

export const ETAPAS: readonly { value: EtapaDaOrdem; label: string }[] = [
  { value: "aberta", label: "Aberta" },
  { value: "em-producao", label: "Em produção" },
  { value: "concluida", label: "Concluída" },
];

export function etapaDaOrdem(o: Pick<OrdemDeProducao, "concluida" | "etapaDoOmie">): EtapaDaOrdem {
  const n = Number(o.etapaDoOmie);
  if (o.concluida || (Number.isFinite(n) && n >= 60)) return "concluida";
  if (!o.etapaDoOmie || !Number.isFinite(n) || n < 20) return "aberta";
  return "em-producao";
}

/** Ainda vai consumir matéria-prima: não concluída. */
export function ordemEmAberto(o: Pick<OrdemDeProducao, "concluida" | "etapaDoOmie">): boolean {
  return etapaDaOrdem(o) !== "concluida";
}

/** Passou da previsão sem concluir. `hoje` em "AAAA-MM-DD". */
export function ordemAtrasada(o: Pick<OrdemDeProducao, "concluida" | "etapaDoOmie" | "previsao">, hoje: string): boolean {
  return ordemEmAberto(o) && o.previsao !== null && o.previsao < hoje;
}

const PESO_DA_ETAPA: Record<EtapaDaOrdem, number> = { aberta: 0, "em-producao": 1, concluida: 2 };

/**
 * Na ordem do quadro: abertas, em produção e concluídas; dentro de cada uma,
 * a previsão mais perto primeiro (as concluídas, a mais recente primeiro), e
 * o número no empate.
 */
export function ordenarOrdens<T extends Pick<OrdemDeProducao, "concluida" | "etapaDoOmie" | "previsao" | "concluidaEm" | "numero">>(ordens: readonly T[]): T[] {
  return [...ordens].sort((a, b) => {
    const ea = etapaDaOrdem(a);
    const eb = etapaDaOrdem(b);
    if (ea !== eb) return PESO_DA_ETAPA[ea] - PESO_DA_ETAPA[eb];
    if (ea === "concluida") {
      const ca = a.concluidaEm ?? a.previsao ?? "";
      const cb = b.concluidaEm ?? b.previsao ?? "";
      if (ca !== cb) return cb.localeCompare(ca);
    } else {
      const pa = a.previsao ?? "9999-99-99";
      const pb = b.previsao ?? "9999-99-99";
      if (pa !== pb) return pa.localeCompare(pb);
    }
    return a.numero.localeCompare(b.numero, "pt-BR");
  });
}

// ─── As estruturas do produto ───────────────────────────────────────────────

export type ItemDaEstrutura = {
  /** `idMalha`: o id da linha da estrutura (ou o do componente, se não vier). */
  id: string;
  /** `idProdMalha`: a matéria-prima (o `codigo_produto` do cadastro, o `nCodProd` da posição). */
  componenteId: string;
  codigo: string;
  descricao: string;
  unidade: string | null;
  /** `quantProdMalha`: quanto vai em uma unidade do produto. */
  quantidade: number | null;
  /** `percPerdaProdMalha`, em por cento. */
  perda: number | null;
};

export type EstruturaDoProduto = {
  /** `ident.idProduto`. */
  produtoId: string;
  codigo: string;
  descricao: string;
  unidade: string | null;
  familia: string | null;
  itens: ItemDaEstrutura[];
};

/** Um item de `itens` da estrutura. Sem o componente, sai. */
export function lerItemDaEstrutura(item: unknown, posicao: number): ItemDaEstrutura | null {
  const i = obj(item);
  const componenteId = idDoOmie(i.idProdMalha);
  if (!componenteId) return null;
  const codigo = texto(i.codProdMalha).slice(0, 60);
  return {
    id: idDoOmie(i.idMalha) ?? `${componenteId}-${posicao}`,
    componenteId,
    codigo,
    descricao: (texto(i.descrProdMalha) || codigo || `Produto ${componenteId}`).slice(0, 120),
    unidade: texto(i.unidProdMalha).slice(0, 10) || null,
    quantidade: numero(i.quantProdMalha),
    perda: numero(i.percPerdaProdMalha),
  };
}

/**
 * Um item de `produtosEncontrados` (ListarEstruturas) ou a resposta do
 * ConsultarEstrutura. Sem o id do produto, sai. `itensVieram` diz se a lista
 * trouxe os itens: sem eles, a leitura pede o ConsultarEstrutura do produto.
 */
export function lerEstrutura(item: unknown): (EstruturaDoProduto & { itensVieram: boolean }) | null {
  const e = obj(item);
  const ident = obj(e.ident);
  const produtoId = idDoOmie(ident.idProduto);
  if (!produtoId) return null;
  const codigo = texto(ident.codProduto).slice(0, 60);
  const itens: ItemDaEstrutura[] = [];
  const crus = lista(e.itens);
  crus.forEach((i, n) => {
    const lido = lerItemDaEstrutura(i, n);
    if (lido) itens.push(lido);
  });
  return {
    produtoId,
    codigo,
    descricao: (texto(ident.descrProduto) || codigo || `Produto ${produtoId}`).slice(0, 120),
    unidade: texto(ident.unidProduto).slice(0, 10) || null,
    familia: texto(ident.descrFamilia).slice(0, 80) || null,
    itens,
    itensVieram: crus.length > 0,
  };
}

/** Uma página do `ListarEstruturas`. */
export function lerPaginaDeEstruturas(corpo: unknown): { estruturas: (EstruturaDoProduto & { itensVieram: boolean })[]; totalDePaginas: number } {
  const o = obj(corpo);
  const estruturas: (EstruturaDoProduto & { itensVieram: boolean })[] = [];
  for (const i of lista(o.produtosEncontrados)) {
    const lida = lerEstrutura(i);
    if (lida) estruturas.push(lida);
  }
  return { estruturas, totalDePaginas: paginas(o.nTotPaginas) };
}

/**
 * Quanto do componente uma unidade do produto consome: a quantidade com a
 * perda. NÃO CONFERIDO: a documentação só diz "percentual de perda"; aqui a
 * perda soma (10 com 5 % de perda pede 10,5), como a explosão de materiais
 * costuma fazer. Sem quantidade, nulo.
 */
export function consumoPorUnidade(i: Pick<ItemDaEstrutura, "quantidade" | "perda">): number | null {
  if (i.quantidade === null) return null;
  const perda = i.perda !== null && i.perda > 0 ? i.perda : 0;
  return i.quantidade * (1 + perda / 100);
}

/** As estruturas cujo código ou descrição (do produto ou de um componente) têm todas as palavras da busca. */
export function filtrarEstruturas<T extends Pick<EstruturaDoProduto, "codigo" | "descricao" | "itens">>(estruturas: readonly T[], busca: string): T[] {
  const palavras = chaveDeTexto(busca).split(" ").filter(Boolean);
  if (palavras.length === 0) return [...estruturas];
  return estruturas.filter((e) => {
    const alvo = chaveDeTexto([e.codigo, e.descricao, ...e.itens.flatMap((i) => [i.codigo, i.descricao])].join(" "));
    return palavras.every((p) => alvo.includes(p));
  });
}

// ─── A tela: o nome do produto, os recortes e o "Falta comprar" ─────────────

/** O produto como a tela mostra: da estrutura, ou do cadastro e da posição do estoque já lidos. */
export type NomeDoProduto = { codigo: string; descricao: string; unidade: string | null };

/** Uma ordem com o nome do produto e a etapa já calculada. */
export type OrdemNaTela = OrdemDeProducao & { produto: NomeDoProduto; etapa: EtapaDaOrdem; atrasada: boolean; temEstrutura: boolean };

export function ordensNaTela(ordens: readonly OrdemDeProducao[], nomes: ReadonlyMap<string, NomeDoProduto>, comEstrutura: ReadonlySet<string>, hoje: string): OrdemNaTela[] {
  return ordenarOrdens(ordens).map((o) => ({
    ...o,
    produto: nomes.get(o.produtoId) ?? { codigo: "", descricao: `Produto ${o.produtoId} (fora do cadastro lido)`, unidade: null },
    etapa: etapaDaOrdem(o),
    atrasada: ordemAtrasada(o, hoje),
    temEstrutura: comEstrutura.has(o.produtoId),
  }));
}

/** Os campos do painel de Filtros da aba Ordens. */
export type FiltroDeEtapa = "" | EtapaDaOrdem;
export type FiltroDePrazo = "" | "atrasada" | "sem-estrutura";
export type RecorteDasOrdens = { etapa: FiltroDeEtapa; prazo: FiltroDePrazo };

export function lerRecorteDasOrdens(p: { etapa?: string; prazo?: string }): RecorteDasOrdens {
  const etapa = ETAPAS.find((e) => e.value === p.etapa)?.value ?? "";
  const prazo: FiltroDePrazo = p.prazo === "atrasada" || p.prazo === "sem-estrutura" ? p.prazo : "";
  return { etapa, prazo };
}

function casaComOPrazo(o: Pick<OrdemNaTela, "atrasada" | "temEstrutura" | "etapa">, prazo: FiltroDePrazo): boolean {
  if (prazo === "atrasada") return o.atrasada;
  // A ordem que ainda vai consumir e cuja receita não foi lida: fica fora do Falta comprar.
  if (prazo === "sem-estrutura") return o.etapa !== "concluida" && !o.temEstrutura;
  return true;
}

export function recortarOrdens<T extends Pick<OrdemNaTela, "etapa" | "atrasada" | "temEstrutura">>(ordens: readonly T[], r: RecorteDasOrdens): T[] {
  return ordens.filter((o) => (!r.etapa || o.etapa === r.etapa) && casaComOPrazo(o, r.prazo));
}

/** Busca na aba Ordens: o número da ordem, o código e a descrição do produto. */
export function buscarOrdens<T extends Pick<OrdemNaTela, "numero" | "produto">>(ordens: readonly T[], busca: string): T[] {
  const palavras = chaveDeTexto(busca).split(" ").filter(Boolean);
  if (palavras.length === 0) return [...ordens];
  return ordens.filter((o) => {
    const alvo = chaveDeTexto(`${o.numero} ${o.produto.codigo} ${o.produto.descricao}`);
    return palavras.every((p) => alvo.includes(p));
  });
}

/** Quantas ordens cada opção do painel mostraria. */
export function contagemDasOrdens(ordens: readonly Pick<OrdemNaTela, "etapa" | "atrasada" | "temEstrutura">[]): Record<EtapaDaOrdem | "atrasada" | "sem-estrutura", number> {
  const n = { aberta: 0, "em-producao": 0, concluida: 0, atrasada: 0, "sem-estrutura": 0 };
  for (const o of ordens) {
    n[o.etapa]++;
    if (casaComOPrazo(o, "atrasada")) n.atrasada++;
    if (casaComOPrazo(o, "sem-estrutura")) n["sem-estrutura"]++;
  }
  return n;
}

/**
 * A matéria-prima que as ordens em aberto vão consumir, contra o saldo do
 * estoque do cliente (a última leitura do Estoque do cliente, somada em todos
 * os locais).
 *
 * - Em aberto: aberta ou em produção. NÃO CONFERIDO: a documentação não diz
 *   em que momento a matéria-prima sai do estoque (ao abrir, ao reservar ou ao
 *   concluir); aqui ela só sai na conclusão, e por isso a ordem em produção
 *   ainda conta. Se a empresa baixar ao começar, a falta aparece maior do que é.
 * - Uma camada só: o componente que também é fabricado (tem estrutura) entra
 *   como componente, sem abrir a receita dele.
 * - A ordem sem estrutura lida não entra (a tela conta quantas são).
 */
export type MateriaPrima = {
  componenteId: string;
  codigo: string;
  descricao: string;
  unidade: string | null;
  /** Quanto as ordens em aberto vão consumir, com a perda. */
  precisa: number;
  /** O saldo da última leitura do estoque; `null`: o produto não estava nela. */
  saldo: number | null;
  /** O que falta: o que precisa menos o saldo positivo (nunca menos que zero). */
  falta: number;
  /** As ordens em aberto que pedem este componente. */
  ordens: number;
};

export type SituacaoDaMateria = "falta" | "coberta" | "fora-do-estoque";

export function situacaoDaMateria(m: Pick<MateriaPrima, "saldo" | "falta">): SituacaoDaMateria {
  if (m.saldo === null) return "fora-do-estoque";
  return m.falta > 0 ? "falta" : "coberta";
}

/** Arredonda na casa do Omie (4 casas), para 0,1 + 0,2 não virar falta de 0,0000000001. */
const arredondar = (n: number) => Math.round(n * 10_000) / 10_000;

export function faltaComprar(
  ordens: readonly Pick<OrdemDeProducao, "produtoId" | "quantidade" | "concluida" | "etapaDoOmie">[],
  estruturas: readonly Pick<EstruturaDoProduto, "produtoId" | "itens">[],
  saldoPorProduto: ReadonlyMap<string, number | null>
): MateriaPrima[] {
  const receita = new Map(estruturas.map((e) => [e.produtoId, e.itens]));
  type Acumulado = MateriaPrima & { porOrdem: Set<number> };
  const porComponente = new Map<string, Acumulado>();
  ordens.forEach((o, n) => {
    if (!ordemEmAberto(o) || o.quantidade === null || o.quantidade <= 0) return;
    const itens = receita.get(o.produtoId);
    if (!itens) return;
    for (const i of itens) {
      const porUnidade = consumoPorUnidade(i);
      if (porUnidade === null || porUnidade <= 0) continue;
      let a = porComponente.get(i.componenteId);
      if (!a) {
        a = { componenteId: i.componenteId, codigo: i.codigo, descricao: i.descricao, unidade: i.unidade, precisa: 0, saldo: null, falta: 0, ordens: 0, porOrdem: new Set() };
        porComponente.set(i.componenteId, a);
      }
      a.precisa += o.quantidade * porUnidade;
      a.porOrdem.add(n);
    }
  });
  return [...porComponente.values()]
    .map(({ porOrdem, ...m }) => {
      const precisa = arredondar(m.precisa);
      const saldo = saldoPorProduto.has(m.componenteId) ? (saldoPorProduto.get(m.componenteId) ?? null) : null;
      const disponivel = saldo !== null && saldo > 0 ? saldo : 0;
      return { ...m, precisa, saldo, falta: arredondar(Math.max(0, precisa - disponivel)), ordens: porOrdem.size };
    })
    .sort((a, b) => {
      const peso = (m: MateriaPrima) => ({ falta: 0, "fora-do-estoque": 1, coberta: 2 })[situacaoDaMateria(m)];
      return peso(a) - peso(b) || a.descricao.localeCompare(b.descricao, "pt-BR") || a.codigo.localeCompare(b.codigo, "pt-BR");
    });
}

/** O campo Situação do painel da aba Falta comprar. */
export type FiltroDaMateria = "" | SituacaoDaMateria;

export function lerFiltroDaMateria(v: string | undefined): FiltroDaMateria {
  return v === "falta" || v === "coberta" || v === "fora-do-estoque" ? v : "";
}

export function recortarMaterias<T extends Pick<MateriaPrima, "saldo" | "falta">>(materias: readonly T[], filtro: FiltroDaMateria): T[] {
  return filtro ? materias.filter((m) => situacaoDaMateria(m) === filtro) : [...materias];
}

export function buscarMaterias<T extends Pick<MateriaPrima, "codigo" | "descricao">>(materias: readonly T[], busca: string): T[] {
  const palavras = chaveDeTexto(busca).split(" ").filter(Boolean);
  if (palavras.length === 0) return [...materias];
  return materias.filter((m) => {
    const alvo = chaveDeTexto(`${m.codigo} ${m.descricao}`);
    return palavras.every((p) => alvo.includes(p));
  });
}

/**
 * O resumo acima das abas, no modelo do Estoque do cliente (escolha E1 = A):
 * as ordens por etapa e o que pede atenção (atrasadas, em aberto sem
 * estrutura e matéria-prima faltando).
 */
export type ResumoDaProducao = {
  abertas: number;
  emProducao: number;
  concluidas: number;
  atrasadas: number;
  semEstrutura: number;
  estruturas: number;
  materias: number;
  faltando: number;
  foraDoEstoque: number;
};

export function resumoDaProducao(
  ordens: readonly Pick<OrdemNaTela, "etapa" | "atrasada" | "temEstrutura">[],
  estruturas: number,
  materias: readonly Pick<MateriaPrima, "saldo" | "falta">[]
): ResumoDaProducao {
  const n = contagemDasOrdens(ordens);
  let faltando = 0;
  let foraDoEstoque = 0;
  for (const m of materias) {
    const s = situacaoDaMateria(m);
    if (s === "falta") faltando++;
    if (s === "fora-do-estoque") foraDoEstoque++;
  }
  return {
    abertas: n.aberta,
    emProducao: n["em-producao"],
    concluidas: n.concluida,
    atrasadas: n.atrasada,
    semEstrutura: n["sem-estrutura"],
    estruturas,
    materias: materias.length,
    faltando,
    foraDoEstoque,
  };
}
