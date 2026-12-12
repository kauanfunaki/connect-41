// O armazenamento com o bucket (MIG-1120, passo A): a pasta "drive" grava no
// R2 quando as quatro variáveis existem, e no disco quando falta alguma; as
// outras pastas seguem no disco; o que já está no disco continua abrindo.

import { mkdtempSync, readdirSync, rmSync, existsSync } from "fs";
import { tmpdir } from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CONFIG_DE_TESTE, criarS3Simulado, type S3Simulado } from "@/lib/arquivos/s3Simulado";
import { criarArmazenamento, PEDACO_DO_DISCO, PREFIXO_S3, type ValidadorDeArquivo } from "./armazenamento";

const aceitaTudo: ValidadorDeArquivo = (nome) => ({ ok: true, nome, tipo: { mime: "application/pdf", ext: "pdf" } });
const arquivo = (texto: string) => new File([texto], "contrato.pdf", { type: "application/pdf" });

const VARIAVEIS = {
  ARQUIVOS_S3_ENDPOINT: CONFIG_DE_TESTE.endpoint,
  ARQUIVOS_S3_BUCKET: CONFIG_DE_TESTE.bucket,
  ARQUIVOS_S3_ACCESS_KEY_ID: CONFIG_DE_TESTE.accessKeyId,
  ARQUIVOS_S3_SECRET_ACCESS_KEY: CONFIG_DE_TESTE.secretAccessKey,
};

let raiz: string;
let s3: S3Simulado;

function ligarBucket() {
  for (const [k, v] of Object.entries(VARIAVEIS)) vi.stubEnv(k, v);
}

function arquivosNoDisco(pasta: string): string[] {
  const dir = path.join(raiz, "storage", pasta);
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, withFileTypes: true }).filter((d) => d.isFile()).map((d) => d.name);
}

beforeEach(() => {
  raiz = mkdtempSync(path.join(tmpdir(), "armazenamento-s3-"));
  vi.spyOn(process, "cwd").mockReturnValue(raiz);
  for (const k of Object.keys(VARIAVEIS)) vi.stubEnv(k, "");
  s3 = criarS3Simulado();
  vi.stubGlobal("fetch", s3.fetch);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  rmSync(raiz, { recursive: true, force: true });
});

describe("armazenamento dos Arquivos e o bucket", () => {
  it("sem as variáveis, o drive grava, lê e apaga no disco, como antes", async () => {
    const drive = criarArmazenamento("drive", { validar: aceitaTudo });
    const r = await drive.gravarAnexos("t1", [arquivo("um")]);
    if (!r.ok) throw new Error(r.erro);
    const [a] = r.anexos;
    expect(a.fileUrl).toMatch(/^t1\/[0-9a-f-]+\.pdf$/);
    expect(arquivosNoDisco("drive")).toHaveLength(1);
    expect((await drive.lerAnexo(a.fileUrl))?.toString()).toBe("um");
    expect(await drive.apagarArquivos([a.fileUrl])).toBe(0);
    expect(arquivosNoDisco("drive")).toHaveLength(0);
    expect(s3.chamadas).toHaveLength(0);
  });

  it("com as variáveis, o drive grava no bucket, com o prefixo s3: no ponteiro, e nada no disco", async () => {
    ligarBucket();
    const drive = criarArmazenamento("drive", { validar: aceitaTudo });
    const r = await drive.gravarAnexos("t1", [arquivo("dois")]);
    if (!r.ok) throw new Error(r.erro);
    const [a] = r.anexos;
    expect(a.fileUrl).toMatch(/^s3:t1\/[0-9a-f-]+\.pdf$/);
    expect(a.sizeBytes).toBe(4);
    const chave = `drive/${a.fileUrl.slice(PREFIXO_S3.length)}`;
    expect(s3.objetos.get(chave)?.bytes.toString()).toBe("dois");
    expect(s3.objetos.get(chave)?.tipo).toBe("application/pdf");
    expect(arquivosNoDisco("drive")).toHaveLength(0);

    expect((await drive.lerAnexo(a.fileUrl))?.toString()).toBe("dois");
    expect(await drive.apagarArquivos([a.fileUrl])).toBe(0);
    expect(s3.objetos.size).toBe(0);
  });

  it("com as variáveis, as outras pastas seguem no disco", async () => {
    ligarBucket();
    const pendencias = criarArmazenamento("client-requests", { validar: aceitaTudo });
    const r = await pendencias.gravarAnexos("t1", [arquivo("três")]);
    if (!r.ok) throw new Error(r.erro);
    expect(r.anexos[0].fileUrl.startsWith(PREFIXO_S3)).toBe(false);
    expect(arquivosNoDisco("client-requests")).toHaveLength(1);
    expect(s3.chamadas).toHaveLength(0);
  });

  it("o que ficou no disco continua abrindo e saindo depois que o bucket é ligado", async () => {
    const drive = criarArmazenamento("drive", { validar: aceitaTudo });
    const antes = await drive.gravarAnexos("t1", [arquivo("antigo")]);
    if (!antes.ok) throw new Error(antes.erro);
    ligarBucket();
    const [a] = antes.anexos;
    expect((await drive.lerAnexo(a.fileUrl))?.toString()).toBe("antigo");
    expect(await drive.apagarArquivos([a.fileUrl])).toBe(0);
    expect(arquivosNoDisco("drive")).toHaveLength(0);
    expect(s3.chamadas).toHaveLength(0);
  });

  it("arquivo no bucket sem as variáveis: não abre e conta como não apagado, com log", async () => {
    ligarBucket();
    const drive = criarArmazenamento("drive", { validar: aceitaTudo });
    const r = await drive.gravarAnexos("t1", [arquivo("quatro")]);
    if (!r.ok) throw new Error(r.erro);
    vi.stubEnv("ARQUIVOS_S3_SECRET_ACCESS_KEY", "");
    expect(await drive.lerAnexo(r.anexos[0].fileUrl)).toBeNull();
    expect(await drive.apagarArquivos([r.anexos[0].fileUrl])).toBe(1);
    expect(s3.objetos.size).toBe(1);
    expect(console.error).toHaveBeenCalled();
  });

  it("ponteiro adulterado não vira leitura fora da pasta", async () => {
    ligarBucket();
    const drive = criarArmazenamento("drive", { validar: aceitaTudo });
    for (const u of ["s3:../segredo.pdf", "s3:t1/../../x.pdf", "s3:t1/a/b.pdf", "s3:"]) {
      expect(await drive.lerAnexo(u)).toBeNull();
      expect(await drive.apagarArquivos([u])).toBe(1);
    }
    expect(s3.chamadas).toHaveLength(0);
  });

  it("falha do bucket na gravação vira erro, sem deixar objeto nem arquivo", async () => {
    ligarBucket();
    s3.falharUmaVez("PUT", 503);
    const drive = criarArmazenamento("drive", { validar: aceitaTudo });
    await expect(drive.gravarAnexos("t1", [arquivo("cinco")])).rejects.toThrow("S3 PUT respondeu 503");
    expect(s3.objetos.size).toBe(0);
    expect(arquivosNoDisco("drive")).toHaveLength(0);
  });

  it("desfazer a gravação (banco não vingou) apaga do bucket", async () => {
    ligarBucket();
    const drive = criarArmazenamento("drive", { validar: aceitaTudo });
    const r = await drive.gravarAnexos("t1", [arquivo("seis")]);
    if (!r.ok) throw new Error(r.erro);
    await drive.apagarAnexosGravados(r.anexos);
    expect(s3.objetos.size).toBe(0);
  });
});

describe("abrirAnexo: o arquivo em fluxo, para baixar (MIG-1120)", () => {
  const ler = async (s: ReadableStream<Uint8Array>) => Buffer.from(await new Response(s).arrayBuffer());
  const grande = () => Buffer.alloc(PEDACO_DO_DISCO * 2 + 10, 7);

  it("do disco: sai aos pedaços, com o tamanho, e o primeiro pedaço não é o arquivo inteiro", async () => {
    const drive = criarArmazenamento("drive", { validar: aceitaTudo });
    const bytes = grande();
    const r = await drive.gravarAnexos("t1", [new File([bytes], "grande.pdf")]);
    if (!r.ok) throw new Error(r.erro);
    const aberto = await drive.abrirAnexo(r.anexos[0].fileUrl);
    expect(aberto?.tamanho).toBe(bytes.length);
    const leitor = aberto!.stream.getReader();
    const primeiro = await leitor.read();
    expect(primeiro.value?.length).toBe(PEDACO_DO_DISCO);
    const resto: Uint8Array[] = [primeiro.value!];
    for (let p = await leitor.read(); !p.done; p = await leitor.read()) resto.push(p.value);
    expect(Buffer.concat(resto).equals(bytes)).toBe(true);
    expect(resto.length).toBe(3);
  });

  it("do disco: cancelar no meio fecha o arquivo (dá para apagar depois)", async () => {
    const drive = criarArmazenamento("drive", { validar: aceitaTudo });
    const r = await drive.gravarAnexos("t1", [new File([grande()], "grande.pdf")]);
    if (!r.ok) throw new Error(r.erro);
    const aberto = await drive.abrirAnexo(r.anexos[0].fileUrl);
    const leitor = aberto!.stream.getReader();
    await leitor.read();
    await leitor.cancel();
    expect(await drive.apagarArquivos([r.anexos[0].fileUrl])).toBe(0);
    expect(arquivosNoDisco("drive")).toHaveLength(0);
  });

  it("do bucket: o corpo em fluxo, com o tamanho do Content-Length", async () => {
    ligarBucket();
    const drive = criarArmazenamento("drive", { validar: aceitaTudo });
    const r = await drive.gravarAnexos("t1", [arquivo("no bucket")]);
    if (!r.ok) throw new Error(r.erro);
    const aberto = await drive.abrirAnexo(r.anexos[0].fileUrl);
    expect(aberto?.tamanho).toBe(9);
    expect((await ler(aberto!.stream)).toString()).toBe("no bucket");
  });

  it("inexistente, no disco ou no bucket, é null", async () => {
    ligarBucket();
    const drive = criarArmazenamento("drive", { validar: aceitaTudo });
    expect(await drive.abrirAnexo("t1/00000000-0000-0000-0000-000000000000.pdf")).toBeNull();
    expect(await drive.abrirAnexo("s3:t1/00000000-0000-0000-0000-000000000000.pdf")).toBeNull();
  });

  it("ponteiro ou caminho adulterado não abre nada fora da pasta, e vai para o log", async () => {
    ligarBucket();
    const drive = criarArmazenamento("drive", { validar: aceitaTudo });
    for (const u of ["s3:../segredo.pdf", "s3:t1/../../x.pdf", "s3:t1/a/b.pdf", "s3:", "../segredo.pdf", "t1/../../x.pdf"]) {
      expect(await drive.abrirAnexo(u)).toBeNull();
    }
    expect(s3.chamadas).toHaveLength(0);
    expect(console.error).toHaveBeenCalledTimes(6);
  });

  it("arquivo no bucket sem as variáveis: não abre, com log", async () => {
    ligarBucket();
    const drive = criarArmazenamento("drive", { validar: aceitaTudo });
    const r = await drive.gravarAnexos("t1", [arquivo("sete")]);
    if (!r.ok) throw new Error(r.erro);
    vi.stubEnv("ARQUIVOS_S3_BUCKET", "");
    expect(await drive.abrirAnexo(r.anexos[0].fileUrl)).toBeNull();
    expect(console.error).toHaveBeenCalled();
  });

  it("falha do bucket (5xx) é null, com log, e não um arquivo vazio", async () => {
    ligarBucket();
    const drive = criarArmazenamento("drive", { validar: aceitaTudo });
    const r = await drive.gravarAnexos("t1", [arquivo("oito")]);
    if (!r.ok) throw new Error(r.erro);
    s3.falharUmaVez("GET", 500);
    expect(await drive.abrirAnexo(r.anexos[0].fileUrl)).toBeNull();
    expect(console.error).toHaveBeenCalled();
  });
});
