import { describe, expect, it } from "vitest";
import { aplicarMigracao, emGB, previaDaMigracao } from "./migrarParaOBucket.mjs";
import { criarClienteS3, sha256Hex } from "./s3.mjs";
import { CONFIG_DE_TESTE, criarS3Simulado } from "./s3Simulado";

type Linha = { id: string; storageKey: string; sizeBytes: number; mimeType: string };

/** Um banco e um disco de mentira: as linhas de drive_files e os bytes de storage/drive. */
function cenario() {
  const disco = new Map<string, Buffer>([
    ["t1/a.pdf", Buffer.from("arquivo a")],
    ["t1/b.png", Buffer.from("arquivo b, maior")],
    ["t2/c.xlsx", Buffer.from("c")],
  ]);
  const banco = new Map<string, Linha>(
    [
      { id: "1", storageKey: "t1/a.pdf", sizeBytes: 9, mimeType: "application/pdf" },
      { id: "2", storageKey: "t1/b.png", sizeBytes: 16, mimeType: "image/png" },
      { id: "3", storageKey: "t2/c.xlsx", sizeBytes: 1, mimeType: "application/vnd.ms-excel" },
      { id: "4", storageKey: "s3:t1/ja.pdf", sizeBytes: 5, mimeType: "application/pdf" },
      { id: "5", storageKey: "t1/sumiu.pdf", sizeBytes: 5, mimeType: "application/pdf" },
      { id: "6", storageKey: "../fora.pdf", sizeBytes: 5, mimeType: "application/pdf" },
    ].map((l) => [l.id, l])
  );
  const s3 = criarS3Simulado();
  const bucket = criarClienteS3(CONFIG_DE_TESTE, { fetch: s3.fetch });
  const noDisco = async (chave: string) => (disco.has(chave) ? { tamanho: disco.get(chave)!.length } : null);
  const lerDoDisco = async (chave: string) => {
    const b = disco.get(chave);
    if (!b) throw new Error("ENOENT");
    return b;
  };
  const trocarPonteiro = async (id: string, de: string, para: string) => {
    const l = banco.get(id);
    if (!l || l.storageKey !== de) return false;
    banco.set(id, { ...l, storageKey: para });
    return true;
  };
  return { disco, banco, s3, bucket, noDisco, lerDoDisco, trocarPonteiro };
}

describe("prévia da migração", () => {
  it("separa o que já está no bucket, o que falta no disco, o fora do formato e o que sobe", async () => {
    const c = cenario();
    const p = await previaDaMigracao([...c.banco.values()], c.noDisco);
    expect(p.total).toBe(6);
    expect(p.jaNoBucket).toBe(1);
    expect(p.faltandoNoDisco).toEqual(["5"]);
    expect(p.foraDoFormato).toEqual(["6"]);
    expect(p.aMigrar.map((l) => l.id)).toEqual(["1", "2", "3"]);
    expect(p.bytesAMigrar).toBe(9 + 16 + 1);
    expect(c.s3.chamadas).toHaveLength(0);
  });

  it("mostra o tamanho em GB", () => {
    expect(emGB(1024 ** 3 * 1.5)).toBe("1,50 GB");
  });
});

describe("aplicar a migração", () => {
  it("sobe, confere o SHA-256 e troca o ponteiro; o disco fica intacto", async () => {
    const c = cenario();
    const p = await previaDaMigracao([...c.banco.values()], c.noDisco);
    const r = await aplicarMigracao({ aMigrar: p.aMigrar, lerDoDisco: c.lerDoDisco, bucket: c.bucket, trocarPonteiro: c.trocarPonteiro, paralelo: 2 });

    expect(r).toEqual({ migrados: 3, bytes: 26, mudaramNoMeio: [], erros: [] });
    expect(c.banco.get("1")?.storageKey).toBe("s3:t1/a.pdf");
    expect(c.banco.get("3")?.storageKey).toBe("s3:t2/c.xlsx");
    expect(sha256Hex(c.s3.objetos.get("drive/t1/b.png")!.bytes)).toBe(sha256Hex(c.disco.get("t1/b.png")!));
    expect(c.s3.objetos.get("drive/t1/b.png")?.tipo).toBe("image/png");
    expect(c.disco.size).toBe(3);

    // Rodar de novo não sobe nada.
    const p2 = await previaDaMigracao([...c.banco.values()], c.noDisco);
    expect(p2.aMigrar).toHaveLength(0);
    expect(p2.jaNoBucket).toBe(4);
  });

  it("se o bucket devolve bytes diferentes, o ponteiro não troca", async () => {
    const c = cenario();
    c.s3.corromperAoGravar = true;
    const p = await previaDaMigracao([...c.banco.values()], c.noDisco);
    const r = await aplicarMigracao({ aMigrar: p.aMigrar, lerDoDisco: c.lerDoDisco, bucket: c.bucket, trocarPonteiro: c.trocarPonteiro });
    expect(r.migrados).toBe(0);
    expect(r.erros.map((e) => e.motivo)).toEqual(Array(3).fill("o SHA-256 do bucket não confere com o do disco"));
    expect(c.banco.get("1")?.storageKey).toBe("t1/a.pdf");
  });

  it("falha do bucket num arquivo não para os outros e deixa o ponteiro antigo", async () => {
    const c = cenario();
    c.s3.falharUmaVez("PUT", 500);
    const p = await previaDaMigracao([...c.banco.values()], c.noDisco);
    const r = await aplicarMigracao({ aMigrar: p.aMigrar, lerDoDisco: c.lerDoDisco, bucket: c.bucket, trocarPonteiro: c.trocarPonteiro, paralelo: 1 });
    expect(r.migrados).toBe(2);
    expect(r.erros).toEqual([{ id: "1", motivo: "S3 PUT respondeu 500 (InternalError)." }]);
    expect(c.banco.get("1")?.storageKey).toBe("t1/a.pdf");
    expect(c.banco.get("2")?.storageKey).toBe("s3:t1/b.png");
  });

  it("linha apagada enquanto subia: o objeto sai do bucket e não conta como migrado", async () => {
    const c = cenario();
    const p = await previaDaMigracao([...c.banco.values()], c.noDisco);
    c.banco.delete("2");
    const r = await aplicarMigracao({ aMigrar: p.aMigrar, lerDoDisco: c.lerDoDisco, bucket: c.bucket, trocarPonteiro: c.trocarPonteiro });
    expect(r.migrados).toBe(2);
    expect(r.mudaramNoMeio).toEqual(["2"]);
    expect(c.s3.objetos.has("drive/t1/b.png")).toBe(false);
  });
});
