import { describe, expect, it, vi } from "vitest";

// O servidor importa a integração do GitHub e o banco; aqui as duas fontes são simuladas.
vi.mock("@/lib/prisma", () => ({ getPrisma: vi.fn() }));
vi.mock("@/lib/github/store", () => ({ getConnection: vi.fn() }));
vi.mock("@/lib/github/sync", () => ({ validToken: vi.fn(), withGithubLease: vi.fn() }));

import {
  avisosDaConferencia, chaveDoPr, commitDoDeploy, conferenciasDoItem, ehDoConnect, lerPr, lerUltimaConferencia, migrationsCitadas, migrationsDosArquivos, normalizarEnderecoDoPr,
  ondeConferirOCommit, pedidoDaConferencia, resumoDaConferencia, rotuloDaConferencia,
  type UltimaConferencia,
} from "./conferenciaDaEntrega";
import { conferirItem, type FontesDaConferencia, type SituacaoDaMigration } from "./conferenciaDaEntregaServidor";
import { GithubError } from "@/lib/github/rules";

const REPO = "kauanfunaki/connect-41";
const PR = "https://github.com/kauanfunaki/connect-41/pull/502";
const MERGE = "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678";
const DEPLOY = "ffffffffffffffffffffffffffffffffffffffff";
const MIGRATION = "20261111030000_marcas_do_antes_de_testar";
// O item é do Connect, salvo onde o teste diz outro sistema (bug-1042).
const item = (sobre: Partial<Parameters<typeof conferirItem>[0]> = {}) => ({ prUrl: PR, commitSha: null, acceptanceCriteria: null, description: null, sistemaDoItem: { modo: "EXISTING" as const, nome: "Connect" }, ...sobre });

/** Um GitHub de mentira: responde pelo caminho pedido. */
function github(respostas: Record<string, unknown>) {
  return vi.fn(async (path: string) => {
    for (const [prefixo, resposta] of Object.entries(respostas)) if (path.startsWith(prefixo)) {
      if (resposta instanceof Error) throw resposta;
      return resposta;
    }
    throw new Error(`caminho inesperado: ${path}`);
  });
}
const fontes = (pedir: FontesDaConferencia["pedir"], migrations: Record<string, SituacaoDaMigration> = {}, deploy: string | null = DEPLOY): FontesDaConferencia => ({
  repositorio: REPO, deploy, pedir,
  migrations: async nomes => new Map(nomes.map(n => [n, migrations[n] ?? "ausente"])),
});
const BASE = "/repos/kauanfunaki/connect-41";
const mergeado = { state: "closed", merged: true, merged_at: "2026-11-11T12:00:00Z", merge_commit_sha: MERGE };

describe("regras da conferência", () => {
  it("lê o PR do GitHub e diz se é do Connect", () => {
    expect(lerPr(PR)).toEqual({ dono: "kauanfunaki", repo: "connect-41", numero: 502 });
    expect(lerPr("https://github.com/kauanfunaki/connect-41/pull/502/files")).toMatchObject({ numero: 502 });
    expect(lerPr("https://gitlab.com/a/b/pull/1")).toBeNull();
    expect(ehDoConnect(lerPr(PR), "KauanFunaki/Connect-41")).toBe(true);
    expect(ehDoConnect(lerPr("https://github.com/kauanfunaki/sped_generator/pull/64"), REPO)).toBe(false);
  });

  it("acha as migrations no texto e nos arquivos do PR", () => {
    expect(migrationsCitadas(`rodar ${MIGRATION} e`, `de novo ${MIGRATION}; 20261111020000_repositorio_de_fluxos`)).toEqual([MIGRATION, "20261111020000_repositorio_de_fluxos"]);
    expect(migrationsDosArquivos(["src/a.ts", `prisma/migrations/${MIGRATION}/migration.sql`, "prisma/schema.prisma"])).toEqual([MIGRATION]);
  });

  it("o commit do deploy só vale quando é um sha", () => {
    expect(commitDoDeploy(DEPLOY)).toBe(DEPLOY);
    // Sem o GIT_SHA, o Dockerfile usa a hora do build: só dígitos, não é commit.
    expect(commitDoDeploy("1794399103")).toBeNull();
    expect(commitDoDeploy("build-123")).toBeNull();
    expect(commitDoDeploy(false)).toBeNull();
  });

  it("as linhas do item: PR, migrations e no ar; num PR de outro sistema, só o PR", () => {
    expect(conferenciasDoItem(item({ acceptanceCriteria: `Mudança: migration ${MIGRATION}.` }), REPO)).toEqual(["pr", `migration:${MIGRATION}`, "no-ar"]);
    expect(conferenciasDoItem(item({ prUrl: "https://github.com/kauanfunaki/sped_generator/pull/64", acceptanceCriteria: MIGRATION }), REPO)).toEqual(["pr"]);
    expect(conferenciasDoItem(item({ prUrl: null, commitSha: MERGE }), REPO)).toEqual(["no-ar"]);
    expect(conferenciasDoItem(item({ prUrl: null }), REPO)).toEqual([]);
    // A migration achada nos arquivos numa conferência anterior continua na lista.
    expect(conferenciasDoItem(item(), REPO, ["pr", `migration:${MIGRATION}`])).toEqual(["pr", `migration:${MIGRATION}`, "no-ar"]);
  });
});

describe("conferirItem", () => {
  it("PR mergeado, migration do PR aplicada e merge no deploy: tudo conferido", async () => {
    const pedir = github({
      [`${BASE}/pulls/502/files`]: [{ filename: `prisma/migrations/${MIGRATION}/migration.sql` }, { filename: "src/x.ts" }],
      [`${BASE}/pulls/502`]: mergeado,
      [`${BASE}/compare/${DEPLOY}...${MERGE}`]: { status: "behind" },
    });
    const { resultados: r } = await conferirItem(item(), [], fontes(pedir, { [MIGRATION]: "aplicada" }));
    expect(r.map(x => [x.chave, x.ok])).toEqual([["pr", true], [`migration:${MIGRATION}`, true], ["no-ar", true]]);
    expect(resumoDaConferencia(r)).toMatch(/^Tudo conferido/);
  });

  it("PR aberto: não está mergeado nem no ar, e a migration citada ainda não foi aplicada", async () => {
    const pedir = github({ [`${BASE}/pulls/502/files`]: [{ filename: `prisma/migrations/${MIGRATION}/migration.sql` }], [`${BASE}/pulls/502`]: { state: "open", merged: false, merged_at: null, merge_commit_sha: "abc" } });
    const { resultados: r } = await conferirItem(item({ acceptanceCriteria: `migration ${MIGRATION}` }), [], fontes(pedir));
    expect(r).toEqual([
      { chave: "pr", ok: false, detalhe: "aberto, ainda não mergeado" },
      { chave: `migration:${MIGRATION}`, ok: false, detalhe: "ainda não aplicada" },
      { chave: "no-ar", ok: false, detalhe: "o PR ainda não foi mergeado" },
    ]);
    expect(resumoDaConferencia(r)).toMatch(/^0 de 3 conferidos\. Falta: PR mergeado \(aberto/);
  });

  it("mergeado mas o deploy é anterior ao merge: falta subir", async () => {
    const pedir = github({ [`${BASE}/pulls/502/files`]: [], [`${BASE}/pulls/502`]: mergeado, [`${BASE}/compare/`]: { status: "ahead" } });
    const { resultados: r } = await conferirItem(item(), [], fontes(pedir));
    expect(r.find(x => x.chave === "no-ar")).toMatchObject({ ok: false, detalhe: expect.stringContaining("ainda não está no deploy") });
  });

  it("fora da produção não há commit do deploy: o no ar fica sem conferir, e o resto segue", async () => {
    const pedir = github({ [`${BASE}/pulls/502/files`]: [], [`${BASE}/pulls/502`]: mergeado });
    const { resultados: r } = await conferirItem(item(), [], fontes(pedir, {}, null));
    expect(r).toEqual([
      { chave: "pr", ok: true, detalhe: expect.stringContaining("mergeado") },
      { chave: "no-ar", ok: false, detalhe: expect.stringContaining("só a produção sabe") },
    ]);
  });

  it("o deploy é o próprio commit do merge: no ar sem perguntar ao GitHub", async () => {
    const pedir = github({ [`${BASE}/pulls/502/files`]: [], [`${BASE}/pulls/502`]: mergeado });
    const { resultados: r } = await conferirItem(item(), [], fontes(pedir, {}, MERGE));
    expect(r.find(x => x.chave === "no-ar")).toMatchObject({ ok: true });
    expect(pedir).not.toHaveBeenCalledWith(expect.stringContaining("/compare/"));
  });

  it("sem acesso ao PR no GitHub: a linha diz o motivo, e a migration ainda é conferida no banco", async () => {
    const pedir = github({ [`${BASE}/pulls/502`]: new GithubError("Recurso indisponível ou sem permissão no GitHub.", 404, undefined, "access") });
    const { resultados: r } = await conferirItem(item({ acceptanceCriteria: MIGRATION }), [], fontes(pedir, { [MIGRATION]: "aplicada" }));
    expect(r).toEqual([
      { chave: "pr", ok: false, detalhe: "sem permissão para ler o PR: conecte a conta do GitHub em Integrações", naoLido: true },
      { chave: `migration:${MIGRATION}`, ok: true, detalhe: "aplicada" },
      { chave: "no-ar", ok: false, detalhe: "sem permissão para ler o PR: conecte a conta do GitHub em Integrações", naoLido: true },
    ]);
  });

  it("PR de outro sistema: só o PR, e os arquivos nem são lidos", async () => {
    const pedir = github({ "/repos/kauanfunaki/sped_generator/pulls/64": mergeado });
    const { resultados: r } = await conferirItem(item({ prUrl: "https://github.com/kauanfunaki/sped_generator/pull/64" }), [], fontes(pedir));
    expect(r.map(x => x.chave)).toEqual(["pr"]);
    expect(pedir).toHaveBeenCalledTimes(1);
  });
});

// 03/12/2026, bug-1014: a migration do PR não some ao recarregar, os arquivos
// do PR mandam sobre o nome citado no texto, e a falha do GitHub aparece.
describe("a última conferência (bug-1014)", () => {
  const ANTIGA = "20261125200000_dp2_ferias", NOVA = "20261126110000_dp2_ferias";
  const arquivos = (...nomes: string[]) => nomes.map(n => ({ filename: `prisma/migrations/${n}/migration.sql` }));
  const ultima = (sobre: Partial<UltimaConferencia> = {}): UltimaConferencia => ({
    pr: "kauanfunaki/connect-41#502", migrations: [MIGRATION], erro: null, faltas: {}, em: "2026-12-03T12:00:00.000Z", ...sobre,
  });

  it("a migration renomeada: vale a do PR, e o nome antigo do critério vira aviso", async () => {
    const pedir = github({ [`${BASE}/pulls/502/files`]: arquivos(NOVA), [`${BASE}/pulls/502`]: mergeado, [`${BASE}/compare/`]: { status: "behind" } });
    const doItem = item({ acceptanceCriteria: `Mudança: PR com a migration ${ANTIGA}.` });
    const { resultados, ultima: guardada, avisos } = await conferirItem(doItem, [], fontes(pedir, { [NOVA]: "aplicada" }));
    expect(resultados.map(r => [r.chave, r.ok])).toEqual([["pr", true], [`migration:${NOVA}`, true], ["no-ar", true]]);
    expect(guardada).toMatchObject({ pr: "kauanfunaki/connect-41#502", migrations: [NOVA], erro: null, faltas: {} });
    expect(avisos).toEqual([`O item cita a migration ${ANTIGA}, que não está no PR. Confira o nome no critério.`]);
    // Depois de recarregar, sem o GitHub: as mesmas linhas e o mesmo aviso.
    expect(conferenciasDoItem(doItem, REPO, [], guardada)).toEqual(["pr", `migration:${NOVA}`, "no-ar"]);
    expect(avisosDaConferencia(doItem, REPO, guardada)).toEqual(avisos);
  });

  it("a migration do PR ainda não aplicada fica guardada, com o que falta", async () => {
    const pedir = github({ [`${BASE}/pulls/502/files`]: arquivos(MIGRATION), [`${BASE}/pulls/502`]: mergeado, [`${BASE}/compare/`]: { status: "behind" } });
    const { ultima: guardada } = await conferirItem(item(), [], fontes(pedir));
    expect(guardada.faltas).toEqual({ [`migration:${MIGRATION}`]: "ainda não aplicada" });
    // O texto do item não cita a migration, e nenhuma marca a tem: ela vem da conferência guardada.
    expect(conferenciasDoItem(item(), REPO, ["pr", "no-ar"], guardada)).toEqual(["pr", `migration:${MIGRATION}`, "no-ar"]);
  });

  it("o GitHub não responde: a lista de antes continua, as linhas não lidas ficam marcadas assim, e o aviso diz o motivo", async () => {
    const pedir = github({ [`${BASE}/pulls/502`]: new GithubError("Não foi possível consultar o GitHub. A sincronização será retomada.", 503, undefined, "network") });
    const { resultados, ultima: guardada, avisos } = await conferirItem(item(), ["pr", "no-ar"], fontes(pedir, { [MIGRATION]: "aplicada" }), ultima());
    expect(resultados).toEqual([
      { chave: "pr", ok: false, detalhe: "o GitHub não respondeu ao ler o PR; tente de novo em instantes", naoLido: true },
      { chave: `migration:${MIGRATION}`, ok: true, detalhe: "aplicada" },
      { chave: "no-ar", ok: false, detalhe: "o GitHub não respondeu ao ler o PR; tente de novo em instantes", naoLido: true },
    ]);
    expect(guardada).toMatchObject({ migrations: [MIGRATION], erro: "o GitHub não respondeu ao ler o PR; tente de novo em instantes" });
    expect(avisos).toEqual(["Na última conferência, o GitHub falhou: o GitHub não respondeu ao ler o PR; tente de novo em instantes"]);
  });

  it("o PR é lido, mas os arquivos não: o PR confere, e o aviso fala dos arquivos", async () => {
    const pedir = github({
      [`${BASE}/pulls/502/files`]: new GithubError("Limite de consultas do GitHub. Aguardando liberação.", 429, undefined, "limit"),
      [`${BASE}/pulls/502`]: mergeado, [`${BASE}/compare/`]: { status: "identical" },
    });
    const { resultados, ultima: guardada } = await conferirItem(item(), [], { ...fontes(pedir), comConta: true });
    expect(resultados.map(r => [r.chave, r.ok])).toEqual([["pr", true], ["no-ar", true]]);
    expect(guardada).toMatchObject({ migrations: null, erro: "o GitHub limitou as consultas da conta de Integrações; tente de novo mais tarde" });
  });

  it("os arquivos são lidos no PR do Connect mesmo sem a linha no ar", async () => {
    const pedir = github({ [`${BASE}/pulls/502/files`]: arquivos(MIGRATION), [`${BASE}/pulls/502`]: mergeado });
    const { resultados } = await conferirItem(item(), [], fontes(pedir, { [MIGRATION]: "aplicada" }, null));
    expect(resultados.map(r => r.chave)).toEqual(["pr", `migration:${MIGRATION}`, "no-ar"]);
    expect(pedir).toHaveBeenCalledWith(`${BASE}/pulls/502/files?per_page=100&page=1`);
  });

  it("a conferência de outro PR não vale: o PR do item mudou", () => {
    const outro = ultima({ pr: "kauanfunaki/connect-41#499", migrations: [NOVA], erro: "fora do ar" });
    expect(conferenciasDoItem(item({ acceptanceCriteria: MIGRATION }), REPO, [], outro)).toEqual(["pr", `migration:${MIGRATION}`, "no-ar"]);
    expect(avisosDaConferencia(item({ acceptanceCriteria: MIGRATION }), REPO, outro)).toEqual([]);
  });

  it("lê a conferência gravada e descarta o que não está no formato", () => {
    expect(chaveDoPr(lerPr("https://github.com/KauanFunaki/Connect-41/pull/502")!)).toBe("kauanfunaki/connect-41#502");
    expect(lerUltimaConferencia(ultima())).toEqual(ultima());
    expect(lerUltimaConferencia({ pr: 3, migrations: ["../x", MIGRATION], faltas: { pr: 1, "no-ar": "ok" }, em: "2026-12-03T12:00:00.000Z" }))
      .toEqual({ pr: null, migrations: [MIGRATION], erro: null, faltas: { "no-ar": "ok" }, em: "2026-12-03T12:00:00.000Z" });
    expect(lerUltimaConferencia(null)).toBeNull();
    expect(lerUltimaConferencia([1])).toBeNull();
    expect(lerUltimaConferencia({ pr: "x" })).toBeNull();
  });
});

// 03/12/2026, funcionalidade-1015: o Conferir em outros sistemas, pelo
// repositório do sistema no Orquestrador.
describe("outros sistemas (funcionalidade-1015)", () => {
  const OUTRO = "victorgomesdesa/loggers-nfse", BASE_OUTRO = "/repos/victorgomesdesa/loggers-nfse";
  const SHA = "0a1b2c3d4e5f60718293a4b5c6d7e8f901234567";
  const soCommit = (sobre: Partial<Parameters<typeof conferirItem>[0]> = {}) => item({ prUrl: null, commitSha: SHA, repositorioDoSistema: OUTRO, ...sobre });

  it("lê o PR com http e www e normaliza o endereço", () => {
    expect(lerPr("http://www.github.com/victorgomesdesa/41-ia/pull/7")).toEqual({ dono: "victorgomesdesa", repo: "41-ia", numero: 7 });
    expect(normalizarEnderecoDoPr("http://github.com/victorgomesdesa/41-ia/pull/7/files")).toBe("https://github.com/victorgomesdesa/41-ia/pull/7");
    expect(normalizarEnderecoDoPr("https://exemplo.com/x")).toBe("https://exemplo.com/x");
  });

  it("as linhas: só com commit de outro sistema, o commit; o Connect sem repositório informado, o Connect", () => {
    expect(conferenciasDoItem(soCommit({ acceptanceCriteria: MIGRATION }), REPO)).toEqual(["commit"]);
    expect(conferenciasDoItem(soCommit({ repositorioDoSistema: null, sistemaDoItem: { modo: "EXISTING", nome: "Connect" } }), REPO)).toEqual(["no-ar"]);
    // O sistema com o repositório do Connect é o Connect.
    expect(conferenciasDoItem(soCommit({ repositorioDoSistema: "KauanFunaki/Connect-41" }), REPO)).toEqual(["no-ar"]);
    // Com PR, vale o repositório do PR, qualquer que seja o do sistema.
    expect(conferenciasDoItem(soCommit({ prUrl: "https://github.com/victorgomesdesa/loggers-nfse/pull/3" }), REPO)).toEqual(["pr"]);
    expect(rotuloDaConferencia("commit", OUTRO)).toBe(`Commit na branch principal de ${OUTRO}`);
  });

  it("o commit na branch principal do repositório do sistema: conferido, sem perguntar ao do Connect", async () => {
    const pedir = github({ [`${BASE_OUTRO}/compare/main...${SHA}`]: { status: "behind" }, [BASE_OUTRO]: { default_branch: "main" } });
    const { resultados } = await conferirItem(soCommit(), [], fontes(pedir));
    expect(resultados).toEqual([{ chave: "commit", ok: true, detalhe: `na main de ${OUTRO}` }]);
    expect(pedir).not.toHaveBeenCalledWith(expect.stringContaining("kauanfunaki"));
  });

  it("o commit fora da branch principal, ou que não existe no repositório", async () => {
    const fora = github({ [`${BASE_OUTRO}/compare/`]: { status: "diverged" }, [BASE_OUTRO]: { default_branch: "master" } });
    expect((await conferirItem(soCommit(), [], fontes(fora))).resultados[0]).toEqual({ chave: "commit", ok: false, detalhe: `o commit não está na master de ${OUTRO}` });
    const inexistente = github({ [`${BASE_OUTRO}/compare/`]: new GithubError("Recurso indisponível ou sem permissão no GitHub.", 404, undefined, "access"), [BASE_OUTRO]: { default_branch: "main" } });
    expect((await conferirItem(soCommit(), [], fontes(inexistente))).resultados[0]).toMatchObject({ ok: false, detalhe: `o commit ${SHA.slice(0, 7)} não existe em ${OUTRO}` });
  });

  it("sem acesso ao repositório do sistema: a frase diz que a conta de Integrações não lê o repositório", async () => {
    const pedir = github({ [BASE_OUTRO]: new GithubError("Recurso indisponível ou sem permissão no GitHub.", 404, undefined, "access") });
    const { resultados } = await conferirItem(soCommit(), [], { ...fontes(pedir), comConta: true });
    expect(resultados[0]).toEqual({
      chave: "commit", ok: false, naoLido: true,
      detalhe: `a conta do GitHub de Integrações não tem permissão para ler o repositório ${OUTRO} (repositório privado de outra conta?)`,
    });
  });

  it("o PR de outro sistema confere no repositório dele, sem migration nem no ar", async () => {
    const pedir = github({ [`${BASE_OUTRO}/pulls/3`]: mergeado });
    const { resultados } = await conferirItem(soCommit({ prUrl: "http://www.github.com/victorgomesdesa/loggers-nfse/pull/3", acceptanceCriteria: MIGRATION }), [], fontes(pedir));
    expect(resultados.map(r => [r.chave, r.ok])).toEqual([["pr", true]]);
  });

  it("commit sem PR que não existe no Connect, num item do Connect: a linha diz para informar o repositório", async () => {
    const pedir = github({ [`${BASE}/compare/`]: new GithubError("Recurso indisponível ou sem permissão no GitHub.", 404, undefined, "access") });
    const { resultados } = await conferirItem(soCommit({ repositorioDoSistema: null, sistemaDoItem: { modo: "EXISTING", nome: "Connect" } }), [], fontes(pedir));
    expect(resultados).toEqual([{ chave: "no-ar", ok: false, detalhe: `o commit não está em ${REPO}; se é de outro sistema, informe o repositório dele no Orquestrador` }]);
  });
});

// 04/12/2026, bug-1042: o repositório do Connect vale só para o item do Connect.
describe("o repositório do Connect só para o Connect (bug-1042)", () => {
  const SHA = "0a1b2c3d4e5f60718293a4b5c6d7e8f901234567";
  const soCommit = (sobre: Partial<Parameters<typeof conferirItem>[0]> = {}) => item({ prUrl: null, commitSha: SHA, acceptanceCriteria: MIGRATION, ...sobre });
  const nenhumPedido = github({});

  it("onde se confere o item só com commit", () => {
    expect(ondeConferirOCommit(soCommit({ sistemaDoItem: { modo: "EXISTING", nome: "Concil Pro" } }), REPO)).toBe("sem-repositorio");
    expect(ondeConferirOCommit(soCommit({ sistemaDoItem: { modo: "NEW", nome: null } }), REPO)).toBe("sem-repositorio");
    expect(ondeConferirOCommit(soCommit({ sistemaDoItem: { modo: "NONE", nome: null } }), REPO)).toBe("sem-sistema");
    expect(ondeConferirOCommit(soCommit({ sistemaDoItem: null }), REPO)).toBe("sem-sistema");
    expect(ondeConferirOCommit(soCommit({ sistemaDoItem: { modo: "EXISTING", nome: " connect " } }), REPO)).toBe("connect");
    expect(ondeConferirOCommit(soCommit({ repositorioDoSistema: REPO, sistemaDoItem: { modo: "EXISTING", nome: "Connect 41" } }), REPO)).toBe("connect");
    // Com PR, ou sem commit, não é caso de conferir o commit.
    expect(ondeConferirOCommit(soCommit({ prUrl: PR }), REPO)).toBeNull();
    expect(ondeConferirOCommit(soCommit({ commitSha: null, sistemaDoItem: { modo: "NONE", nome: null } }), REPO)).toBeNull();
  });

  it("sistema sem repositório: uma linha pedindo o repositório, sem migration nem no ar, e nada é pedido ao GitHub", async () => {
    const doItem = soCommit({ sistemaDoItem: { modo: "EXISTING", nome: "Concil Pro" } });
    expect(conferenciasDoItem(doItem, REPO, [`migration:${MIGRATION}`])).toEqual(["repositorio"]);
    const { resultados } = await conferirItem(doItem, [], fontes(nenhumPedido));
    expect(resultados).toEqual([{ chave: "repositorio", ok: false, detalhe: "Informe o repositório do Concil Pro no Orquestrador: sem ele, o Connect não confere o commit." }]);
    expect(nenhumPedido).not.toHaveBeenCalled();
    expect(rotuloDaConferencia("repositorio")).toBe("Repositório do sistema no Orquestrador");
  });

  it("sem sistema: a linha pede o sistema do item", async () => {
    const doItem = soCommit({ sistemaDoItem: { modo: "NONE", nome: null } });
    expect(conferenciasDoItem(doItem, REPO)).toEqual(["sistema"]);
    const { resultados } = await conferirItem(doItem, [], fontes(nenhumPedido));
    expect(resultados).toEqual([{ chave: "sistema", ok: false, detalhe: pedidoDaConferencia("sistema") }]);
    expect(nenhumPedido).not.toHaveBeenCalled();
  });

  it("o Connect só com commit continua com migration e no ar; o item com PR, pelo repositório do PR", () => {
    expect(conferenciasDoItem(soCommit({ sistemaDoItem: { modo: "EXISTING", nome: "Connect" } }), REPO)).toEqual([`migration:${MIGRATION}`, "no-ar"]);
    expect(conferenciasDoItem(soCommit({ prUrl: PR, sistemaDoItem: { modo: "EXISTING", nome: "Concil Pro" } }), REPO)).toEqual(["pr", `migration:${MIGRATION}`, "no-ar"]);
    expect(conferenciasDoItem(soCommit({ prUrl: "https://github.com/victorgomesdesa/loggers-nfse/pull/3", sistemaDoItem: { modo: "NONE", nome: null } }), REPO)).toEqual(["pr"]);
  });
});
