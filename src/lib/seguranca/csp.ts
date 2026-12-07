// A Content-Security-Policy do Connect, num lugar só (04/12/2026).
//
// ─── Por que com nonce ──────────────────────────────────────────────────────
//
// Até 04/12 a política morava no next.config.ts com `'unsafe-inline'` e
// `'unsafe-eval'` em script-src: o Next injeta scripts inline na hidratação, e
// sem nonce não havia outro jeito. Com `'unsafe-inline'`, um HTML que escapasse
// da limpeza (descrição de tarefa, manual, envio ao cliente) rodaria script — e
// o Observatory da Mozilla dava C+ ao Connect por isso (−20).
//
// Agora o proxy gera um nonce por requisição e manda a política no pedido e na
// resposta. O Next lê o `'nonce-…'` do cabeçalho do pedido e o põe sozinho nos
// scripts dele; os nossos (`theme-init`, o script do modo escuro da
// Apresentação) leem o `x-nonce`. `'strict-dynamic'` deixa os scripts que esses
// carregam (os pedaços do Next) rodarem sem listar origem.
//
// O nonce exige página dinâmica: o layout raiz lê cookies, então nenhuma página
// é gerada no build. Página estática sairia sem nonce e com os scripts barrados.
//
// `'unsafe-eval'` fica só no `next dev`: o React usa eval para montar as pilhas
// de erro no navegador; em produção nem o React nem o Next usam (guia de CSP do
// Next, em node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md).
//
// style-src segue com `'unsafe-inline'`: os estilos inline do React (style={…})
// e do <style> da aparência do escritório não aceitam nonce, e o Observatory só
// cobra o script-src. Conferido de novo na triagem de 07/12/2026 (MEL-1032, ponto
// 10): tirar quebraria toda tela que usa style={…} (cor do setor, largura de
// barra, posição de menu), e o risco que sobra é de CSS injetado, sem script —
// o script-src com nonce é o que barra a execução.

/** O nonce de uma requisição: 16 bytes aleatórios em base64. */
export function gerarNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

/** A política das telas (HTML), com o nonce da requisição. */
export function cspDasTelas(nonce: string, emDesenvolvimento: boolean): string {
  return [
    "default-src 'self'",
    // i.ytimg.com: miniaturas dos vídeos de passo a passo da ajuda (05/10/2026),
    // que aparecem antes do play (components/ajuda/VideoDoYouTube.tsx).
    // github.com e avatars.githubusercontent.com: a foto dos desenvolvedores no
    // GitHub (26/10/2026) — `github.com/<login>.png` redireciona para a outra, e a
    // CSP confere as duas (lib/github/avatar.ts).
    "img-src 'self' data: blob: https://i.ytimg.com https://github.com https://avatars.githubusercontent.com",
    // O player desses vídeos, só no modo de privacidade do YouTube (sem cookie
    // até o play). 'self' repete o que o default-src já dava aos frames.
    "frame-src 'self' https://www.youtube-nocookie.com",
    "style-src 'self' 'unsafe-inline'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${emDesenvolvimento ? " 'unsafe-eval'" : ""}`,
    // Service worker de push (public/sw.js) — sem isto cairia no fallback de
    // script-src; explícito documenta a intenção.
    "worker-src 'self'",
    "font-src 'self' data:",
    // brasilapi.com.br: autocompletar dados da empresa a partir do CNPJ; viacep.com.br:
    // autocompletar endereço a partir do CEP (ambos em EmpresaForm.tsx).
    // http://127.0.0.1:47141: o Assinador do Connect, neste computador (consulta,
    // download e envio do eSocial pelo DP 2; lib/dp2/esocial/assinador.ts). Sem
    // ele aqui, a CSP de 04/12 barrava o navegador de falar com o Assinador.
    "connect-src 'self' https://brasilapi.com.br https://viacep.com.br http://127.0.0.1:47141",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "object-src 'none'",
    "form-action 'self'",
  ].join("; ");
}

/**
 * A política das rotas de API (/api/*), que o proxy não toca: JSON e arquivos,
 * sem script nenhum. Fica no next.config.ts. A pré-visualização do anexo do
 * chamado tem a sua, mais aberta para o quadro (next.config.ts).
 */
export const CSP_DA_API = "default-src 'none'; img-src 'self' data: blob:; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
