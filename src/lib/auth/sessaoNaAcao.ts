// Ação do servidor (Server Action) com a sessão vencida (04/12/2026, bug-1055).
//
// O access token dura 15 minutos. Numa página, o proxy manda quem chega sem
// ele para a renovação ou para o login (um redirect). Numa ação, esse redirect
// quebrava a tela: o fetch do Next segue o redirect, recebe o HTML do login no
// lugar da resposta da ação e lança "An unexpected response was received from
// the server" — a página caía em "Algo deu errado", sem gravar nada e sem dizer
// por quê (o "Salvar configuração" do DP 2 no bug-1055).
//
// Agora o proxy responde à ação sem sessão com 401 e esta mensagem em
// text/plain, que o Next entrega ao cliente como o texto do erro. O formulário
// do DP 2 reconhece a mensagem, renova a sessão e repete a ação uma vez — sem
// risco de gravar duas vezes, porque o proxy barrou a ação antes de ela rodar.
//
// Sem dependências: roda no proxy (Edge) e no navegador.

export const MENSAGEM_DA_SESSAO_VENCIDA = "Sua sessão expirou antes de salvar. Recarregue a página, entre de novo se pedir, e repita.";

/** O pedido é a chamada de uma Server Action (o Next manda o id dela neste cabeçalho). */
export const ehChamadaDeAcao = (metodo: string, headers: Headers) => metodo === "POST" && headers.has("next-action");

/** A resposta do proxy para a ação sem sessão: 401 em text/plain (o Next só lê o texto assim, sem charset). */
export function respostaDaAcaoSemSessao(): Response {
  return new Response(MENSAGEM_DA_SESSAO_VENCIDA, { status: 401, headers: { "content-type": "text/plain" } });
}

/** O proxy segurou a ação pelo limite de gravações da pessoa (BUG-1350, `seguranca/limiteDeGravacao`). */
export const MENSAGEM_DO_LIMITE_DE_GRAVACAO = "Muitos pedidos seguidos: o Connect segurou este para não sobrecarregar o sistema. Espere alguns segundos e tente de novo.";

export const MENSAGEM_DA_RESPOSTA_PERDIDA = "Não deu para concluir: a resposta do servidor não chegou. Recarregue a página e confira se gravou antes de tentar de novo.";

/**
 * Chama a ação e, se ela falhar por sessão vencida, renova e chama mais uma
 * vez. Qualquer outra falha (rede, servidor reiniciando, erro na ação) vira o
 * texto de `falha`, para a tela seguir navegável. `repassar` relança o que o
 * Next precisa tratar sozinho (o redirect e o notFound das ações).
 */
export async function chamarComSessao<T>(chamar: () => Promise<T>, o: { renovar: () => Promise<boolean>; falha: (texto: string) => T; repassar: (e: unknown) => void }): Promise<T> {
  try {
    return await chamar();
  } catch (e) {
    o.repassar(e);
    if (e instanceof Error && e.message === MENSAGEM_DO_LIMITE_DE_GRAVACAO) return o.falha(MENSAGEM_DO_LIMITE_DE_GRAVACAO);
    if (!(e instanceof Error) || e.message !== MENSAGEM_DA_SESSAO_VENCIDA) return o.falha(MENSAGEM_DA_RESPOSTA_PERDIDA);
    if (!(await o.renovar().catch(() => false))) return o.falha(MENSAGEM_DA_SESSAO_VENCIDA);
    try {
      return await chamar();
    } catch (e2) {
      o.repassar(e2);
      return o.falha(e2 instanceof Error && e2.message === MENSAGEM_DA_SESSAO_VENCIDA ? MENSAGEM_DA_SESSAO_VENCIDA : MENSAGEM_DA_RESPOSTA_PERDIDA);
    }
  }
}
