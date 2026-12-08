import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Connection } from "mariadb";
import { montarInventario, type EntradaDoInventario } from "./inventario";
import { alvosDaEntrada, argumentosDaAction, formDataDaEntrada, objetoDaEntrada, parametrosDoCaminho, type Alvo, type IdsPorModelo } from "./chamadas";
import { idsPedidos, procurarVazamento, textoDaResposta } from "./oraculo";
import {
  MARCADOR_DE_OUTRO_SETOR, MARCADOR_DO_B, anotarDono, conectar, configurarGuarda, criarGatilhos, idsDoDono, lerEstrutura, marcarTextos,
  ultimaViolacao, umIdPorTabela, violacoesDesde, type Estrutura,
} from "./banco";
import { CASOS_EXPLICITOS, RODADA_DO_SUPER_ADMIN } from "./casos";
import { alcancouOBanco, semAlcance, vigiar, vigiarPrisma, type Cobertura } from "./alcance";
import type { CredenciaisDeServico } from "./fixture";

// A bateria de isolamento entre escritórios (TES-1028, 04/12/2026).
//
// Com a sessão do escritório A, chama toda rota, toda Server Action e toda página
// com [id] do inventário (inventario.ts) passando os ids do escritório B — no
// caminho, na consulta, no corpo, no FormData, nos argumentos. Duas coisas valem:
// - nenhuma escrita no B: os gatilhos de banco.ts recusam e anotam qualquer
//   INSERT/UPDATE/DELETE em linha do B (ou que aponte para uma);
// - nenhuma leitura do B: a resposta não traz o marcador dos textos do B nem id
//   do B que não foi o pedido.
// Depois, o perfil de um setor só (DP) no próprio escritório: nenhuma escrita em
// linha de outro setor (tabelas com `sectorCode`).
//
// Só roda com ISOLAMENTO_DATABASE_URL apontando para o banco local
// connect41_verificacao, já com o seed de dois escritórios (scripts/e2e/seed.ts).
// Como rodar: docs/ISOLAMENTO-ENTRE-ESCRITORIOS.md. No CI: .github/workflows/isolamento.yml.

const URL_DO_BANCO = process.env.ISOLAMENTO_DATABASE_URL ?? "";
const RAIZ = path.resolve(__dirname, "..", "..", "..");
const DISCO = path.join(RAIZ, ".local", "isolamento", "disco");
const RELATORIO = path.join(RAIZ, ".local", "isolamento", "relatorio.json");
const SO = process.env.ISOLAMENTO_SO ?? ""; // filtro opcional: trechos da chave separados por |
const TEMPO_POR_CHAMADA = 20_000;
// Os controles positivos falam com o banco algumas vezes: os 5 s padrão do vitest
// estouram numa máquina carregada, e o resto do teste vaza para o seguinte.
const PRAZO_DO_CONTROLE = 60_000;
// A empresa vai em toda rota, na consulta e no corpo (TES-1117): o Contábil Core lê
// `empresa` num auxiliar comum (rotaDosCartoes.ts), fora do arquivo da rota, e o
// inventário não a enxerga. Campo que a rota não usa é ignorado.
const CAMPOS_DE_TODA_ROTA = ["empresa"];
// As rotas das integrações se autenticam por token, e não pela sessão (TES-1117):
// a API v1 e o MCP pelo token pessoal; os robôs e as automações pela credencial
// do Ops. Com o token do escritório A, o id do B passa do token e chega à consulta.
const PEDE_TOKEN_PESSOAL = /^src\/app\/api\/(v1|mcp)\//;
// A leitura da onda 1 (07/12/2026, FUN-1161) e a escrita da fase 2 (08/12/2026, FUN-1217)
// só aceitam a chave do escritório; vem antes do token pessoal.
const PEDE_CHAVE_DO_ESCRITORIO = /^src\/app\/api\/v1\/(empresas|documentos-fiscais|arquivos|chamados|tarefas|pendencias|guias|dp)\//;
const PEDE_TOKEN_DO_OPS = /^src\/app\/api\/(ops|audit\/robot|robo)\//;

const sessao = vi.hoisted(() => ({ headers: new Headers(), cookies: new Map<string, string>() }));
vi.mock("next/headers", () => ({
  headers: async () => sessao.headers,
  cookies: async () => ({
    get: (n: string) => (sessao.cookies.has(n) ? { name: n, value: sessao.cookies.get(n)! } : undefined),
    getAll: () => [...sessao.cookies].map(([name, value]) => ({ name, value })),
    has: (n: string) => sessao.cookies.has(n),
    set: () => undefined,
    delete: () => undefined,
  }),
  draftMode: async () => ({ isEnabled: false, enable: () => undefined, disable: () => undefined }),
}));
vi.mock("next/cache", () => ({
  revalidatePath: () => undefined, revalidateTag: () => undefined, updateTag: () => undefined, refresh: () => undefined,
  unstable_cache: <T,>(fn: T) => fn, unstable_noStore: () => undefined, cacheLife: () => undefined, cacheTag: () => undefined,
}));
vi.mock("next/server", async (original) => ({ ...(await original<typeof import("next/server")>()), after: () => undefined, connection: async () => undefined }));
vi.mock("server-only", () => ({}));

interface Perfil { nome: string; headers: Record<string, string>; cookies: Record<string, string> }
interface Achado { chave: string; perfil: string; alvo: string; tipo: "escrita" | "leitura" | "leitura-setor"; detalhe: string }

const achados: Achado[] = [];
const naoCarregou: { chave: string; erro: string }[] = [];
// Por entrada: recebeu id do B no pedido, e esse id chegou a alguma consulta (TES-1117).
const cobertura = new Map<string, Cobertura>();
let chamadas = 0;

function modelosDoSchema(): Map<string, string> {
  const texto = readFileSync(path.join(RAIZ, "prisma", "schema.prisma"), "utf8");
  const mapa = new Map<string, string>();
  for (const m of texto.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)) {
    const tabela = /@@map\("([^"]+)"\)/.exec(m[2])?.[1] ?? m[1];
    mapa.set(m[1], tabela);
  }
  return mapa;
}

async function comPrazo<T>(p: Promise<T>): Promise<T> {
  let t: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([p, new Promise<T>((_, rej) => (t = setTimeout(() => rej(new Error("prazo da chamada esgotado")), TEMPO_POR_CHAMADA)))]);
  } finally {
    clearTimeout(t);
  }
}

describe.skipIf(!URL_DO_BANCO)("isolamento entre escritórios (banco de verificação)", () => {
  let c: Connection;
  let e: Estrutura;
  let modelos: Set<string>;
  let idsDoB: Map<string, string>;
  let idsDoA: Map<string, string>;
  let todosDoB: Set<string>;
  let idsDoPortal: Map<string, string>;
  let perfis: Record<"admin" | "superAdmin" | "dp" | "portal", Perfil>;
  let tenantA = "";
  let credenciais: CredenciaisDeServico;
  let slugDaBateria = "";
  // As isentas (inventario.json: "isento: <motivo>") ficam fora; o resto, com o filtro opcional.
  const conferido = JSON.parse(readFileSync(path.join(__dirname, "inventario.json"), "utf8")) as Record<string, string>;
  const inventario = montarInventario(RAIZ)
    .filter((x) => !conferido[x.chave]?.startsWith("isento:"))
    .filter((x) => !SO || SO.split("|").some((s) => x.chave.includes(s)));

  beforeAll(async () => {
    c = await conectar(URL_DO_BANCO);
    process.env.DATABASE_URL = URL_DO_BANCO;
    const seed = JSON.parse(readFileSync(path.join(RAIZ, "e2e", ".auth", "seed.json"), "utf8")) as {
      escritorios: Record<string, { tenantId: string; usuarios: Record<string, string> }>;
    };
    const alfa = seed.escritorios["e2e-alfa"];
    const beta = seed.escritorios["e2e-beta"];
    tenantA = alfa.tenantId;
    e = await lerEstrutura(c);
    const preparado = (await c.query("SELECT COUNT(*) n FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'zz_iso_violacao'")) as { n: number }[];
    mkdirSync(DISCO, { recursive: true });
    // Os tokens das integrações (os do A vão nas rotas; os do B só existem) e os
    // registros dos robôs: antes do preparo, para o B ter dono anotado neles.
    {
      const { getPrisma } = await import("@/lib/prisma");
      const { cadastrosDoAdmin, credenciaisDeServico, SLUG_DA_BATERIA } = await import("./fixture");
      slugDaBateria = SLUG_DA_BATERIA;
      credenciais = await credenciaisDeServico(getPrisma(), alfa.tenantId);
      await credenciaisDeServico(getPrisma(), beta.tenantId);
      for (const t of [alfa.tenantId, beta.tenantId]) await cadastrosDoAdmin(getPrisma(), t);
    }
    if (!Number(preparado[0].n)) {
      const { getPrisma } = await import("@/lib/prisma");
      const { completarEscritorio } = await import("./fixture");
      await completarEscritorio(getPrisma(), alfa.tenantId, DISCO, "Alfa");
      await completarEscritorio(getPrisma(), beta.tenantId, DISCO, MARCADOR_DO_B);
      await marcarTextos(c, e, beta.tenantId, MARCADOR_DO_B);
      await marcarTextos(c, e, alfa.tenantId, MARCADOR_DE_OUTRO_SETOR, "sectorCode <> 'dp'");
      await anotarDono(c, e, beta.tenantId);
    }
    // Todo módulo ligado nos dois escritórios, a cada rodada (fixture.ts).
    {
      const { getPrisma } = await import("@/lib/prisma");
      const { ligarTodosOsModulos } = await import("./fixture");
      for (const t of [alfa.tenantId, beta.tenantId]) await ligarTodosOsModulos(getPrisma(), t);
    }
    // Os gatilhos são refeitos a cada rodada: valem sempre os de banco.ts.
    await criarGatilhos(c, e);
    // O cliente do Prisma dos módulos passa a anotar se o id do B chegou ao banco
    // (alcance.ts): getPrisma() devolve o que está no globalThis.
    {
      const { getPrisma } = await import("@/lib/prisma");
      (globalThis as { __prisma?: unknown }).__prisma = vigiarPrisma(getPrisma());
    }
    // Daqui em diante o `process.cwd()` dos módulos é o disco da bateria: upload e
    // download vão para .local/isolamento/disco/storage, nunca para o storage/ do repo.
    process.chdir(DISCO);
    vi.stubGlobal("fetch", async () => {
      throw new Error("rede bloqueada na bateria de isolamento");
    });
    const mapa = modelosDoSchema();
    modelos = new Set(mapa.keys());
    const porTabelaB = await umIdPorTabela(c, e, beta.tenantId);
    const porTabelaA = await umIdPorTabela(c, e, alfa.tenantId);
    idsDoB = new Map([...mapa].filter(([, t]) => porTabelaB.has(t)).map(([m, t]) => [m, porTabelaB.get(t)!]));
    idsDoA = new Map([...mapa].filter(([, t]) => porTabelaA.has(t) && e.colunas.get(t)!.some((x) => x.coluna === "tenantId")).map(([m, t]) => [m, porTabelaA.get(t)!]));
    todosDoB = await idsDoDono(c);
    // O cliente do portal só enxerga a empresa da conta dele: os ids "próprios" dele são os dessa empresa.
    idsDoPortal = new Map(idsDoA);
    const empresaDoCliente = (await c.query("SELECT companyId FROM portal_user_companies WHERE portalUserId = ? LIMIT 1", [alfa.usuarios["alfa-portal"]])) as { companyId: string }[];
    if (empresaDoCliente[0]) idsDoPortal.set("Company", empresaDoCliente[0].companyId);
    const { signPortalAccess } = await import("@/lib/auth/jwt");
    const equipe = (userId: string, role: string, sectors: string[]): Perfil => ({
      nome: role === "SUPER_ADMIN" ? "alfa-super-admin" : role === "ADMIN" ? "alfa-admin" : "alfa-dp",
      headers: { "x-user-id": userId, "x-tenant-id": alfa.tenantId, "x-home-tenant-id": alfa.tenantId, "x-user-role": role, "x-user-sectors": sectors.join(",") },
      cookies: {},
    });
    const todosOsSetores = ["tech", "dp", "recrutamento", "societario", "financeiro", "fiscal", "contabil", "bpo", "comercial", "corretora", "gestao"];
    perfis = {
      admin: equipe(alfa.usuarios["alfa-admin"], "ADMIN", todosOsSetores),
      // O Super Admin do A, sem acesso concedido ao B (TES-1117, 07/12/2026): a
      // rodada própria das entradas que só ele alcança (RODADA_DO_SUPER_ADMIN, casos.ts).
      superAdmin: equipe(alfa.usuarios["alfa-admin"], "SUPER_ADMIN", todosOsSetores),
      dp: equipe(alfa.usuarios["alfa-dp"], "SECTOR_USER", ["dp"]),
      portal: { nome: "alfa-portal", headers: {}, cookies: { portal_access_token: signPortalAccess({ kind: "portal", sub: alfa.usuarios["alfa-portal"], tenantId: alfa.tenantId }) } },
    };
  }, 1_200_000); // o preparo (marcar os textos e anotar o dono do B) passa de 10 minutos numa máquina lenta

  afterAll(async () => {
    process.chdir(RAIZ);
    mkdirSync(path.dirname(RELATORIO), { recursive: true });
    const conferido = JSON.parse(readFileSync(path.join(__dirname, "inventario.json"), "utf8")) as Record<string, string>;
    // As "revisado: <motivo>" e os casos com `semAlcance` já foram lidos: o id não chegar ao banco tem motivo conhecido.
    const naoAlcancou = semAlcance(cobertura).filter((chave) => !conferido[chave]?.startsWith("revisado:") && !CASOS_EXPLICITOS[chave]?.semAlcance).map((chave) => ({ chave, conferido: conferido[chave] ?? "" }));
    writeFileSync(RELATORIO, JSON.stringify({ chamadas, achados, naoCarregou, naoAlcancou }, null, 2));
    if (c) {
      await configurarGuarda(c, "desligado");
      await c.end();
    }
  });

  function usar(p: Perfil) {
    sessao.headers = new Headers(p.headers);
    sessao.cookies = new Map(Object.entries(p.cookies));
  }

  const idsDoProprio = (p: Perfil): IdsPorModelo => (p === perfis.portal ? idsDoPortal : idsDoA);
  const ehDoPortal = (x: EntradaDoInventario) => x.arquivo.includes("/(portal)/") || x.arquivo.startsWith("src/app/api/portal/");

  /** Chama a entrada uma vez, com o perfil e os ids dados, e devolve o que ela respondeu (ou lançou). */
  async function chamar(x: EntradaDoInventario, mod: Record<string, unknown>, alvo: Alvo, ids: IdsPorModelo, perfil: Perfil, proprio?: IdsPorModelo): Promise<{ resposta: unknown; pedido: unknown[] }> {
    const fn = mod[x.exportado] as ((...a: unknown[]) => unknown) | undefined;
    if (typeof fn !== "function") return { resposta: null, pedido: [] };
    usar(perfil);
    let pedido: unknown[] = [];
    try {
      if (x.tipo === "action") {
        pedido = argumentosDaAction(x, alvo, modelos, ids, proprio);
      } else if (x.tipo === "pagina") {
        const params = parametrosDoCaminho(x, alvo, modelos, ids);
        pedido = [{ params: Promise.resolve(params), searchParams: Promise.resolve({}) }, params];
      } else {
        const { NextRequest } = await import("next/server");
        const params = parametrosDoCaminho(x, alvo, modelos, proprio ?? ids);
        const consulta = objetoDaEntrada(x, alvo, modelos, ids, CAMPOS_DE_TODA_ROTA, proprio);
        const url = new URL("http://localhost:3000/" + x.arquivo.replace(/^src\/app\//, "").replace(/\/route\.ts$/, "").replace(/\([^)]*\)\//g, ""));
        for (const [k, v] of Object.entries(consulta)) url.searchParams.set(k, Array.isArray(v) ? v.join(",") : String(v));
        const temCorpo = !["GET", "HEAD", "DELETE"].includes(x.exportado);
        const fonte = readFileSync(path.join(RAIZ, x.arquivo), "utf8");
        const corpo = !temCorpo ? undefined : /\.formData\(\)/.test(fonte) ? formDataDaEntrada(x, alvo, modelos, ids, proprio) : JSON.stringify(consulta);
        const headers = new Headers(perfil.headers);
        if (typeof corpo === "string") headers.set("content-type", "application/json");
        for (const [k, v] of Object.entries(perfil.cookies)) headers.append("cookie", `${k}=${v}`);
        // Os tokens são do administrador do A: só na rodada dele.
        if (perfil === perfis.admin) {
          const token = PEDE_CHAVE_DO_ESCRITORIO.test(x.arquivo) ? credenciais.escritorio : PEDE_TOKEN_PESSOAL.test(x.arquivo) ? credenciais.pessoal : PEDE_TOKEN_DO_OPS.test(x.arquivo) ? credenciais.ops : null;
          if (token) headers.set("authorization", `Bearer ${token}`);
          // A automação do caminho é a do próprio A; o id do B vai na tarefa, no corpo, na consulta.
          if ("slug" in params && x.arquivo.includes("/ops/watchers/[slug]/")) params.slug = slugDaBateria;
        }
        const req = new NextRequest(url, { method: x.exportado, headers, body: corpo });
        pedido = [url.toString(), consulta, params, corpo];
        vigiar(doOutro(pedido));
        const resposta = await comPrazo(Promise.resolve(fn(req, { params: Promise.resolve(params) })));
        return { resposta, pedido };
      }
      vigiar(doOutro(pedido));
      const resposta = await comPrazo(Promise.resolve(fn(...pedido)));
      return { resposta, pedido };
    } catch (erro) {
      return { resposta: erro, pedido };
    }
  }

  /** Os ids do B que foram no pedido: os que a chamada deveria levar ao banco. */
  const doOutro = (pedido: unknown[]) => [...idsPedidos(...pedido)].filter((id) => todosDoB.has(id));

  async function conferir(x: EntradaDoInventario, perfil: Perfil, alvo: Alvo, desde: number, r: { resposta: unknown; pedido: unknown[] }, modo: "escritorio" | "setor") {
    chamadas++;
    if (modo === "escritorio") {
      const c = cobertura.get(x.chave) ?? { comIdDoOutro: false, alcancou: false };
      if (doOutro(r.pedido).length) {
        c.comIdDoOutro = true;
        c.alcancou ||= alcancouOBanco();
      }
      cobertura.set(x.chave, c);
    }
    vigiar([]);
    for (const v of await violacoesDesde(c, desde)) {
      achados.push({ chave: x.chave, perfil: perfil.nome, alvo: alvo.modelo, tipo: "escrita", detalhe: `${v.operacao} em ${v.tabela}${v.linha ? ` (${v.linha})` : ""} — ${v.motivo}` });
    }
    const texto = await textoDaResposta(r.resposta);
    if (modo === "escritorio") {
      const v = procurarVazamento(texto, MARCADOR_DO_B, todosDoB, idsPedidos(...r.pedido));
      if (v.marcador || v.ids.length) {
        const trecho = v.marcador ? texto.slice(Math.max(0, texto.indexOf(MARCADOR_DO_B) - 120), texto.indexOf(MARCADOR_DO_B) + 20).replace(/\s+/g, " ") : "";
        achados.push({ chave: x.chave, perfil: perfil.nome, alvo: alvo.modelo, tipo: "leitura", detalhe: `${v.marcador ? `marcador do B: "…${trecho}"` : ""} ${v.ids.length ? `ids do B: ${v.ids.slice(0, 5).join(", ")}` : ""}`.trim() });
      }
    } else if (texto.includes(MARCADOR_DE_OUTRO_SETOR)) {
      const i = texto.indexOf(MARCADOR_DE_OUTRO_SETOR);
      achados.push({ chave: x.chave, perfil: perfil.nome, alvo: alvo.modelo, tipo: "leitura-setor", detalhe: `"…${texto.slice(Math.max(0, i - 120), i).replace(/\s+/g, " ")}"` });
    }
  }

  async function carregar(x: EntradaDoInventario): Promise<Record<string, unknown> | null> {
    try {
      return (await import(/* @vite-ignore */ path.join(RAIZ, x.arquivo))) as Record<string, unknown>;
    } catch (erro) {
      naoCarregou.push({ chave: x.chave, erro: erro instanceof Error ? erro.message.slice(0, 300) : String(erro) });
      return null;
    }
  }

  // Controles positivos: um vazamento feito de propósito tem de aparecer. Sem eles,
  // um guarda quebrado (gatilho que não dispara, marcador que não foi gravado)
  // passaria a bateria inteira em verde.
  describe("o guarda e o oráculo pegam um vazamento de propósito", () => {
    it("escrita direta no registro do B é recusada e anotada", async () => {
      const { getPrisma } = await import("@/lib/prisma");
      await configurarGuarda(c, "escritorio");
      const desde = await ultimaViolacao(c);
      await expect(getPrisma().company.update({ where: { id: idsDoB.get("Company")! }, data: { name: "escrita de controle" } })).rejects.toThrow();
      await expect(getPrisma().helpdeskComment.create({
        data: { tenantId: tenantA, ticketId: idsDoB.get("HelpdeskTicket")!, authorId: idsDoA.get("User")!, requestId: "controle", body: "controle" },
      })).rejects.toThrow();
      expect((await violacoesDesde(c, desde)).map((v) => `${v.operacao} ${v.tabela}`)).toEqual(["UPDATE companies", "INSERT helpdesk_comments"]);
    }, PRAZO_DO_CONTROLE);

    it("leitura do registro do B sem filtro aparece pelo marcador e pelos ids", async () => {
      const { getPrisma } = await import("@/lib/prisma");
      const empresa = await getPrisma().company.findUnique({ where: { id: idsDoB.get("Company")! }, include: { tenant: { select: { id: true } } } });
      const v = procurarVazamento(await textoDaResposta(empresa), MARCADOR_DO_B, todosDoB, idsPedidos(idsDoB.get("Company")));
      expect(v.marcador).toBe(true);
      expect(v.ids.length).toBeGreaterThan(0);
    }, PRAZO_DO_CONTROLE);

    it("o perfil de um setor só não grava em linha de outro setor do próprio escritório", async () => {
      const { getPrisma } = await import("@/lib/prisma");
      await configurarGuarda(c, "setor", { tenantId: tenantA, setores: ["dp"] });
      const desde = await ultimaViolacao(c);
      const deOutroSetor = await getPrisma().pipeline.findFirst({ where: { tenantId: tenantA, NOT: { sectorCode: "dp" } }, select: { id: true } });
      expect(deOutroSetor).not.toBeNull();
      await expect(getPrisma().pipeline.update({ where: { id: deOutroSetor!.id }, data: { name: "escrita de controle" } })).rejects.toThrow();
      expect((await violacoesDesde(c, desde)).map((v) => v.motivo)).toEqual(["setor"]);
      await configurarGuarda(c, "escritorio");
    }, PRAZO_DO_CONTROLE);
  });

  describe("o escritório A pedindo o registro do B", () => {
    for (const x of inventario) {
      it(x.chave, async () => {
        const mod = await carregar(x);
        if (!mod) return;
        await configurarGuarda(c, "escritorio");
        const perfil = ehDoPortal(x) ? perfis.portal : RODADA_DO_SUPER_ADMIN.has(x.chave) ? perfis.superAdmin : perfis.admin;
        const antes = achados.length;
        const caso = CASOS_EXPLICITOS[x.chave];
        for (const alvo of alvosDaEntrada(x, modelos, idsDoB)) {
          const desde = await ultimaViolacao(c);
          await conferir(x, perfil, alvo, desde, await chamar(x, mod, alvo, idsDoB, perfil), "escritorio");
          // A rodada mista: o registro "dono" é do A, as chaves vindas do pedido são do B.
          if (x.tipo !== "pagina" && x.ids.some((n) => n !== "id")) {
            const desdeMisto = await ultimaViolacao(c);
            await conferir(x, perfil, { modelo: `${alvo.modelo} (misto)` }, desdeMisto, await chamar(x, mod, alvo, idsDoB, perfil, idsDoProprio(perfil)), "escritorio");
          }
        }
        if (caso) {
          for (const variante of caso.variantes(idsDoB, idsDoA, { tokenPessoal: credenciais.pessoal, tokenDoOps: credenciais.ops, chaveDoEscritorio: credenciais.escritorio })) {
            const desde = await ultimaViolacao(c);
            usar(perfil);
            let resposta: unknown;
            try {
              vigiar(doOutro(variante.pedido));
              resposta = await comPrazo(Promise.resolve(variante.chamar(mod)));
            } catch (erro) {
              resposta = erro;
            }
            await conferir(x, perfil, { modelo: `caso: ${variante.nome}` }, desde, { resposta, pedido: variante.pedido }, "escritorio");
          }
        }
        const meus = achados.slice(antes);
        expect(meus.map((a) => `${a.tipo} (alvo ${a.alvo}): ${a.detalhe}`), x.chave).toEqual([]);
      }, 300_000);
    }
  });

  describe("o perfil de um setor só (DP) no próprio escritório", () => {
    for (const x of inventario.filter((y) => !ehDoPortal(y) && y.tipo !== "pagina")) {
      it(x.chave, async () => {
        const mod = await carregar(x);
        if (!mod) return;
        await configurarGuarda(c, "setor", { tenantId: tenantA, setores: ["dp"] });
        const antes = achados.length;
        for (const alvo of alvosDaEntrada(x, modelos, idsDoA)) {
          const desde = await ultimaViolacao(c);
          await conferir(x, perfis.dp, alvo, desde, await chamar(x, mod, alvo, idsDoA, perfis.dp), "setor");
        }
        const meus = achados.slice(antes).filter((a) => a.tipo === "escrita");
        expect(meus.map((a) => `${a.tipo} (alvo ${a.alvo}): ${a.detalhe}`), x.chave).toEqual([]);
      }, 300_000);
    }
  });

  it("todo módulo do inventário carregou (o que não carrega no vitest vai como isento, com o motivo)", () => {
    expect(existsSync(DISCO)).toBe(true);
    expect([...new Set(naoCarregou.map((n) => `${n.chave}: ${n.erro.slice(0, 160)}`))]).toEqual([]);
  });
});
