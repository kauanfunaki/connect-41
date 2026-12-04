import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { arquivoDaSessao } from "./entrar";
import { TELAS } from "./lista";

// As telas principais com login, nas quatro larguras (04/12/2026, MEL-1044).
// Em cada uma:
// 1. a tela abre (sem cair no login nem em erro);
// 2. nada vaza na horizontal — a página não rola de lado (a tabela pode, dentro
//    do casco). Registra; com TELAS_BARRA=1, falha;
// 3. axe na largura de 1366 px. Registra; com AXE_BARRA=1, as graves falham;
// 4. a captura da primeira dobra comparada com a referência de
//    `__telas__/linux/`, gerada no runner Linux (nunca no Windows).
//
// O relógio do navegador fica parado em DATA_FIXA, e o do servidor também
// (faketime no workflow), para "hoje", "há 3 dias" e o calendário saírem
// iguais todo dia.

const SAIDA = path.join(__dirname, "..", "resultados", "telas");
const DATA_FIXA = new Date(process.env.E2E_DATA_FIXA ?? "2026-12-01T12:00:00-03:00");

for (const tela of TELAS) {
  test.describe(tela.nome, () => {
    test.use({ storageState: arquivoDaSessao(tela.perfil) });

    test(`${tela.id}`, async ({ page }, info) => {
      await page.clock.setFixedTime(DATA_FIXA);
      const erros: string[] = [];
      page.on("pageerror", (e) => erros.push(e.message));

      const caminho = tela.caminho();
      const resposta = await page.goto(caminho, { waitUntil: "load" });
      expect(resposta?.status() ?? 0, `${caminho} abriu com erro`).toBeLessThan(400);
      expect(new URL(page.url()).pathname, `${caminho} caiu no login`).not.toMatch(/^\/(portal\/)?login/);
      await page.waitForLoadState("networkidle").catch(() => {});
      // O tutorial de boas-vindas abre na primeira visita da conta (colaborador e
      // cliente do portal) e cobriria a tela: pula, como a pessoa faria.
      const pularTutorial = page.getByRole("button", { name: "Pular tutorial" });
      const espera = tela.perfil === "alfa-admin" ? 0 : 3_000; // o tutorial abre depois da hidratação
      if (await pularTutorial.waitFor({ state: "visible", timeout: espera || 1 }).then(() => true, () => false)) {
        await pularTutorial.click();
        await expect(pularTutorial).toBeHidden();
      }
      await page.evaluate(() => document.fonts.ready);

      const largura = page.viewportSize()?.width ?? 0;
      const vazamento = await page.evaluate(() => {
        const doc = document.documentElement;
        // No casco quem rola é o <main> (overflow-y-auto, que também rola de
        // lado): conta a sobra dele junto com a da página (04/12/2026, MEL-1068).
        const main = document.querySelector("main");
        const sobra = Math.max(doc.scrollWidth - doc.clientWidth, main ? main.scrollWidth - main.clientWidth : 0);
        if (sobra <= 1) return null;
        // Quem passa da borda direita, para a mensagem dizer onde olhar.
        const culpados = [...document.querySelectorAll("body *")]
          .filter((el) => {
            const r = el.getBoundingClientRect();
            const borda = Math.min(doc.clientWidth, main ? main.getBoundingClientRect().right : doc.clientWidth);
            return r.right > borda + 1 && r.width > 0 && getComputedStyle(el).position !== "fixed";
          })
          .slice(0, 5)
          .map((el) => `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}.${String(el.className).split(" ").slice(0, 3).join(".")}`);
        return { sobra, culpados };
      });

      let violacoes: { regra: string; impacto: string; ajuda: string; link: string; ocorrencias: number; alvos: string[] }[] = [];
      if (largura === 1366) {
        const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
        violacoes = r.violations.map((v) => ({ regra: v.id, impacto: v.impact ?? "—", ajuda: v.help, link: v.helpUrl, ocorrencias: v.nodes.length, alvos: v.nodes.slice(0, 3).map((n) => n.target.join(" ")) }));
      }

      mkdirSync(SAIDA, { recursive: true });
      writeFileSync(
        path.join(SAIDA, `${tela.id}-${info.project.name}.json`),
        JSON.stringify({ tela: tela.nome, id: tela.id, caminho, largura, vazamento, violacoes, erros }, null, 2),
      );

      if (process.env.TELAS_BARRA === "1") expect(vazamento, "a página rola de lado").toBeNull();
      if (process.env.AXE_BARRA === "1") {
        expect(violacoes.filter((v) => v.impacto === "serious" || v.impacto === "critical")).toEqual([]);
      }

      // Tela ou largura sem referência: grava a imagem nova (que vai no artefato
      // para entrar no git) sem falhar. Com referência, compara.
      const referencia = info.snapshotPath(`${tela.id}.png`, { kind: "screenshot" });
      if (!existsSync(referencia) && process.env.TELAS_SEM_REFERENCIA_FALHA !== "1") {
        mkdirSync(path.dirname(referencia), { recursive: true });
        await page.screenshot({ path: referencia, fullPage: false, animations: "disabled", caret: "hide" });
        info.annotations.push({ type: "referência nova", description: path.basename(referencia) });
        return;
      }
      await expect(page).toHaveScreenshot(`${tela.id}.png`, { fullPage: false, animations: "disabled", caret: "hide" });
    });
  });
}
