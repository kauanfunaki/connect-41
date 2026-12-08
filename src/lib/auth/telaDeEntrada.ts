// A tela da entrada, entre o login e o Início (Notion 07/12, ponto 1 · A,
// MEL-1188): a mesma tela azul da abertura do dia (`components/home/
// AberturaDoDia.tsx`), sem a ilustração. Antes era o cartão branco com o
// logo, o círculo girando e as palavras que trocavam ("Carregando empresas…"),
// que segurava 3 s e, no primeiro acesso do dia, vinha seguido da abertura
// azul: duas telas de espera. Agora é uma só, e sem espera a mais — a página
// manda ao destino na hora e fica à vista só enquanto ele não chega; no
// Início, a abertura (ou a mesma tela, sem a ilustração) continua de onde
// esta parou.
//
// É HTML em texto porque a resposta do login é um Route Handler, que não
// renderiza componente nem carrega o CSS do app: as cores são as dos tokens
// (`var(--c41-*)`) com o valor de agora ao lado, como no `.c41-abertura` do
// globals.css. A abertura é azul nos dois temas.

function emAtributo(valor: string): string {
  return valor.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/'/g, "&#39;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function emScript(valor: string): string {
  return JSON.stringify(valor).replace(/</g, "\\u003c");
}

/**
 * A marca curta de que a pessoa acabou de entrar a caminho do Início: o
 * esqueleto dele (`home/loading.tsx`) mostra a mesma tela azul, sem a
 * ilustração, em vez de trocar o azul pelo esqueleto cinza; a página apaga a
 * marca ao chegar. Um minuto basta para a ida; se sobrar, só faz a próxima
 * ida ao Início abrir com a tela azul.
 */
export const COOKIE_DA_ENTRADA_NO_INICIO = "c41_entrando";
export const IDADE_DA_ENTRADA_NO_INICIO = 60;

/** O destino é o Início (com ou sem parâmetros). */
export function vaiAoInicio(destino: string): boolean {
  return destino === "/home" || destino.startsWith("/home?") || destino.startsWith("/home#");
}

/** A frase de baixo: o Início pelo nome; outro destino (um link aberto antes do login), o Connect. */
export function fraseDaEntrada(destino: string): string {
  return vaiAoInicio(destino) ? "Abrindo o Início…" : "Abrindo o Connect…";
}

const ESTILOS = `
html,body{margin:0;padding:0;height:100%}
body{font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif}
.c41-entrada{position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;overflow:hidden;padding:0 24px;text-align:center;color:var(--c41-on-brand,#FFFFFF);background:linear-gradient(165deg,var(--c41-brand-600,#1F5EEA),var(--c41-brand-900,#12347D))}
.c41-entrada::before{content:"";position:absolute;inset:0;opacity:.08;pointer-events:none;background-image:linear-gradient(#FFFFFF 1px,transparent 1px),linear-gradient(90deg,#FFFFFF 1px,transparent 1px);background-size:40px 40px}
.c41-entrada-papel{position:relative;display:grid;place-items:center;width:48px;height:48px;border-radius:10px;background:#FFFFFF;box-shadow:0 4px 12px rgba(15,26,51,.18)}
.c41-entrada-papel img{width:32px;height:32px;object-fit:contain}
.c41-entrada-trilho{position:relative;margin-top:8px;width:224px;height:4px;overflow:hidden;border-radius:9999px;background:rgba(255,255,255,.25)}
.c41-entrada-barra{display:block;width:40%;height:100%;border-radius:9999px;background:#FFFFFF;animation:c41-entrada-barra 1.1s ease-in-out infinite}
.c41-entrada-frase{position:relative;margin:0;font-size:13px;color:rgba(255,255,255,.7)}
@keyframes c41-entrada-barra{from{transform:translateX(-100%)}to{transform:translateX(250%)}}
@media (prefers-reduced-motion: reduce){.c41-entrada-barra{animation:none;width:60%}}
`;

/**
 * A página que a entrada devolve: a tela azul e a ida ao destino na hora. O
 * script vai no fim do corpo, para a tela pintar enquanto o destino carrega.
 */
export function htmlDaTelaDeEntrada(destino: string): string {
  const frase = fraseDaEntrada(destino);
  return `<!DOCTYPE html><html lang="pt-BR"><head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <meta http-equiv="refresh" content="0;url=${emAtributo(destino)}">
      <title>Connect</title>
      <style>${ESTILOS}</style>
    </head><body>
      <div class="c41-entrada" role="status" aria-live="polite">
        <span class="c41-entrada-papel"><img src="/brand/symbol-color.svg" alt=""></span>
        <span class="c41-entrada-trilho" aria-hidden="true"><span class="c41-entrada-barra"></span></span>
        <p class="c41-entrada-frase">${emAtributo(frase)}</p>
      </div>
      <script>window.location.replace(${emScript(destino)})</script>
    </body></html>`;
}
