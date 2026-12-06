// Os filtros da auditoria na URL — o que a tela lê e os links que ela monta.
// Desde 06/12/2026 (MEL-1112, a tela em formato de log): o tipo de evento no
// lugar do "Criou / Editou / Excluiu", o resultado e a página. O "mostrar mais"
// por dia saiu com a linha do tempo.
//
// Puro, sem banco.

import { AREAS_DA_AUDITORIA, type ChaveDaAreaDaAuditoria } from "./acoes";
import { resolverPeriodo, type ChaveDoPeriodo, type Periodo } from "./dias";
import { PESSOA_DO_SISTEMA } from "./rotinas";
import { ehTipoDeEvento, type TipoDeEvento } from "./tiposDeEvento";

export type ResultadoDoEvento = "certo" | "recusado";

export type FiltrosDaAuditoria = {
  /** O tipo de evento (`?tipo=`). O "excluiu" dos links antigos vira "exclusoes". */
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

export function lerFiltros(sp: Bruto, hoje: string): FiltrosDaAuditoria {
  const tipo = um(sp.tipo);
  const area = um(sp.area);
  const resultado = um(sp.resultado);
  const pagina = parseInt(um(sp.pagina) ?? "", 10);
  return {
    tipo: tipo === "excluiu" ? "exclusoes" : ehTipoDeEvento(tipo) ? tipo : null,
    resultado: resultado === "certo" || resultado === "recusado" ? resultado : null,
    pessoa: um(sp.pessoa),
    area: area && area in AREAS_DA_AUDITORIA ? (area as ChaveDaAreaDaAuditoria) : null,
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
  if (f.tipo) q.set("tipo", f.tipo);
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

/** O log de uma pessoa: os acessos dela nos últimos 30 dias — o "Ver acessos" da ficha do usuário. */
export function hrefDosAcessosDaPessoa(userId: string): string {
  return `${BASE_DA_AUDITORIA}?${new URLSearchParams({ pessoa: userId, tipo: "acesso", periodo: "30d" }).toString()}`;
}

/** Há filtro além do período padrão — mostra o "Limpar filtros". */
export function temFiltro(f: FiltrosDaAuditoria): boolean {
  return Boolean(f.tipo || f.resultado || f.pessoa || f.area || f.busca || f.periodo.chave !== "7d");
}
