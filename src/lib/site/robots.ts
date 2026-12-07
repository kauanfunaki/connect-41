import type { MetadataRoute } from "next";

/**
 * O `/robots.txt` do Connect (07/12/2026, BUG-1168), servido por
 * src/app/robots.ts.
 *
 * Antes não existia: o proxy mandava `/robots.txt` para o login, e o buscador
 * (e o Lighthouse) lia o HTML do login no lugar do arquivo. Agora o proxy o
 * deixa passar por igualdade (src/proxy.ts) e ele diz:
 *
 * - **barra tudo** (`Disallow: /`) — as telas internas não devem ser
 *   indexadas, e quem não está na lista abaixo é tela interna;
 * - **libera só as telas públicas**: o site da `/` (o `$` prende à raiz, para
 *   não liberar o app inteiro), o `/sobre`, o login (com a recuperação de
 *   senha), as telas públicas do Portal do Cliente e o `/carreiras` raiz.
 *
 * O `/carreiras` raiz já tem `noindex` de propósito (src/app/carreiras/page.tsx):
 * fica liberado aqui para o buscador conseguir ler esse `noindex` — barrar no
 * robots esconderia a página do robô, mas não do índice.
 *
 * No endereço do 41 Carreiras o proxy reescreve `/robots.txt` para a rota do
 * portal de vagas (src/app/api/carreiras/robots/route.ts) antes de chegar aqui.
 */
export const TELAS_PUBLICAS = [
  "/$",
  "/sobre",
  "/login",
  "/portal/login",
  "/portal/esqueci-senha",
  "/portal/redefinir-senha",
  "/portal/privacidade",
  "/portal/quero-ser-cliente",
  "/carreiras$",
];

export function robotsDoConnect(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: TELAS_PUBLICAS,
      disallow: "/",
    },
  };
}
