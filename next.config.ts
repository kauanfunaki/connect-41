import type { NextConfig } from "next";

import { CSP_DA_API } from "./src/lib/seguranca/csp";

// A Content-Security-Policy das telas sai do proxy, com um nonce por requisição
// (04/12/2026, src/lib/seguranca/csp.ts): sem `'unsafe-inline'` nos scripts. Aqui
// ficam os cabeçalhos fixos e a política das rotas de API, que o proxy não toca.
const securityHeaders = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  // HTTPS sempre, por um ano, também nos subdomínios dos setores (04/12/2026):
  // sem isto, quem digita o endereço numa rede comprometida pode ser interceptado
  // antes do redirecionamento para HTTPS. `preload` fica de fora: é difícil de
  // desfazer e pede todo subdomínio de useconnect.com.br em HTTPS para sempre.
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  // A janela do Connect não divide contexto com janela de outro site (04/12/2026).
  // O login do Google do portal é por redirecionamento, sem popup.
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // Sem política de Flash/PDF entre domínios (crossdomain.xml): nenhuma (MEL-1032, 07/12/2026).
  { key: "X-Permitted-Cross-Domain-Policies", value: "none" },
  // O que o Connect serve só é carregado por página do próprio site (MEL-1032,
  // 07/12/2026): outro site não põe uma rota de API ou um arquivo do Connect num
  // <img>/<script> com o cookie de quem está logado. "same-site", e não
  // "same-origin": os endereços por setor (*.useconnect.com.br) são o mesmo site.
  // O logo dos e-mails é a exceção (abaixo), porque o leitor de e-mail o busca de
  // fora. Sem Cross-Origin-Embedder-Policy: ela barraria o player do YouTube
  // (youtube-nocookie) e as miniaturas e fotos de fora (i.ytimg.com, GitHub), que
  // não mandam os cabeçalhos que ela exige.
  { key: "Cross-Origin-Resource-Policy", value: "same-site" },
];

/**
 * O que o e-mail carrega do Connect (src/lib/email/marcaDoEmail.ts): o logo do
 * Connect (/brand) e o do escritório (/api/workspace-logos). O leitor de e-mail é
 * outro site; com "same-site", o logo sumiria no Outlook da web e afins.
 */
const LIDO_PELO_EMAIL = [{ key: "Cross-Origin-Resource-Policy", value: "cross-origin" }];

const nextConfig: NextConfig = {
  // Sem anunciar a versão do servidor ("X-Powered-By: Next.js") a quem procura falha (04/12/2026).
  poweredByHeader: false,
  ...(process.env.CONNECT_QA_DIST_DIR === ".local/sped-fiscal/next" ? { distDir: ".local/sped-fiscal/next" } : {}),
  typescript: {
    ...(process.env.CONNECT_QA_DIST_DIR === ".local/sped-fiscal/next" ? { tsconfigPath: ".local/sped-fiscal/tsconfig.json" } : {}),
    // Só no CI (04/12/2026): o job "Tipos" roda o tsc em paralelo, e o build não
    // repete a checagem (~105 s). O build do EasyPanel não tem esta variável e
    // continua checando os tipos.
    ...(process.env.CONNECT_CI_TIPOS_A_PARTE === "1" ? { ignoreBuildErrors: true } : {}),
  },
  // Gera .next/standalone (server.js minimal) para imagem Docker enxuta no EasyPanel
  output: "standalone",
  // Fixa a raiz no diretório do projeto (há outros lockfiles em Documents/);
  // sem isto o Next infere a raiz errada e o standalone sai aninhado/quebrado.
  outputFileTracingRoot: __dirname,
  turbopack: { root: __dirname },
  // A miniatura da grade dos Arquivos (18/12/2026, MEL-1478) desenha a primeira
  // página do PDF com o @napi-rs/canvas, que é binário nativo: fica fora do
  // pacote do servidor e vai para o standalone pelo rastreio, com o binário de
  // Linux que o `npm ci` da imagem instala. O sharp já está na lista do Next.
  serverExternalPackages: ["@napi-rs/canvas"],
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
    //
    // 101 MB desde 11/12/2026 (MIG-1120, passo D): com os Arquivos no bucket
    // R2, o limite por arquivo é 100 MB (`tamanhoMaximoNoDrive`), nas rotas
    // /api/arquivos/enviar, /portal/arquivos/enviar, /api/v1/arquivos e
    // /api/ops/watchers/<slug>/arquivos (pasta de rede). O valor é um só para o
    // app inteiro — o Next não tem este teto por rota, e tirar essas rotas do
    // matcher do proxy as deixaria sem a limpeza dos cabeçalhos de identidade.
    // Custo: o proxy guarda na memória o corpo de cada pedido até este tamanho,
    // em qualquer rota; quem não espera corpo grande confere o Content-Length
    // antes de ler. As Server Actions seguem em 10 MB (`serverActions`, acima):
    // o envio aos Arquivos é por rota, e o "Guardar também em Arquivos" das
    // actions copia anexos dos módulos, que já têm 10 MB.
    proxyClientMaxBodySize: "101mb",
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
      // O menu do BPO pelos módulos do Omie (06/12/2026, MEL-1150): Contas,
      // Banco e caixa e Resultado viraram Finanças. Só no BPO: o grupo Contas
      // continua existindo no Financeiro. "Documentos" não redireciona: é o
      // grupo do Documentos fiscais, que pode estar também no BPO.
      { source: "/setor/bpo/grupo/:grupo(contas|banco-e-caixa|resultado)", destination: "/setor/bpo/grupo/financas", permanent: false },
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
      // As telas do DP perderam o "2" do endereço (10/12/2026, MEL-1320): o
      // link salvo, o favorito e o e-mail antigo em /dp2/… levam ao mesmo lugar
      // em /dp/…. A query (?empresa=…) vai junto: o redirect do Next a repassa.
      { source: "/dp2", destination: "/dp", permanent: false },
      { source: "/dp2/:caminho*", destination: "/dp/:caminho*", permanent: false },
      // O Quadro de pessoal juntou-se aos Colaboradores do DP (07/12/2026,
      // MIG-1173, etapa 2 do DP único): o endereço antigo leva à lista que
      // ficou, com a empresa (`?empresa=`) junto.
      { source: "/colaboradores-clientes", destination: "/dp/colaboradores", permanent: false },
      // As telas do DP atual saíram (07/12/2026, MIG-1173, etapa 5 do DP
      // único): cada endereço leva ao par no DP. A empresa da ficha vai junto
      // onde o endereço a tem. Os da ficha da pessoa (salário, férias,
      // afastamentos, desligamento, exames, benefícios) são páginas que
      // redirecionam (src/lib/dp/irParaODpServidor.ts), porque precisam da
      // empresa da pessoa.
      { source: "/colaboradores", destination: "/dp/colaboradores", permanent: false },
      // A aba do link salvo (/admissoes?aba=ferias) leva à tela da aba, não a
      // Colaboradores (08/12/2026, BUG-1273). Antes da regra geral: a primeira
      // que casa vale.
      { source: "/admissoes", has: [{ type: "query", key: "aba", value: "ferias" }], destination: "/dp/ferias", permanent: false },
      { source: "/admissoes", has: [{ type: "query", key: "aba", value: "desligamentos" }], destination: "/dp/rescisoes", permanent: false },
      { source: "/admissoes", has: [{ type: "query", key: "aba", value: "afastamentos" }], destination: "/dp/esocial?tipo=S-2230", permanent: false },
      { source: "/admissoes", destination: "/dp/colaboradores", permanent: false },
      { source: "/ferias", destination: "/dp/ferias", permanent: false },
      { source: "/desligamentos", destination: "/dp/rescisoes", permanent: false },
      // O afastamento é o S-2230: o eSocial abre filtrado nele (08/12/2026, BUG-1273).
      { source: "/afastamentos", destination: "/dp/esocial?tipo=S-2230", permanent: false },
      { source: "/pessoas/:id/desligamento/:terminationId/conferencia", destination: "/pessoas/:id/desligamento", permanent: false },
      { source: "/empresas/:id/folha/:caminho*", destination: "/dp/competencia?empresa=:id", permanent: false },
      { source: "/empresas/:id/beneficios/:caminho*", destination: "/dp/colaboradores?empresa=:id", permanent: false },
      { source: "/empresas/:id/rescisao-config", destination: "/dp/configuracao?empresa=:id", permanent: false },
      { source: "/admin/rescisao", destination: "/dp/configuracao", permanent: false },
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
      // As rotas de API devolvem JSON e arquivos, sem script: a política mais fechada.
      { source: "/api/:path*", headers: [{ key: "Content-Security-Policy", value: CSP_DA_API }] },
      // Os logos que vão nos e-mails (depois da regra geral: a última chave igual vence).
      { source: "/brand/:path*", headers: LIDO_PELO_EMAIL },
      { source: "/api/workspace-logos/:path*", headers: LIDO_PELO_EMAIL },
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
      // O documento dos pagamentos sem nota ao lado da pendência (18/12/2026,
      // MIG-1085, desenho C): o PDF abre num quadro do Contábil, como o anexo do chamado.
      // A prévia dos Arquivos (18/12/2026, MEL-1478, I3): o PDF aberto (`?ver=1`)
      // aparece num quadro do painel ao lado da lista, como o anexo do chamado.
      // Só com `?ver=1` — o download continua sem poder ser emoldurado.
      {
        source: "/api/arquivos/:id",
        has: [{ type: "query", key: "ver", value: "1" }],
        headers: [
          { key: "Content-Security-Policy", value: "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; frame-ancestors 'self'; base-uri 'none'; form-action 'none'" },
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
        ],
      },
      {
        source: "/api/contabil/pagamentos/documento",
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
      // A miniatura da grade dos Arquivos (MEL-1478) fica no cache do navegador
      // de quem vê, por um dia: depois da regra geral, que a última chave igual vence.
      { source: "/api/arquivos/:id/miniatura", headers: [{ key: "Cache-Control", value: "private, max-age=86400" }] },
    ];
  },
};

export default nextConfig;
