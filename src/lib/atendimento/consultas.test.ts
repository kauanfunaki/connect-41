import { beforeEach, describe, expect, it, vi } from "vitest";

// A lista e a conversa do Atendimento com o banco simulado (18/12/2026,
// MEL-1480): as abertas vêm todas, as encerradas de 50 em 50 por cursor, a
// prévia sai do groupBy (e não do `distinct`, que lia todas as mensagens) e o
// pedido pendente, o caminho e as mensagens por consulta própria.

type Chamada = { tabela: string; args: Record<string, unknown> };
const chamadas: Chamada[] = [];
const estado = {
  abertas: [] as unknown[],
  encerradas: [] as unknown[],
  totalEncerradas: 0,
  maximos: [] as { conversaId: string; _max: { createdAt: Date | null } }[],
  ultimas: [] as { conversaId: string; body: string; direcao: string }[],
  pendentes: [] as { cicloId: string }[],
};

function registrar<T>(tabela: string, resposta: (args: Record<string, unknown>) => T) {
  return async (args: Record<string, unknown>) => {
    chamadas.push({ tabela, args });
    return resposta(args);
  };
}

vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({
    atendimentoCiclo: {
      findMany: registrar("ciclo.findMany", (args) => {
        const where = JSON.stringify(args.where);
        const linhas = where.includes('"situacao":"ENCERRADO"') ? estado.encerradas : estado.abertas;
        return linhas.slice(0, (args.take as number | undefined) ?? linhas.length);
      }),
      count: registrar("ciclo.count", () => estado.totalEncerradas),
    },
    atendimentoMensagem: {
      groupBy: registrar("mensagem.groupBy", (args) => ((args._max as object | undefined) ? estado.maximos : [])),
      findMany: registrar("mensagem.findMany", () => estado.ultimas),
    },
    atendimentoPedido: { findMany: registrar("pedido.findMany", () => estado.pendentes) },
    user: { findMany: registrar("user.findMany", () => []) },
  }),
}));
vi.mock("@/lib/sectors", () => ({
  getSectorMaps: async () => ({ options: [{ value: "fiscal" }, { value: "triagem" }], labels: {}, colors: {} }),
  sectorLabel: (_l: unknown, code: string) => code,
}));
vi.mock("./dados", () => ({
  lerConfiguracao: async () => ({ setores: ["fiscal"] }),
  setoresQueAtendem: () => ["fiscal"],
  nomesDosContatos: async () => () => ({ titulo: "Contato", subtitulo: null }),
  desfechosDoEscritorio: async () => [],
  mensagensPadraoPara: async () => [],
  telefoneLegivel: (x: string) => x,
}));
vi.mock("./transporte", () => ({ conexaoPeloId: async () => null, podeEnviarNaConversa: () => ({ ok: false, motivo: "" }) }));

const { listar, maisEncerradas, ENCERRADAS_POR_VEZ } = await import("./consultas");

const c = {
  ctx: { userId: "u1", tenantId: "t1", homeTenantId: "t1", role: "ADMIN", sectors: ["triagem"], subscriptionReadOnly: false, canSelfRegularizeSubscription: false, activeSector: null },
  cfg: { enabled: true, triagem: "triagem", veemTudo: [] },
} as unknown as Parameters<typeof listar>[0];

const em = (n: number) => new Date(Date.UTC(2026, 11, 1, 12, n));
function ciclo(id: string, situacao: string, conversaId: string, encerradoEm: Date | null = null) {
  return {
    id,
    situacao,
    sectorCode: null,
    assignedToId: null,
    transferidaParaId: null,
    encerradoEm,
    conversa: { id: conversaId, lastMessageAt: em(0), contato: { waPhone: "5500", nomeNoWhatsapp: null, nome: null, companyId: null, personId: null, tipo: "DESCONHECIDO" } },
  };
}

beforeEach(() => {
  chamadas.length = 0;
  estado.abertas = [];
  estado.encerradas = [];
  estado.totalEncerradas = 0;
  estado.maximos = [];
  estado.ultimas = [];
  estado.pendentes = [];
});

describe("listar do Atendimento (MEL-1480)", () => {
  it("traz as encerradas de 50 em 50 com o total e o cursor, a prévia pelo groupBy e o pedido por consulta própria", async () => {
    estado.abertas = [ciclo("a1", "TRIAGEM", "cv1")];
    estado.encerradas = Array.from({ length: ENCERRADAS_POR_VEZ + 1 }, (_, i) => ciclo(`e${String(100 - i)}`, "ENCERRADO", `cv-e${i}`, em(100 - i)));
    estado.totalEncerradas = 230;
    estado.maximos = [{ conversaId: "cv1", _max: { createdAt: em(5) } }];
    estado.ultimas = [{ conversaId: "cv1", body: "preciso da guia", direcao: "ENTRADA" }];
    estado.pendentes = [{ cicloId: "a1" }];

    const r = await listar(c);

    expect(r.cartoes).toHaveLength(1 + ENCERRADAS_POR_VEZ);
    expect(r.encerradas.total).toBe(230);
    const ultimaCarregada = estado.encerradas[ENCERRADAS_POR_VEZ - 1] as { id: string; encerradoEm: Date };
    expect(r.encerradas.proximo).toEqual({ em: ultimaCarregada.encerradoEm.toISOString(), id: ultimaCarregada.id });
    const a1 = r.cartoes.find((x) => x.cicloId === "a1")!;
    expect(a1.previa).toBe("preciso da guia");
    expect(a1.esperandoResposta).toBe(true);
    expect(a1.pedidoPendente).toBe(true);

    // Nenhuma leitura de mensagem com `distinct`; nenhum ciclo com `pedidos` aninhado.
    for (const ch of chamadas.filter((x) => x.tabela === "mensagem.findMany")) expect(ch.args.distinct).toBeUndefined();
    for (const ch of chamadas.filter((x) => x.tabela === "ciclo.findMany")) expect(JSON.stringify(ch.args.select)).not.toContain("pedidos");
    // As encerradas pedem uma a mais (para saber se há próxima) e vêm por data de encerramento.
    const encerradas = chamadas.find((x) => x.tabela === "ciclo.findMany" && JSON.stringify(x.args.where).includes('"situacao":"ENCERRADO"'))!;
    expect(encerradas.args.take).toBe(ENCERRADAS_POR_VEZ + 1);
    expect(encerradas.args.orderBy).toEqual([{ encerradoEm: "desc" }, { id: "desc" }]);
  });

  it("sem sobra, as encerradas não têm próxima; o carregar mais filtra depois do cursor", async () => {
    estado.encerradas = [ciclo("e1", "ENCERRADO", "cv1", em(1))];
    estado.totalEncerradas = 1;
    expect((await listar(c)).encerradas.proximo).toBeNull();

    chamadas.length = 0;
    const cursor = { em: em(50), id: "e50" };
    const r = await maisEncerradas(c, cursor);
    expect(r.cartoes.map((x) => x.cicloId)).toEqual(["e1"]);
    expect(r.proximo).toBeNull();
    const where = JSON.stringify(chamadas.find((x) => x.tabela === "ciclo.findMany")!.args.where);
    expect(where).toContain(`"encerradoEm":{"lt":"${em(50).toISOString()}"}`);
    expect(where).toContain('"id":{"lt":"e50"}');
  });
});
