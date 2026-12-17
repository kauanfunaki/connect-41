import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UserRole } from "@/generated/prisma/enums";

// O contrato de prestação de serviço obrigatório (17/12/2026, MEL-1438), no
// servidor: enviar sem ele é recusado antes de guardar arquivo, e o único
// contrato não sai da transferência aberta. Perfil de um setor só.

const m = vi.hoisted(() => ({
  ctx: { tenantId: "t1", userId: "u1", role: "SECTOR_ADMIN" as UserRole, sectors: ["comercial"], subscriptionReadOnly: false },
  linhas: [] as Record<string, unknown>[],
  criados: [] as Record<string, unknown>[],
  guardar: vi.fn(),
  desfazer: vi.fn(),
  anexo: null as Record<string, unknown> | null,
  contratos: [] as { id: string }[],
  apagar: vi.fn(),
  marcar: vi.fn(),
}));

vi.mock("next/navigation", () => ({ redirect: () => { throw new Error("REDIRECIONOU"); }, notFound: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));
vi.mock("@/lib/kanban/gatilhosServidor", () => ({ rodarGatilhosDosQuadros: vi.fn() }));
vi.mock("@/lib/auth/context", async () => ({ ...(await import("@/lib/auth/papeis")), getAuthContext: async () => m.ctx }));
vi.mock("@/lib/auth/setorDeOrigemServidor", () => ({ setorDeOrigemAtivo: async () => null }));
vi.mock("@/lib/auth/scope", () => ({ scopedCompanyWhere: async () => ({}), scopedPersonWhere: async () => ({}), scopedHandoffWhere: () => ({}) }));
vi.mock("@/lib/sectors", () => ({ getSectorMaps: async () => ({ labels: {}, options: [], colors: {} }), sectorLabel: (_: unknown, c: string) => c }));
vi.mock("@/lib/notifications", () => ({ notifySector: vi.fn(), notifyUser: vi.fn() }));
vi.mock("@/lib/handoffMentions", () => ({ findMentionedUserIds: async () => [] }));
vi.mock("@/lib/audit", () => ({ logAudit: vi.fn() }));
vi.mock("@/lib/auth/modulo", () => ({ podeNoModulo: async () => false }));
vi.mock("@/lib/modules", () => ({ setorDoModulo: async () => "controladoria", isModuleEnabled: async () => true }));
vi.mock("@/lib/drive/servidor", () => ({ armazenamentoDoDrive: { apagarArquivos: vi.fn() } }));
vi.mock("@/lib/financeiro/pendencias/armazenamento", () => ({
  arquivosDoFormulario: (f: FormData, campo: string) => f.getAll(campo).filter((v) => v instanceof File && v.size > 0),
}));
vi.mock("@/lib/transferencias/anexos", () => ({ guardarAnexosDaTransferencia: m.guardar, desfazerAnexos: m.desfazer, anexoDaTransferencia: async () => m.anexo }));
vi.mock("@/lib/enderecoCurtoNumeracao", () => ({
  criarComNumero: async (_t: string, _id: string, criar: (tx: unknown, n: number) => unknown) =>
    criar({ handoff: { create: async (a: { data: Record<string, unknown> }) => { m.criados.push(a.data); return { id: "h1", number: 8 }; } } }, 8),
}));
vi.mock("@/lib/prisma", () => {
  const tx = { $queryRaw: async () => m.contratos, handoffAttachment: { deleteMany: m.apagar, updateMany: m.marcar } };
  return {
    getPrisma: () => ({
      ...tx,
      handoffTemplate: { findMany: async () => m.linhas },
      sector: { findMany: async () => [{ code: "societario" }] },
      company: { findFirst: async () => ({ id: "e1", name: "Empresa" }) },
      user: { findMany: async () => [] },
      $transaction: async (f: (t: typeof tx) => unknown) => f(tx),
    }),
  };
});

const { criarHandoff } = await import("./actions");
const { tirarDaTransferencia, marcarComoContrato } = await import("@/lib/transferencias/anexar");

function pedido(campos: Record<string, string | File>) {
  const f = new FormData();
  for (const [k, v] of Object.entries({ entityType: "COMPANY", entityId: "e1", fromSector: "comercial", toSectors: "societario", priority: "MEDIUM", ...campos })) f.append(k, v);
  return f;
}
const arquivo = (nome: string) => new File(["%PDF"], nome, { type: "application/pdf" });
const enviar = async (f: FormData) => {
  try {
    return await criarHandoff(null, f);
  } catch (e) {
    if (e instanceof Error && e.message === "REDIRECIONOU") return "enviada";
    throw e;
  }
};

beforeEach(() => {
  vi.clearAllMocks();
  m.linhas = [];
  m.criados = [];
  m.contratos = [];
  m.guardar.mockImplementation(async (_c: unknown, i: { enviados: File[]; dosArquivos: string[] }) => ({
    ok: true,
    anexos: [...i.enviados.map((f) => f.name), ...i.dosArquivos].map((fileName) => ({ fileName, fileUrl: `t1/${fileName}`, mimeType: "application/pdf", sizeBytes: 4 })),
  }));
  m.apagar.mockResolvedValue({ count: 1 });
});

describe("enviar", () => {
  it.each(["ABERTURA_NOVA_EMPRESA", "SETUP_ABERTURA", "SETUP_MIGRACAO", "ABERTURA_FILIAL", "CONFIGURACAO_EMPRESA_NOVA", "NOVO_CLIENTE_CONSTITUIDO"])("%s sem o contrato é recusada, e nada é guardado", async (templateKey) => {
    // O documento comum não vale como contrato.
    const r = await enviar(pedido({ templateKey, anexos: arquivo("outro.pdf") }));
    expect(r).toMatchObject({ campo: "contrato", error: expect.stringContaining("Falta o contrato de prestação de serviço") });
    expect(m.guardar).not.toHaveBeenCalled();
    expect(m.criados).toEqual([]);
  });

  it("com o contrato do computador, envia e marca o documento", async () => {
    expect(await enviar(pedido({ templateKey: "ABERTURA_FILIAL", contrato: arquivo("contrato.pdf"), anexos: arquivo("rg.pdf") }))).toBe("enviada");
    expect(m.criados[0]).toMatchObject({
      contratoExigido: true,
      attachments: { create: [expect.objectContaining({ fileName: "contrato.pdf", contrato: true }), expect.objectContaining({ fileName: "rg.pdf", contrato: false })] },
    });
  });

  it("o contrato pode vir dos Arquivos da empresa", async () => {
    expect(await enviar(pedido({ templateKey: "SETUP_MIGRACAO", contratoArquivoIds: "arq-1" }))).toBe("enviada");
    expect(m.guardar.mock.calls[0][1]).toMatchObject({ dosArquivos: ["arq-1"] });
  });

  it("modelo que não exige e “Outro assunto” continuam como eram", async () => {
    expect(await enviar(pedido({ templateKey: "BAIXA_CNPJ" }))).toBe("enviada");
    expect(await enviar(pedido({ subject: "Troca do contador" }))).toBe("enviada");
    expect(m.criados.map((c) => c.contratoExigido)).toEqual([false, false]);
  });

  it("vale o que a Controladoria definiu: ligar a exigência num modelo, ou tirá-lo da lista", async () => {
    const linha = { key: "BAIXA_CNPJ", label: "Baixa", fields: [], sectors: [], deadlineLabel: null, descriptionHint: null, registrationNote: null, requiresContract: true, deletedAt: null as Date | null };
    m.linhas = [linha];
    expect(await enviar(pedido({ templateKey: "BAIXA_CNPJ" }))).toMatchObject({ campo: "contrato" });
    m.linhas = [{ ...linha, deletedAt: new Date() }];
    expect(await enviar(pedido({ templateKey: "BAIXA_CNPJ" }))).toMatchObject({ campo: "assunto" });
  });

  it("se os outros documentos são recusados, o contrato guardado sai do armazenamento", async () => {
    m.guardar.mockResolvedValueOnce({ ok: true, anexos: [{ fileName: "contrato.pdf" }] }).mockResolvedValueOnce({ ok: false, erro: "Formato não aceito." });
    expect(await enviar(pedido({ templateKey: "ABERTURA_FILIAL", contrato: arquivo("contrato.pdf"), anexos: arquivo("x.exe") }))).toMatchObject({ campo: "documentos" });
    expect(m.desfazer).toHaveBeenCalledWith([{ fileName: "contrato.pdf" }]);
  });
});

describe("a transferência aberta", () => {
  const handoff = { id: "h1", requestedBy: "u1", fromSector: "comercial", entityType: "COMPANY", entityId: "e1", contratoExigido: true };
  const anexo = { id: "a1", fileName: "contrato.pdf", fileUrl: "t1/a1", mimeType: "application/pdf", uploadedByUserId: "u1", contrato: true, handoff };
  const ctx = m.ctx as never;

  it("o único contrato não sai, e a frase diz o que fazer", async () => {
    m.anexo = anexo;
    m.contratos = [{ id: "a1" }];
    expect(await tirarDaTransferencia(ctx, "a1")).toMatchObject({ ok: false, erro: expect.stringContaining("marque como contrato") });
    expect(m.apagar).not.toHaveBeenCalled();
  });

  it("com outro contrato no lugar, sai; documento comum sempre sai", async () => {
    m.anexo = anexo;
    m.contratos = [{ id: "a1" }, { id: "a2" }];
    expect((await tirarDaTransferencia(ctx, "a1")).ok).toBe(true);
    m.anexo = { ...anexo, id: "a3", contrato: false };
    m.contratos = [{ id: "a1" }];
    expect((await tirarDaTransferencia(ctx, "a3")).ok).toBe(true);
  });

  it("a de antes da regra não tem exigência: o documento sai como saía", async () => {
    m.anexo = { ...anexo, contrato: false, handoff: { ...handoff, contratoExigido: false } };
    expect((await tirarDaTransferencia(ctx, "a1")).ok).toBe(true);
    expect((await marcarComoContrato(ctx, "a1")).ok).toBe(false);
  });

  it("marcar outro documento como contrato é de quem anexou, de quem pediu ou do administrador", async () => {
    m.anexo = { ...anexo, id: "a2", contrato: false };
    expect((await marcarComoContrato(ctx, "a2")).ok).toBe(true);
    expect(m.marcar).toHaveBeenCalledWith(expect.objectContaining({ data: { contrato: true } }));
    const deOutroSetor = { ...m.ctx, userId: "u9", sectors: ["societario"] } as never;
    expect((await marcarComoContrato(deOutroSetor, "a2")).ok).toBe(false);
  });
});
