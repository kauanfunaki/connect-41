// Os filtros da auditoria na URL — o que a tela lê e os links que ela monta.
// Desde 06/12/2026 (MEL-1112, a tela em formato de log): o tipo de evento no
// lugar do "Criou / Editou / Excluiu", o resultado e a página. O "mostrar mais"
// por dia saiu com a linha do tempo.
//
// Desde 08/12/2026 (Notion 07/12, ponto 13 e 24, tema 3A, MEL-1112) a tela tem
// abas: Atividade (o que foi feito), Acessos (quem entrou, saiu ou foi recusado)
// e Exclusões. A aba é o tipo de evento dos acessos e das exclusões; a
// Atividade é tudo o que não é acesso, com o filtro de tipo dentro dela. Os
// links antigos com `?tipo=acesso` e `?tipo=exclusoes` abrem a aba deles.
//
// Puro, sem banco.

import { AREAS_DA_AUDITORIA, type ChaveDaAreaDaAuditoria } from "./acoes";
import { resolverPeriodo, type ChaveDoPeriodo, type Periodo } from "./dias";
import { PESSOA_DO_SISTEMA } from "./rotinas";
import { ehTipoDeEvento, type TipoDeEvento } from "./tiposDeEvento";

export type ResultadoDoEvento = "certo" | "recusado";

export type AbaDaAuditoria = "atividade" | "acessos" | "exclusoes";

export const ABAS_DA_AUDITORIA: ReadonlyArray<{ chave: AbaDaAuditoria; rotulo: string }> = [
  { chave: "atividade", rotulo: "Atividade" },
  { chave: "acessos", rotulo: "Acessos" },
  { chave: "exclusoes", rotulo: "Exclusões" },
];

/** Os tipos de evento que viraram aba: fora do filtro "Tipo de evento" da Atividade. */
export const TIPOS_QUE_SAO_ABA: ReadonlySet<TipoDeEvento> = new Set<TipoDeEvento>(["acesso", "exclusoes"]);

export type FiltrosDaAuditoria = {
  /** A aba (`?aba=`); sem ela, a Atividade. */
  aba: AbaDaAuditoria;
  /**
   * O tipo de evento. Nos Acessos é sempre "acesso" e nas Exclusões
   * "exclusoes" (a aba é o tipo); na Atividade, o filtro `?tipo=`, nunca um
   * desses dois.
   */
  tipo: TipoDeEvento | null;
  /** `?resultado=`: só as que deram certo ou só as recusadas. */
  resultado: ResultadoDoEvento | null;
  /** userId, "nome:<nome>" para quem foi excluído, ou "sistema" para as linhas antigas de rotina sem nome. */
  pessoa: string | null;
  area: ChaveDaAreaDaAuditoria | null;
  periodo: Periodo;
  busca: string;
  pagina: number;
};

export const POR_PAGINA = 50;
/** O teto da paginação: daqui em diante, um período menor. */
export const TETO_DE_PAGINAS = 40;

type Bruto = Record<string, string | string[] | undefined>;

function um(v: string | string[] | undefined): string | null {
  const s = Array.isArray(v) ? v[0] : v;
  return s && s.trim() ? s.trim() : null;
}

function ehAba(v: string | null): v is AbaDaAuditoria {
  return ABAS_DA_AUDITORIA.some((a) => a.chave === v);
}

export function lerFiltros(sp: Bruto, hoje: string): FiltrosDaAuditoria {
  const tipoBruto = um(sp.tipo);
  const tipoDaUrl: TipoDeEvento | null = tipoBruto === "excluiu" ? "exclusoes" : ehTipoDeEvento(tipoBruto) ? tipoBruto : null;
  const abaDaUrl = um(sp.aba);
  // Sem `?aba=`, o tipo dos links antigos escolhe a aba ("Ver acessos", o "excluiu").
  const aba: AbaDaAuditoria = ehAba(abaDaUrl)
    ? abaDaUrl
    : tipoDaUrl === "acesso"
      ? "acessos"
      : tipoDaUrl === "exclusoes"
        ? "exclusoes"
        : "atividade";
  const tipo: TipoDeEvento | null =
    aba === "acessos" ? "acesso" : aba === "exclusoes" ? "exclusoes" : tipoDaUrl && !TIPOS_QUE_SAO_ABA.has(tipoDaUrl) ? tipoDaUrl : null;
  const area = um(sp.area);
  const resultado = um(sp.resultado);
  const pagina = parseInt(um(sp.pagina) ?? "", 10);
  return {
    aba,
    tipo,
    resultado: resultado === "certo" || resultado === "recusado" ? resultado : null,
    pessoa: um(sp.pessoa),
    // Nos Acessos a área é sempre a de acesso: o filtro não aparece lá.
    area: aba !== "acessos" && area && area in AREAS_DA_AUDITORIA ? (area as ChaveDaAreaDaAuditoria) : null,
    periodo: resolverPeriodo(um(sp.periodo), um(sp.de), um(sp.ate), hoje),
    busca: (um(sp.q) ?? "").slice(0, 100),
    pagina: Number.isFinite(pagina) ? Math.min(TETO_DE_PAGINAS, Math.max(1, pagina)) : 1,
  };
}

/**
 * O filtro "Pessoa" no banco: quem tem conta pelo `userId`; quem foi excluído
 * pelo nome guardado; "sistema", as linhas antigas de rotina, gravadas sem
 * usuário e sem nome (09/11/2026).
 */
export function ondeDaPessoa(pessoa: string | null): { userId?: string | null; actorName?: string | null } {
  if (!pessoa) return {};
  if (pessoa === PESSOA_DO_SISTEMA) return { userId: null, actorName: null };
  if (pessoa.startsWith("nome:")) return { userId: null, actorName: pessoa.slice(5) };
  return { userId: pessoa };
}

/** Os parâmetros do filtro (sem a página), para montar links e a exportação. */
export function parametrosDosFiltros(f: FiltrosDaAuditoria): URLSearchParams {
  const q = new URLSearchParams();
  if (f.aba !== "atividade") q.set("aba", f.aba);
  else if (f.tipo) q.set("tipo", f.tipo);
  if (f.resultado) q.set("resultado", f.resultado);
  if (f.pessoa) q.set("pessoa", f.pessoa);
  if (f.area) q.set("area", f.area);
  if (f.periodo.chave !== "7d") q.set("periodo", f.periodo.chave);
  if (f.periodo.chave === "datas") {
    q.set("de", f.periodo.de);
    q.set("ate", f.periodo.ate);
  }
  if (f.busca) q.set("q", f.busca);
  return q;
}

export const BASE_DA_AUDITORIA = "/admin/auditoria";

/** O endereço da tela numa página, com os filtros de agora. */
export function hrefDaPagina(f: FiltrosDaAuditoria, pagina: number): string {
  const q = parametrosDosFiltros(f);
  if (pagina > 1) q.set("pagina", String(pagina));
  const s = q.toString();
  return s ? `${BASE_DA_AUDITORIA}?${s}` : BASE_DA_AUDITORIA;
}

/** O endereço com outro período (um atalho; "datas" a tela completa com `de`/`ate`). Volta à página 1. */
export function hrefDoPeriodo(f: FiltrosDaAuditoria, chave: Exclude<ChaveDoPeriodo, "datas">): string {
  const q = parametrosDosFiltros(f);
  q.delete("periodo");
  q.delete("de");
  q.delete("ate");
  if (chave !== "7d") q.set("periodo", chave);
  const s = q.toString();
  return s ? `${BASE_DA_AUDITORIA}?${s}` : BASE_DA_AUDITORIA;
}

/** A exportação do recorte de agora (sem a página: sai tudo, até o teto). */
export function hrefDaExportacao(f: FiltrosDaAuditoria): string {
  const s = parametrosDosFiltros(f).toString();
  return `${BASE_DA_AUDITORIA}/exportar${s ? `?${s}` : ""}`;
}

/**
 * Outra aba, com o que vale para todas — a pessoa, o período e a busca. O tipo,
 * o resultado e a área são de cada aba e ficam para trás; volta à página 1.
 */
export function hrefDaAba(f: FiltrosDaAuditoria, aba: AbaDaAuditoria): string {
  const q = new URLSearchParams();
  if (aba !== "atividade") q.set("aba", aba);
  if (f.pessoa) q.set("pessoa", f.pessoa);
  if (f.periodo.chave !== "7d") q.set("periodo", f.periodo.chave);
  if (f.periodo.chave === "datas") {
    q.set("de", f.periodo.de);
    q.set("ate", f.periodo.ate);
  }
  if (f.busca) q.set("q", f.busca);
  const s = q.toString();
  return s ? `${BASE_DA_AUDITORIA}?${s}` : BASE_DA_AUDITORIA;
}

/** A aba sem filtro nenhum — o "Limpar filtros" da lista vazia. */
export function hrefDaAbaSemFiltro(aba: AbaDaAuditoria): string {
  return aba === "atividade" ? BASE_DA_AUDITORIA : `${BASE_DA_AUDITORIA}?aba=${aba}`;
}

/** O log de uma pessoa: os acessos dela nos últimos 30 dias — o "Ver acessos" da ficha do usuário. */
export function hrefDosAcessosDaPessoa(userId: string): string {
  return `${BASE_DA_AUDITORIA}?${new URLSearchParams({ aba: "acessos", pessoa: userId, periodo: "30d" }).toString()}`;
}

/** Há filtro além do período padrão — mostra o "Limpar filtros". A aba não é filtro. */
export function temFiltro(f: FiltrosDaAuditoria): boolean {
  const tipoFiltrado = f.aba === "atividade" && f.tipo;
  return Boolean(tipoFiltrado || f.resultado || f.pessoa || f.area || f.busca || f.periodo.chave !== "7d");
}
