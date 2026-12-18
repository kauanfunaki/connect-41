import { beforeEach, describe, expect, it, vi } from "vitest";

// O banco simulado em memória, com o que a lista da conversa pede a ele: o
// groupBy por empresa, as últimas mensagens pelos pares (empresa, instante), as
// linhas por id e as empresas pelo id. Ele respeita `take` e `orderBy`, como o
// banco — é o que o BUG-1481 precisava: a leitura antiga (5 mil em ordem
// crescente) perdia as conversas mais recentes.

type Msg = { id: string; tenantId: string; companyId: string; createdAt: Date; authorPortalUserId: string | null; body: string; anexos: number };
const estado = { mensagens: [] as Msg[], empresas: [] as { id: string; tenantId: string; name: string; displayName: string | null }[] };
const leituras: { tabela: string; linhas: number; take?: number }[] = [];

type Where = Record<string, unknown>;
function casa(m: Msg, w: Where | undefined): boolean {
  if (!w) return true;
  for (const [k, v] of Object.entries(w)) {
    if (k === "AND") {
      if (!(v as Where[]).every((x) => casa(m, x))) return false;
    } else if (k === "OR") {
      if (!(v as Where[]).some((x) => casa(m, x))) return false;
    } else if (k === "attachments") {
      if (m.anexos === 0) return false;
    } else if (k === "createdAt") {
      if (v instanceof Date) {
        if (m.createdAt.getTime() !== v.getTime()) return false;
      } else if ((v as { lt: Date }).lt && !(m.createdAt < (v as { lt: Date }).lt)) return false;
    } else if (v && typeof v === "object" && "in" in (v as object)) {
      if (!((v as { in: unknown[] }).in.includes((m as unknown as Record<string, unknown>)[k]))) return false;
    } else if (v && typeof v === "object" && "lt" in (v as object)) {
      if (!(String((m as unknown as Record<string, unknown>)[k]) < String((v as { lt: string }).lt))) return false;
    } else if ((m as unknown as Record<string, unknown>)[k] !== v) return false;
  }
  return true;
}

function ordenar(linhas: Msg[], orderBy: unknown): Msg[] {
  const regras = (Array.isArray(orderBy) ? orderBy : orderBy ? [orderBy] : []) as Record<string, "asc" | "desc">[];
  return [...linhas].sort((a, b) => {
    for (const r of regras) {
      const [campo, dir] = Object.entries(r)[0]!;
      const va = campo === "createdAt" ? a.createdAt.getTime() : (a as unknown as Record<string, string>)[campo]!;
      const vb = campo === "createdAt" ? b.createdAt.getTime() : (b as unknown as Record<string, string>)[campo]!;
      if (va !== vb) return (va < vb ? -1 : 1) * (dir === "desc" ? -1 : 1);
    }
    return 0;
  });
}

function comoLinha(m: Msg) {
  return {
    id: m.id,
    companyId: m.companyId,
    createdAt: m.createdAt,
    authorPortalUserId: m.authorPortalUserId,
    body: m.body,
    authorUser: m.authorPortalUserId ? null : { name: "Pessoa da equipe" },
    authorPortal: m.authorPortalUserId ? { name: "Pessoa do cliente" } : null,
    attachments: Array.from({ length: m.anexos }, (_, i) => ({ id: `${m.id}-a${i}`, fileName: "extrato.pdf", sizeBytes: 10 })),
    _count: { attachments: m.anexos },
    company: estado.empresas.find((e) => e.id === m.companyId),
  };
}

vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({
    companyMessage: {
      findMany: async (args: { where?: Where; orderBy?: unknown; take?: number }) => {
        const todas = ordenar(estado.mensagens.filter((m) => casa(m, args.where)), args.orderBy);
        const linhas = args.take === undefined ? todas : todas.slice(0, args.take);
        leituras.push({ tabela: "companyMessage.findMany", linhas: linhas.length, take: args.take });
        return linhas.map(comoLinha);
      },
      groupBy: async (args: { where?: Where }) => {
        const porEmpresa = new Map<string, { max: Date; n: number }>();
        for (const m of estado.mensagens.filter((x) => casa(x, args.where))) {
          const g = porEmpresa.get(m.companyId);
          if (!g) porEmpresa.set(m.companyId, { max: m.createdAt, n: 1 });
          else porEmpresa.set(m.companyId, { max: m.createdAt > g.max ? m.createdAt : g.max, n: g.n + 1 });
        }
        leituras.push({ tabela: "companyMessage.groupBy", linhas: porEmpresa.size });
        return [...porEmpresa.entries()].map(([companyId, g]) => ({ companyId, _max: { createdAt: g.max }, _count: { _all: g.n } }));
      },
      count: async (args: { where?: Where }) => estado.mensagens.filter((m) => casa(m, args.where)).length,
      findFirst: async (args: { where?: Where }) => estado.mensagens.find((m) => casa(m, args.where)) ?? null,
    },
    company: {
      findMany: async (args: { where: { id: { in: string[] }; tenantId: string } }) =>
        estado.empresas.filter((e) => args.where.id.in.includes(e.id) && e.tenantId === args.where.tenantId),
    },
  }),
}));

const { empresasComConversa, conversasEsperandoEscritorio, conversaDaEmpresa, mensagensAnterioresDaEmpresa, cursorDoNavegador, MENSAGENS_DA_CONVERSA_POR_VEZ } = await import("./consultas");

const T = "t1";
const INICIO = new Date("2026-01-01T12:00:00Z").getTime();
const minuto = (n: number) => new Date(INICIO + n * 60_000);

function empresa(id: string, name = `Empresa ${id}`) {
  estado.empresas.push({ id, tenantId: T, name, displayName: null });
}
function mensagem(companyId: string, em: Date, doCliente = false, anexos = 0, body = "texto") {
  const id = `m${String(estado.mensagens.length).padStart(6, "0")}`;
  estado.mensagens.push({ id, tenantId: T, companyId, createdAt: em, authorPortalUserId: doCliente ? "p1" : null, body, anexos });
}

beforeEach(() => {
  estado.mensagens = [];
  estado.empresas = [];
  leituras.length = 0;
});

describe("empresasComConversa (BUG-1481)", () => {
  it("com mais mensagens que o teto antigo de 5 mil, a conversa mais recente aparece e vem primeiro", async () => {
    empresa("antiga");
    empresa("recente");
    // 6 mil mensagens antigas da equipe numa empresa; a leitura antiga (5 mil
    // em ordem crescente) parava nelas e nunca chegava à recente.
    for (let i = 0; i < 6_000; i++) mensagem("antiga", minuto(i));
    mensagem("recente", minuto(10_000), true, 1, "bom dia\nsegue o extrato");

    const r = await empresasComConversa({ tenantId: T, companyIds: null });

    expect(r.total).toBe(2);
    expect(r.itens.map((i) => i.empresaId)).toEqual(["recente", "antiga"]);
    const recente = r.itens[0]!;
    expect(recente.resumo.esperandoEscritorio).toBe(true);
    expect(recente.resumo.ultima?.corpo).toBe("bom dia\nsegue o extrato");
    expect(recente.resumo.ultima?.autorNome).toBe("Pessoa do cliente");
    expect(recente.resumo.anexos).toBe(1);
    expect(r.itens[1]!.resumo.mensagens).toBe(6_000);
    // Nenhuma leitura de mensagem traz mais que uma linha por empresa.
    for (const l of leituras.filter((x) => x.tabela === "companyMessage.findMany")) expect(l.linhas).toBeLessThanOrEqual(2);
  });

  it("pagina a lista em 50, com o total e a página da conversa aberta", async () => {
    for (let i = 0; i < 120; i++) {
      const id = `e${String(i).padStart(3, "0")}`;
      empresa(id);
      // A mais recente primeiro: e119 no topo, e000 no fim.
      mensagem(id, minuto(i));
    }
    const escopo = { tenantId: T, companyIds: null };

    const primeira = await empresasComConversa(escopo);
    expect(primeira).toMatchObject({ total: 120, pagina: 1, totalPaginas: 3 });
    expect(primeira.itens).toHaveLength(50);
    expect(primeira.itens[0]!.empresaId).toBe("e119");
    expect(primeira.ordem).toHaveLength(120);

    const terceira = await empresasComConversa(escopo, { pagina: 3 });
    expect(terceira.itens).toHaveLength(20);
    expect(terceira.itens.at(-1)!.empresaId).toBe("e000");

    // Sem página pedida, abre onde está a conversa aberta; com página, fica nela
    // e o resumo da aberta vem mesmo assim.
    const naDaAberta = await empresasComConversa(escopo, { aberta: "e000" });
    expect(naDaAberta.pagina).toBe(3);
    const fora = await empresasComConversa(escopo, { pagina: 1, aberta: "e000" });
    expect(fora.pagina).toBe(1);
    expect(fora.resumoDaAberta?.mensagens).toBe(1);

    // Página além da última cai na última.
    expect((await empresasComConversa(escopo, { pagina: 99 })).pagina).toBe(3);
  });

  it("respeita o escopo do grupo e o empate no mesmo instante fica com o maior id", async () => {
    empresa("a");
    empresa("b");
    mensagem("a", minuto(5), false);
    mensagem("a", minuto(5), true); // mesmo instante, id maior: é a última
    mensagem("b", minuto(9), true);

    const r = await empresasComConversa({ tenantId: T, companyIds: ["a"] });
    expect(r.itens.map((i) => i.empresaId)).toEqual(["a"]);
    expect(r.itens[0]!.resumo.esperandoEscritorio).toBe(true);
    expect(await conversasEsperandoEscritorio({ tenantId: T, companyIds: null })).toBe(2);
    expect((await empresasComConversa({ tenantId: T, companyIds: [] })).total).toBe(0);
  });
});

describe("conversaDaEmpresa com cursor (MEL-1480)", () => {
  it("abre nas mais novas e o carregar anteriores chega à primeira sem repetir nem pular, com empate de instante", async () => {
    empresa("a");
    // 250 mensagens, de duas em duas no mesmo instante.
    for (let i = 0; i < 250; i++) mensagem("a", minuto(Math.floor(i / 2)));
    const escopo = { tenantId: T, companyIds: null };

    const aberta = await conversaDaEmpresa(escopo, "a");
    expect(aberta.total).toBe(250);
    expect(aberta.mensagens).toHaveLength(MENSAGENS_DA_CONVERSA_POR_VEZ);
    expect(aberta.temAnteriores).toBe(true);
    expect(aberta.mensagens.at(-1)!.id).toBe("m000249");

    const vistas = [...aberta.mensagens];
    let temAnteriores = aberta.temAnteriores;
    while (temAnteriores) {
      const primeira = vistas[0]!;
      const r = await mensagensAnterioresDaEmpresa(escopo, "a", { em: primeira.criadaEm, id: primeira.id });
      vistas.unshift(...r.mensagens);
      temAnteriores = r.temAnteriores;
    }
    expect(vistas.map((m) => m.id)).toEqual(estado.mensagens.map((m) => m.id));
    // Fora do alcance, a página vem vazia.
    expect((await mensagensAnterioresDaEmpresa({ tenantId: T, companyIds: ["b"] }, "a", { em: minuto(999), id: "z" })).mensagens).toEqual([]);
  });

  it("recusa cursor sem data válida ou sem id", () => {
    expect(cursorDoNavegador({ em: "não é data", id: "x" })).toBeNull();
    expect(cursorDoNavegador({ em: new Date(), id: "" })).toBeNull();
    expect(cursorDoNavegador(null)).toBeNull();
    expect(cursorDoNavegador({ em: "2026-01-01T00:00:00Z", id: "x" })?.id).toBe("x");
  });
});
