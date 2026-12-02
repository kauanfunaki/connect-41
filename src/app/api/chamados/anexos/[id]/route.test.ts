import { beforeEach, describe, expect, it, vi } from "vitest";

// BUG-986 (02/12/2026): o anexo de imagem do CHA-23 ("VISUAL TRELLO.jpg",
// image/jpeg) teria baixado como .pdf. O banco estava certo; aqui fica
// conferido o que a rota devolve para um nome com espaço e acento.

const m = vi.hoisted(() => ({ anexo: null as null | { fileName: string; mimeType: string; fileUrl: string }, bytes: Buffer.from([0xff, 0xd8, 0xff, 0xe0]) as Buffer | null }));
vi.mock("@/lib/chamados/anexoVisivel", () => ({ anexoVisivel: async () => m.anexo }));
vi.mock("@/lib/chamados/armazenamento", () => ({ anexosDoChamado: { lerAnexo: async () => m.bytes } }));

const { GET } = await import("./route");
const pedir = () => GET(new Request("http://localhost/api/chamados/anexos/a1"), { params: Promise.resolve({ id: "a1" }) });

beforeEach(() => {
  m.anexo = { fileName: "VISUAL TRELLO.jpg", mimeType: "image/jpeg", fileUrl: "chamados/a1.jpg" };
  m.bytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
});

describe("download do anexo do chamado", () => {
  it("JPEG com espaço no nome: tipo image/jpeg e o nome .jpg nas duas formas", async () => {
    const r = await pedir();
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Type")).toBe("image/jpeg");
    const d = r.headers.get("Content-Disposition") ?? "";
    expect(d).toBe("attachment; filename=\"VISUAL TRELLO.jpg\"; filename*=UTF-8''VISUAL%20TRELLO.jpg");
    expect(d).not.toMatch(/pdf/i);
    expect(r.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });

  it("nome com acento: o ASCII sem acento e o UTF-8 inteiro", async () => {
    m.anexo = { fileName: "Relatório de ação.png", mimeType: "image/png", fileUrl: "chamados/a1.png" };
    const d = (await pedir()).headers.get("Content-Disposition") ?? "";
    expect(d).toContain('filename="Relatorio de acao.png"');
    expect(d).toContain("filename*=UTF-8''Relat%C3%B3rio%20de%20a%C3%A7%C3%A3o.png");
  });

  it("sem o anexo, ou sem o arquivo no disco, 404", async () => {
    m.anexo = null;
    expect((await pedir()).status).toBe(404);
    m.anexo = { fileName: "x.jpg", mimeType: "image/jpeg", fileUrl: "x" };
    m.bytes = null;
    expect((await pedir()).status).toBe(404);
  });
});
