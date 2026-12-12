import { describe, expect, it } from "vitest";
import { autorizacaoSigV4, caminhoDoObjeto, configDoS3DosArquivos, criarClienteS3, sha256Hex } from "./s3.mjs";
import { CONFIG_DE_TESTE, criarS3Simulado } from "./s3Simulado";

describe("assinatura SigV4", () => {
  it("bate com o exemplo publicado pela AWS (GET Object com Range)", () => {
    // Exemplo "GET Object" da documentação da SigV4 do S3 (Authenticating
    // Requests: Using the Authorization Header): chave, data e assinatura de lá.
    const autorizacao = autorizacaoSigV4({
      metodo: "GET",
      host: "examplebucket.s3.amazonaws.com",
      caminho: "/test.txt",
      cabecalhos: {
        range: "bytes=0-9",
        "x-amz-content-sha256": sha256Hex(""),
        "x-amz-date": "20130524T000000Z",
      },
      accessKeyId: "AKIAIOSFODNN7EXAMPLE",
      secretAccessKey: "wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
      regiao: "us-east-1",
    });
    expect(autorizacao).toBe(
      "AWS4-HMAC-SHA256 Credential=AKIAIOSFODNN7EXAMPLE/20130524/us-east-1/s3/aws4_request, " +
        "SignedHeaders=host;range;x-amz-content-sha256;x-amz-date, " +
        "Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41"
    );
  });

  it("codifica o caminho como o S3 espera, mantendo a barra", () => {
    expect(caminhoDoObjeto("b", "drive/t1/a b(1).pdf")).toBe("/b/drive/t1/a%20b%281%29.pdf");
  });
});

describe("configDoS3DosArquivos", () => {
  const completo = {
    ARQUIVOS_S3_ENDPOINT: "https://conta.r2.cloudflarestorage.com/",
    ARQUIVOS_S3_BUCKET: "connect41-arquivos",
    ARQUIVOS_S3_ACCESS_KEY_ID: "id",
    ARQUIVOS_S3_SECRET_ACCESS_KEY: "segredo",
  };

  it("sem qualquer uma das quatro variáveis, fica no disco (null)", () => {
    expect(configDoS3DosArquivos({})).toBeNull();
    for (const falta of Object.keys(completo)) {
      expect(configDoS3DosArquivos({ ...completo, [falta]: " " })).toBeNull();
    }
  });

  it("com as quatro, devolve a configuração do R2", () => {
    expect(configDoS3DosArquivos(completo)).toEqual({
      endpoint: "https://conta.r2.cloudflarestorage.com",
      bucket: "connect41-arquivos",
      accessKeyId: "id",
      secretAccessKey: "segredo",
      regiao: "auto",
    });
  });

  it("recusa endpoint sem https, com o bucket no caminho ou bucket inválido", () => {
    expect(() => configDoS3DosArquivos({ ...completo, ARQUIVOS_S3_ENDPOINT: "http://conta.r2.cloudflarestorage.com" })).toThrow(/https/);
    expect(() => configDoS3DosArquivos({ ...completo, ARQUIVOS_S3_ENDPOINT: "https://conta.r2.cloudflarestorage.com/connect41-arquivos" })).toThrow(/sem o bucket/);
    expect(() => configDoS3DosArquivos({ ...completo, ARQUIVOS_S3_BUCKET: "Bucket_Errado" })).toThrow(/bucket/);
  });
});

describe("cliente S3 contra o S3 simulado", () => {
  it("grava, confere, lê e apaga, com a assinatura aceita", async () => {
    const s3 = criarS3Simulado();
    const cliente = criarClienteS3(CONFIG_DE_TESTE, { fetch: s3.fetch });
    const bytes = new TextEncoder().encode("conteúdo do arquivo");

    const hash = await cliente.gravar("drive/t1/a.pdf", bytes, "application/pdf");
    expect(hash).toBe(sha256Hex(bytes));
    expect(s3.objetos.get("drive/t1/a.pdf")?.tipo).toBe("application/pdf");
    expect(await cliente.conferir("drive/t1/a.pdf")).toEqual({ tamanho: bytes.length });
    expect((await cliente.ler("drive/t1/a.pdf"))?.equals(Buffer.from(bytes))).toBe(true);

    await cliente.apagar("drive/t1/a.pdf");
    expect(await cliente.ler("drive/t1/a.pdf")).toBeNull();
    expect(await cliente.conferir("drive/t1/a.pdf")).toBeNull();
    await expect(cliente.apagar("drive/t1/a.pdf")).resolves.toBeUndefined();
  });

  it("com a chave secreta errada, o S3 recusa e o erro não mostra a chave", async () => {
    const s3 = criarS3Simulado();
    const cliente = criarClienteS3({ ...CONFIG_DE_TESTE, secretAccessKey: "outra" }, { fetch: s3.fetch });
    const erro = await cliente.gravar("drive/t1/a.pdf", new Uint8Array([1])).catch((e: Error) => e);
    expect(String(erro)).toBe("Error: S3 PUT respondeu 403 (SignatureDoesNotMatch).");
    expect(String(erro)).not.toContain("outra");
    expect(String(erro)).not.toContain("nao-repetir");
  });

  it("erro do servidor vira exceção, não arquivo vazio", async () => {
    const s3 = criarS3Simulado();
    const cliente = criarClienteS3(CONFIG_DE_TESTE, { fetch: s3.fetch });
    await cliente.gravar("drive/t1/a.pdf", new Uint8Array([1]));
    s3.falharUmaVez("GET", 500);
    await expect(cliente.ler("drive/t1/a.pdf")).rejects.toThrow("S3 GET respondeu 500 (InternalError).");
  });

  it("recusa chave com caminho relativo", async () => {
    const cliente = criarClienteS3(CONFIG_DE_TESTE, { fetch: criarS3Simulado().fetch });
    for (const chave of ["", "/drive/a", "drive/../x", "drive//a", "drive/./a"]) {
      await expect(cliente.ler(chave)).rejects.toThrow("Chave de objeto inválida.");
    }
  });
});

describe("abrir: o GET em fluxo (MIG-1120, download sem juntar na memória)", () => {
  const ler = async (s: ReadableStream<Uint8Array>) => Buffer.from(await new Response(s).arrayBuffer());

  it("devolve o corpo como fluxo e o tamanho do Content-Length", async () => {
    const s3 = criarS3Simulado();
    const cliente = criarClienteS3(CONFIG_DE_TESTE, { fetch: s3.fetch });
    await cliente.gravar("drive/t1/a.pdf", new TextEncoder().encode("conteúdo em fluxo"));
    const aberto = await cliente.abrir("drive/t1/a.pdf");
    expect(aberto?.corpo).toBeInstanceOf(ReadableStream);
    expect(aberto?.tamanho).toBe(Buffer.byteLength("conteúdo em fluxo"));
    expect((await ler(aberto!.corpo)).toString()).toBe("conteúdo em fluxo");
  });

  it("404 é null; 5xx é erro com o código do S3; chave relativa é recusada", async () => {
    const s3 = criarS3Simulado();
    const cliente = criarClienteS3(CONFIG_DE_TESTE, { fetch: s3.fetch });
    expect(await cliente.abrir("drive/t1/nao-existe.pdf")).toBeNull();
    await cliente.gravar("drive/t1/a.pdf", new Uint8Array([1]));
    s3.falharUmaVez("GET", 503);
    await expect(cliente.abrir("drive/t1/a.pdf")).rejects.toThrow("S3 GET respondeu 503 (InternalError).");
    await expect(cliente.abrir("drive/../x")).rejects.toThrow("Chave de objeto inválida.");
  });

  it("sem Content-Length, o tamanho fica null", async () => {
    const semTamanho = (async () =>
      new Response(new Blob(["abc"]).stream(), { status: 200 })) as unknown as typeof fetch;
    const aberto = await criarClienteS3(CONFIG_DE_TESTE, { fetch: semTamanho }).abrir("drive/t1/a.pdf");
    expect(aberto?.tamanho).toBeNull();
    expect((await ler(aberto!.corpo)).toString()).toBe("abc");
  });

  it("o tempo-limite vale até a resposta chegar, e não corta o corpo lido devagar depois", async () => {
    let soltar!: () => void;
    const segundaParte = new Promise<void>((r) => (soltar = r));
    const devagar = (async () =>
      new Response(
        new ReadableStream<Uint8Array>({
          async start(c) {
            c.enqueue(new TextEncoder().encode("um "));
            await segundaParte;
            c.enqueue(new TextEncoder().encode("dois"));
            c.close();
          },
        }),
        { status: 200 }
      )) as unknown as typeof fetch;
    const aberto = await criarClienteS3(CONFIG_DE_TESTE, { fetch: devagar, tempoLimiteMs: 20 }).abrir("drive/t1/a.pdf");
    await new Promise((r) => setTimeout(r, 60));
    soltar();
    expect((await ler(aberto!.corpo)).toString()).toBe("um dois");
  });

  it("sem resposta no tempo-limite, desiste com erro", async () => {
    const nunca = ((_url: string, init?: RequestInit) =>
      new Promise((_r, rejeitar) => init?.signal?.addEventListener("abort", () => rejeitar(init.signal!.reason)))) as unknown as typeof fetch;
    await expect(criarClienteS3(CONFIG_DE_TESTE, { fetch: nunca, tempoLimiteMs: 20 }).abrir("drive/t1/a.pdf")).rejects.toThrow("sem resposta");
  });
});
