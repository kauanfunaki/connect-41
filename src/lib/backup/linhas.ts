// As linhas das abas Cópias e Testes (09/12/2026, FUN-1296). Puro.
//
// O restic guarda três cópias por rodada (o banco, o manifesto e as pastas),
// cada uma com o seu código. A tela mostra uma linha por rodada, como a pessoa
// pensa ("a cópia de terça"), com o banco e as pastas lado a lado; a rodada que
// falhou e não deixou cópia entra na lista também, em vermelho.

import { motivosDaRetencao, pastasQueFaltam, RETENCAO_PADRAO, type MotivoDaRetencao, type Retencao } from "./regras";
import type { RelatorioLido } from "./relatorio";

export type DetalhesDaRodada = RelatorioLido["detalhes"];

/** Lê o JSON `detalhes` gravado; o que não tiver a forma vira o vazio. */
export function lerDetalhes(json: unknown): DetalhesDaRodada {
  const d = (json && typeof json === "object" && !Array.isArray(json) ? json : {}) as Partial<DetalhesDaRodada>;
  return {
    manifesto: d.manifesto && typeof d.manifesto === "object" ? d.manifesto : null,
    volumes: Array.isArray(d.volumes) ? d.volumes.filter((v): v is string => typeof v === "string") : [],
    configuracao: d.configuracao && typeof d.configuracao === "object" ? d.configuracao : null,
    teste: d.teste && typeof d.teste === "object" ? d.teste : null,
    duracaoSeg: typeof d.duracaoSeg === "number" ? d.duracaoSeg : 0,
  };
}

export type CopiaGravada = {
  id: string;
  codigo: string;
  rodada: string | null;
  parte: string;
  tiradaEm: Date;
  tamanho: number | null;
  novo: number | null;
  caminhos: string[];
};

export type RodadaGravada = {
  id: string;
  tipo: string;
  rodada: string;
  iniciadaEm: Date;
  terminadaEm: Date;
  ok: boolean;
  motivo: string | null;
  pedidoId: string | null;
  tamanhoNoDestino: number | null;
  novoNoDestino: number | null;
  detalhes: DetalhesDaRodada;
};

export type LinhaDaCopia =
  | {
      tipo: "copia";
      chave: string;
      rodada: string | null;
      quando: Date;
      motivos: MotivoDaRetencao[];
      banco: { codigo: string; tamanho: number | null } | null;
      pastas: { codigo: string; tamanho: number | null; caminhos: string[]; faltam: string[] } | null;
      manifesto: { codigo: string } | null;
      /** O que a rodada acrescentou ao destino (a soma das partes). */
      novo: number | null;
      duracaoSeg: number | null;
      /** O manifesto da rodada (contagens e última migration), do relatório. */
      contagens: Record<string, number> | null;
      ultimaMigration: string | null;
      versaoDoMysql: string | null;
    }
  | { tipo: "falha"; chave: string; rodada: string; quando: Date; motivo: string | null };

/**
 * As linhas da aba Cópias, da mais nova para a mais velha: uma por rodada com
 * cópia guardada, mais as rodadas de backup que falharam sem deixar cópia.
 */
export function linhasDasCopias(copias: readonly CopiaGravada[], rodadas: readonly RodadaGravada[], reter: Retencao = RETENCAO_PADRAO): LinhaDaCopia[] {
  const porRodada = new Map<string, CopiaGravada[]>();
  for (const c of copias) {
    const chave = c.rodada ?? `sem-rodada:${c.id}`;
    const lista = porRodada.get(chave);
    if (lista) lista.push(c);
    else porRodada.set(chave, [c]);
  }
  // A retenção é por parte (o serviço roda um `forget` por etiqueta): o motivo
  // da linha é o da cópia do banco, ou o das pastas quando a rodada não tem banco.
  const motivosDoBanco = motivosDaRetencao(copias.filter((c) => c.parte === "mysql"), reter);
  const motivosDasPastas = motivosDaRetencao(copias.filter((c) => c.parte === "volumes"), reter);
  const relatorioDaRodada = new Map(rodadas.filter((r) => r.tipo === "backup" && r.ok).map((r) => [r.rodada, r]));

  const linhas: LinhaDaCopia[] = [];
  for (const [chave, partes] of porRodada) {
    const banco = partes.find((p) => p.parte === "mysql") ?? null;
    const pastas = partes.find((p) => p.parte === "volumes") ?? null;
    const manifesto = partes.find((p) => p.parte === "manifesto") ?? null;
    const principal = banco ?? pastas ?? partes[0]!;
    const rodada = principal.rodada;
    const relatorio = rodada ? relatorioDaRodada.get(rodada) : undefined;
    const somaNovo = partes.reduce<number | null>((s, p) => (p.novo === null ? s : (s ?? 0) + p.novo), null);
    linhas.push({
      tipo: "copia",
      chave,
      rodada,
      quando: principal.tiradaEm,
      motivos: (banco ? motivosDoBanco.get(banco.id) : pastas ? motivosDasPastas.get(pastas.id) : undefined) ?? [],
      banco: banco ? { codigo: banco.codigo, tamanho: banco.tamanho } : null,
      pastas: pastas ? { codigo: pastas.codigo, tamanho: pastas.tamanho, caminhos: pastas.caminhos, faltam: pastasQueFaltam(pastas.caminhos) } : null,
      manifesto: manifesto ? { codigo: manifesto.codigo } : null,
      novo: somaNovo ?? relatorio?.novoNoDestino ?? null,
      duracaoSeg: relatorio ? relatorio.detalhes.duracaoSeg : null,
      contagens: relatorio?.detalhes.manifesto?.contagens ?? null,
      ultimaMigration: relatorio?.detalhes.manifesto?.ultima_migration ?? null,
      versaoDoMysql: relatorio?.detalhes.manifesto?.versao ?? null,
    });
  }
  const comCopia = new Set(linhas.flatMap((l) => (l.tipo === "copia" && l.rodada ? [l.rodada] : [])));
  for (const r of rodadas) {
    if (r.tipo !== "backup" || r.ok || comCopia.has(r.rodada)) continue;
    linhas.push({ tipo: "falha", chave: `falha:${r.id}`, rodada: r.rodada, quando: r.terminadaEm, motivo: r.motivo });
  }
  return linhas.sort((a, b) => b.quando.getTime() - a.quando.getTime());
}

export type LinhaDoTeste = {
  id: string;
  quando: Date;
  ok: boolean;
  motivo: string | null;
  /** "Automático" ou o nome de quem pediu. */
  quemPediu: string;
  copiaTestada: string | null;
  tabelas: number | null;
  /** "8 de 8": as contagens que bateram com o manifesto. */
  contagensQueBateram: number;
  contagensConferidas: number;
  problemas: string[];
  duracaoSeg: number;
};

/** As linhas da aba Testes, da mais nova para a mais velha. */
export function linhasDosTestes(rodadas: readonly RodadaGravada[], nomeDoPedido: ReadonlyMap<string, string>): LinhaDoTeste[] {
  return rodadas
    .filter((r) => r.tipo === "teste")
    .map((r) => {
      const t = r.detalhes.teste;
      const contagens = Object.values(t?.contagens ?? {});
      const bateram = contagens.filter((c) => c.obtido !== null && Math.abs(c.obtido - c.esperado) <= Math.max(50, Math.floor(c.esperado / 200))).length;
      return {
        id: r.id,
        quando: r.terminadaEm,
        ok: r.ok,
        motivo: r.motivo,
        quemPediu: r.pedidoId ? (nomeDoPedido.get(r.pedidoId) ?? "Pedido pela tela") : "Automático",
        copiaTestada: t?.snapshot ?? t?.copia ?? null,
        tabelas: t?.tabelas ?? null,
        contagensQueBateram: bateram,
        contagensConferidas: contagens.length,
        problemas: t?.problemas ?? [],
        duracaoSeg: r.detalhes.duracaoSeg,
      };
    })
    .sort((a, b) => b.quando.getTime() - a.quando.getTime());
}

/** "11 min", "1 h 05 min", "40 s". */
export function duracaoLegivel(segundos: number | null): string {
  if (segundos === null || !Number.isFinite(segundos) || segundos < 0) return "—";
  if (segundos < 60) return `${Math.round(segundos)} s`;
  const minutos = Math.round(segundos / 60);
  if (minutos < 60) return `${minutos} min`;
  return `${Math.floor(minutos / 60)} h ${String(minutos % 60).padStart(2, "0")} min`;
}
