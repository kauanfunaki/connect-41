import { describe, expect, it, vi } from "vitest";

// A resposta do download do Drive em fluxo (12/12/2026, MIG-1120): os mesmos
// cabeçalhos de antes, o tamanho quando se sabe, e o corpo saindo antes de o
// arquivo terminar de ser lido.

vi.mock("./servidor", () => ({
  temPrevia: (mime: string) => mime === "application/pdf" || mime.startsWith("image/"),
}));

const { respostaDoArquivoDoDrive } = await import("./resposta");

const enc = new TextEncoder();
const fluxo = (...partes: string[]) => new Blob(partes).stream();

describe("respostaDoArquivoDoDrive", () => {
  it("em fluxo: anexo, nosniff, tipo, cache privado e o Content-Length do arquivo", async () => {
    const r = respostaDoArquivoDoDrive({ stream: fluxo("%PDF-1.4 ", "conteúdo"), tamanho: 18 }, { name: "Guia março.pdf", mimeType: "application/pdf" }, false);
    expect(r.headers.get("content-type")).toBe("application/pdf");
    expect(r.headers.get("content-disposition")).toBe("attachment; filename*=UTF-8''Guia%20mar%C3%A7o.pdf");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(r.headers.get("cache-control")).toBe("private, max-age=0, must-revalidate");
    expect(r.headers.get("content-length")).toBe("18");
    expect(r.headers.get("accept-ranges")).toBeNull();
    expect(await r.text()).toBe("%PDF-1.4 conteúdo");
  });

  it("prévia inline só para PDF e imagem; o resto baixa mesmo pedindo para abrir", () => {
    const abre = (mimeType: string, name: string) =>
      respostaDoArquivoDoDrive({ stream: fluxo("x"), tamanho: 1 }, { name, mimeType }, true).headers.get("content-disposition");
    expect(abre("application/pdf", "a.pdf")).toMatch(/^inline;/);
    expect(abre("image/png", "a.png")).toMatch(/^inline;/);
    expect(abre("application/xml", "nota.xml")).toMatch(/^attachment;/);
    expect(abre("text/plain", "a.txt")).toMatch(/^attachment;/);
  });

  it("sem o tamanho (o bucket não mandou), sai sem Content-Length", () => {
    const r = respostaDoArquivoDoDrive({ stream: fluxo("x"), tamanho: null }, { name: "a.pdf", mimeType: "application/pdf" }, false);
    expect(r.headers.get("content-length")).toBeNull();
  });

  it("o primeiro pedaço sai antes de o arquivo terminar de ser lido", async () => {
    let soltar!: () => void;
    const resto = new Promise<void>((r) => (soltar = r));
    let terminou = false;
    const stream = new ReadableStream<Uint8Array>({
      async start(c) {
        c.enqueue(enc.encode("primeiro "));
        await resto;
        c.enqueue(enc.encode("último"));
        terminou = true;
        c.close();
      },
    });
    const r = respostaDoArquivoDoDrive({ stream, tamanho: null }, { name: "a.pdf", mimeType: "application/pdf" }, false);
    const leitor = r.body!.getReader();
    const primeiro = await leitor.read();
    expect(new TextDecoder().decode(primeiro.value)).toBe("primeiro ");
    expect(terminou).toBe(false);
    soltar();
    const segundo = await leitor.read();
    expect(new TextDecoder().decode(segundo.value)).toBe("último");
    expect(terminou).toBe(true);
  });

  it("com os bytes na mão (o anexo do Tech interno), sai como antes", async () => {
    const r = respostaDoArquivoDoDrive(Buffer.from("abc"), { name: "a.txt", mimeType: "text/plain" }, false);
    expect(r.headers.get("content-disposition")).toMatch(/^attachment;/);
    expect(await r.text()).toBe("abc");
  });
});
