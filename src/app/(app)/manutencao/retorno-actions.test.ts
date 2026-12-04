import { beforeEach, describe, expect, it, vi } from "vitest";
import type { UserRole } from "@/generated/prisma/enums";

// O que se testa: o "Contar o que achou" de uma tela em teste (04/12/2026,
// FUN-1038). Vira item do Controle interno pela camada de sempre
// (`salvarItem`), com quem mandou como autor — mesmo quem não é da Tech —, e só
// enquanto a tela está em teste; a imagem vai anexada ao item.

const m = vi.hoisted(() => ({
  ctx: { tenantId: "escritorio-a", userId: "u-paula", role: "SECTOR_USER" as UserRole, sectors: ["bpo"], subscriptionReadOnly: false },
  db: {
    user: { findFirst: vi.fn() },
    sector: { findMany: vi.fn() },
    opsSite: { findMany: vi.fn() },
  },
  telas: vi.fn(),
  salvarItem: vi.fn(),
  anexarArquivo: vi.fn(),
  setoresDoModulo: vi.fn(),
}));

vi.mock("@/lib/auth/context", () => ({ getAuthContext: async () => m.ctx }));
vi.mock("@/lib/prisma", () => ({ getPrisma: () => m.db }));
vi.mock("@/lib/modules", () => ({ setoresDoModulo: m.setoresDoModulo }));
vi.mock("@/lib/manutencao/leitura", () => ({ lerTelasEmManutencao: m.telas }));
vi.mock("@/lib/tech-interno/servidor", () => ({ salvarItem: m.salvarItem }));
vi.mock("@/lib/tech-interno/anexos", () => ({ anexarArquivo: m.anexarArquivo }));

const { mandarRetornoDaTela } = await import("./retorno-actions");

const TELA = "bpo_contas_pagar";
const emTeste = (extra: Record<string, unknown> = {}) => ({
  telas: [{ id: "m1", moduleCode: TELA, modo: "teste", motivo: "Tela nova", previsao: null, porNome: "Kauan", desde: new Date(), ...extra }],
  disponivel: true,
});

function formulario(campos: Record<string, string | File>) {
  const form = new FormData();
  for (const [k, v] of Object.entries({ tipo: "problema", texto: "O total não bate", endereco: "/pagar?pagina=2", ...campos })) form.set(k, v);
  return form;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  m.telas.mockResolvedValue(emTeste());
  m.db.user.findFirst.mockResolvedValue({ name: "Paula" });
  m.db.sector.findMany.mockResolvedValue([{ code: "bpo", label: "BPO" }]);
  m.db.opsSite.findMany.mockResolvedValue([{ id: "site-connect", repository: "kauanfunaki/connect-41" }]);
  m.setoresDoModulo.mockResolvedValue(["tech"]);
  m.salvarItem.mockResolvedValue({ ok: true, id: "item-1", endereco: "/controle-interno/bug-123" });
  m.anexarArquivo.mockResolvedValue({ ok: true, valor: { id: "a1", nome: "tela.png" } });
});

describe("mandarRetornoDaTela", () => {
  it("cria o item Pendente, Média, sem responsável, no sistema Connect, com a tela no título", async () => {
    expect(await mandarRetornoDaTela(formulario({}))).toEqual({ ok: true, idCurto: "BUG-123" });
    const [ator, dados] = m.salvarItem.mock.calls[0];
    expect(dados).toMatchObject({
      type: "BUG",
      status: "PENDING",
      priority: 1,
      assigneeId: null,
      systemMode: "EXISTING",
      systemKey: "site:site-connect",
      title: "Em teste · Contas a pagar: O total não bate",
    });
    expect(dados.description).toContain("Endereço: /pagar?pagina=2");
    expect(dados.description).toContain("Quem mandou: Paula (BPO)");
    // Quem mandou é o autor; a porta do Controle interno é só para esta criação.
    expect(ator).toMatchObject({ userId: "u-paula", tenantId: "escritorio-a", sectors: ["tech"] });
    expect(m.anexarArquivo).not.toHaveBeenCalled();
  });

  it("sugestão vira Melhoria; sem o Connect no Orquestrador, o item fica sem sistema", async () => {
    m.db.opsSite.findMany.mockResolvedValue([]);
    m.salvarItem.mockResolvedValue({ ok: true, id: "item-2", endereco: "/controle-interno/mel-45" });
    expect(await mandarRetornoDaTela(formulario({ tipo: "sugestao" }))).toEqual({ ok: true, idCurto: "MEL-45" });
    expect(m.salvarItem.mock.calls[0][1]).toMatchObject({ type: "IMPROVEMENT", systemMode: "NONE", systemKey: null });
  });

  it("a imagem da tela vai anexada ao item, pela mesma pessoa", async () => {
    const imagem = new File([new Uint8Array([1, 2, 3])], "tela.png", { type: "image/png" });
    expect(await mandarRetornoDaTela(formulario({ imagem }))).toEqual({ ok: true, idCurto: "BUG-123" });
    expect(m.anexarArquivo).toHaveBeenCalledWith(expect.objectContaining({ userId: "u-paula" }), "item-1", expect.any(File));
  });

  it("imagem recusada no anexo: o item fica, com o aviso", async () => {
    m.anexarArquivo.mockResolvedValue({ ok: false, erro: "Formato não aceito.", status: 400 });
    const imagem = new File([new Uint8Array([1])], "tela.png", { type: "image/png" });
    expect(await mandarRetornoDaTela(formulario({ imagem }))).toEqual({ ok: true, idCurto: "BUG-123", aviso: expect.stringContaining("Formato") });
  });

  it("recusa sem gravar: tela fora de teste, teste vencido, bloqueada, endereço de fora, texto vazio ou comprido, imagem que não é imagem", async () => {
    m.telas.mockResolvedValueOnce({ telas: [], disponivel: true });
    expect(await mandarRetornoDaTela(formulario({}))).toEqual({ error: expect.stringContaining("não está mais em teste") });
    m.telas.mockResolvedValueOnce(emTeste({ previsao: new Date("2020-01-01T00:00:00Z") }));
    expect(await mandarRetornoDaTela(formulario({}))).toEqual({ error: expect.stringContaining("não está mais em teste") });
    m.telas.mockResolvedValueOnce(emTeste({ modo: "bloqueio" }));
    expect(await mandarRetornoDaTela(formulario({}))).toEqual({ error: expect.stringContaining("não está mais em teste") });
    expect(await mandarRetornoDaTela(formulario({ endereco: "https://outro.site/pagar" }))).toEqual({ error: expect.any(String) });
    expect(await mandarRetornoDaTela(formulario({ endereco: "/home" }))).toEqual({ error: expect.any(String) });
    expect(await mandarRetornoDaTela(formulario({ texto: "   " }))).toEqual({ error: expect.any(String) });
    expect(await mandarRetornoDaTela(formulario({ texto: "x".repeat(2001) }))).toEqual({ error: expect.stringContaining("2000") });
    expect(await mandarRetornoDaTela(formulario({ tipo: "BUG" }))).toEqual({ error: expect.any(String) });
    expect(await mandarRetornoDaTela(formulario({ imagem: new File(["a"], "planilha.xlsx") }))).toEqual({ error: expect.stringContaining("PNG") });
    expect(m.salvarItem).not.toHaveBeenCalled();
  });

  it("o erro do Controle interno volta para a janela", async () => {
    m.salvarItem.mockResolvedValue({ error: "Controle interno indisponível para este acesso.", code: "forbidden" });
    expect(await mandarRetornoDaTela(formulario({}))).toEqual({ error: "Controle interno indisponível para este acesso." });
  });
});
