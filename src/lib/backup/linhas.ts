// As linhas das abas Cópias e Testes (09/12/2026, FUN-1296). Puro.
//
// O restic guarda três cópias por rodada (o banco, o manifesto e as pastas),
// cada uma com o seu código. A tela mostra uma linha por rodada, como a pessoa
// pensa ("a cópia de terça"), com o banco e as pastas lado a lado; a rodada que
// falhou e não deixou cópia entra na lista também, em vermelho.

import { motivosDaRetencao, pastasQueFaltam, RETENCAO_PADRAO, type MotivoDaRetencao, type Retencao } from "./regras";
import { formatarBytes } from "@/lib/fileSize";
import { formatInstantDateTime } from "@/lib/format";
import type { CopiaDoBucket, CopiaDoSped, RelatorioLido } from "./relatorio";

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
    ...("arquivos" in d ? { arquivos: lerCopiaDoBucket(d.arquivos) } : {}),
    ...("sped" in d ? { sped: lerCopiaDoSped(d.sped) } : {}),
  };
}

const numeroOuNull = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);

/** A cópia do bucket gravada nos detalhes; o que não tiver a forma vira "desligada" (null). */
function lerCopiaDoBucket(json: unknown): CopiaDoBucket | null {
  if (!json || typeof json !== "object" || Array.isArray(json)) return null;
  const a = json as Record<string, unknown>;
  return {
    ok: typeof a.ok === "boolean" ? a.ok : null,
    arquivos: numeroOuNull(a.arquivos),
    bytes: numeroOuNull(a.bytes),
    apagadosHoje: numeroOuNull(a.apagadosHoje),
    bucket: typeof a.bucket === "string" && a.bucket ? a.bucket : null,
  };
}

/** A cópia do bucket do SPED gravada nos detalhes; o que não tiver a forma vira "desligada" (null). */
function lerCopiaDoSped(json: unknown): CopiaDoSped | null {
  const lida = lerCopiaDoBucket(json);
  if (!lida) return null;
  const s = json as Record<string, unknown>;
  return {
    ...lida,
    em: typeof s.em === "string" && !Number.isNaN(Date.parse(s.em)) ? s.em : null,
    motivo: typeof s.motivo === "string" && s.motivo ? s.motivo : null,
  };
}

const inteiro = (n: number) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 0 }).format(n);

export type SituacaoDaCopiaDoBucket = {
  /** O selo: "Ligada", "Falhou", "Não rodou", "Desligada" ou "Sem relatório". */
  rotulo: string;
  tom: "sucesso" | "perigo" | "atencao" | "neutro";
  /** A frase ao lado do selo. */
  frase: string;
};

/**
 * A cópia do bucket dos Arquivos numa frase (MIG-1120): "12.345 arquivos,
 * 3,2 GB · 4 para apagados hoje". `undefined` é o serviço de antes do relatório
 * trazer a cópia; `null`, a cópia desligada. Na falha, o motivo da rodada.
 */
export function situacaoDaCopiaDoBucket(arquivos: CopiaDoBucket | null | undefined, motivoDaRodada: string | null = null): SituacaoDaCopiaDoBucket {
  if (arquivos === undefined) return { rotulo: "Sem relatório", tom: "neutro", frase: "O serviço de backup ainda não manda o resultado desta cópia. Atualize a imagem do serviço." };
  if (arquivos === null) return { rotulo: "Desligada", tom: "neutro", frase: "Sem ARQUIVOS_ORIGEM_BUCKET no serviço de backup: o bucket dos Arquivos não é copiado." };
  const para = arquivos.bucket ? `para ${arquivos.bucket}` : "";
  if (arquivos.ok === false) return { rotulo: "Falhou", tom: "perigo", frase: motivoDaRodada ?? "O serviço não disse o motivo. Veja o log do serviço no EasyPanel." };
  if (arquivos.ok === null) return { rotulo: "Não rodou", tom: "atencao", frase: ["A rodada parou antes de chegar na cópia do bucket.", para && `Destino: ${arquivos.bucket}.`].filter(Boolean).join(" ") };
  return { rotulo: "Ligada", tom: "sucesso", frase: [numerosDoEspelho(arquivos), para || null].filter(Boolean).join(" · ") };
}

/** "12.345 arquivos, 3,2 GB · 4 para apagados hoje"; o número que não veio fica de fora. */
function numerosDoEspelho(arquivos: CopiaDoBucket): string | null {
  const partes = [
    arquivos.arquivos === null ? null : `${inteiro(arquivos.arquivos)} ${arquivos.arquivos === 1 ? "arquivo" : "arquivos"}`,
    arquivos.bytes === null ? null : formatarBytes(arquivos.bytes),
  ].filter(Boolean);
  const apagados = arquivos.apagadosHoje === null ? null : `${inteiro(arquivos.apagadosHoje)} para apagados hoje`;
  return [partes.join(", ") || null, apagados].filter(Boolean).join(" · ") || null;
}

/**
 * A cópia do bucket dos XMLs do SPED (16/12/2026, MEL-890) numa frase. Ela roda
 * em segundo plano, depois do backup: a frase diz de quando é o resultado, que é
 * o da última que terminou.
 */
export function situacaoDaCopiaDoSped(sped: CopiaDoSped | null | undefined): SituacaoDaCopiaDoBucket {
  if (sped === undefined) return { rotulo: "Sem relatório", tom: "neutro", frase: "O serviço de backup ainda não manda o resultado desta cópia. Atualize a imagem do serviço." };
  if (sped === null) return { rotulo: "Desligada", tom: "neutro", frase: "Sem SPED_ORIGEM_BUCKET no serviço de backup: o bucket dos XMLs do SPED não é copiado." };
  const em = sped.em ? `em ${formatInstantDateTime(new Date(sped.em))}` : null;
  const para = sped.bucket ? `para ${sped.bucket}` : null;
  if (sped.ok === false) return { rotulo: "Falhou", tom: "perigo", frase: [sped.motivo ?? "O serviço não disse o motivo. Veja o log do serviço no EasyPanel.", em].filter(Boolean).join(" · ") };
  if (sped.ok === null) return { rotulo: "Sem resultado", tom: "atencao", frase: ["Nenhuma cópia terminou ainda. A primeira leva horas.", sped.bucket && `Destino: ${sped.bucket}.`].filter(Boolean).join(" ") };
  return { rotulo: "Ligada", tom: "sucesso", frase: [numerosDoEspelho(sped), em, para].filter(Boolean).join(" · ") };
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
      /** A cópia do bucket dos Arquivos na rodada (`undefined`: o serviço não relata). */
      arquivos: CopiaDoBucket | null | undefined;
      /**
       * A rodada guardou as cópias e falhou depois (na cópia do bucket, por
       * exemplo): o motivo, para a linha não parecer certa. `null` quando deu certo.
       */
      falhou: { motivo: string | null } | null;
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
  const relatorioDaRodada = new Map(rodadas.filter((r) => r.tipo === "backup").map((r) => [r.rodada, r]));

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
      arquivos: relatorio?.detalhes.arquivos,
      falhou: relatorio && !relatorio.ok ? { motivo: relatorio.motivo } : null,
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
