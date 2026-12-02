import type { NextConfig } from "next";

// Content-Security-Policy pragmática: bloqueia origens externas de script/estilo
// (contém XSS a self), clickjacking (frame-ancestors none) e injeção de <base>.
// 'unsafe-inline'/'unsafe-eval' seguem permitidos porque o Next injeta scripts e
// estilos inline na hidratação — apertar isso com nonce é um follow-up separado.
const csp = [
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
  "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  // Service worker de push (public/sw.js) — sem isto cairia no fallback de
  // script-src, que funciona mas fica implícito; explícito documenta a intenção.
  "worker-src 'self'",
  "font-src 'self' data:",
  // brasilapi.com.br: autocompletar dados da empresa a partir do CNPJ; viacep.com.br:
  // autocompletar endereço a partir do CEP (ambos em EmpresaForm.tsx) — sem essas
  // origens liberadas, o fetch falha silenciosamente bloqueado pela CSP (a falha de
  // rede já é tratada como best-effort no form).
  "connect-src 'self' https://brasilapi.com.br https://viacep.com.br",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "object-src 'none'",
  "form-action 'self'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  ...(process.env.CONNECT_QA_DIST_DIR === ".local/sped-fiscal/next" ? { distDir: ".local/sped-fiscal/next" } : {}),
  ...(process.env.CONNECT_QA_DIST_DIR === ".local/sped-fiscal/next" ? { typescript: { tsconfigPath: ".local/sped-fiscal/tsconfig.json" } } : {}),
  // Gera .next/standalone (server.js minimal) para imagem Docker enxuta no EasyPanel
  output: "standalone",
  // Fixa a raiz no diretório do projeto (há outros lockfiles em Documents/);
  // sem isto o Next infere a raiz errada e o standalone sai aninhado/quebrado.
  outputFileTracingRoot: __dirname,
  turbopack: { root: __dirname },
  experimental: {
    // Canal de debug do React (só no `next dev`; padrão ligado no 16.2). No
    // 16.2.7–16.2.x ele dá `location.reload()` quando acha que a página veio
    // do cache, pelo `transferSize === 0` — e no Firefox esse valor fica 0
    // enquanto o HTML ainda chega em streaming. A Home (vários Suspense)
    // recarregava 2–3 vezes a cada F5. Corrigido no Next 16.3 (PR
    // vercel/next.js#94128); ao subir para 16.3+, esta linha pode sair.
    // Produção não usa o canal.
    reactDebugChannel: false,
    // Corpo máximo de Server Action. O padrão do Next é 1 MB, e a recusa
    // acontece ANTES de a action rodar — o import do Omie anunciava 8 MB e,
    // acima de 1 MB, falhava com erro genérico em vez de "arquivo maior que 8
    // MB". 10 MB cobre os 8 MB do arquivo mais o envelope multipart, e é o
    // mesmo teto padrão do proxy (`proxyClientMaxBodySize`): subir só este
    // faria o corpo ser cortado lá antes de chegar aqui.
    serverActions: { bodySizeLimit: "10mb" },
    // O corpo que o proxy guarda antes de repassar à rota (padrão 10 MB; acima
    // disso ele corta o corpo). Os Arquivos (09/10/2026) aceitam 10 MB por
    // arquivo numa rota (/api/arquivos/enviar e /portal/arquivos/enviar), e o
    // envelope multipart precisa caber junto: 1 MB de folga.
    //
    // 26 MB desde 23/10/2026: o envio de documentos ao motor SPED
    // (/api/fiscal/sped/envios/documentos, API-CONNECT §13.3) aceita até 25 MiB
    // num corpo só, porque o motor faz a idempotência do lote inteiro. Abaixo
    // disso o proxy cortaria o lote em silêncio e o multipart chegaria
    // quebrado. As outras rotas continuam conferindo os próprios tetos.
    proxyClientMaxBodySize: "26mb",
  },
  // Endereços sem o setor (decisão do Kauan, 04/11/2026): o endereço é do
  // módulo, que pode mudar de setor num escritório; as sub-telas ficam embaixo
  // do módulo. Os antigos levam aos novos, com a query junto. Temporário (307):
  // um 308 ficaria no cache do navegador se um dia o endereço voltar.
  async redirects() {
    return [
      { source: "/societario/exigencias/:caminho*", destination: "/exigencias/:caminho*", permanent: false },
      { source: "/societario/robo/:caminho*", destination: "/robo/:caminho*", permanent: false },
      { source: "/societario/relatorios/:caminho*", destination: "/processos/relatorios/:caminho*", permanent: false },
      { source: "/societario/ia/:caminho*", destination: "/processos/ia/:caminho*", permanent: false },
      { source: "/contabil/sped/:caminho*", destination: "/sped-contabil/:caminho*", permanent: false },
      // A Tech (04/11/2026, depois do #378 e do #380).
      { source: "/tech/controle-interno/:caminho*", destination: "/controle-interno/:caminho*", permanent: false },
      { source: "/tech/ceci/:caminho*", destination: "/ceci/:caminho*", permanent: false },
      // O GitHub virou a Produtividade (05/11/2026); desde 06/11 os
      // desenvolvedores e os times são a aba Pessoas, e o GitHub fica com o
      // Geral e os repositórios. Os específicos antes do geral. A API
      // (/api/github) não muda.
      // Desde 02/12/2026 (melhoria-956) a aba Pessoas saiu: o que cada pessoa
      // entregou, e o GitHub dela, mora no Resumo do Controle interno; Times
      // e cores passou para dentro do GitHub.
      { source: "/github/desenvolvedores", destination: "/controle-interno/resumo", permanent: false },
      { source: "/github/times", destination: "/produtividade/github/times", permanent: false },
      { source: "/produtividade/github/desenvolvedores", destination: "/controle-interno/resumo", permanent: false },
      { source: "/produtividade/pessoas/times", destination: "/produtividade/github/times", permanent: false },
      { source: "/produtividade/pessoas", destination: "/controle-interno/resumo", permanent: false },
      { source: "/github/:caminho*", destination: "/produtividade/github/:caminho*", permanent: false },
      // O endereço do módulo (o do menu, da busca e dos links antigos) abre o
      // GitHub, a única tela da Produtividade desde 02/12/2026. Só o endereço
      // exato — as telas ficam embaixo dele.
      { source: "/produtividade", destination: "/produtividade/github", permanent: false },
      // O grupo "Licenças" do Societário virou "Regularização" (09/11/2026).
      { source: "/setor/:code/grupo/licencas", destination: "/setor/:code/grupo/regularizacao", permanent: false },
      // O Fiscal (05/11/2026), como o SPED do Contábil: as quatro etapas do
      // SPED na raiz de /sped-fiscal, e as telas do motor embaixo, em /motor.
      // A ordem importa: /fiscal/sped antes da regra geral de /fiscal.
      { source: "/fiscal/sped/:caminho*", destination: "/sped-fiscal/:caminho*", permanent: false },
      { source: "/fiscal/:caminho*", destination: "/sped-fiscal/motor/:caminho*", permanent: false },
      // Cadastros (05/11/2026): o endereço curto abre a primeira aba. Cada aba
      // segue com o próprio endereço (/empresas, /pessoas…), que é o que os
      // links de cadastro (/empresas/123) e os filtros guardados usam.
      { source: "/cadastros", destination: "/empresas", permanent: false },
      // O Apoio no Geral (05/11/2026): senhas e manuais deixam de ser só do BPO.
      { source: "/bpo-senhas/:caminho*", destination: "/senhas/:caminho*", permanent: false },
      { source: "/bpo-manual/:caminho*", destination: "/manuais/:caminho*", permanent: false },
      // O modelo de pastas saiu das Configurações para dentro dos Arquivos
      // (02/12/2026, MEL-945): o endereço antigo leva ao novo.
      { source: "/admin/arquivos", destination: "/arquivos/modelo", permanent: false },
      // Campos customizados saíram das telas (02/12/2026, MEL-945): os endereços
      // antigos levam a Configurações. Os dados seguem no banco.
      { source: "/admin/campos/:caminho*", destination: "/admin", permanent: false },
      // As tags foram para o Quadro de tarefas do setor (02/12/2026, MEL-945):
      // /admin/tags descobre o setor; os endereços de antes de 20/10 passam por ela.
      { source: "/admin/tags/novo", destination: "/admin/tags?novo=1", permanent: false },
      { source: "/admin/tags/:id/editar", destination: "/admin/tags?editar=:id", permanent: false },
    ];
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // A pré-visualização do anexo do chamado (02/12/2026, funcionalidade-987):
      // o PDF abre num quadro dentro do próprio Connect, então este caminho — e
      // só ele — aceita ser emoldurado pela mesma origem. Vem depois da regra
      // geral: a última chave igual vence. O resto da política segue fechado.
      {
        source: "/api/chamados/anexos/:id/ver",
        headers: [
          { key: "Content-Security-Policy", value: "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
        ],
      },
      // Sem isto, qualquer cache intermediário (CDN/proxy na frente do domínio,
      // fora do controle deste app) pode servir HTML de um deploy anterior —
      // e como a referência de Server Action embutida no HTML é específica de
      // cada build, isso causa "Failed to find Server Action" (404 na Server
      // Action) mesmo depois de hard refresh no navegador, porque o HTML nunca
      // chega a ser revalidado na origem. Exclui os assets estáticos do Next
      // (hash no nome do arquivo, já são cacheáveis por design) e os arquivos
      // de PWA/push, que precisam do próprio cache do navegador.
      {
        source: "/((?!_next/static|_next/image|favicon.ico|icons|brand|manifest.webmanifest|sw.js).*)",
        headers: [{ key: "Cache-Control", value: "no-store, must-revalidate" }],
      },
    ];
  },
};

export default nextConfig;
