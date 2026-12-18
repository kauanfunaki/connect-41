// A lista dos Arquivos com a setinha ▸ (18/12/2026, MEL-1477, decisão E1): a
// pasta abre embaixo dela as subpastas e os arquivos, recuados, sem sair da
// tela — o modo "Detalhes" do Explorador do Windows. Aqui fica o que não
// depende de tela nem de banco: transformar as pastas abertas numa lista de
// linhas com o nível de cada uma, saber o que ainda falta carregar e o que a
// sessão do navegador guarda.

import type { ArquivoNaTela, FilhosNaTela, PastaNaTela } from "./tela";

/** O que se sabe de uma pasta aberta na lista. */
export type EstadoDaPasta = {
  /** O que já chegou; o "Mostrar mais" junta os arquivos seguintes aqui. */
  filhos: FilhosNaTela | null;
  carregando: boolean;
  erro: string | null;
};

/** O nível de cima da lista: o que a pasta aberta (ou o primeiro nível) mostra. */
export type RaizDaArvore = {
  /** A pasta aberta na tela, ou `null` no primeiro nível. */
  pastaId: string | null;
  subpastas: readonly PastaNaTela[];
  arquivos: readonly ArquivoNaTela[];
  podeMexer: boolean;
  clienteVe: boolean;
};

type Comum = {
  /** 1 no nível de cima (o `aria-level` da linha). */
  nivel: number;
  /** A pasta onde o item está: a aberta, ou uma aberta pela setinha. */
  paiId: string | null;
  /** Pode mexer na pasta onde o item está. */
  podeMexer: boolean;
  /** O cliente vê a pasta onde o item está. */
  clienteVe: boolean;
};

export type LinhaDaArvore =
  | (Comum & { tipo: "pasta"; pasta: PastaNaTela; aberta: boolean; expansivel: boolean })
  | (Comum & { tipo: "arquivo"; arquivo: ArquivoNaTela })
  /** "Carregando “Folha”…", na linha de baixo da pasta que acabou de abrir. */
  | (Comum & { tipo: "carregando"; nome: string })
  | (Comum & { tipo: "erro"; nome: string; erro: string })
  /** "Mostrar mais 47 · Abrir a pasta": a pasta tem mais arquivos que os que vieram. */
  | (Comum & { tipo: "mais"; nome: string; faltam: number; total: number; carregando: boolean });

/** A setinha só aparece na pasta que tem o que mostrar. */
export const temOQueAbrir = (p: Pick<PastaNaTela, "conteudo">) => p.conteudo.arquivos > 0 || p.conteudo.pastas > 0;

/**
 * As linhas da lista, na ordem em que aparecem: cada pasta aberta logo seguida
 * do que tem dentro, um nível abaixo. Em cada nível, as pastas vêm antes dos
 * arquivos, na ordem que o servidor mandou (a da coluna clicada).
 */
export function achatarArvore(raiz: RaizDaArvore, abertas: ReadonlySet<string>, estados: ReadonlyMap<string, EstadoDaPasta>): LinhaDaArvore[] {
  const linhas: LinhaDaArvore[] = [];
  const vistas = new Set<string>();
  const nivelDe = (subpastas: readonly PastaNaTela[], arquivos: readonly ArquivoNaTela[], comum: Comum) => {
    for (const pasta of subpastas) {
      const expansivel = temOQueAbrir(pasta);
      // Uma pasta que aparece duas vezes (movida enquanto a lista estava aberta) não abre de novo: sem laço.
      const aberta = expansivel && abertas.has(pasta.id) && !vistas.has(pasta.id);
      linhas.push({ ...comum, tipo: "pasta", pasta, aberta, expansivel });
      if (!aberta) continue;
      vistas.add(pasta.id);
      const dentro: Comum = { nivel: comum.nivel + 1, paiId: pasta.id, podeMexer: comum.podeMexer, clienteVe: comum.clienteVe };
      const estado = estados.get(pasta.id);
      if (!estado?.filhos) {
        if (estado?.erro) linhas.push({ ...dentro, tipo: "erro", nome: pasta.nome, erro: estado.erro });
        else linhas.push({ ...dentro, tipo: "carregando", nome: pasta.nome });
        continue;
      }
      const f = estado.filhos;
      const deDentro: Comum = { ...dentro, podeMexer: f.podeMexer, clienteVe: f.clienteVe };
      nivelDe(f.subpastas, f.arquivos, deDentro);
      const faltam = f.total - f.arquivos.length;
      if (faltam > 0) linhas.push({ ...deDentro, tipo: "mais", nome: pasta.nome, faltam, total: f.total, carregando: estado.carregando });
    }
    for (const arquivo of arquivos) linhas.push({ ...comum, tipo: "arquivo", arquivo });
  };
  nivelDe(raiz.subpastas, raiz.arquivos, { nivel: 1, paiId: raiz.pastaId, podeMexer: raiz.podeMexer, clienteVe: raiz.clienteVe });
  return linhas;
}

/**
 * As pastas abertas que ainda não carregaram e estão à vista (a pasta de cima
 * delas está aberta até o nível de cima). Uma pasta lembrada da sessão que
 * ficou fora do caminho — a pessoa entrou em outra pasta — não é pedida.
 */
export function pastasParaCarregar(raiz: Pick<RaizDaArvore, "subpastas">, abertas: ReadonlySet<string>, estados: ReadonlyMap<string, EstadoDaPasta>): string[] {
  const faltam: string[] = [];
  const vistas = new Set<string>();
  const descer = (subpastas: readonly PastaNaTela[]) => {
    for (const p of subpastas) {
      if (!abertas.has(p.id) || !temOQueAbrir(p) || vistas.has(p.id)) continue;
      vistas.add(p.id);
      const estado = estados.get(p.id);
      if (estado?.filhos) descer(estado.filhos.subpastas);
      else if (!estado?.carregando && !estado?.erro) faltam.push(p.id);
    }
  };
  descer(raiz.subpastas);
  return faltam;
}

/**
 * As pastas que já carregaram e a lista alcança — abertas ou fechadas de novo
 * (o que está dentro delas pode estar marcado): as que se pedem de novo quando
 * a lista muda, para não mostrar o que já saiu dali.
 */
export function pastasCarregadas(raiz: Pick<RaizDaArvore, "subpastas">, estados: ReadonlyMap<string, EstadoDaPasta>): string[] {
  const saida: string[] = [];
  const vistas = new Set<string>();
  const descer = (subpastas: readonly PastaNaTela[]) => {
    for (const p of subpastas) {
      if (vistas.has(p.id)) continue;
      vistas.add(p.id);
      const filhos = estados.get(p.id)?.filhos;
      if (!filhos) continue;
      saida.push(p.id);
      descer(filhos.subpastas);
    }
  };
  descer(raiz.subpastas);
  return saida;
}

/** Na seleção, a pasta e o arquivo se distinguem pela letra: "p:<id>", "a:<id>" (desde a fase 1, MEL-1476). */
export const DA_PASTA = "p:";
export const DO_ARQUIVO = "a:";

/**
 * Onde está cada item que a lista conhece — à vista ou dentro de uma pasta já
 * carregada e fechada de novo —, pela chave da seleção ("p:x", "a:y"). Fechar
 * uma pasta não desmarca o que está dentro (E1), e a seleção se poda só pelo
 * que a lista deixou de conhecer.
 */
export function ondeEstaCadaItem(raiz: RaizDaArvore, estados: ReadonlyMap<string, EstadoDaPasta>): Map<string, string | null> {
  const onde = new Map<string, string | null>();
  const vistas = new Set<string>();
  const descer = (subpastas: readonly PastaNaTela[], arquivos: readonly ArquivoNaTela[], pai: string | null) => {
    for (const a of arquivos) onde.set(DO_ARQUIVO + a.id, pai);
    for (const p of subpastas) {
      onde.set(DA_PASTA + p.id, pai);
      if (vistas.has(p.id)) continue;
      vistas.add(p.id);
      const f = estados.get(p.id)?.filhos;
      if (f) descer(f.subpastas, f.arquivos, p.id);
    }
  };
  descer(raiz.subpastas, raiz.arquivos, raiz.pastaId);
  return onde;
}

/** "em 2 pastas": de quantas pastas diferentes vem a seleção, quando é mais de uma. */
export function alcanceDaSelecao(escolhidos: Iterable<string>, onde: ReadonlyMap<string, string | null>): string | null {
  const pastas = new Set<string | null>();
  for (const k of escolhidos) pastas.add(onde.get(k) ?? null);
  return pastas.size > 1 ? `em ${pastas.size} pastas` : null;
}

/**
 * A pasta `destinoId` recebe o que está sendo arrastado da lista (18/12/2026,
 * MEL-1477, G1)? Não quando é uma das pastas arrastadas, fica dentro de uma
 * delas (subindo pelo `onde`) ou já tem todos os itens.
 */
export function podeReceberArrastados(destinoId: string, chaves: ReadonlySet<string>, onde: ReadonlyMap<string, string | null>): boolean {
  if (chaves.size === 0) return false;
  const vistas = new Set<string>();
  for (let id: string | null | undefined = destinoId; id && !vistas.has(id); id = onde.get(DA_PASTA + id)) {
    vistas.add(id);
    if (chaves.has(DA_PASTA + id)) return false;
  }
  return ![...chaves].every((k) => onde.get(k) === destinoId);
}

/** Quantas pastas abertas a sessão guarda por empresa: o resto é esquecido, das mais antigas. */
export const MAXIMO_DE_ABERTAS = 100;

/** A chave da sessão do navegador: uma lista de pastas abertas por empresa (ou pelas pastas do escritório). */
export const chaveDaExpansao = (escopo: string | null) => `connect.arquivos.abertas.${escopo ?? "escritorio"}`;

/** O que a sessão guardou, conferido: só ids de texto, sem repetir, até `MAXIMO_DE_ABERTAS`. */
export function lerExpansao(texto: string | null): string[] {
  if (!texto) return [];
  try {
    const v: unknown = JSON.parse(texto);
    if (!Array.isArray(v)) return [];
    return [...new Set(v.filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 191))].slice(-MAXIMO_DE_ABERTAS);
  } catch {
    return [];
  }
}
