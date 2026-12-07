// Setor ativo — o "subworkspace" em que a pessoa está.
//
// A ideia: o setor já é cidadão de primeira classe no Connect (tabela `sectors`,
// `UserSector`, `sectorCode` no catálogo de módulos, `SectorTaskView`). O que
// faltava era o shell saber em qual deles o usuário está *agora*, para que quem
// é só do BPO veja uma interface de BPO em vez de onze setores.
//
// REGRA DE OURO: setor ativo é FILTRO DE VISÃO PADRÃO, nunca muro de permissão.
// A permissão continua sendo UserSector ∩ RBAC (canViewSector/canActOnSector em
// context.ts). Quem tem acesso a dois setores nunca deve receber "sem permissão"
// por causa do seletor — só ver menos por padrão. Por isso este módulo só
// devolve escopo de leitura, e nada aqui é consultado para autorizar escrita.
//
// De onde vem o candidato, em ordem de precedência (ver resolveSectorHint):
//   1. subdomínio do host — bpo.useconnect.com.br
//   2. cookie de preferência — memória do último setor usado
//
// A URL ganha do cookie de propósito: link compartilhado tem que abrir no setor
// certo, e não no último que o destinatário usou.

import { comOsSetoresQueIncorporam, ehSetorIncorporado, incorporadosPor, setorQueVale } from "@/lib/setores/setorIncorporado";

// Hosts que NÃO são setor, mesmo aparecendo como subdomínio do domínio-base.
// `app` é o endereço neutro (seletor de setor); `www` é óbvio. `api`, `mail` e
// `portal` entraram em 05/10/2026, na troca para app.useconnect.com.br: são
// nomes que o domínio pode precisar para outra coisa, e criar um setor com eles
// passou a ser recusado (`ehHostReservado`, em /admin/setores). `carreiras`
// entrou em 14/10/2026: é o endereço do 41 Carreiras (carreiras.useconnect.com.br,
// lib/carreiras/enderecoDeCarreiras) — o proxy o atende antes de olhar setor,
// e isto garante que, mesmo sem as variáveis do portal, ele nunca vire a dica
// de um setor "carreiras".
const HOSTS_RESERVADOS = new Set(["app", "www", "api", "mail", "portal", "carreiras"]);

/** Nome que não pode virar código de setor, porque é endereço do sistema. */
export function ehHostReservado(codigo: string): boolean {
  return HOSTS_RESERVADOS.has(codigo.trim().toLowerCase());
}

// O domínio-base precisa ser CONFIGURAÇÃO, não palpite. Contar rótulos não
// funciona: `useconnect.com.br` tem três e nenhum subdomínio, enquanto
// `bpo.useconnect.com.br` tem quatro e um. Sem APP_DOMAIN definido, o host
// nunca vira setor e sobra só o cookie — que é o comportamento certo em
// desenvolvimento e o único seguro num deploy mal configurado.
// Lido em RUNTIME, no servidor. Já foi `NEXT_PUBLIC_APP_DOMAIN` e voltou atrás:
// variável `NEXT_PUBLIC_` é gravada no bundle do cliente na hora do BUILD, e o
// nosso Dockerfile roda `npm run build` sem recebê-la — o seletor no navegador
// ficaria com `undefined` mesmo com a variável definida no ambiente. Quem
// precisa do valor no cliente recebe por prop, do layout (Server Component).
export function baseDomain(): string | null {
  const bruto = process.env.APP_DOMAIN?.trim().toLowerCase();
  return bruto ? bruto.replace(/^\.+/, "") : null;
}

// Sufixo no subdomínio, para conviver com endereços já ocupados.
//
// Decisão de 2026-08-21: `bpo.`, `societario.` e `dre.` continuam apontando
// para os protótipos do Marcos, então o Connect usa `bpoteste.`,
// `societarioteste.` etc. Com SECTOR_HOST_SUFFIX="teste", o host `bpoteste`
// resolve para o setor `bpo` — sem que o código do setor no banco precise
// mudar.
//
// É temporário por natureza: quando os protótipos saírem do ar, basta apagar a
// variável e `bpo.` volta a valer, sem tocar em código.
export function hostSuffix(): string {
  return process.env.SECTOR_HOST_SUFFIX?.trim().toLowerCase() ?? "";
}

// O sufixo de ANTES, depois que ele sai (05/10/2026: "teste", na troca para
// `setor.useconnect.com.br`). Um host antigo que ainda chegar — favorito,
// e-mail velho, app instalado — é redirecionado pelo proxy. Servido direto,
// `bpoteste` viraria a dica de um setor "bpoteste" que não existe: quem tem
// acesso total ficaria nele, e a Home e o Meu dia sairiam vazios.
export function hostSuffixAntigo(): string {
  return process.env.SECTOR_HOST_SUFFIX_ANTIGO?.trim().toLowerCase() ?? "";
}

/**
 * O host novo de um endereço antigo (com o sufixo de antes), ou null quando o
 * host não é um deles: `appteste.useconnect.com.br` → `app.useconnect.com.br`,
 * `bpoteste.…` → `bpo.…`. Não faz nada enquanto o sufixo antigo for o atual.
 */
export function hostNovoDoAntigo(
  host: string | null,
  dominioBase: string | null,
  sufixoAntigo: string,
  sufixoAtual: string,
): string | null {
  if (!host || !dominioBase || !sufixoAntigo || sufixoAntigo === sufixoAtual) return null;
  const semPorta = host.split(":")[0]!.toLowerCase();
  const sufixoDominio = `.${dominioBase}`;
  if (!semPorta.endsWith(sufixoDominio)) return null;
  const prefixo = semPorta.slice(0, -sufixoDominio.length);
  if (!prefixo || prefixo.includes(".") || !prefixo.endsWith(sufixoAntigo)) return null;
  const nome = prefixo.slice(0, -sufixoAntigo.length);
  if (!nome) return null;
  return `${nome}${sufixoAtual}.${dominioBase}`;
}

// Código de setor tem o mesmo formato em `sectors.code` (VarChar(40)).
const FORMATO_CODIGO = /^[a-z0-9_-]{1,40}$/;

export const COOKIE_SETOR_ATIVO = "active_sector_code";
export const HEADER_SETOR_ATIVO = "x-active-sector";

/**
 * Extrai o candidato a setor do host e do cookie, sem validar permissão.
 * Roda no proxy, onde não há acesso a banco — quem decide se o usuário pode
 * de fato estar naquele setor é `resolveActiveSector`.
 */
export function resolveSectorHint(
  host: string | null,
  cookieValue: string | null,
  dominioBase: string | null = baseDomain(),
  sufixoSetor: string = hostSuffix(),
): string | null {
  const doHost = sectorFromHost(host, dominioBase, sufixoSetor);
  if (doHost) return doHost;
  return normalizeCode(cookieValue);
}

function sectorFromHost(
  host: string | null,
  dominioBase: string | null,
  sufixoSetor: string,
): string | null {
  if (!host || !dominioBase) return null;
  // Fora a porta, e case-insensitive — `Host` chega como o cliente mandou.
  const semPorta = host.split(":")[0]!.toLowerCase();
  const sufixoDominio = `.${dominioBase}`;
  if (!semPorta.endsWith(sufixoDominio)) return null;

  let prefixo = semPorta.slice(0, -sufixoDominio.length);
  // Só um nível: `bpo.useconnect.com.br` vale, `a.b.useconnect.com.br` não —
  // subdomínio aninhado não é endereço que a gente emite.
  if (!prefixo || prefixo.includes(".")) return null;

  if (sufixoSetor) {
    // Sem o sufixo, o host não é endereço de setor: com SUFFIX="teste",
    // `bpoteste` vale e `bpo` (que é o protótipo) não.
    if (!prefixo.endsWith(sufixoSetor)) return null;
    prefixo = prefixo.slice(0, -sufixoSetor.length);
  }

  // Reservado é conferido DEPOIS de tirar o sufixo: `appteste` é o endereço
  // neutro com sufixo, e não um setor chamado "app".
  if (!prefixo || HOSTS_RESERVADOS.has(prefixo)) return null;
  return normalizeCode(prefixo);
}

/** Host de um setor, ou do endereço neutro quando `code` é null. */
export function sectorHost(code: string | null, dominioBase: string | null, sufixoSetor: string): string | null {
  if (!dominioBase) return null;
  return `${code ?? "app"}${sufixoSetor}.${dominioBase}`;
}

function normalizeCode(valor: string | null | undefined): string | null {
  if (!valor) return null;
  const limpo = valor.trim().toLowerCase();
  return FORMATO_CODIGO.test(limpo) ? limpo : null;
}

export type ResolveActiveSectorInput = {
  /** Candidato vindo do host ou do cookie. */
  hint: string | null;
  /** Setores do usuário (UserSector). Vazio para admin sem setor atribuído. */
  userSectors: string[];
  /** SUPER_ADMIN / ADMIN / READONLY — enxergam o tenant inteiro. */
  isFullAccess: boolean;
};

/**
 * Decide o setor ativo. `null` significa "Todos os setores" — que é sempre a
 * união do que a pessoa já pode ver, nunca mais que isso.
 *
 * Três casos, nesta ordem:
 *   1. Quem pertence a UM setor e não é full access fica sempre nele. Não há
 *      escolha a oferecer, então também não há seletor a mostrar.
 *   2. Candidato válido e permitido vence.
 *   3. Sem candidato (ou candidato não permitido) cai em "Todos".
 *
 * Candidato não permitido cai em "Todos" em vez de erro **de propósito**: um
 * link de outro setor deve levar a pessoa ao lugar mais próximo que ela pode
 * ver, não a uma tela de acesso negado — o setor ativo não é permissão.
 */
export function resolveActiveSector({
  hint,
  userSectors,
  isFullAccess,
}: ResolveActiveSectorInput): string | null {
  // O setor aposentado (o DP 2, 07/12/2026, MIG-1173) não é escolha: quem é
  // dele é também do que o incorporou (`setorIncorporado.ts`), e o menu mora
  // lá. Quem era só do DP 2 conta como de um setor só, o DP.
  const meus = comOsSetoresQueIncorporam(userSectors);
  const escolhas = meus.filter((s) => !ehSetorIncorporado(s));
  if (!isFullAccess && escolhas.length === 1) return escolhas[0]!;

  // O cookie e o endereço `dp2.` de antes levam ao DP.
  const bruto = normalizeCode(hint);
  const candidato = bruto ? setorQueVale(bruto) : null;
  if (!candidato) return null;
  if (isFullAccess || meus.includes(candidato)) return candidato;
  return null;
}

/**
 * Os códigos de setor que devem filtrar uma consulta.
 *
 * `null` significa SEM FILTRO — só acontece para quem é full access e está em
 * "Todos os setores". Para os demais, "Todos" é a lista dos setores da pessoa,
 * que é exatamente o comportamento que o app já tinha antes do setor ativo
 * existir.
 */
export function sectorScope(
  activeSector: string | null,
  userSectors: string[],
  isFullAccess: boolean,
): string[] | null {
  // No DP, o que ainda está no DP 2 (quadros, cartões) entra junto para quem é
  // do DP 2 — ou vê tudo — até a etapa 5 mover os dados (07/12/2026, MIG-1173).
  if (activeSector) return [activeSector, ...incorporadosPor(activeSector).filter((s) => isFullAccess || userSectors.includes(s))];
  if (isFullAccess) return null;
  return userSectors;
}

/**
 * Os setores que o seletor oferece: os da própria pessoa — com uma exceção.
 *
 * Quem está de visita em outro escritório (o suporte, SUPER_ADMIN, pela troca
 * de escritório) chega lá sem setor nenhum: o proxy zera, porque os setores
 * dele são os do escritório de origem. Como ele é full access e enxerga o
 * escritório visitado inteiro, o seletor oferece os setores de lá — sem isto
 * ficava vazio, e não havia como entrar num setor do escritório visitado.
 */
export function setoresDoSeletor({
  userSectors,
  isFullAccess,
  visitante,
  setoresDoEscritorio,
}: {
  userSectors: string[];
  isFullAccess: boolean;
  /** O escritório aberto não é o de origem da pessoa. */
  visitante: boolean;
  /** Setores ativos do escritório aberto, na ordem do cadastro. */
  setoresDoEscritorio: string[];
}): string[] {
  if (visitante && isFullAccess) return setoresDoEscritorio;
  return userSectors;
}

/**
 * Se o seletor de setor deve aparecer. Com uma opção só não há o que escolher —
 * o controle vira rótulo, que é o caso da maioria dos usuários e o que torna a
 * mudança indolor para quem compra o Connect com um setor só.
 */
export function shouldShowSectorSwitcher(
  availableSectors: string[],
  isFullAccess: boolean,
): boolean {
  if (isFullAccess) return availableSectors.length > 1;
  // Não-full-access com N setores ganha as N opções + "Todos".
  return availableSectors.length > 1;
}
