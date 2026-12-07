// A leitura do "Conferir" do Controle interno (11/11/2026, funcionalidade-579):
// o PR no GitHub, as migrations no banco e o commit do deploy. As regras e os
// textos estão em conferenciaDaEntrega.ts; quem pode conferir e o que fica
// gravado, em servidor.ts (`conferirEntrega`).

import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/prisma";
import { GithubClient, repoPath } from "@/lib/github/client";
import { GithubError } from "@/lib/github/rules";
import { getConnection } from "@/lib/github/store";
import { validToken, withGithubLease } from "@/lib/github/sync";
import { formatInstantDateTime } from "@/lib/format";
import {
  REPOSITORIO_DO_CONNECT_PADRAO, avisosDaConferencia, chaveDoPr, commitDoDeploy, conferenciasDoItem, ehDoConnect, estaNoDeploy, lerPr,
  migrationsDosArquivos, migrationsLidasDoPr, pedidoDaConferencia,
  type ItemParaConferir, type PrDoGithub, type ResultadoDaConferencia, type UltimaConferencia,
} from "./conferenciaDaEntrega";

/** Uma consulta à API do GitHub, já com a conta (ou sem ela). */
export type PedirAoGithub = (path: string) => Promise<unknown>;

/**
 * A falha do GitHub numa frase para quem conferiu (03/12/2026, bug-1014). As
 * mensagens do cliente falam da sincronização ("a sincronização será
 * retomada"), que não é o caso aqui; e, sem permissão, a frase diz se faltou a
 * conta de Integrações ou o acesso dela ao repositório.
 */
export function explicarFalhaDoGithub(e: unknown, comConta: boolean, oQue = "o PR"): string {
  if (!(e instanceof GithubError)) return `não foi possível ler ${oQue} no GitHub`;
  if (e.category === "network") return `o GitHub não respondeu ao ler ${oQue}; tente de novo em instantes`;
  if (e.category === "limit") return comConta ? "o GitHub limitou as consultas da conta de Integrações; tente de novo mais tarde" : "o GitHub limitou as consultas sem conta; conecte a conta do GitHub em Integrações";
  if (e.category === "access" && /SSO/.test(e.message)) return e.message; // nosemgrep: ajinabraham.njsscan.dos.regex_dos.regex_dos — regex sem quantificador aninhado, sem retrocesso exponencial (MEL-1032)
  if (e.category === "access") return comConta
    ? `a conta do GitHub de Integrações não tem permissão para ler ${oQue} (repositório privado de outra conta?)`
    : `sem permissão para ler ${oQue}: conecte a conta do GitHub em Integrações`;
  return e.message;
}

/** O repositório do Connect: o padrão, ou CONNECT_REPOSITORIO ("dono/repo") no ambiente. */
export function repositorioDoConnect(): string {
  const valor = process.env.CONNECT_REPOSITORIO?.trim();
  return valor && /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(valor) ? valor : REPOSITORIO_DO_CONNECT_PADRAO;
}

/**
 * O commit que está rodando. O Next coloca o deploymentId no código do servidor
 * no build (`process.env.NEXT_DEPLOYMENT_ID`), e o Dockerfile o preenche com o
 * GIT_SHA que o EasyPanel passa. Em desenvolvimento não há.
 */
export function commitQueEstaRodando(): string | null {
  return commitDoDeploy(process.env.NEXT_DEPLOYMENT_ID);
}

/**
 * Abre o GitHub com a conta conectada do escritório (Integrações › GitHub). Sem
 * conta, ou com ela ocupada pela sincronização, consulta sem token: o PR do
 * Connect é público, e o de um repositório privado volta "sem permissão".
 */
export async function comGithub<T>(tenantId: string, fn: (pedir: PedirAoGithub, comConta: boolean) => Promise<T>): Promise<T> {
  const semConta = () => fn(async path => (await new GithubClient("").request(path)).data, false);
  const conexao = await getConnection(tenantId);
  if (!conexao || conexao.status !== "connected" || !conexao.githubUserId) return semConta();
  try {
    return await withGithubLease(conexao.githubUserId, async dono => {
      const cliente = new GithubClient(await validToken(conexao, dono));
      return fn(async path => (await cliente.request(path)).data, true);
    });
  } catch (e) {
    if (e instanceof GithubError && e.status === 409) return semConta();
    throw e;
  }
}

const prSchema = z.object({
  state: z.string(),
  merged: z.boolean().nullish(),
  merged_at: z.string().nullish(),
  merge_commit_sha: z.string().nullish(),
});
const arquivosSchema = z.array(z.object({ filename: z.string() })).max(100);
const comparacaoSchema = z.object({ status: z.string() });
const repositorioSchema = z.object({ default_branch: z.string().regex(/^[A-Za-z0-9._/-]{1,250}$/) });

/**
 * `arquivos` é null quando não foram pedidos ou quando a leitura deles falhou
 * — e então `falhaDosArquivos` traz o erro, para a tela dizer (bug-1014).
 */
export type DadosDoPr = {
  estado: "aberto" | "mergeado" | "fechado"; mergeadoEm: Date | null; commitDoMerge: string | null;
  arquivos: string[] | null; falhaDosArquivos?: unknown;
};

export async function lerDadosDoPr(pedir: PedirAoGithub, pr: PrDoGithub, comArquivos: boolean): Promise<DadosDoPr> {
  const base = `${repoPath(pr.dono, pr.repo)}/pulls/${pr.numero}`;
  const dados = prSchema.parse(await pedir(base));
  const mergeado = !!dados.merged || !!dados.merged_at;
  let arquivos: string[] | null = null, falha: { falhaDosArquivos: unknown } | null = null;
  if (comArquivos) {
    try {
      const lidos: string[] = [];
      // Até 300 arquivos (3 páginas): a migration fica em prisma/migrations, e PR maior que isso é exceção.
      for (let pagina = 1; pagina <= 3; pagina++) {
        const lote = arquivosSchema.parse(await pedir(`${base}/files?per_page=100&page=${pagina}`));
        lidos.push(...lote.map(a => a.filename));
        if (lote.length < 100) break;
      }
      arquivos = lidos;
    } catch (e) { falha = { falhaDosArquivos: e }; }
  }
  return {
    estado: mergeado ? "mergeado" : dados.state === "closed" ? "fechado" : "aberto",
    mergeadoEm: dados.merged_at ? new Date(dados.merged_at) : null,
    commitDoMerge: mergeado ? dados.merge_commit_sha ?? null : null,
    arquivos, ...falha,
  };
}

/** Situação de cada migration no `_prisma_migrations`: aplicada, falhou (começou e não terminou) ou ausente. */
export type SituacaoDaMigration = "aplicada" | "falhou" | "desfeita" | "ausente";
export async function situacaoDasMigrations(nomes: readonly string[]): Promise<Map<string, SituacaoDaMigration>> {
  const situacao = new Map<string, SituacaoDaMigration>(nomes.map(n => [n, "ausente"]));
  if (!nomes.length) return situacao;
  const linhas = await getPrisma().$queryRaw<{ migration_name: string; finished_at: Date | null; rolled_back_at: Date | null }[]>`
    SELECT migration_name, finished_at, rolled_back_at FROM _prisma_migrations WHERE migration_name IN (${Prisma.join([...nomes])})`;
  for (const l of linhas) {
    const atual = situacao.get(l.migration_name);
    const desta: SituacaoDaMigration = l.rolled_back_at ? "desfeita" : l.finished_at ? "aplicada" : "falhou";
    // Uma tentativa que falhou e outra que deu certo: vale a que deu certo.
    if (atual !== "aplicada") situacao.set(l.migration_name, desta);
  }
  return situacao;
}

const DETALHE_DA_MIGRATION: Record<SituacaoDaMigration, string> = {
  aplicada: "aplicada", falhou: "começou e não terminou; confira com prisma migrate status", desfeita: "marcada como desfeita", ausente: "ainda não aplicada",
};

export type FontesDaConferencia = {
  repositorio: string;
  /** A consulta usa a conta do GitHub de Integrações (muda a frase da falha). */
  comConta?: boolean;
  deploy: string | null;
  pedir: PedirAoGithub;
  migrations: (nomes: readonly string[]) => Promise<Map<string, SituacaoDaMigration>>;
};

export type ConferenciaDoItem = { resultados: ResultadoDaConferencia[]; ultima: UltimaConferencia; avisos: string[] };

/**
 * Confere o item. `jaMarcadas` são as chaves da conferência anterior e
 * `anterior`, o que ela guardou (para não perder uma migration achada nos
 * arquivos do PR quando o GitHub não responde agora). Um erro do GitHub vira o
 * detalhe da linha e um aviso, e as outras conferências seguem.
 *
 * No PR do Connect os arquivos são lidos sempre (03/12/2026, bug-1014): antes,
 * só com a linha "no ar", e o item ficava sem as migrations do PR.
 */
export async function conferirItem(
  item: ItemParaConferir, jaMarcadas: readonly string[], fontes: FontesDaConferencia, anterior: UltimaConferencia | null = null,
): Promise<ConferenciaDoItem> {
  const pr = lerPr(item.prUrl);
  let dados: DadosDoPr | null = null, erroDoGithub: string | null = null;
  if (pr) {
    try { dados = await lerDadosDoPr(fontes.pedir, pr, ehDoConnect(pr, fontes.repositorio)); }
    catch (e) { erroDoGithub = explicarFalhaDoGithub(e, !!fontes.comConta); }
  }
  const erroDosArquivos = dados && "falhaDosArquivos" in dados ? explicarFalhaDoGithub(dados.falhaDosArquivos, !!fontes.comConta, "os arquivos do PR") : null;
  // Os arquivos mandam; sem eles agora, vale a lista lida antes, deste mesmo PR.
  const lidas = dados?.arquivos ? migrationsDosArquivos(dados.arquivos) : migrationsLidasDoPr(item, anterior);
  const leitura = { pr: pr ? chaveDoPr(pr) : null, migrations: lidas, erro: erroDoGithub ?? erroDosArquivos };
  const chaves = conferenciasDoItem(item, fontes.repositorio, jaMarcadas, leitura);
  const nomes = chaves.filter(c => c.startsWith("migration:")).map(c => c.slice("migration:".length));
  const migrations = await fontes.migrations(nomes);

  const resultados: ResultadoDaConferencia[] = [];
  for (const chave of chaves) {
    if (chave === "pr") {
      resultados.push(dados
        ? { chave, ok: dados.estado === "mergeado", detalhe: dados.estado === "mergeado" ? `mergeado${dados.mergeadoEm ? ` em ${formatInstantDateTime(dados.mergeadoEm)}` : ""}` : dados.estado === "fechado" ? "fechado sem merge" : "aberto, ainda não mergeado" }
        : { chave, ok: false, detalhe: erroDoGithub ?? "PR não lido", naoLido: true });
    } else if (chave === "commit") {
      resultados.push(await conferirCommit(item, fontes));
    } else if (chave === "repositorio" || chave === "sistema") {
      // Sem repositório ou sem sistema não há onde conferir (bug-1042): a linha pede o que falta.
      resultados.push({ chave, ok: false, detalhe: pedidoDaConferencia(chave, item.sistemaDoItem?.nome) });
    } else if (chave === "no-ar") {
      resultados.push(await conferirNoAr(item, dados, erroDoGithub, fontes));
    } else {
      const situacao = migrations.get(chave.slice("migration:".length)) ?? "ausente";
      resultados.push({ chave, ok: situacao === "aplicada", detalhe: DETALHE_DA_MIGRATION[situacao] });
    }
  }
  const ultima: UltimaConferencia = {
    ...leitura, faltas: Object.fromEntries(resultados.filter(r => !r.ok).map(r => [r.chave, r.detalhe])), em: new Date().toISOString(),
  };
  return { resultados, ultima, avisos: avisosDaConferencia(item, fontes.repositorio, ultima) };
}

async function conferirNoAr(item: ItemParaConferir, dados: DadosDoPr | null, erroDoGithub: string | null, fontes: FontesDaConferencia): Promise<ResultadoDaConferencia> {
  const chave = "no-ar" as const;
  if (!fontes.deploy) return { chave, ok: false, detalhe: "este ambiente não sabe o commit do deploy (só a produção sabe)" };
  if (item.prUrl && !dados) return { chave, ok: false, detalhe: erroDoGithub ?? "PR não lido", naoLido: true };
  if (dados && dados.estado !== "mergeado") return { chave, ok: false, detalhe: "o PR ainda não foi mergeado" };
  const alvo = (dados?.commitDoMerge ?? item.commitSha ?? "").toLowerCase();
  if (!/^[0-9a-f]{7,40}$/.test(alvo)) return { chave, ok: false, detalhe: "sem o commit do merge" };
  if (fontes.deploy.startsWith(alvo) || alvo.startsWith(fontes.deploy)) return { chave, ok: true, detalhe: `no ar (deploy ${fontes.deploy.slice(0, 7)})` };
  const [dono, repo] = fontes.repositorio.split("/");
  try {
    const { status } = comparacaoSchema.parse(await fontes.pedir(`${repoPath(dono, repo)}/compare/${fontes.deploy}...${alvo}`));
    return estaNoDeploy(status)
      ? { chave, ok: true, detalhe: `no ar (deploy ${fontes.deploy.slice(0, 7)})` }
      : { chave, ok: false, detalhe: `ainda não está no deploy de produção (${fontes.deploy.slice(0, 7)})` };
  } catch (e) {
    // Item só com commit, e o commit não existe no repositório do Connect: é
    // de outro sistema, que ainda não tem o repositório no Orquestrador (bug de
    // 03/12/2026, funcionalidade-1015 — antes, o 404 virava "sem permissão").
    if (!item.prUrl && e instanceof GithubError && (e.status === 404 || e.status === 422)) {
      return { chave, ok: false, detalhe: `o commit não está em ${fontes.repositorio}; se é de outro sistema, informe o repositório dele no Orquestrador` };
    }
    return { chave, ok: false, detalhe: explicarFalhaDoGithub(e, !!fontes.comConta, "a comparação com o deploy"), naoLido: true };
  }
}

/**
 * O commit do item de outro sistema (03/12/2026, funcionalidade-1015): está na
 * branch principal do repositório do sistema? Pergunta ao GitHub qual é a
 * branch principal e compara com o commit. Sem "no ar": o deploy de outro
 * sistema o Connect não conhece.
 */
async function conferirCommit(item: ItemParaConferir, fontes: FontesDaConferencia): Promise<ResultadoDaConferencia> {
  const chave = "commit" as const, repositorio = item.repositorioDoSistema ?? "";
  const [dono, nome] = repositorio.split("/"), sha = (item.commitSha ?? "").toLowerCase();
  if (!dono || !nome || !/^[0-9a-f]{7,40}$/.test(sha)) return { chave, ok: false, detalhe: "sem o repositório do sistema ou o commit" };
  let principal: string;
  try { principal = repositorioSchema.parse(await fontes.pedir(repoPath(dono, nome))).default_branch; }
  catch (e) { return { chave, ok: false, detalhe: explicarFalhaDoGithub(e, !!fontes.comConta, `o repositório ${repositorio}`), naoLido: true }; }
  try {
    const { status } = comparacaoSchema.parse(await fontes.pedir(`${repoPath(dono, nome)}/compare/${principal}...${sha}`));
    return estaNoDeploy(status)
      ? { chave, ok: true, detalhe: `na ${principal} de ${repositorio}` }
      : { chave, ok: false, detalhe: `o commit não está na ${principal} de ${repositorio}` };
  } catch (e) {
    if (e instanceof GithubError && (e.status === 404 || e.status === 422)) return { chave, ok: false, detalhe: `o commit ${sha.slice(0, 7)} não existe em ${repositorio}` };
    return { chave, ok: false, detalhe: explicarFalhaDoGithub(e, !!fontes.comConta, `o repositório ${repositorio}`), naoLido: true };
  }
}
