// A empresa nas listas de pessoas de Treinamentos e Avaliações (09/12/2026,
// MEL-1280, X13 escolha B): a lista mostra as pessoas de todas as empresas,
// com a coluna Empresa, e a Empresa no Filtros começa pela empresa em foco
// (a faixa "Trabalhando em"). Sem foco, começa em "Todas as empresas".
//
// Puro, sem banco: a tela monta o campo do Filtros; a leitura do foco mora em
// `empresaDaListaServidor.ts`.

import type { CampoDeFiltro, OpcaoDeFiltro } from "@/components/shared/FiltrosDaTela";

/** O valor de "Todas as empresas" quando há foco (o vazio é a empresa em foco). */
export const TODAS_AS_EMPRESAS = "todas";

export type FocoDaLista = { companyId: string; nome: string } | null;

/**
 * A empresa que a lista usa: a pedida na URL; sem pedido, a do foco; "todas"
 * (ou sem foco e sem pedido) = nenhuma, a lista inteira.
 */
export function empresaEscolhida(pedida: string | string[] | undefined, foco: FocoDaLista): string | null {
  const valor = (Array.isArray(pedida) ? pedida[0] : pedida)?.trim() ?? "";
  if (valor === TODAS_AS_EMPRESAS) return null;
  if (valor) return valor;
  return foco?.companyId ?? null;
}

/** As empresas distintas de uma lista de linhas, pelo nome. */
export function empresasDasLinhas(linhas: readonly { companyId: string | null; companyName: string | null }[]): OpcaoDeFiltro[] {
  const vistas = new Map<string, string>();
  for (const l of linhas) if (l.companyId && !vistas.has(l.companyId)) vistas.set(l.companyId, l.companyName ?? "Empresa");
  return [...vistas].map(([value, label]) => ({ value, label })).sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
}

/**
 * O campo Empresa do Filtros. Com foco, a empresa em foco é o padrão da tela
 * (sem parâmetro na URL) e "Todas as empresas" é uma opção; sem foco, o vazio
 * é "Todas as empresas".
 */
export function campoDaEmpresa(opcoes: readonly OpcaoDeFiltro[], foco: FocoDaLista): CampoDeFiltro {
  if (!foco) return { chave: "empresa", rotulo: "Empresa", vazioLabel: "Todas as empresas", opcoes: [...opcoes] };
  return {
    chave: "empresa",
    rotulo: "Empresa",
    padrao: foco.companyId,
    opcoes: [{ value: foco.companyId, label: foco.nome }, { value: TODAS_AS_EMPRESAS, label: "Todas as empresas" }, ...opcoes.filter((o) => o.value !== foco.companyId)],
  };
}
