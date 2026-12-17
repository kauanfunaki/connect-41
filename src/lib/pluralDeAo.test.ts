import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

// BUG-1324: o plural de palavra em "ão" montado com "ões" no fim do singular
// saía "avaliaçãoões" (e "reuniãoões", no aviso de reunião). Este teste varre as
// telas atrás do mesmo molde: "…ão" colado num `${… ? "ões" : ""}`.

const SINGULAR_COM_OES = /ão\$?\{[^{}]*"ões"[^{}]*\}/;

function arquivos(pasta: string): string[] {
  return readdirSync(pasta, { withFileTypes: true }).flatMap((d) => {
    const caminho = path.join(pasta, d.name);
    if (d.isDirectory()) return d.name === "generated" ? [] : arquivos(caminho);
    return /\.tsx?$/.test(d.name) && !/\.test\.tsx?$/.test(d.name) ? [caminho] : [];
  });
}

describe("plural de palavra em “ão”", () => {
  it("o molde reconhece o erro, e não o plural certo", () => {
    expect(SINGULAR_COM_OES.test('`${n} avaliação${n !== 1 ? "ões" : ""}`')).toBe(true);
    expect(SINGULAR_COM_OES.test('reunião{n > 2 ? "ões" : ""} próxima')).toBe(true);
    expect(SINGULAR_COM_OES.test('`${usos} avaliaç${usos === 1 ? "ão" : "ões"}`')).toBe(false);
  });

  // Lê o `src` inteiro: com a máquina ocupada, passa dos 5 s de sempre.
  it("nenhuma tela acrescenta “ões” à palavra no singular", { timeout: 60_000 }, () => {
    const erradas = arquivos("src").filter((a) => SINGULAR_COM_OES.test(readFileSync(a, "utf8")));
    expect(erradas).toEqual([]);
  });
});
