// Busca a tela que a Ceci vai ler (17/12/2026, FUN-1441): um GET ao próprio
// Connect com a sessão de quem perguntou. Quem decide o que aparece é a tela,
// com a mesma permissão, o mesmo escritório, o mesmo setor ativo e a mesma
// empresa em foco — não há segunda regra de acesso para divergir da primeira.
//
// Sempre http em 127.0.0.1, na porta do próprio servidor (ver
// `enderecoInternoDaRota`, em src/lib/manutencao/noProxy.ts): o endereço nunca
// vem do modelo nem do pedido.

import { COOKIE_DO_FOCO, valorDoCookieDoFoco, type CookieDoFoco } from "@/lib/empresas/foco";
import { caminhoQueACeciLe, desvioDaTela, parteDaTela, telaEmTexto } from "./telaEmTexto";

/** O que o pedido de quem pergunta traz, para abrir a tela como ela. Nunca vai ao modelo nem ao banco. */
export type SessaoDoPedido = { cookie: string; host: string | null; proto: string | null };

export function sessaoDoPedido(cabecalhos: Headers): SessaoDoPedido | null {
  const cookie = cabecalhos.get("cookie");
  return cookie ? { cookie, host: cabecalhos.get("host"), proto: cabecalhos.get("x-forwarded-proto") } : null;
}

/** A tela mais pesada leva uns segundos; acima disto, a pessoa espera demais. */
const ESPERA_MS = 20_000;

const SEM_ACESSO = "Esta tela não existe, está desligada neste escritório ou a pessoa não tem acesso a ela. Não tente outro caminho para o mesmo dado.";

export type TelaLida = { endereco: string; textoDaTela: string; parte: number; partes: number };

/** Quantos redirecionamentos seguir (o endereço curto, a aba padrão): cada um passa pela mesma conferência. */
const MAX_REDIRECIONAMENTOS = 3;

async function abrir(sessao: SessaoDoPedido, caminho: string): Promise<Response> {
  try {
    return await fetch(`http://127.0.0.1:${process.env.PORT || "3000"}${caminho}`, {
      headers: {
        cookie: sessao.cookie,
        accept: "text/html",
        ...(sessao.host ? { host: sessao.host } : {}),
        ...(sessao.proto ? { "x-forwarded-proto": sessao.proto } : {}),
        // Não é a pessoa abrindo a tela: o que marca "visto" ou "última aberta" não conta (`ehPrefetch`).
        "sec-purpose": "prefetch",
      },
      redirect: "manual",
      signal: AbortSignal.timeout(ESPERA_MS),
    });
  } catch {
    throw new Error("A tela demorou demais para abrir. Diga isso à pessoa e dê o link da tela.");
  }
}

/**
 * A mesma sessão, trabalhando na empresa pedida — só nesta leitura: o foco da
 * pessoa não muda. É o "Escolher empresa" da faixa, que ela mesma pode clicar;
 * a tela confere a empresa no escritório e o direito ao foco, como sempre.
 */
export function comAEmpresa(sessao: SessaoDoPedido, foco: CookieDoFoco): SessaoDoPedido {
  const outros = sessao.cookie.split(/;\s*/).filter((c) => c && !c.startsWith(`${COOKIE_DO_FOCO}=`));
  return { ...sessao, cookie: [...outros, `${COOKIE_DO_FOCO}=${valorDoCookieDoFoco(foco)}`].join("; ") };
}

export async function lerTela(original: SessaoDoPedido | null | undefined, bruto: unknown, parte = 1, foco: CookieDoFoco | null = null): Promise<TelaLida> {
  if (!original) throw new Error("A leitura de telas não está disponível nesta conversa.");
  const sessao = foco ? comAEmpresa(original, foco) : original;
  let pedido = caminhoQueACeciLe(bruto);
  for (let voltas = 0; ; voltas++) {
    if ("erro" in pedido) throw new Error(pedido.erro);
    const { caminho } = pedido;
    const res = await abrir(sessao, caminho);
    let para = res.status >= 300 && res.status < 400 ? (res.headers.get("location") ?? "/") : null;
    let html = "";
    if (para === null) {
      if (res.status === 404 || res.status === 403) throw new Error(SEM_ACESSO);
      if (!res.ok) throw new Error("A tela não abriu agora.");
      html = await res.text();
      const desvio = desvioDaTela(html);
      if (desvio && "naoEncontrada" in desvio) throw new Error(SEM_ACESSO);
      para = desvio?.para ?? null;
    }
    if (para !== null) {
      // Só o caminho interessa: o endereço é sempre o do próprio servidor.
      const destino = new URL(para, "http://connect.local");
      if (/^\/(login|api\/auth)/.test(destino.pathname)) throw new Error("A sessão da pessoa venceu. Peça para ela recarregar a página.");
      if (voltas >= MAX_REDIRECIONAMENTOS) throw new Error("A tela não abriu agora.");
      pedido = caminhoQueACeciLe(`${destino.pathname}${destino.search}`);
      continue;
    }
    const texto = telaEmTexto(html);
    if (!texto) throw new Error("A tela abriu sem texto: o conteúdo dela carrega depois. Dê o link para a pessoa abrir.");
    const p = parteDaTela(texto, parte);
    return { endereco: caminho, textoDaTela: p.texto, parte: p.parte, partes: p.partes };
  }
}
