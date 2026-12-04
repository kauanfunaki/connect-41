// O que o Connect confere sozinho no "Antes de testar" de um item do Controle
// interno (11/11/2026, funcionalidade-579, desenho aprovado pelo Kauan em 10/11).
//
// O item podia dizer "falta o merge e o deploy" com o PR mergeado e no ar há
// dias. O botão "Conferir", junto ao PR, olha três coisas:
//
// - o PR: aberto, mergeado ou fechado, pelo GitHub;
// - cada migration citada (no critério, na descrição ou entre os arquivos do PR):
//   se está aplicada no banco (`_prisma_migrations`);
// - se está no ar: o commit do merge faz parte do commit do deploy, que o Connect
//   em produção conhece (o EasyPanel passa GIT_SHA no build, e o Next o publica
//   como deploymentId).
//
// O que deu certo fica marcado no item, na seção "auto" das marcas, com quem
// pediu a conferência. O resto (ligar um módulo, um agente, o push) a pessoa
// marca à mão, nos pontos do próprio "Antes de testar".
//
// Puro, sem banco nem rede: a leitura está em conferenciaDaEntregaServidor.ts.

/**
 * "commit" (03/12/2026, funcionalidade-1015): o item de outro sistema só com
 * commit — o commit está na branch principal do repositório do sistema.
 * "repositorio" e "sistema" (04/12/2026, bug-1042): o item só com commit cujo
 * sistema não tem repositório no Orquestrador, ou que não tem sistema. Não há
 * onde conferir: a linha pede o que falta, e nada é conferido no Connect.
 */
export type ChaveDaConferencia = "pr" | "commit" | "repositorio" | "sistema" | "no-ar" | `migration:${string}`;
/**
 * `naoLido`: o GitHub não respondeu, e a linha não foi conferida agora — a marca
 * de uma conferência anterior continua valendo (03/12/2026, bug-1014).
 */
export type ResultadoDaConferencia = { chave: ChaveDaConferencia; ok: boolean; detalhe: string; naoLido?: boolean };

/** O repositório do Connect, onde valem a migration e o "no ar". */
export const REPOSITORIO_DO_CONNECT_PADRAO = "kauanfunaki/connect-41";

/** O nome da pasta de uma migration do Prisma: "20261111030000_algo". */
const MIGRATION = /\b(\d{14}_[a-z0-9_]+)\b/g;
const ARQUIVO_DE_MIGRATION = /^prisma\/migrations\/(\d{14}_[a-z0-9_]+)\/migration\.sql$/;

export type PrDoGithub = { dono: string; repo: string; numero: number };

/**
 * O PR do GitHub a partir do endereço do item; `null` em outro endereço.
 * Aceita http e www (03/12/2026, funcionalidade-1015): o endereço colado de
 * outro lugar nem sempre vem como https://github.com.
 */
export function lerPr(url: string | null | undefined): PrDoGithub | null {
  const m = /^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+)\/pull\/(\d{1,7})(?:[/?#].*)?$/i.exec((url ?? "").trim());
  return m ? { dono: m[1], repo: m[2], numero: Number(m[3]) } : null;
}

/** O endereço do PR como o item guarda: https://github.com/dono/repo/pull/n; outro endereço fica como veio. */
export function normalizarEnderecoDoPr(url: string): string {
  const pr = lerPr(url);
  return pr ? `https://github.com/${pr.dono}/${pr.repo}/pull/${pr.numero}` : url;
}

/** O PR é do repositório do Connect (sem diferença de caixa). */
export function ehDoConnect(pr: PrDoGithub | null, repositorio: string): boolean {
  return !!pr && `${pr.dono}/${pr.repo}`.toLowerCase() === repositorio.toLowerCase();
}

/** As migrations citadas nos textos, sem repetir, na ordem em que aparecem. */
export function migrationsCitadas(...textos: (string | null | undefined)[]): string[] {
  const nomes = new Set<string>();
  for (const t of textos) for (const m of (t ?? "").matchAll(MIGRATION)) nomes.add(m[1]);
  return [...nomes];
}

/** As migrations entre os arquivos de um PR. */
export function migrationsDosArquivos(arquivos: readonly string[]): string[] {
  return [...new Set(arquivos.map(a => ARQUIVO_DE_MIGRATION.exec(a)?.[1]).filter((n): n is string => !!n))];
}

/**
 * O commit do deploy, quando é um sha. Sem o GIT_SHA no build, o Dockerfile usa
 * a hora (`date +%s`, só dígitos), que não é commit nenhum.
 */
export function commitDoDeploy(valor: string | false | null | undefined): string | null {
  return typeof valor === "string" && /^[0-9a-f]{7,40}$/i.test(valor) && !/^\d+$/.test(valor) ? valor.toLowerCase() : null;
}

export type ItemParaConferir = {
  prUrl: string | null;
  commitSha: string | null;
  acceptanceCriteria: string | null;
  description: string | null;
  /**
   * O repositório do sistema do item no Orquestrador, "dono/nome"
   * (03/12/2026, funcionalidade-1015); null sem sistema ou sem repositório.
   */
  repositorioDoSistema?: string | null;
  /**
   * O sistema do item (04/12/2026, bug-1042): o modo e o nome no Orquestrador
   * (null no "Novo sistema"). Sem isto, o item é tratado como sem sistema.
   */
  sistemaDoItem?: { modo: "NONE" | "EXISTING" | "NEW"; nome: string | null } | null;
};

/** O nome do sistema do Connect no Orquestrador, para o sistema que ainda não tem o repositório informado. */
export const NOME_DO_SISTEMA_CONNECT = "Connect";

/**
 * Onde se confere o item só com commit (04/12/2026, bug-1042):
 * - "connect": o sistema tem o repositório do Connect, ou é o próprio Connect
 *   (pelo nome) sem repositório informado — migration e "no ar", como sempre;
 * - "outro": o sistema tem outro repositório — o commit, na branch principal dele;
 * - "sem-repositorio": o sistema (ou o "Novo sistema") não tem repositório;
 * - "sem-sistema": o item não tem sistema.
 * Antes, sem repositório no sistema ou sem sistema, valia o Connect, e o item de
 * outro sistema era conferido contra o repositório errado.
 * null quando o item tem PR (vale o repositório do PR) ou não tem commit.
 */
export type OndeConferirOCommit = "connect" | "outro" | "sem-repositorio" | "sem-sistema";
export function ondeConferirOCommit(item: ItemParaConferir, repositorio: string): OndeConferirOCommit | null {
  if (lerPr(item.prUrl) || !item.commitSha) return null;
  const doSistema = item.repositorioDoSistema?.trim();
  if (doSistema) return doSistema.toLowerCase() === repositorio.toLowerCase() ? "connect" : "outro";
  const sistema = item.sistemaDoItem;
  if (!sistema || sistema.modo === "NONE") return "sem-sistema";
  return sistema.modo === "EXISTING" && sistema.nome?.trim().toLowerCase() === NOME_DO_SISTEMA_CONNECT.toLowerCase() ? "connect" : "sem-repositorio";
}

/** O item só com commit é de outro sistema quando o sistema dele tem um repositório, e não é o do Connect. */
export function commitDeOutroSistema(item: ItemParaConferir, repositorio: string): boolean {
  return ondeConferirOCommit(item, repositorio) === "outro";
}

/**
 * O que a linha "repositorio" ou "sistema" pede (bug-1042): é o detalhe dela
 * na conferência e o texto da tela, mesmo antes de alguém conferir.
 */
export function pedidoDaConferencia(chave: "repositorio" | "sistema", nomeDoSistema?: string | null): string {
  if (chave === "sistema") return "Escolha o sistema do item: sem ele, o Connect não sabe em que repositório conferir o commit.";
  return nomeDoSistema
    ? `Informe o repositório do ${nomeDoSistema} no Orquestrador: sem ele, o Connect não confere o commit.`
    : "Cadastre o sistema no Orquestrador, com o repositório, e escolha-o no item: sem ele, o Connect não confere o commit.";
}

/** O PR numa chave curta, sem diferença de caixa: "dono/repo#123". */
export function chaveDoPr(pr: PrDoGithub): string {
  return `${pr.dono}/${pr.repo}#${pr.numero}`.toLowerCase();
}

/**
 * A última conferência, guardada no item (03/12/2026, bug-1014) para a tela
 * não depender do GitHub a cada abertura: as migrations achadas nos arquivos do
 * PR — aplicadas ou não —, o que faltava em cada linha e a falha do GitHub.
 * Antes só o que deu certo ficava gravado, e a migration ainda não aplicada
 * sumia ao recarregar.
 */
export type UltimaConferencia = {
  /** O PR lido ("dono/repo#n"); null no item só com commit. */
  pr: string | null;
  /** As migrations dos arquivos do PR; null quando os arquivos não foram lidos. */
  migrations: string[] | null;
  /** Por que o GitHub não respondeu, quando não respondeu. */
  erro: string | null;
  /** O que faltava em cada linha que não fechou: chave → detalhe. */
  faltas: Record<string, string>;
  /** Quando foi (ISO). */
  em: string;
};

const NOME_DA_MIGRATION = /^\d{14}_[a-z0-9_]+$/;

/** A última conferência gravada no item; null se não houver (ou vier noutro formato). */
export function lerUltimaConferencia(valor: unknown): UltimaConferencia | null {
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) return null;
  const v = valor as Record<string, unknown>;
  const texto = (x: unknown) => typeof x === "string" ? x : null;
  if (!texto(v.em)) return null;
  const migrations = Array.isArray(v.migrations) ? v.migrations.filter((m): m is string => typeof m === "string" && NOME_DA_MIGRATION.test(m)) : null;
  const faltas = v.faltas && typeof v.faltas === "object" && !Array.isArray(v.faltas)
    ? Object.fromEntries(Object.entries(v.faltas).filter((e): e is [string, string] => typeof e[1] === "string"))
    : {};
  return { pr: texto(v.pr), migrations, erro: texto(v.erro), faltas, em: texto(v.em)! };
}

/** As migrations do PR de agora, lidas numa conferência; null se não foram lidas (ou o PR do item mudou). */
export function migrationsLidasDoPr(item: Pick<ItemParaConferir, "prUrl">, ultima: Pick<UltimaConferencia, "pr" | "migrations"> | null): string[] | null {
  const pr = lerPr(item.prUrl);
  return pr && ultima?.migrations && ultima.pr === chaveDoPr(pr) ? ultima.migrations : null;
}

/**
 * As conferências que o item mostra, na ordem: o PR, cada migration e o "no
 * ar". A migration e o "no ar" só valem para o repositório do Connect — num PR
 * de outro sistema, o banco e o deploy daqui não dizem nada sobre ele.
 *
 * Com os arquivos do PR lidos (`ultima`), as migrations são as do PR, e só
 * elas (03/12/2026, bug-1014): o critério escrito antes de a migration ser
 * renomeada citava um nome que nunca chegou ao banco, e a linha dele não
 * fechava nunca. O nome citado só no texto vira aviso (`avisosDaConferencia`).
 * Sem os arquivos (item só com commit, ou o GitHub não respondeu), valem os
 * nomes do texto e os de `jaMarcadas`, as marcas de uma conferência anterior.
 */
export function conferenciasDoItem(
  item: ItemParaConferir, repositorio: string, jaMarcadas: readonly string[] = [], ultima: Pick<UltimaConferencia, "pr" | "migrations"> | null = null,
): ChaveDaConferencia[] {
  const pr = lerPr(item.prUrl);
  const onde = ondeConferirOCommit(item, repositorio);
  const doConnect = pr ? ehDoConnect(pr, repositorio) : onde === "connect";
  const chaves: ChaveDaConferencia[] = [];
  if (pr) chaves.push("pr");
  if (onde === "outro") chaves.push("commit");
  if (onde === "sem-repositorio") chaves.push("repositorio");
  if (onde === "sem-sistema") chaves.push("sistema");
  if (doConnect) {
    const anteriores = jaMarcadas.filter(c => c.startsWith("migration:")).map(c => c.slice("migration:".length));
    const nomes = migrationsLidasDoPr(item, ultima) ?? [...migrationsCitadas(item.acceptanceCriteria, item.description), ...anteriores];
    for (const nome of new Set(nomes)) chaves.push(`migration:${nome}`);
    chaves.push("no-ar");
  }
  return chaves;
}

/**
 * Os avisos que acompanham as linhas: a falha do GitHub na última conferência
 * e cada migration citada no texto do item que não está no PR — quase sempre o
 * nome antigo de uma migration renomeada.
 */
export function avisosDaConferencia(item: ItemParaConferir, repositorio: string, ultima: Pick<UltimaConferencia, "pr" | "migrations" | "erro"> | null): string[] {
  const pr = lerPr(item.prUrl);
  const avisos: string[] = [];
  if (ultima?.erro && ultima.pr === (pr ? chaveDoPr(pr) : null)) avisos.push(`Na última conferência, o GitHub falhou: ${ultima.erro}`);
  const doPr = pr && ehDoConnect(pr, repositorio) ? migrationsLidasDoPr(item, ultima) : null;
  for (const nome of doPr ? migrationsCitadas(item.acceptanceCriteria, item.description) : []) {
    if (!doPr!.includes(nome)) avisos.push(`O item cita a migration ${nome}, que não está no PR. Confira o nome no critério.`);
  }
  return avisos;
}

/** O texto da linha na tela. */
export function rotuloDaConferencia(chave: ChaveDaConferencia, repositorioDoSistema?: string | null): string {
  if (chave === "commit") return repositorioDoSistema ? `Commit na branch principal de ${repositorioDoSistema}` : "Commit na branch principal do repositório do sistema";
  if (chave === "repositorio") return "Repositório do sistema no Orquestrador";
  if (chave === "sistema") return "Sistema do item";
  if (chave === "pr") return "PR mergeado";
  if (chave === "no-ar") return "No ar: o merge está no deploy de produção";
  return `Migration ${chave.slice("migration:".length)} aplicada no banco`;
}

/**
 * O commit do merge está no deploy quando, comparando o deploy (base) com ele
 * (head), o GitHub diz que ele é o mesmo commit ou que ficou para trás.
 */
export function estaNoDeploy(statusDaComparacao: string): boolean {
  return statusDaComparacao === "identical" || statusDaComparacao === "behind";
}

/** O resumo para o aviso da tela: "2 de 3 conferidos; falta: No ar…". */
export function resumoDaConferencia(resultados: readonly ResultadoDaConferencia[]): string {
  if (!resultados.length) return "Nada para conferir: o item não tem PR nem commit.";
  const ok = resultados.filter(r => r.ok).length;
  const faltam = resultados.filter(r => !r.ok).map(r => `${rotuloDaConferencia(r.chave)} (${r.detalhe})`);
  return faltam.length ? `${ok} de ${resultados.length} conferido${resultados.length === 1 ? "" : "s"}. Falta: ${faltam.join("; ")}.` : `Tudo conferido: ${resultados.map(r => rotuloDaConferencia(r.chave)).join("; ")}.`;
}
