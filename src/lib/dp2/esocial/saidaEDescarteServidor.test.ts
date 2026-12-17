import { beforeEach, describe, expect, it, vi } from "vitest";

// O recibo do S-2399 e do S-3000 mexendo na ficha (BUG-1364) e o descarte do
// que não foi enviado (BUG-1365), sobre um banco de memória com só o que as
// consultas daqui usam. Nada sai para o eSocial.

type Linha = Record<string, unknown>;
const banco = vi.hoisted(() => ({ tabelas: {} as Record<string, Record<string, unknown>[]>, travar: null as null | (() => void) }));

function casa(l: Linha, where: Linha = {}): boolean {
  return Object.entries(where).every(([k, v]) => {
    if (k === "OR") return (v as Linha[]).some((w) => casa(l, w));
    const atual = l[k] instanceof Date ? (l[k] as Date).getTime() : (l[k] ?? null);
    if (v instanceof Date) return atual === v.getTime();
    if (v && typeof v === "object") {
      const c = v as { in?: unknown[]; not?: unknown; gt?: number; gte?: number; lte?: number | Date };
      if (c.in) return c.in.includes(atual);
      if ("not" in c) return atual !== c.not;
      if (atual === null) return false;
      if (c.gt !== undefined) return (atual as number) > c.gt;
      if (c.gte !== undefined) return (atual as number) >= c.gte;
      if (c.lte !== undefined) return (atual as number) <= Number(c.lte);
    }
    return atual === (v ?? null);
  });
}

const modelo = (nome: string) => {
  const linhas = () => (banco.tabelas[nome] ??= []);
  const achar = (where: Linha) => linhas().filter((l) => casa(l, where));
  return {
    findFirst: async ({ where }: { where: Linha }) => {
      const l = achar(where)[0];
      return l ? { ...l } : null;
    },
    findMany: async ({ where }: { where: Linha }) => achar(where).map((l) => ({ ...l })),
    update: async ({ where, data }: { where: Linha; data: Linha }) => void achar(where).forEach((l) => Object.assign(l, data)),
    updateMany: async ({ where, data }: { where: Linha; data: Linha }) => {
      const a = achar(where);
      a.forEach((l) => Object.assign(l, data));
      return { count: a.length };
    },
    deleteMany: async ({ where }: { where: Linha }) => {
      const a = achar(where);
      banco.tabelas[nome] = linhas().filter((l) => !a.includes(l));
      return { count: a.length };
    },
  };
};
const prisma: Record<string, unknown> = Object.fromEntries(["dp2EventoEsocial", "person", "dp2Vinculo", "dp2Competencia", "dp2Rescisao"].map((m) => [m, modelo(m)]));
prisma.$transaction = async (f: (tx: unknown) => Promise<unknown>) => {
  banco.travar?.();
  return f(prisma);
};
vi.mock("@/lib/prisma", () => ({ getPrisma: () => prisma }));
vi.mock("@/lib/audit", () => ({ logAudit: vi.fn() }));

const { descartarEvento, registrarRecibo } = await import("./servidor");
const { aplicarRetorno, registrarRecusaDoEnvio } = await import("./envio");

const RECIBO = "1.1.0000000000000000001";
const OUTRO_RECIBO = "1.1.0000000000000000002";
const xml = (data: string, ambiente = "1") => `<ideEvento><tpAmb>${ambiente}</tpAmb></ideEvento><infoTSVTermino><dtTerm>${data}</dtTerm></infoTSVTermino>`;
const evento = (troca: Linha = {}): Linha => ({
  id: "e1", tenantId: "t1", companyId: "c1", personId: "p1", tipo: "S-2399", referencia: "52998224725 · 2026-11-20", idEvento: "ID1",
  situacao: "ENVIADO", xml: xml("2026-11-20"), alvoId: null, recibo: null, protocolo: "PROT", enviadoEm: null, createdAt: new Date("2026-11-21"), ...troca,
});
const um = (tabela: string, id: string) => banco.tabelas[tabela].find((l) => l.id === id)!;
const saiu = () => (um("person", "p1").dismissalDate as Date | null)?.toISOString().slice(0, 10) ?? null;

beforeEach(() => {
  banco.travar = null;
  banco.tabelas = {
    dp2EventoEsocial: [evento()],
    person: [{ id: "p1", tenantId: "t1", name: "Ana", currentCompanyId: "c1", admissionDate: new Date("2026-01-10"), dismissalDate: null, employmentStatus: "ATIVO", dp2Vinculo: { categoria: "901" } }],
    dp2Vinculo: [{ id: "v1", personId: "p1", tenantId: "t1" }],
    dp2Competencia: [
      { id: "out", tenantId: "t1", companyId: "c1", tipo: "MENSAL", ano: 2026, mes: 10, situacao: "CALCULADA" },
      { id: "nov", tenantId: "t1", companyId: "c1", tipo: "MENSAL", ano: 2026, mes: 11, situacao: "FECHADA" },
      { id: "dez", tenantId: "t1", companyId: "c1", tipo: "MENSAL", ano: 2026, mes: 12, situacao: "CALCULADA" },
    ],
    dp2Rescisao: [],
  };
});

describe("o S-2399 aceito grava a saída (BUG-1364)", () => {
  it("grava a data do evento e a situação, e a folha calculada dali em diante volta a aberta", async () => {
    const r = await registrarRecibo("t1", "e1", RECIBO);
    expect(r).toMatchObject({ ok: true, saida: { efeito: "GRAVADA", data: "2026-11-20", fechadas: ["11/2026"] } });
    expect(saiu()).toBe("2026-11-20");
    expect(um("person", "p1").employmentStatus).toBe("DESLIGADO");
    expect(["out", "nov", "dez"].map((id) => um("dp2Competencia", id).situacao)).toEqual(["CALCULADA", "FECHADA", "ABERTA"]);
  });

  it("aceito duas vezes: o segundo recibo é recusado, em sequência e ao mesmo tempo", async () => {
    await registrarRecibo("t1", "e1", RECIBO);
    expect((await registrarRecibo("t1", "e1", OUTRO_RECIBO)).ok).toBe(false);
    expect(um("dp2EventoEsocial", "e1").recibo).toBe(RECIBO);

    um("dp2EventoEsocial", "e1").situacao = "ENVIADO";
    um("person", "p1").dismissalDate = null;
    // Outro recibo entra entre a leitura e a gravação.
    banco.travar = () => void (um("dp2EventoEsocial", "e1").situacao = "ACEITO");
    expect((await registrarRecibo("t1", "e1", OUTRO_RECIBO)).ok).toBe(false);
    expect(saiu()).toBeNull();
  });

  it("rejeitado pelo eSocial, a ficha não muda; aceito no retorno do lote, muda", async () => {
    const lote = (cdResposta: number, nrRecibo: string | null) => ({ cdResposta: 201, descResposta: "", ocorrencias: [], eventos: [{ id: "ID1", cdResposta, descResposta: "", nrRecibo, ocorrencias: [] }] });
    expect(await aplicarRetorno("t1", "c1", "PROT", lote(401, null))).toMatchObject({ rejeitados: 1, saidas: [] });
    expect(um("dp2EventoEsocial", "e1").situacao).toBe("REJEITADO");
    expect(saiu()).toBeNull();

    um("dp2EventoEsocial", "e1").situacao = "ENVIADO";
    expect(await aplicarRetorno("t1", "c1", "PROT", lote(201, RECIBO))).toMatchObject({ aceitos: 1, saidas: [{ efeito: "GRAVADA" }] });
    expect(saiu()).toBe("2026-11-20");
  });

  it("outro evento aceito não mexe na ficha, e a produção restrita também não", async () => {
    um("dp2EventoEsocial", "e1").tipo = "S-2306";
    expect(await registrarRecibo("t1", "e1", RECIBO)).toMatchObject({ ok: true, saida: null });
    banco.tabelas.dp2EventoEsocial = [evento({ xml: xml("2026-11-20", "2") })];
    expect(await registrarRecibo("t1", "e1", RECIBO)).toMatchObject({ ok: true, saida: { efeito: "NAO_GRAVADA" } });
    expect(saiu()).toBeNull();
  });
});

describe("o S-3000 aceito desfaz a saída do S-2399 (BUG-1364)", () => {
  beforeEach(async () => {
    await registrarRecibo("t1", "e1", RECIBO);
    banco.tabelas.dp2EventoEsocial.push(evento({ id: "x1", tipo: "S-3000", xml: "<eSocial/>", alvoId: "e1", idEvento: "ID2" }));
  });

  it("a pessoa volta à folha, e o S-2399 fica excluído", async () => {
    expect(await registrarRecibo("t1", "x1", OUTRO_RECIBO)).toMatchObject({ ok: true, alvo: "EXCLUIDO", saida: { efeito: "DESFEITA" } });
    expect(um("dp2EventoEsocial", "e1").situacao).toBe("EXCLUIDO");
    expect(saiu()).toBeNull();
    expect(um("person", "p1").employmentStatus).toBe("ATIVO");
  });

  it("a data que não é a do evento, e a de quem tem rescisão, ficam", async () => {
    um("person", "p1").dismissalDate = new Date("2026-12-05");
    expect(await registrarRecibo("t1", "x1", OUTRO_RECIBO)).toMatchObject({ ok: true, saida: null });
    expect(saiu()).toBe("2026-12-05");

    um("dp2EventoEsocial", "x1").situacao = "PRONTO";
    um("person", "p1").dismissalDate = new Date("2026-11-20");
    banco.tabelas.dp2Rescisao = [{ id: "r1", tenantId: "t1", personId: "p1" }];
    expect(await registrarRecibo("t1", "x1", "1.1.0000000000000000003")).toMatchObject({ ok: true, saida: null });
    expect(saiu()).toBe("2026-11-20");
  });

  it("com outro S-2399 aceito, a saída passa a ser a dele", async () => {
    banco.tabelas.dp2EventoEsocial.push(evento({ id: "e2", idEvento: "ID3", situacao: "ACEITO", recibo: "1.1.0000000000000000009", xml: xml("2026-11-30") }));
    expect(await registrarRecibo("t1", "x1", OUTRO_RECIBO)).toMatchObject({ ok: true, saida: { efeito: "GRAVADA", data: "2026-11-30" } });
    expect(saiu()).toBe("2026-11-30");
  });
});

describe("descartarEvento (BUG-1365)", () => {
  it("tira da fila o pronto, e a rescisão ligada volta a não ter evento", async () => {
    Object.assign(um("dp2EventoEsocial", "e1"), { situacao: "PRONTO", tipo: "S-2299" });
    banco.tabelas.dp2Rescisao = [{ id: "r1", tenantId: "t1", personId: "p1", eventoEsocialId: "e1" }];
    expect(await descartarEvento("t1", "e1")).toMatchObject({ ok: true, tipo: "S-2299" });
    expect(banco.tabelas.dp2EventoEsocial).toHaveLength(0);
    expect(banco.tabelas.dp2Rescisao[0].eventoEsocialId).toBeNull();
  });

  it("não apaga o enviado, o aceito nem o de outro escritório", async () => {
    for (const situacao of ["ENVIADO", "ACEITO", "REJEITADO"]) {
      um("dp2EventoEsocial", "e1").situacao = situacao;
      expect((await descartarEvento("t1", "e1")).ok, situacao).toBe(false);
    }
    um("dp2EventoEsocial", "e1").situacao = "PRONTO";
    expect((await descartarEvento("t2", "e1")).ok).toBe(false);
    expect(banco.tabelas.dp2EventoEsocial).toHaveLength(1);
  });

  it("o que saiu para o Assinador espera; recusado na recepção, volta a poder", async () => {
    Object.assign(um("dp2EventoEsocial", "e1"), { situacao: "PRONTO", enviadoEm: new Date() });
    expect((await descartarEvento("t1", "e1")).ok).toBe(false);
    await registrarRecusaDoEnvio("t1", "c1", ["ID1"], 401, "Lote inválido", []);
    expect((await descartarEvento("t1", "e1")).ok).toBe(true);
  });

  it("se o envio começa entre a leitura e o descarte, nada é apagado", async () => {
    um("dp2EventoEsocial", "e1").situacao = "PRONTO";
    banco.travar = () => void (um("dp2EventoEsocial", "e1").enviadoEm = new Date());
    expect((await descartarEvento("t1", "e1")).ok).toBe(false);
    expect(banco.tabelas.dp2EventoEsocial).toHaveLength(1);
  });
});

describe("o S-2298 aceito devolve o reintegrado à folha (BUG-1402)", () => {
  const volta = (ambiente = "1") => `<ideEvento><tpAmb>${ambiente}</tpAmb></ideEvento><infoReintegr><dtEfetRetorno>2026-12-10</dtEfetRetorno><dtEfeito>2026-12-01</dtEfeito></infoReintegr>`;
  const dia = (v: unknown) => (v as Date | null)?.toISOString().slice(0, 10) ?? null;
  beforeEach(() => {
    Object.assign(um("person", "p1"), { dismissalDate: new Date("2026-11-20"), employmentStatus: "DESLIGADO", dp2Vinculo: { categoria: "101" } });
    banco.tabelas.dp2Rescisao = [{ id: "r1", tenantId: "t1", personId: "p1", desligamento: new Date("2026-11-20"), reintegradoEm: null, reintegradoDesde: null }];
    banco.tabelas.dp2EventoEsocial = [evento({ tipo: "S-2298", xml: volta() })];
  });

  it("tira o desligamento da ficha, marca a rescisão e reabre a folha dos efeitos em diante", async () => {
    expect(await registrarRecibo("t1", "e1", RECIBO)).toMatchObject({ ok: true, saida: { efeito: "REINTEGRADA", data: "2026-12-01" } });
    expect(saiu()).toBeNull();
    expect(um("person", "p1").employmentStatus).toBe("ATIVO");
    expect(dia(um("dp2Rescisao", "r1").reintegradoEm)).toBe("2026-12-10");
    expect(dia(um("dp2Rescisao", "r1").reintegradoDesde)).toBe("2026-12-01");
    expect(um("dp2Competencia", "dez").situacao).toBe("ABERTA");
  });

  it("na produção restrita a ficha não muda", async () => {
    um("dp2EventoEsocial", "e1").xml = volta("2");
    expect(await registrarRecibo("t1", "e1", RECIBO)).toMatchObject({ ok: true, saida: { efeito: "REINTEGRACAO_NAO_GRAVADA" } });
    expect(saiu()).toBe("2026-11-20");
  });

  it("o S-3000 dele devolve o desligamento da rescisão", async () => {
    await registrarRecibo("t1", "e1", RECIBO);
    banco.tabelas.dp2EventoEsocial.push(evento({ id: "x1", tipo: "S-3000", xml: "<eSocial/>", alvoId: "e1", idEvento: "ID2" }));
    expect(await registrarRecibo("t1", "x1", OUTRO_RECIBO)).toMatchObject({ ok: true, saida: { efeito: "REINTEGRACAO_DESFEITA", data: "2026-11-20" } });
    expect(saiu()).toBe("2026-11-20");
    expect(um("dp2Rescisao", "r1").reintegradoEm).toBeNull();
  });

  it("sem rescisão no DP, o desfazer usa a data do S-2299 aceito", async () => {
    banco.tabelas.dp2Rescisao = [];
    banco.tabelas.dp2EventoEsocial.push(evento({ id: "s", tipo: "S-2299", situacao: "ACEITO", idEvento: "ID3", xml: "<dtDeslig>2026-11-20</dtDeslig>" }), evento({ id: "x1", tipo: "S-3000", xml: "<eSocial/>", alvoId: "e1", idEvento: "ID2" }));
    await registrarRecibo("t1", "e1", RECIBO);
    expect(await registrarRecibo("t1", "x1", OUTRO_RECIBO)).toMatchObject({ ok: true, saida: { efeito: "REINTEGRACAO_DESFEITA" } });
    expect(saiu()).toBe("2026-11-20");
  });
});
