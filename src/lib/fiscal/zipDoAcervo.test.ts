import { describe, expect, it, vi } from "vitest";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import type { DocumentoParaXml } from "@/lib/sped/client";
import { csvDoQueFicouDeFora, ErroDoZip, MAXIMO_NO_ZIP, montarZipDoAcervo, MOTIVO_FORA, separarParaOZip, type DocumentoParaOZip } from "./zipDoAcervo";

// "Baixar todos em ZIP" do acervo (04/12/2026, MIG-1056, fase 4). Dados de exemplo.
const doc = (n: number, extra: Partial<DocumentoParaOZip> = {}): DocumentoParaOZip => ({
  accessKey: `4126111122233300018155001${String(n).padStart(9, "0")}1${String(n).padStart(8, "0")}0`.slice(0, 44),
  type: "NFE", number: String(n), series: "1", competence: "2026-11", origin: "SPED", renderizavel: true, spedTipo: "nfe", spedIdentificador: `id${n}`, ...extra,
});

/** O motor de mentira: devolve o zip com `<tipo>/<identificador>.xml` dos pedidos, menos os de `semXml`. */
const motor = (semXml: Set<string> = new Set()) => vi.fn(async (lote: DocumentoParaXml[]) => {
  const arquivos: Record<string, Uint8Array> = {};
  for (const d of lote) if (!semXml.has(d.identificador)) arquivos[`${d.tipo}/${d.identificador}.xml`] = strToU8(`<nfe>${d.identificador}</nfe>`);
  const noZip = Object.keys(arquivos).length;
  return { bytes: zipSync(arquivos), pedidos: lote.length, noZip, semXml: lote.length - noZip, naoEncontrados: 0 };
});

describe("o que vai para o ZIP", () => {
  it("só a nota do motor com o XML guardado; o resto fica de fora com o motivo", () => {
    const { pedir, fora } = separarParaOZip([
      doc(1),
      doc(2, { origin: "UPLOAD", spedTipo: null, spedIdentificador: null }),
      doc(3, { origin: "OMIE", renderizavel: false }),
      doc(4, { renderizavel: false }),
      doc(5, { spedIdentificador: null }),
    ]);
    expect(pedir.map((p) => p.motor)).toEqual([{ tipo: "nfe", identificador: "id1" }]);
    expect(fora.map((f) => f.motivo)).toEqual([MOTIVO_FORA.entrada, MOTIVO_FORA.omie, MOTIVO_FORA.indice, MOTIVO_FORA.semIdentificador]);
  });
  it("o CSV do que ficou de fora protege a chave para o Excel", () => {
    const csv = csvDoQueFicouDeFora([{ doc: doc(7), motivo: MOTIVO_FORA.indice }]);
    expect(csv.startsWith("﻿chave;tipo;numero;serie;competencia;motivo\r\n=\"")).toBe(true);
    expect(csv.endsWith(`;NF-e;7;1;2026-11;${MOTIVO_FORA.indice}`)).toBe(true);
  });
});

describe("a montagem do ZIP", () => {
  it("junta os lotes de 500 do motor num zip só, com o fora_do_zip.csv", async () => {
    const docs = [...Array.from({ length: 501 }, (_, i) => doc(i + 1)), doc(900, { origin: "UPLOAD" })];
    const pedir = motor(new Set(["id501"]));
    const r = await montarZipDoAcervo(docs, pedir);
    expect(pedir.mock.calls.map((c) => c[0].length)).toEqual([500, 1]);
    expect(r).toMatchObject({ noZip: 500, fora: 2 });
    const zip = unzipSync(r.bytes);
    expect(strFromU8(zip["nfe/id1.xml"])).toBe("<nfe>id1</nfe>");
    const csv = strFromU8(zip["fora_do_zip.csv"]);
    expect(csv).toContain(MOTIVO_FORA.entrada);
    expect(csv).toContain(`;501;1;2026-11;${MOTIVO_FORA.naoDevolvido}`);
  });
  it("sem nada fora, sem CSV", async () => {
    const zip = unzipSync((await montarZipDoAcervo([doc(1), doc(2)], motor())).bytes);
    expect(Object.keys(zip).sort()).toEqual(["nfe/id1.xml", "nfe/id2.xml"]);
  });
  it("nenhum XML: 404; acima do teto: 422, sem pedir ao motor", async () => {
    await expect(montarZipDoAcervo([doc(1, { renderizavel: false })], motor())).rejects.toMatchObject({ status: 404 });
    const pedir = motor();
    const muitos = Array.from({ length: MAXIMO_NO_ZIP + 1 }, (_, i) => doc(i + 1));
    await expect(montarZipDoAcervo(muitos, pedir)).rejects.toBeInstanceOf(ErroDoZip);
    await expect(montarZipDoAcervo(muitos, pedir)).rejects.toMatchObject({ status: 422 });
    expect(pedir).not.toHaveBeenCalled();
  });
});
