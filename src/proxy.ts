import { NextRequest, NextResponse } from "next/server";
import { ehIngestaoOps } from "@/lib/ops/regras";
import { ehRotaDoServicoDeBackup } from "@/lib/backup/rotas";
import { ehRotaDeTokenPessoal } from "@/lib/tokens-pessoais/regras";
import { ehCaminhoDoPortal, ehRotaPublicaDoPortal, PORTAL_COOKIE } from "@/lib/auth/portal";
import { jwtVerify } from "jose";
import type { AccessTokenPayload } from "@/lib/auth/types";
import {
  baseDomain,
  COOKIE_SETOR_ATIVO,
  HEADER_SETOR_ATIVO,
  hostNovoDoAntigo,
  hostSuffix,
  hostSuffixAntigo,
  resolveSectorHint,
} from "@/lib/auth/activeSector";
import { RENOVACAO_COOKIE, accessCookieOptions } from "@/lib/auth/cookies";
import { identidadeNoEscritorio } from "@/lib/auth/trocaDeEscritorio";
import { HEADER_SETOR_DE_ORIGEM } from "@/lib/auth/setorDeOrigem";
import { ehHostDoSite } from "@/lib/site/host";
import { ehChamadaDeAcao, respostaDaAcaoSemSessao } from "@/lib/auth/sessaoNaAcao";
import { conferirLimiteDeGravacao, ehPedidoQueGrava, respostaDoLimiteDeGravacao } from "@/lib/seguranca/limiteDeGravacao";
import { cspDasTelas, gerarNonce } from "@/lib/seguranca/csp";
import { CABECALHO_DO_CAMINHO, caminhoComSlug } from "@/lib/tenants/slugAnterior";
import {
  COOKIE_DE_ENTRADA,
  COOKIE_DE_TESTE,
  HORAS_DE_TESTE,
  PAGINA_DE_MANUTENCAO,
  ehPrefetch,
  opcoesDoCookieDeTeste,
  passaPelaManutencao,
  semManutencaoEmTeste,
  telaParaConferir,
  testeNaManutencao,
} from "@/lib/manutencao/regras";
import { ESPERA_MS, ROTA_DAS_TELAS_EM_MANUTENCAO, enderecoInternoDaRota, telasEmManutencaoNoProxy, telasQueBloqueiam } from "@/lib/manutencao/noProxy";
import {
  PAGINA_NAO_ENCONTRADA,
  configDeCarreiras,
  ehHostDeCarreiras,
  normalizarHost,
  rotaNoHostDeCarreiras,
  type ConfigDeCarreiras,
} from "@/lib/carreiras/enderecoDeCarreiras";

// jose usa Web Crypto API — funciona tanto no runtime Node quanto no Edge
// (ao contrário de jsonwebtoken). Mantido mesmo após a migração pra Proxy
// (que roda em Node por padrão no Next 16) por já ser runtime-agnóstico.
async function verifyAccessEdge(token: string): Promise<AccessTokenPayload> {
  const secret = new TextEncoder().encode(process.env.JWT_ACCESS_SECRET ?? "");
  const { payload } = await jwtVerify(token, secret, { algorithms: ["HS256"] });
  // Token de portal não vale como sessão interna, mesmo assinado com o mesmo
  // segredo. Espelha a recusa de `verifyAccess` em jwt.ts — o Edge precisa da
  // mesma regra porque é ele quem decide antes.
  if ((payload as { kind?: string }).kind === "portal") {
    throw new Error("Token de portal não vale como sessão interna");
  }
  return payload as unknown as AccessTokenPayload;
}

const PUBLIC_PATHS = [
  "/login",
  "/api/auth/login",
  "/api/auth/login-form",
  "/api/auth/refresh",
  // A volta de quem chega sem access token válido (13/11/2026): é ela que
  // confere o refresh token, que só vale em /api/auth. Ver `paraARenovacao`.
  "/api/auth/renovar",
  "/api/auth/logout",
  "/api/health",
  // Chamado por scheduler externo (n8n), sem sessão de usuário — autentica a
  // própria requisição via CRON_SERVICE_TOKEN dentro do route handler (ver
  // src/app/api/cron/alerts/route.ts), não pelo JWT deste proxy.
  "/api/cron/",
  // Assets estáticos servidos sob /public — sem token, o proxy redirecionava
  // essas requisições pro /login (retornando HTML em vez da imagem), quebrando o
  // logo na tela de login e na tela de loading pós-login (contextos sem sessão).
  "/brand/",
  // Miniaturas dos vídeos da ajuda (08/10/2026): a ajuda do portal também as
  // mostra, e a sessão do portal não abre caminho interno. Só imagens geradas
  // das gravações, com dados fictícios.
  "/miniaturas/",
  // PWA: manifest.webmanifest é referenciado no <head> de toda página, inclusive
  // /login (sem sessão) — o navegador avalia "instalável" ali antes do login, e
  // um redirect pro /login em vez do JSON quebra isso. O service worker
  // (/sw.js) e os ícones do manifest também não podem depender de cookie de
  // sessão: o navegador re-executa o worker em background pra entregar push e
  // mostrar a notificação (com ícone) mesmo sem nenhuma aba aberta/sessão ativa.
  "/manifest.webmanifest",
  "/sw.js",
  "/icons/",
  // Digital Asset Links: o Android busca isto sem sessão, no primeiro
  // lançamento do app Android que embrulha o portal, para decidir se abre sem
  // a barra de endereço. Um redirect para o login devolveria HTML onde ele
  // espera JSON, e a verificação falharia em silêncio — o app abriria com a
  // faixa do Chrome no topo e ninguém saberia por quê.
  "/.well-known/",
  // Link público de visualização de Documentos para Clientes — o cliente que
  // recebe o e-mail não tem (e não deve precisar de) login no Connect 41. A
  // prova de acesso é o token na própria URL, validado dentro da rota.
  "/d/",
  // Portal público de vagas por tenant — candidato não tem login. A página
  // valida o slug e só expõe vagas com isPublic; a candidatura entra pela
  // rota /api/carreiras/apply (rate-limited por IP dentro do handler).
  "/carreiras/",
  "/api/carreiras/",
  // Admissão digital self-service — novo colaborador não tem login. A página e
  // a rota de submit validam o token do AdmissaoLink (status PENDENTE + não
  // expirado) internamente; token inexistente é rate-limited por IP.
  "/admissao/",
  "/api/admissao/",
  // Teste comportamental (DISC) self-service — candidato não tem login. Mesmo
  // padrão da admissão digital: página e rota de submit validam o token do
  // AssessmentLink internamente; token inexistente é rate-limited por IP.
  "/teste/",
  "/api/teste/",
  // Pedido pelo link público (09/11/2026) — quem pede ainda não é cliente e
  // não tem login. A página e o envio conferem o escritório, o assunto e se o
  // assunto aceita pedido pelo link; o envio tem anti-robô e limite por IP.
  "/pedido/",
  // Eventos do mês do DP 2 (12/11/2026) — o cliente informa horas extras,
  // faltas e comissões sem login. A página e o envio conferem o token do
  // Dp2PedidoDeEventos (aberto e não vencido); token inexistente é limitado por IP.
  "/eventos-do-mes/",
  // Logo do escritório (só ele: o nome do arquivo é o id do escritório e a rota
  // aceita só imagem). Aparece em telas de quem não tem sessão da equipe — vagas,
  // admissão, teste do candidato e a entrada do portal —, e com 401 a imagem
  // simplesmente não aparecia (08/10/2026).
  "/api/workspace-logos/",
  // O webhook do Chatwoot saiu em 02/12/2026 (MIG-967), com a rota: o Connect
  // não recebe mais nada do Chatwoot.
  // Webhook do WhatsApp — chamado pela Meta, sem sessão. O :integrationId da
  // URL NÃO autentica nada: quem autentica é a assinatura HMAC do App Secret
  // da BM (X-Hub-Signature-256), verificada dentro da rota. O GET da mesma
  // rota responde ao desafio de verificação, comparando o verify token em
  // tempo constante (ver src/lib/whatsapp/assinatura.ts).
  "/api/integrations/whatsapp/webhook/",
  // Robô da auditoria de contratos (11/11/2026, vindo do Aditiva Pronto): o
  // programa do PC da rede, sem sessão. Quem autentica é a rota, pelo token da
  // automação `auditoria_contratos` do Ops Center (src/lib/honorarios/robo.ts),
  // e o módulo precisa estar ligado. Os caminhos são os do Aditiva, para o robô
  // não mudar.
  "/api/audit/robot/",
];

// Headers de identidade que SÓ podem ser setados por este proxy. Qualquer
// valor vindo do cliente é removido antes de qualquer decisão — senão um request
// forjado com `x-user-role: SUPER_ADMIN` seria confiado por getAuthContext().
const IDENTITY_HEADERS = [
  "x-user-id",
  "x-tenant-id",
  "x-user-role",
  "x-user-sectors",
  "x-home-tenant-id",
  HEADER_SETOR_DE_ORIGEM,
  // Setor ativo é só filtro de visão, não permissão — mas ainda assim não pode
  // vir do cliente: quem o define é este proxy, a partir do host e do cookie.
  HEADER_SETOR_ATIVO,
  // O caminho dos links públicos com slug (08/12/2026, MIG-1195): é ele que diz
  // ao layout para onde redirecionar o slug antigo. Quem põe é este proxy.
  CABECALHO_DO_CAMINHO,
];

function stripIdentityHeaders(headers: Headers): void {
  for (const h of IDENTITY_HEADERS) headers.delete(h);
}

function loginRedirect(req: NextRequest): NextResponse {
  const url = new URL("/login", req.url);
  // Preserva o destino original (login-form devolve pra cá em vez de sempre
  // cair na Home) — só o pathname+search, nunca a origin, pra não virar
  // open-redirect caso alguém monte a URL de fora.
  const next = `${req.nextUrl.pathname}${req.nextUrl.search}`;
  if (next !== "/") url.searchParams.set("next", next);
  return NextResponse.redirect(url);
}

// Sem access token que valha, a navegação passa por /api/auth/renovar antes do
// login (13/11/2026, bug-693). O access token dura 15 minutos e o cookie dele
// também: quem fecha a aba e volta depois (por um link, pelo endereço, pela
// aba de novo) chega aqui sem ele. O refresh token renovaria — mas o cookie
// dele só vai a /api/auth (Path), e o proxy nunca o recebe numa página. Até
// esta data o proxy tentava renovar aqui mesmo (o `tryRefresh`), sem o cookie
// e, na produção, pedindo em https://0.0.0.0:3000, onde o servidor não fala
// https: nunca renovou ninguém, e todo mundo voltava pelo login.
//
// A rota renova e devolve a pessoa à página pedida; sem sessão que valha, vai
// ao login com o destino. Só GET: uma ação (POST) de aba velha não pode virar
// navegação. E nunca duas vezes seguidas: a rota marca a volta com o cookie
// `RENOVACAO_COOKIE`, e se a página chegar com ele e ainda sem access token
// que valha, o cookie novo não pegou no navegador — login, em vez de laço.
function paraARenovacao(req: NextRequest): NextResponse | null {
  if (req.method !== "GET" || req.cookies.get(RENOVACAO_COOKIE)?.value) return null;
  const url = new URL("/api/auth/renovar", req.url);
  const next = `${req.nextUrl.pathname}${req.nextUrl.search}`;
  if (next !== "/") url.searchParams.set("next", next);
  return NextResponse.redirect(url);
}

function applyIdentityHeaders(headers: Headers, payload: AccessTokenPayload, req: NextRequest): { tenantId: string; sectors: string[] } {
  // Troca de workspace: só tem efeito se o tenant do cookie estiver entre os
  // que o próprio token autoriza (accessibleTenants, só populado p/ SUPER_ADMIN).
  // Isso evita depender de acesso a banco aqui no proxy. A regra, com os
  // setores (vazios fora do escritório de origem), mora em trocaDeEscritorio.ts.
  const efetiva = identidadeNoEscritorio(payload, req.cookies.get("active_tenant_id")?.value);

  headers.set("x-user-id", payload.sub);
  headers.set("x-tenant-id", efetiva.tenantId);
  headers.set("x-user-role", payload.role);
  headers.set("x-user-sectors", efetiva.sectors.join(","));
  headers.set("x-home-tenant-id", payload.tenantId);
  // O setor de origem só vale no escritório de origem (Ajustes Gerais 6D,
  // 02/12/2026): visitando outro, o código pode nem existir lá, e a pessoa
  // escolhe o setor como sempre.
  if (payload.originSector && efetiva.tenantId === payload.tenantId) headers.set(HEADER_SETOR_DE_ORIGEM, payload.originSector);

  // Candidato a setor ativo — o subdomínio ganha do cookie, para link
  // compartilhado abrir no setor certo em vez do último que o destinatário
  // usou. Só candidato: quem valida contra os setores da pessoa é
  // resolveActiveSector(), em getAuthContext.
  const hint = resolveSectorHint(
    req.headers.get("host"),
    req.cookies.get(COOKIE_SETOR_ATIVO)?.value ?? null,
  );
  if (hint) headers.set(HEADER_SETOR_ATIVO, hint);
  return efetiva;
}

// ── Telas em manutenção (13/11/2026) ─────────────────────────────────────────
//
// Uma tela de setor em manutenção abre o aviso no lugar dela, no mesmo
// endereço — inclusive pela navegação do menu, que não recarrega o layout.
// Por isso a regra mora aqui, e não em cada página. A tela fica bloqueada para
// todos; quem conserta (Tech e Super Admin) entra só depois de "Abrir para
// testar", no aviso (o cookie de `COOKIE_DE_TESTE`). A lista vem da rota
// `/api/manutencao/telas`, guardada por alguns segundos (src/lib/manutencao/noProxy.ts):
// o proxy continua sem ir ao banco. Qualquer falha deixa a tela abrir.
// Só as de bloqueio entram (04/12/2026, FUN-1038): a tela em teste abre para
// todos, com a faixa que o layout põe (`telasQueBloqueiam`).
async function buscarTelasEmManutencao(req: NextRequest, accessToken: string): Promise<ReadonlyMap<string, string>> {
  const cookies = [`access_token=${accessToken}`];
  const escritorio = req.cookies.get("active_tenant_id")?.value;
  if (escritorio) cookies.push(`active_tenant_id=${escritorio}`);
  const res = await fetch(enderecoInternoDaRota(ROTA_DAS_TELAS_EM_MANUTENCAO, req.url), {
    headers: { cookie: cookies.join("; ") },
    signal: AbortSignal.timeout(ESPERA_MS),
  });
  if (!res.ok) throw new Error(`a rota respondeu ${res.status}`);
  const { telas } = (await res.json()) as { telas?: unknown };
  return telasQueBloqueiam(telas);
}

/** Segue para a tela pedida — ou para o aviso, se ela estiver em manutenção para quem pede. */
async function seguirParaATela(
  req: NextRequest,
  headers: Headers,
  payload: AccessTokenPayload,
  accessToken: string,
): Promise<NextResponse> {
  const efetiva = applyIdentityHeaders(headers, payload, req);
  // Limite de gravações por pessoa (BUG-1350): um laço na tela não derruba o servidor.
  if (ehPedidoQueGrava(req.method, req.nextUrl.pathname, req.headers)) {
    const espera = conferirLimiteDeGravacao(payload.sub);
    if (espera !== null) return respostaDoLimiteDeGravacao(espera, req.nextUrl.pathname.startsWith("/api/")) as NextResponse;
  }
  const tela = telaParaConferir(req.method, req.nextUrl.pathname);
  if (!tela) return NextResponse.next({ request: { headers } });
  const emManutencao = await telasEmManutencaoNoProxy(efetiva.tenantId, () => buscarTelasEmManutencao(req, accessToken));
  const manutencao = emManutencao.get(tela);
  if (!manutencao) return NextResponse.next({ request: { headers } });
  // O aviso volta a cada entrada na tela (25/11/2026, bug-833): ver `testeNaManutencao`.
  const cookieDeTeste = req.cookies.get(COOKIE_DE_TESTE)?.value;
  const teste = testeNaManutencao({
    conserta: passaPelaManutencao({ role: payload.role, sectors: efetiva.sectors }),
    manutencao,
    tela,
    cookieDeTeste,
    cookieDeEntrada: req.cookies.get(COOKIE_DE_ENTRADA)?.value,
    referer: req.headers.get("referer"),
    prefetch: ehPrefetch(req.headers),
  });
  if (teste.abre) {
    const res = NextResponse.next({ request: { headers } });
    if (teste.gastaEntrada) res.cookies.delete(COOKIE_DE_ENTRADA);
    return res;
  }
  const destino = req.nextUrl.clone();
  destino.pathname = PAGINA_DE_MANUTENCAO;
  destino.searchParams.set("tela", tela);
  const res = NextResponse.rewrite(destino, { request: { headers } });
  if (teste.tiraDoTeste) {
    const resto = semManutencaoEmTeste(cookieDeTeste, manutencao);
    if (resto) res.cookies.set(COOKIE_DE_TESTE, resto, opcoesDoCookieDeTeste(HORAS_DE_TESTE * 60 * 60));
    else res.cookies.delete(COOKIE_DE_TESTE);
  }
  return res;
}

// ── 41 Carreiras ─────────────────────────────────────────────────────────────
//
// O endereço próprio do portal de vagas da 41 (13/10/2026, ver
// lib/carreiras/enderecoDeCarreiras). Nele só existe o portal — as vagas, a
// conta do candidato e a candidatura —, numa lista fechada: o resto é "não
// encontrada", para a equipe e o Portal do Cliente nunca aparecerem ali. Não
// há sessão a conferir: nenhuma rota do portal usa a identidade da equipe, e os
// cabeçalhos de identidade saem como em qualquer outro caminho.
function proxyDoPortalDeCarreiras(req: NextRequest, config: ConfigDeCarreiras): NextResponse {
  const { pathname, search } = req.nextUrl;

  // Endereço provisório → principal, mesmo caminho. Só GET/HEAD: um POST
  // (candidatura, ação da conta) de uma aba aberta antes da troca é atendido
  // onde chegou, em vez de virar um redirect que o navegador não repete.
  const host = normalizarHost(req.headers.get("host"));
  const soLeitura = req.method === "GET" || req.method === "HEAD";
  if (host !== config.principal && soLeitura && !pathname.startsWith("/api/") && !pathname.startsWith("/_next/")) {
    return NextResponse.redirect(`https://${config.principal}${pathname}${search}`, 308);
  }

  const headers = new Headers(req.headers);
  stripIdentityHeaders(headers);

  const rota = rotaNoHostDeCarreiras(pathname, config.tenantSlug);
  switch (rota.tipo) {
    case "seguir":
      return NextResponse.next({ request: { headers } });
    case "reescrever": {
      const destino = req.nextUrl.clone();
      destino.pathname = rota.para;
      return NextResponse.rewrite(destino, { request: { headers } });
    }
    case "redirecionar":
      // O destino é o endereço principal do portal (configuração), com o caminho
      // que rotaNoHostDeCarreiras devolveu: nunca outro host vindo do pedido.
      return NextResponse.redirect(`https://${config.principal}${rota.para}${search}`, 308);
    case "nao-encontrada":
      if (pathname.startsWith("/api/")) return NextResponse.json({ error: "Não encontrado" }, { status: 404 });
      return new NextResponse(PAGINA_NAO_ENCONTRADA, {
        status: 404,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
  }
}

/**
 * A entrada do proxy: a Content-Security-Policy das telas, com um nonce por
 * requisição (04/12/2026, src/lib/seguranca/csp.ts), em volta de tudo o que o
 * proxy já fazia (`proxyDoConnect`).
 *
 * O nonce e a política vão no pedido — o Next lê o `'nonce-…'` do cabeçalho
 * `Content-Security-Policy` do pedido e o põe nos scripts dele; o layout lê o
 * `x-nonce` para o `theme-init` — e na resposta, que é o que o navegador aplica.
 * O `proxyDoConnect` parte de `new Headers(req.headers)`, então os dois chegam
 * a toda tela. As rotas de API ficam fora: a política delas é fixa, no next.config.ts.
 */
export async function proxy(req: NextRequest) {
  if (req.nextUrl.pathname.startsWith("/api/")) return proxyDoConnect(req);

  const nonce = gerarNonce();
  const csp = cspDasTelas(nonce, process.env.NODE_ENV === "development");
  const headers = new Headers(req.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", csp);

  const res = await proxyDoConnect(new NextRequest(req, { headers }));
  res.headers.set("Content-Security-Policy", csp);
  return res;
}

async function proxyDoConnect(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // O 41 Carreiras vem ANTES de tudo — inclusive do redirect de endereço
  // antigo e do setor pelo subdomínio: `carreiras.useconnect.com.br` tem cara
  // de setor ("carreiras") e não pode cair em nenhuma das duas regras. Sem as
  // variáveis CARREIRAS_*, ou em qualquer outro host, nada muda daqui para baixo.
  const carreiras = configDeCarreiras();
  if (carreiras && ehHostDeCarreiras(req.headers.get("host"), carreiras)) {
    return proxyDoPortalDeCarreiras(req, carreiras);
  }

  // Endereço antigo (com o sufixo de antes, ex. `bpoteste.`) vai para o novo,
  // com o mesmo caminho (05/10/2026, troca para app.useconnect.com.br). 308
  // mantém o método. `/api` e `/.well-known` ficam de fora: webhook e cron são
  // POST com cabeçalho de autorização, que o cliente HTTP descarta ao mudar de
  // host — enquanto não forem recadastrados, seguem funcionando no endereço
  // antigo. E o app Android antigo ainda confere o assetlinks nele.
  const hostNovo = hostNovoDoAntigo(req.headers.get("host"), baseDomain(), hostSuffixAntigo(), hostSuffix());
  if (hostNovo && !pathname.startsWith("/api/") && !pathname.startsWith("/.well-known/")) {
    const destino = new URL(req.url);
    destino.hostname = hostNovo;
    destino.port = "";
    return NextResponse.redirect(destino, 308);
  }

  // Sempre parte de headers sem identidade forjável.
  const headers = new Headers(req.headers);
  stripIdentityHeaders(headers);

  // Somente os POSTs de ingestão usam o token do watcher no próprio handler.
  // Leituras e administração continuam exigindo a sessão da equipe.
  if (ehIngestaoOps(req.method, pathname)) return NextResponse.next({ request: { headers } });

  // O serviço de backup (09/12/2026, FUN-1296): o relatório e a busca de pedidos,
  // só POST e só os dois caminhos. A rota confere a chave do serviço (bkp_…).
  if (ehRotaDoServicoDeBackup(req.method, pathname)) return NextResponse.next({ request: { headers } });

  // A API pública e o servidor MCP (05/11/2026) se autenticam pelo token
  // pessoal (`Bearer c41_…`), conferido no próprio handler. Aqui só passam sem
  // a sessão da equipe e sem cabeçalho de identidade — o cookie de quem está
  // logado não vale nessas rotas.
  if (ehRotaDeTokenPessoal(pathname)) return NextResponse.next({ request: { headers } });

  // `/carreiras` sem empresa é público por **igualdade**, não por prefixo: pôr
  // "/carreiras" em PUBLIC_PATHS liberaria qualquer caminho que comece assim.
  // Antes caía no login, e o candidato achava que precisava de conta.
  // `/sobre` também, pelo mesmo motivo: é a página inicial que o Google confere
  // na verificação do app, e ela não pode pedir login (06/10/2026).
  // `/robots.txt` também (07/12/2026, BUG-1168): o buscador o lê sem sessão, e
  // o redirect para o login entregava HTML no lugar do arquivo (src/app/robots.ts).
  // `/desenvolvedores` também (08/12/2026, FUN-1219): o portal da API, para o TI do
  // cliente, sem dado de escritório (só o contrato e a chave pública do sandbox).
  if (pathname === "/carreiras" || pathname === "/sobre" || pathname === "/robots.txt" || pathname === "/desenvolvedores" || PUBLIC_PATHS.some((p) => pathname.startsWith(p))) {
    // O link com o slug antigo do escritório (08/12/2026, MIG-1195): o layout do
    // portal de vagas e o do pedido público leem daqui o caminho e a query para
    // redirecionar ao slug de agora (src/lib/tenants/slugAnterior.ts).
    if (caminhoComSlug(pathname)) headers.set(CABECALHO_DO_CAMINHO, `${pathname}${req.nextUrl.search}`);
    return NextResponse.next({ request: { headers } });
  }

  // A `/` do endereço principal é o site de apresentação (13/10/2026), aberto a
  // quem não tem sessão. Por igualdade e só no host do site: "/" em
  // PUBLIC_PATHS, que é por prefixo, abriria o app inteiro; e em `app.`, nos
  // setores ou sem APP_DOMAIN a `/` segue para o login/home como antes. A
  // página confere o mesmo host antes de mostrar o site (app/page.tsx).
  if (pathname === "/" && ehHostDoSite(req.headers.get("host"), baseDomain())) {
    return NextResponse.next({ request: { headers } });
  }

  // ── Portal do cliente ──────────────────────────────────────────────────────
  //
  // Caminho e cookie próprios, decididos ANTES de qualquer página rodar. As
  // duas direções são fechadas aqui, e não em cada tela:
  //
  // - rota do portal exige o cookie do portal. Sessão interna não abre o portal
  //   (o token interno não tem `kind: "portal"` e `verifyPortalAccess` recusa);
  // - rota interna exige o cookie interno, e `verifyAccess` recusa um token de
  //   portal mesmo que ele chegue no cookie certo.
  //
  // O proxy só confere presença; quem valida assinatura e `kind` é o layout do
  // portal, em runtime Node — o Edge aqui não precisa saber mais que isso.
  if (ehCaminhoDoPortal(pathname)) {
    if (ehRotaPublicaDoPortal(pathname)) {
      return NextResponse.next({ request: { headers } });
    }
    if (!req.cookies.get(PORTAL_COOKIE)?.value) {
      const url = req.nextUrl.clone();
      url.pathname = "/portal/login";
      url.search = "";
      return NextResponse.redirect(url);
    }
    return NextResponse.next({ request: { headers } });
  }

  const cookieToken = req.cookies.get("access_token")?.value;
  const authHeader = req.headers.get("authorization");
  const headerToken = authHeader?.startsWith("Bearer ") ? authHeader.slice(7) : null;
  const token = cookieToken ?? headerToken;

  if (!token) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
    }
    // Ação do servidor sem sessão: 401 com o motivo, não o HTML do login (bug-1055).
    if (ehChamadaDeAcao(req.method, req.headers)) return respostaDaAcaoSemSessao();
    return paraARenovacao(req) ?? loginRedirect(req);
  }

  // A conferência do token fica sozinha no try: a manutenção (que pergunta à
  // rota) nunca pode cair no caminho de "token inválido" e mandar ao login.
  const payload = await verifyAccessEdge(token).catch(() => null);
  if (payload) return seguirParaATela(req, headers, payload, token);

  if (pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "Token inválido ou expirado" }, { status: 401 });
  }
  // Ação do servidor com o access vencido: 401 com o motivo (bug-1055). Sem
  // apagar o cookie: o formulário renova e repete a ação.
  if (ehChamadaDeAcao(req.method, req.headers)) return respostaDaAcaoSemSessao();

  // Sem apagar o access token vencido no caminho da renovação: a resposta de um
  // pedido simultâneo (um prefetch) chegaria depois e apagaria o novo.
  const renovar = paraARenovacao(req);
  if (renovar) return renovar;

  const res = loginRedirect(req);
  // Apaga com o mesmo domínio com que foi gravado: `delete` sem `domain`
  // não alcança o cookie de `.useconnect.com.br` (05/10/2026).
  res.cookies.set("access_token", "", accessCookieOptions(0));
  return res;
}

export const config = {
  // Sem exclusão por extensão de arquivo: excluir `*.png` do proxy deixava
  // qualquer rota terminada em imagem passar sem stripping dos headers de
  // identidade (bypass latente). Só recursos estáticos internos do Next ficam de fora.
  matcher: ["/((?!_next/static|_next/image|favicon\\.ico).*)"],
};
