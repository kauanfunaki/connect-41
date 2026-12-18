import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PastaDoDrive } from "@/lib/drive/regras";

// As ações em lote (16/12/2026, FUN-1400) sobre uma tabela de arquivos em
// memória: quem pode, o que fica de fora, o que é gravado e o que o "Desfazer"
// traz de volta.

type Arquivo = { id: string; tenantId: string; folderId: string; name: string; mimeType: string; storageKey: string; createdAt: Date; deletedAt: Date | null; deletedById: string | null };

const m = vi.hoisted(() => ({
  ctx: { tenantId: "t", userId: "u", role: "SECTOR_USER", sectors: ["fiscal"] as string[], subscriptionReadOnly: false },
  arquivos: [] as unknown[],
  pastas: [] as unknown[],
  logAudit: vi.fn(),
  analisar: vi.fn(),
}));

/** O pedaço do filtro do Prisma que as ações usam. */
function casa(a: Record<string, unknown>, where: Record<string, unknown>): boolean {
  return Object.entries(where).every(([campo, v]) => {
    if (v instanceof Date) return (a[campo] as Date | null)?.getTime() === v.getTime();
    if (v && typeof v === "object") {
      const f = v as { in?: unknown[]; notIn?: unknown[] };
      return (!f.in || f.in.includes(a[campo])) && (!f.notIn || !f.notIn.includes(a[campo]));
    }
    return a[campo] === v;
  });
}

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/prisma", () => ({
  getPrisma: () => ({
    driveFile: {
      findMany: async ({ where }: { where: Record<string, unknown> }) => (m.arquivos as Record<string, unknown>[]).filter((a) => casa(a, where)).map((a) => ({ ...a })),
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: object }) => {
        const alvo = (m.arquivos as Record<string, unknown>[]).filter((a) => casa(a, where));
        for (const a of alvo) Object.assign(a, data);
        return { count: alvo.length };
      },
    },
    driveFolder: {
      updateMany: async ({ where, data }: { where: Record<string, unknown>; data: object }) => {
        const alvo = (m.pastas as Record<string, unknown>[]).filter((p) => casa({ tenantId: "t", ...p }, where));
        for (const p of alvo) Object.assign(p, data);
        return { count: alvo.length };
      },
    },
  }),
}));
vi.mock("@/lib/auth/context", async () => ({ ...(await import("@/lib/auth/papeis")), getAuthContext: async () => m.ctx }));
vi.mock("@/lib/modules", () => ({ isModuleEnabled: async () => true }));
vi.mock("@/lib/audit", () => ({ logAudit: m.logAudit }));
vi.mock("@/lib/drive/regrasDaPasta/leitura", () => ({ analisarArquivo: m.analisar }));
vi.mock("@/lib/drive/servidor", async () => {
  const { caminhoDaPasta, equipeAlcancaCaminho, mapaDePastas } = await import("@/lib/drive/regras");
  return {
    armazenamentoDoDrive: { lerAnexo: async () => Buffer.from("x") },
    pastaParaAEquipe: async (ctx: never, id: string) => {
      const mapa = mapaDePastas(m.pastas as PastaDoDrive[]);
      const caminho = mapa.has(id) ? caminhoDaPasta(id, mapa) : null;
      return caminho && equipeAlcancaCaminho(ctx, caminho) ? { pasta: caminho.at(-1)!, caminho, pastas: m.pastas, mapa } : null;
    },
  };
});

const { desfazerLote, excluirEmLote, moverEmLote, renomearEmLote, verPreviaDoLote } = await import("./loteActions");

const pasta = (id: string, extra: Partial<PastaDoDrive> = {}) =>
  ({ id, name: id, parentId: null, companyId: "emp", setores: [], systemKey: null, sharedWithPortal: false, deletedAt: null, ...extra }) as PastaDoDrive;
const arquivo = (id: string, name: string, extra: Partial<Arquivo> = {}): Arquivo => ({
  id, tenantId: "t", folderId: "origem", name, mimeType: "application/pdf", storageKey: id, createdAt: new Date(0), deletedAt: null, deletedById: null, ...extra,
});
const de = (id: string) => (m.arquivos as Arquivo[]).find((a) => a.id === id)!;

beforeEach(() => {
  vi.clearAllMocks();
  m.ctx = { tenantId: "t", userId: "u", role: "SECTOR_USER", sectors: ["fiscal"], subscriptionReadOnly: false };
  m.pastas = [pasta("origem"), pasta("destino", { setores: ["fiscal"] }), pasta("doDp", { setores: ["dp"] }), pasta("portal", { sharedWithPortal: true }), pasta("lixo", { deletedAt: new Date() })];
  m.arquivos = [
    arquivo("1", "a.pdf"),
    arquivo("2", "b.pdf"),
    arquivo("3", "c.pdf"),
    arquivo("9", "b.pdf", { folderId: "destino" }),
    arquivo("outra", "z.pdf", { folderId: "doDp" }),
    arquivo("alheio", "a.pdf", { tenantId: "t2" }),
  ];
});

describe("mover em lote", () => {
  it("a prévia não muda nada e mostra o que fica, e por quê", async () => {
    const r = await verPreviaDoLote("origem", ["1", "2", "outra", "alheio"], { tipo: "mover", destinoId: "destino" });
    expect(r).toMatchObject({ ok: true, avisos: ["2 arquivos escolhidos não estão mais nesta pasta."] });
    if ("error" in r) throw new Error();
    expect(r.linhas.map((l) => [l.arquivoId, l.motivo])).toEqual([["1", null], ["2", "Já existe “b.pdf” na pasta de destino."]]);
    expect(de("1").folderId).toBe("origem");
    expect(m.logAudit).not.toHaveBeenCalled();
  });

  it("avisa quando o cliente passa a ver", async () => {
    expect(await verPreviaDoLote("origem", ["1"], { tipo: "mover", destinoId: "portal" })).toMatchObject({ avisos: [expect.stringContaining("passam a aparecer no portal")] });
  });

  it("move só os da pasta, registra o lote e desfaz", async () => {
    const r = await moverEmLote("origem", ["1", "2", "3", "outra", "alheio"], "destino");
    expect(r).toEqual({ ok: true, feito: { tipo: "mover", pastaId: "origem", destinoId: "destino", ids: ["1", "3"] } });
    expect([de("1").folderId, de("2").folderId, de("outra").folderId, de("alheio").folderId]).toEqual(["destino", "origem", "doDp", "origem"]);
    expect(m.logAudit.mock.calls[0][0]).toMatchObject({ action: "drive.batch_move", entityId: "origem", metadata: { total: 2, de: "origem", para: "destino" } });

    // Alguém levou o 3 para outro lugar: ele não volta.
    de("3").folderId = "portal";
    if ("error" in r) throw new Error();
    expect(await desfazerLote(r.feito)).toEqual({ ok: true, aviso: "1 arquivo mudou depois do lote e ficou como está." });
    expect([de("1").folderId, de("3").folderId]).toEqual(["origem", "portal"]);
    expect(m.logAudit.mock.calls[1][0]).toMatchObject({ action: "drive.batch_undo", metadata: { total: 1, desfez: "mover" } });
  });

  it("recusa o destino de outro setor, na lixeira, inexistente ou a própria pasta", async () => {
    for (const d of ["doDp", "lixo", "nada", "origem"]) {
      expect(await moverEmLote("origem", ["1"], d)).toHaveProperty("error");
      expect(await verPreviaDoLote("origem", ["1"], { tipo: "mover", destinoId: d })).toHaveProperty("error");
    }
    expect(de("1").folderId).toBe("origem");
  });

  it("quem não mexe na pasta não move, não exclui e não desfaz", async () => {
    expect(await excluirEmLote("doDp", ["outra"])).toEqual({ error: "Pasta não encontrada." });
    expect(await desfazerLote({ tipo: "mover", pastaId: "origem", destinoId: "doDp", ids: ["outra"] })).toHaveProperty("error");
    m.ctx = { ...m.ctx, subscriptionReadOnly: true };
    expect(await moverEmLote("origem", ["1"], "destino")).toEqual({ error: "Você não pode mexer nesta pasta." });
    expect(await excluirEmLote("origem", ["1"])).toEqual({ error: "Você não pode mexer nesta pasta." });
    expect(de("1")).toMatchObject({ folderId: "origem", deletedAt: null });
    expect(de("outra").folderId).toBe("doDp");
  });
});

// As pastas no lote (18/12/2026, MEL-1476, F1).
describe("mover pastas em lote", () => {
  beforeEach(() => {
    (m.pastas as PastaDoDrive[]).push(
      pasta("sub", { parentId: "origem" }),
      pasta("Fiscal", { parentId: "origem", systemKey: "modelo:x" }),
      pasta("repetida", { parentId: "origem" }),
      pasta("REPETIDA", { parentId: "destino", setores: ["fiscal"] }),
      pasta("alheia", { parentId: "doDp" })
    );
  });

  it("a prévia diz o que fica: pasta do modelo, nome repetido no destino; a de fora some", async () => {
    const r = await verPreviaDoLote("origem", ["1"], { tipo: "mover", destinoId: "destino" }, ["sub", "Fiscal", "repetida", "alheia"]);
    if ("error" in r) throw new Error(r.error);
    expect(r.linhas.map((l) => [l.arquivoId, !!l.pasta, l.motivo])).toEqual([
      ["sub", true, null],
      ["Fiscal", true, "As pastas do modelo e “Enviados pelo cliente” não mudam de lugar."],
      ["repetida", true, "Já existe a pasta “repetida” na pasta de destino."],
      ["1", false, null],
    ]);
    expect(r.avisos).toEqual(["1 pasta escolhida não está mais aqui."]);
  });

  it("não põe a pasta dentro dela mesma", async () => {
    (m.pastas as PastaDoDrive[]).push(pasta("neta", { parentId: "sub" }));
    const r = await verPreviaDoLote("origem", [], { tipo: "mover", destinoId: "neta" }, ["sub"]);
    if ("error" in r) throw new Error(r.error);
    expect(r.linhas[0].motivo).toBe("O destino fica dentro desta pasta.");
  });

  it("move as pastas com os arquivos, registra e desfaz", async () => {
    const r = await moverEmLote("origem", ["1"], "destino", ["sub", "Fiscal"]);
    expect(r).toEqual({ ok: true, feito: { tipo: "mover", pastaId: "origem", destinoId: "destino", ids: ["1"], pastas: ["sub"] } });
    const sub = (m.pastas as PastaDoDrive[]).find((p) => p.id === "sub")!;
    expect(sub.parentId).toBe("destino");
    expect(m.logAudit.mock.calls[0][0]).toMatchObject({ metadata: { total: 2, pastas: [{ id: "sub", nome: "sub" }] } });
    if ("error" in r) throw new Error();
    expect(await desfazerLote(r.feito)).toEqual({ ok: true, aviso: null });
    expect([sub.parentId, de("1").folderId]).toEqual(["origem", "origem"]);
  });

  it("renomear e a lixeira não aceitam pastas", async () => {
    expect(await verPreviaDoLote("origem", ["1"], { tipo: "lixeira" }, ["sub"])).toEqual({ error: "Esta ação vale só para arquivos: desmarque as pastas." });
  });
});

// A setinha ▸ (18/12/2026, MEL-1477, E1): a seleção junta itens de pastas de dentro da aberta.
describe("o lote com itens de pastas diferentes", () => {
  beforeEach(() => {
    (m.pastas as PastaDoDrive[]).push(
      pasta("2026", { parentId: "origem" }),
      pasta("12", { parentId: "2026" }),
      pasta("soDp", { parentId: "origem", setores: ["dp"] })
    );
    (m.arquivos as Arquivo[]).push(arquivo("n1", "n1.pdf", { folderId: "12" }), arquivo("n2", "n2.pdf", { folderId: "2026" }), arquivo("dp1", "dp.pdf", { folderId: "soDp" }));
  });

  it("move de pastas diferentes, cada um com a pasta de onde saiu, e o desfazer devolve cada um", async () => {
    const r = await moverEmLote("origem", ["1", "n1", "n2", "dp1"], "destino", ["12"]);
    if ("error" in r) throw new Error(r.error);
    // O n1 vai junto com a pasta "12"; o dp1 está numa pasta que este setor não vê.
    expect(r.feito).toEqual({ tipo: "mover", pastaId: "origem", destinoId: "destino", ids: ["1", "n2"], pastas: ["12"], origens: { "12": "2026", n2: "2026" } });
    const doze = (m.pastas as PastaDoDrive[]).find((p) => p.id === "12")!;
    expect([de("1").folderId, de("n1").folderId, de("n2").folderId, doze.parentId, de("dp1").folderId]).toEqual(["destino", "12", "destino", "destino", "soDp"]);

    expect(await desfazerLote(r.feito)).toEqual({ ok: true, aviso: null });
    expect([de("1").folderId, de("n2").folderId, doze.parentId]).toEqual(["origem", "2026", "2026"]);
  });

  // Arrastar para uma pasta (G1) é o mover do lote sem a prévia.
  it("arrastar a seleção: o que não pode ir fica, o resto vai, e o desfazer volta", async () => {
    (m.pastas as PastaDoDrive[]).push(pasta("Modelo", { parentId: "origem", systemKey: "modelo:y" }));
    const r = await moverEmLote("origem", ["2", "n1"], "destino", ["Modelo"]);
    if ("error" in r) throw new Error(r.error);
    // O "b.pdf" já existe no destino; a pasta do modelo não muda de lugar.
    expect(r.feito).toEqual({ tipo: "mover", pastaId: "origem", destinoId: "destino", ids: ["n1"], origens: { n1: "12" } });
    expect(m.logAudit.mock.calls[0][0]).toMatchObject({ action: "drive.batch_move", metadata: { total: 1 } });
    expect(await desfazerLote(r.feito)).toEqual({ ok: true, aviso: null });
    expect([de("n1").folderId, de("2").folderId]).toEqual(["12", "origem"]);
  });

  it("a prévia diz o que vai junto com a pasta marcada", async () => {
    const r = await verPreviaDoLote("origem", ["n1"], { tipo: "mover", destinoId: "destino" }, ["2026"]);
    if ("error" in r) throw new Error(r.error);
    expect(r.linhas.map((l) => [l.arquivoId, l.motivo])).toEqual([["2026", null], ["n1", "Vai junto com a pasta “2026”."]]);
  });

  it("o desfazer não devolve para uma pasta fora do lote (a origem trocada na tela)", async () => {
    const r = await moverEmLote("origem", ["n2"], "destino");
    if ("error" in r) throw new Error(r.error);
    expect(await desfazerLote({ ...r.feito, origens: { n2: "doDp" } } as never)).toHaveProperty("error");
    expect(de("n2").folderId).toBe("destino");
  });

  it("manda para a lixeira de pastas diferentes e desfaz", async () => {
    const r = await excluirEmLote("origem", ["1", "n1", "dp1"]);
    if ("error" in r) throw new Error(r.error);
    expect(r.feito).toMatchObject({ ids: ["1", "n1"] });
    expect(de("dp1").deletedAt).toBeNull();
    expect(await desfazerLote(r.feito)).toMatchObject({ ok: true });
    expect([de("1").deletedAt, de("n1").deletedAt]).toEqual([null, null]);
  });

  it("renomeia de pastas diferentes, conferindo o nome repetido em cada pasta", async () => {
    (m.arquivos as Arquivo[]).push(arquivo("ocupa", "NF 1.pdf", { folderId: "12" }));
    const r = await renomearEmLote("origem", [
      { id: "1", antes: "a.pdf", depois: "NF 1.pdf" },
      { id: "n1", antes: "n1.pdf", depois: "NF 1.pdf" },
    ]);
    if ("error" in r) throw new Error(r.error);
    expect(r.feito).toMatchObject({ nomes: [{ id: "1" }] });
    expect([de("1").name, de("n1").name]).toEqual(["NF 1.pdf", "n1.pdf"]);
  });
});

describe("lixeira em lote", () => {
  it("manda, registra e desfaz só o que este lote mandou", async () => {
    const antes = new Date(0);
    Object.assign(de("2"), { deletedAt: antes, deletedById: "u" });
    const r = await excluirEmLote("origem", ["1", "2"]);
    if ("error" in r) throw new Error(r.error);
    expect(r.feito).toMatchObject({ tipo: "lixeira", ids: ["1"] });
    expect(de("1")).toMatchObject({ deletedById: "u", deletedAt: expect.any(Date) });
    expect(await desfazerLote({ ...r.feito, ids: ["1", "2"] } as never)).toMatchObject({ ok: true });
    expect(de("1")).toMatchObject({ deletedAt: null, deletedById: null });
    expect(de("2").deletedAt).toEqual(antes);
  });
});

describe("renomear pelo padrão", () => {
  const acao = { tipo: "renomear", padrao: "nfe-destinatario" } as const;

  it("a prévia usa a leitura da regra, mantém a extensão e separa o repetido e o que não leu", async () => {
    de("1").name = "a.PDF";
    m.analisar.mockImplementation(async (_r: unknown, a: Arquivo) =>
      a.id === "3" ? { situacao: "REVISAO", motivo: "Sem texto", nomeDepois: null } : { situacao: "FEITO", motivo: null, nomeDepois: "NF 1 - X.pdf" }
    );
    const r = await verPreviaDoLote("origem", ["1", "2", "3"], acao);
    if ("error" in r) throw new Error(r.error);
    expect(r.linhas.map((l) => [l.nomeDepois, l.motivo])).toEqual([["NF 1 - X.PDF", null], ["NF 1 - X.pdf", "Já existe “NF 1 - X.pdf” nesta pasta."], [null, "Sem texto"]]);
    expect(m.analisar.mock.calls[0][0]).toMatchObject({ tipo: "nfe", padrao: "nfe-destinatario", moverParaPrestador: false, folderId: "origem" });
  });

  it("grava os nomes da prévia, pula quem mudou depois dela e desfaz", async () => {
    const r = await renomearEmLote("origem", [
      { id: "1", antes: "a.pdf", depois: "NF 1.pdf" },
      { id: "2", antes: "nome velho.pdf", depois: "NF 2.pdf" },
      { id: "3", antes: "c.pdf", depois: "NF 1.pdf" },
    ]);
    if ("error" in r) throw new Error(r.error);
    expect(r.feito).toEqual({ tipo: "renomear", pastaId: "origem", nomes: [{ id: "1", antes: "a.pdf", depois: "NF 1.pdf" }] });
    expect([de("1").name, de("2").name, de("3").name]).toEqual(["NF 1.pdf", "b.pdf", "c.pdf"]);
    expect(await desfazerLote(r.feito)).toEqual({ ok: true, aviso: null });
    expect(de("1").name).toBe("a.pdf");
  });

  it("o padrão que usa IA ou cria arquivo é só da regra: aqui não entra", async () => {
    for (const padrao of ["recebida-numero-fornecedor", "pdf-ao-lado", "desconhecido"]) {
      expect(await verPreviaDoLote("origem", ["1"], { tipo: "renomear", padrao })).toEqual({ error: "Escolha o padrão do nome." });
    }
    expect(m.analisar).not.toHaveBeenCalled();
  });

  it("lê até 25 por vez", async () => {
    expect(await verPreviaDoLote("origem", Array.from({ length: 26 }, (_, i) => `x${i}`), acao)).toEqual({ error: "Para renomear pelo padrão, escolha até 25 arquivos por vez." });
  });
});
