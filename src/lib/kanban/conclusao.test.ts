import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { conclusaoPelaColuna, dataDaConclusao } from "./conclusao";

const ANTES = new Date("2026-11-10T12:00:00Z");
const AGORA = new Date("2026-12-17T12:00:00Z");

describe("a data em que a tarefa foi concluída", () => {
  it("marca ao entrar na concluída, mantém entre duas concluídas e limpa ao sair", () => {
    expect(conclusaoPelaColuna("DONE", null, AGORA)).toEqual({ concludedAt: AGORA });
    expect(conclusaoPelaColuna("DONE", ANTES, AGORA)).toEqual({ concludedAt: ANTES });
    expect(conclusaoPelaColuna("IN_PROGRESS", ANTES, AGORA)).toEqual({ concludedAt: null });
  });

  it("sem a data gravada, vale a última edição; aberta não tem conclusão", () => {
    expect(dataDaConclusao({ concludedAt: ANTES, updatedAt: AGORA }, "DONE")).toBe(ANTES);
    expect(dataDaConclusao({ concludedAt: null, updatedAt: AGORA }, "DONE")).toBe(AGORA);
    expect(dataDaConclusao({ concludedAt: ANTES, updatedAt: AGORA }, "PENDING")).toBeNull();
  });
});

// Guarda: mover a tarefa sem gravar a conclusão faria as entregas no prazo
// mentirem em silêncio.
describe("toda troca de coluna grava a conclusão", () => {
  const arquivos = (pasta: string): string[] =>
    readdirSync(pasta).flatMap((n) => {
      const p = join(pasta, n);
      if (statSync(p).isDirectory()) return n === "generated" ? [] : arquivos(p);
      return /\.tsx?$/.test(n) && !/\.test\.tsx?$/.test(n) ? [p] : [];
    });

  it("nenhum pipelineItem.update com stageId fica sem conclusaoPelaColuna", () => {
    const faltam: string[] = [];
    for (const arquivo of arquivos("src")) {
      const texto = readFileSync(arquivo, "utf8");
      for (const m of texto.matchAll(/pipelineItem\.(?:update|updateMany)\(/g)) {
        const trecho = texto.slice(m.index, m.index + 400).split(/\}\s*\)\s*;?/)[0] ?? "";
        const dados = trecho.slice(trecho.indexOf("data:"));
        if (/\bstageId\b/.test(dados) && !dados.includes("conclusaoPelaColuna")) faltam.push(`${arquivo}:${texto.slice(0, m.index).split("\n").length}`);
      }
    }
    expect(faltam).toEqual([]);
  });
});
