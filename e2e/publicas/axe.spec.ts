import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

import TELAS_PUBLICAS from "../telasPublicas.json";

// axe-core nas telas públicas (04/12/2026, MEL-1041). Grava o que achou em
// resultados/axe/, que o `resumo.mjs` põe na página do job. Nesta etapa a
// violação não falha o teste; com AXE_BARRA=1, as graves e críticas falham.
// O que falha sempre é a tela não abrir: aí a lista de telas está errada ou
// a tela quebrou sem banco.

const SAIDA = path.join(__dirname, "..", "resultados", "axe");
const BARRA = process.env.AXE_BARRA === "1";

for (const tela of TELAS_PUBLICAS) {
  test(`${tela.nome} (${tela.caminho})`, async ({ page }, info) => {
    const resposta = await page.goto(tela.caminho, { waitUntil: "load" });
    expect(resposta?.status() ?? 0, "a tela precisa abrir sem banco").toBeLessThan(400);
    await page.waitForLoadState("networkidle").catch(() => {});

    const resultado = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"]).analyze();
    const violacoes = resultado.violations.map((v) => ({
      regra: v.id,
      impacto: v.impact ?? "—",
      ajuda: v.help,
      link: v.helpUrl,
      ocorrencias: v.nodes.length,
      alvos: v.nodes.slice(0, 5).map((n) => n.target.join(" ")),
    }));
    mkdirSync(SAIDA, { recursive: true });
    const arquivo = `${info.project.name}${tela.caminho.replace(/[^a-z0-9]+/gi, "-")}.json`;
    writeFileSync(path.join(SAIDA, arquivo), JSON.stringify({ tela: tela.nome, caminho: tela.caminho, projeto: info.project.name, violacoes }, null, 2));
    await info.attach("axe", { body: JSON.stringify(violacoes, null, 2), contentType: "application/json" });

    if (BARRA) {
      const graves = violacoes.filter((v) => v.impacto === "serious" || v.impacto === "critical");
      expect(graves, "violações graves ou críticas do axe").toEqual([]);
    }
  });
}
