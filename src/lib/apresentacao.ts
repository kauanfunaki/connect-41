// O Modo Apresentação (03/12/2026, funcionalidade-1016): os endereços e o
// script do escuro. A moldura está em src/components/shared/ModoApresentacao.tsx;
// a regra, em docs/DESIGN-SYSTEM-APRESENTACAO.md.

/**
 * Antes da pintura, na primeira carga da rota: a apresentação é sempre escura
 * (o `<html>` tem `suppressHydrationWarning` justamente para o tema). Na
 * navegação pelo app, quem pinta é o efeito da moldura.
 */
/**
 * Um passo do modo Expandir (04/12/2026, MEL-1072): a contagem do conteúdo
 * ("Visão geral", "Etapa 2 de 6", "Página 3 de 5") e o nome, quando tem
 * ("Conferir extrato", o título da página). O topo e o rodapé leem os mesmos.
 */
export type PassoDaApresentacao = { rotulo: string; nome?: string };

/** "Etapa 2 de 6 · Conferir extrato": o passo inteiro, para o rodapé e o leitor de tela. */
export const passoPorExtenso = (p: PassoDaApresentacao) => (p.nome ? `${p.rotulo} · ${p.nome}` : p.rotulo);

export const SCRIPT_DO_ESCURO = `try{document.documentElement.setAttribute("data-theme","dark")}catch(e){}`;

function comConsulta(caminho: string, campos: Record<string, string | number | null | undefined>): string {
  const q = new URLSearchParams();
  for (const [chave, valor] of Object.entries(campos)) if (valor !== null && valor !== undefined && valor !== "") q.set(chave, String(valor));
  const s = q.toString();
  return s ? `${caminho}?${s}` : caminho;
}

/** A apresentação de um fluxo (a versão antiga, com `versao`). */
export const apresentarFluxo = (p: { fluxo: string; versao?: number | null; setor?: string | null }) =>
  comConsulta("/apresentar/fluxo", { fluxo: p.fluxo, versao: p.versao, setor: p.setor });

/** A apresentação do manual da página, a partir dela. */
export const apresentarManual = (p: { pagina: string; setor?: string | null }) => comConsulta("/apresentar/manual", { pagina: p.pagina, setor: p.setor });

/** O fluxo no Apoio, para onde a apresentação volta. */
export const fluxoNoApoio = (p: { fluxo: string; versao?: number | null; setor?: string | null }) =>
  comConsulta("/apoio/fluxos", { setor: p.setor, fluxo: p.fluxo, versao: p.versao });

/** A página do manual no Apoio (`?pagina=`, 03/12/2026): o link abre direto nela. */
export const paginaNoApoio = (p: { pagina: string; setor?: string | null }) => comConsulta("/apoio/manuais", { setor: p.setor, pagina: p.pagina });
