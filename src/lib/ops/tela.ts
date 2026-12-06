import { formatInstantDate, formatInstantTime } from "@/lib/format";
import { diaEmSaoPaulo } from "./regras";

/**
 * O endereço da tela do Orquestrador (06/12/2026, MEL-1144): uma tela só, com
 * as abas Robôs, Sites e Apps (`view`), o Histórico num botão do cabeçalho e,
 * na aba Robôs, o recorte pela faixa de números (`situacao`).
 */
export type VisaoDoOps = "automations" | "history" | "sites" | "apps";
/** O recorte dos robôs pelos cartões Online e Offline da faixa. A instável segue ligada: conta em Online. */
export type RecorteDosRobos = "online" | "offline";

type Leitor = { get(chave: string): string | null; has(chave: string): boolean };

/** Qual visão abrir: a pedida em `view`; sem ela, os filtros do histórico (o link do sino) abrem o Histórico. */
export function visaoDoOps(p: Leitor): VisaoDoOps {
  const v = p.get("view");
  if (v === "automations" || v === "history" || v === "sites" || v === "apps") return v;
  return p.has("watcher") || p.has("status") || p.has("date") || Number(p.get("page")) > 1 ? "history" : "automations";
}

export function recorteDosRobos(p: Leitor): RecorteDosRobos | null {
  const s = p.get("situacao");
  return s === "online" || s === "offline" ? s : null;
}

function lerBusca(busca: Record<string, string | string[] | undefined>): URLSearchParams {
  const p = new URLSearchParams();
  for (const [chave, valor] of Object.entries(busca)) {
    const v = Array.isArray(valor) ? valor[0] : valor;
    if (v !== undefined) p.set(chave, v);
  }
  return p;
}

/**
 * A `key` da tela: muda só com o que monta o estado dela (a visão e os filtros
 * do histórico). O recorte da faixa e o "Minhas" ficam de fora: trocar um deles
 * filtra a lista que está à vista, sem remontar a tela e sem o "Carregando…".
 */
export function chaveDaTelaDoOps(busca: Record<string, string | string[] | undefined>): string {
  const p = lerBusca(busca);
  const pagina = Number.parseInt(p.get("page") ?? "1", 10);
  return JSON.stringify([visaoDoOps(p), p.get("watcher") ?? "", p.get("status") ?? "", p.get("date") ?? "", pagina > 1 ? pagina : 1]);
}

/** O link de uma visão da tela, com o recorte e o "Minhas" quando valem. */
export function hrefDoOps({ visao = "automations", situacao = null, minhas = false }: { visao?: VisaoDoOps; situacao?: RecorteDosRobos | null; minhas?: boolean }): string {
  const q = new URLSearchParams();
  if (visao !== "automations") q.set("view", visao);
  if (visao === "automations" && situacao) q.set("situacao", situacao);
  if ((visao === "automations" || visao === "history") && minhas) q.set("mine", "1");
  const t = q.toString();
  return t ? `/ops?${t}` : "/ops";
}

/** O último sinal no cartão pequeno: a hora, se foi hoje; o dia, se não; "sem sinal", sem nenhum. */
export function sinalCurto(iso: string | null, agora: number): string {
  if (!iso) return "sem sinal";
  const quando = new Date(iso);
  if (diaEmSaoPaulo(quando) === diaEmSaoPaulo(new Date(agora))) return formatInstantTime(quando, { hour: "2-digit", minute: "2-digit" });
  return formatInstantDate(quando, { day: "2-digit", month: "2-digit" });
}
