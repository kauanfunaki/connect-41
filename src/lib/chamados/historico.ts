// Os casos do histórico do Hub (17/11/2026, funcionalidades 727 e 766). As
// regras sem banco: a categoria de lá no catálogo de cá, que a migração dos
// chamados usa (./migracaoDoHub.ts), e os casos parecidos com o pedido novo,
// que vão de exemplo para a triagem. A importação pela rota do Hub, a leitura
// pela IA e a revisão saíram em 17/12/2026 (MIG-1189), com o Hub fora de uso.

/** De onde veio o caso: hoje, só o Hub. */
export const ORIGEM_HUB = "hub";

const semAcento = (s: string) => s.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim();

/**
 * A categoria do Connect com o mesmo caminho da do Hub ("SUPORTE › Sistema
 * Travando | Erro" → "Suporte › Sistema Travando | Erro"), sem diferença de
 * maiúscula e acento. Sem o caminho inteiro, vale o nome da folha, se só uma
 * categoria tem esse nome. Null quando não há par.
 */
export function categoriaDoConnect(caminhoNoHub: string, opcoes: { id: string; caminho: string; nome: string }[]): string | null {
  const alvo = semAcento(caminhoNoHub);
  const peloCaminho = opcoes.find((o) => semAcento(o.caminho) === alvo);
  if (peloCaminho) return peloCaminho.id;
  const folha = semAcento(caminhoNoHub.split("›").pop() ?? "");
  const pelaFolha = opcoes.filter((o) => semAcento(o.nome) === folha);
  return pelaFolha.length === 1 ? pelaFolha[0].id : null;
}

// Os exemplos da triagem (17/11/2026, melhoria-766): os casos confirmados mais
// parecidos com o chamado novo vão junto para a IA, com a categoria que a
// equipe deu. É assim que a triagem aprende o vocabulário do escritório (os
// sistemas internos, os clientes, o "Domínio") sem isso ir para o código.
// Parecido = palavras em comum, pesando mais as raras (uma palavra que aparece
// em quase todos os casos não diz nada).

/** Um caso do histórico como exemplo para a IA. */
export type ExemploDaTriagem = { pedido: string; categoryId: string };
export type CasoParaExemplo = { titulo: string; resumo: string | null; descricao?: string; tags: readonly string[]; categoryId: string };

/** Quantos exemplos vão para a IA, no máximo. */
export const EXEMPLOS_NA_TRIAGEM = 5;

const PALAVRAS_VAZIAS = new Set(
  ("a o as os um uma uns umas de da do das dos em na no nas nos para pra pro por com sem que se sua seu suas seus nao sim mais muito ja foi ser esta este essa esse isso aqui ali " +
    "e ou mas como quando onde qual quais pois entao tambem preciso precisamos favor gentileza solicito solicitacao solicitaram solicitou pedido pedem pede ajuda verificar fazer feito " +
    "bom boa dia tarde obrigado obrigada ola oi pessoal equipe time vou vamos tem temos ter esta estao estava sobre apos antes ate cada todo toda todos todas outro outra").split(" ")
);

/** As palavras que contam: sem acento, minúsculas, com 3 letras ou mais, sem as vazias. */
export function palavrasDoTexto(texto: string): Set<string> {
  const ps = semAcento(texto).split(/[^a-z0-9]+/);
  return new Set(ps.filter((p) => p.length >= 3 && !PALAVRAS_VAZIAS.has(p) && !/^\d+$/.test(p)));
}

/**
 * Os casos mais parecidos com o pedido, do mais para o menos: a soma do peso
 * das palavras em comum (log de quantos casos há sobre quantos têm a palavra),
 * dividida pela raiz do tamanho do caso, para o caso comprido não ganhar só
 * por ter mais palavras. Precisa de ao menos duas palavras em comum, ou de uma
 * rara, para não mandar exemplo que só por acaso divide uma palavra.
 */
export function casosParecidos(pedido: string, casos: readonly CasoParaExemplo[], limite = EXEMPLOS_NA_TRIAGEM): ExemploDaTriagem[] {
  const alvo = palavrasDoTexto(pedido);
  if (alvo.size === 0 || casos.length === 0) return [];
  // Com a descrição do caso, a busca acerta um pouco mais (medido nos 249 casos do Hub, 17/11/2026).
  const doCaso = casos.map((c) => palavrasDoTexto(`${c.titulo} ${c.resumo ?? ""} ${(c.descricao ?? "").slice(0, 1000)} ${c.tags.join(" ")}`));
  const frequencia = new Map<string, number>();
  for (const ps of doCaso) for (const p of ps) if (alvo.has(p)) frequencia.set(p, (frequencia.get(p) ?? 0) + 1);
  const peso = (p: string) => Math.log((casos.length + 1) / (frequencia.get(p) ?? casos.length));
  const RARA = Math.log((casos.length + 1) / Math.max(1, Math.ceil(casos.length * 0.02)));
  const pontuados = casos.flatMap((c, i) => {
    const comuns = [...doCaso[i]].filter((p) => alvo.has(p));
    if (comuns.length === 0 || (comuns.length < 2 && peso(comuns[0]) < RARA)) return [];
    const pontos = comuns.reduce((s, p) => s + peso(p), 0) / Math.sqrt(doCaso[i].size);
    return pontos > 0 ? [{ c, pontos }] : [];
  });
  return pontuados
    .sort((x, y) => y.pontos - x.pontos)
    .slice(0, limite)
    .map(({ c }) => ({ pedido: (c.resumo || c.titulo).slice(0, 300), categoryId: c.categoryId }));
}
