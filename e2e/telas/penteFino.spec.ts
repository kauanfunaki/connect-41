import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { arquivoDaSessao, seed } from "./entrar";
import { telasDoPenteFino } from "./listaDoPenteFino";

// O pente fino de responsividade (04/12/2026, MEL-1068). Só roda com
// TELAS_PENTE_FINO=1 (workflow "Telas com login", opção `pente_fino`). Para cada
// tela de `listaDoPenteFino.ts`, em cada largura:
// 1. abre (sem cair no login nem em erro) e, se pedido, abre a janela de criar;
// 2. confere sozinho o que dá para conferir no DOM e grava num JSON:
//    - a página (ou o <main>, que é quem rola no casco) rola de lado;
//    - botão, campo, link ou texto saindo da borda da caixa em que está
//      (cartão, casco, janela) — o "Excluir" da ficha da empresa em 375 px;
//    - botão ou link coberto por outra coisa no ponto de clicar, e texto por
//      cima de botão (o prazo do quadro em 768 px);
//    - texto cortado com reticências sem a dica (title ou aria-describedby);
//    - no portal, alvo de toque menor que 44 px;
// 3. fotografa a página inteira (o <main> sem a rolagem) para a leitura.
// Não compara com referência e não falha por defeito: o resultado é para ler.

const SAIDA = path.join(__dirname, "..", "resultados", "pente-fino");
const DATA_FIXA = new Date(process.env.E2E_DATA_FIXA ?? "2026-12-01T12:00:00-03:00");

test.skip(process.env.TELAS_PENTE_FINO !== "1", "Pente fino só com TELAS_PENTE_FINO=1.");

type Achados = Awaited<ReturnType<typeof conferir>>;

async function conferir(page: Page, ehPortal: boolean) {
  return page.evaluate((ehPortal) => {
    const nome = (el: Element) => {
      const t = (el.getAttribute("aria-label") || (el as HTMLElement).innerText || el.getAttribute("title") || "").trim().replace(/\s+/g, " ");
      const cls = String((el as HTMLElement).className || "").split(" ").filter(Boolean).slice(0, 2).join(".");
      return `${el.tagName.toLowerCase()}${cls ? `.${cls}` : ""}${t ? ` "${t.slice(0, 40)}"` : ""}`;
    };
    const visivel = (el: Element) => {
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return false;
      const s = getComputedStyle(el);
      return s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0.05;
    };
    const rola = (el: Element) => {
      const s = getComputedStyle(el);
      return /(auto|scroll)/.test(s.overflowX) || /(auto|scroll|hidden|clip)/.test(s.overflow);
    };
    const temCaixa = (el: Element) => {
      const s = getComputedStyle(el);
      const borda = parseFloat(s.borderLeftWidth) > 0 && s.borderLeftStyle !== "none";
      const fundo = s.backgroundColor !== "rgba(0, 0, 0, 0)" && s.backgroundColor !== "transparent";
      return borda && fundo;
    };

    // 1. Rolagem de lado: a página e o <main> do casco.
    const doc = document.documentElement;
    const main = document.querySelector("main");
    const rolagem = {
      pagina: Math.max(0, doc.scrollWidth - doc.clientWidth),
      main: main ? Math.max(0, main.scrollWidth - main.clientWidth) : 0,
    };

    const interativos = [...document.querySelectorAll("button, a[href], input:not([type=hidden]), select, textarea, [role=button], [role=tab], [role=checkbox], [role=switch]")].filter(visivel);

    // 2. Saindo da caixa: o elemento passa da borda do ancestral com borda e fundo,
    // sem nenhum ancestral que role ou corte no meio do caminho.
    const foraDaCaixa: string[] = [];
    const folhasDeTexto = [...document.querySelectorAll("body *")].filter(
      (el) => visivel(el) && [...el.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? "").trim().length > 1),
    );
    for (const el of [...interativos, ...folhasDeTexto]) {
      if (foraDaCaixa.length >= 15) break;
      const r = el.getBoundingClientRect();
      let a = el.parentElement;
      while (a && a !== document.body) {
        if (rola(a)) break;
        if (temCaixa(a)) {
          const c = a.getBoundingClientRect();
          const passa = Math.max(c.left - r.left, r.right - c.right);
          if (passa > 2) foraDaCaixa.push(`${nome(el)} passa ${Math.round(passa)}px de ${nome(a).slice(0, 50)}`);
          break;
        }
        a = a.parentElement;
      }
    }

    // 3. Coberto: no centro do botão está outra coisa que não ele (nem parte dele).
    const cobertos: string[] = [];
    for (const el of interativos) {
      if (cobertos.length >= 15) break;
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
      const topo = document.elementFromPoint(x, y);
      if (!topo || el.contains(topo) || topo.contains(el)) continue;
      if (getComputedStyle(topo).position === "fixed" || topo.closest("[role=dialog], [role=tooltip], [data-sonner-toaster], header")) continue;
      cobertos.push(`${nome(el)} coberto por ${nome(topo)}`);
    }
    //    Texto por cima de botão: folha de texto que cruza um botão sem ser parte dele.
    const textoSobreBotao: string[] = [];
    const botoes = interativos.filter((b) => b.matches("button, [role=button], a[href]"));
    for (const t of folhasDeTexto) {
      if (textoSobreBotao.length >= 10) break;
      if (t.closest("button, a, [role=button], label, [role=tooltip]")) continue;
      const rt = t.getBoundingClientRect();
      for (const b of botoes) {
        if (b.contains(t) || t.contains(b)) continue;
        const rb = b.getBoundingClientRect();
        const dx = Math.min(rt.right, rb.right) - Math.max(rt.left, rb.left);
        const dy = Math.min(rt.bottom, rb.bottom) - Math.max(rt.top, rb.top);
        if (dx > 4 && dy > 4) {
          textoSobreBotao.push(`${nome(t)} sobre ${nome(b)}`);
          break;
        }
      }
    }

    // 4. Texto cortado sem dica.
    const cortadoSemDica: string[] = [];
    for (const el of folhasDeTexto) {
      if (cortadoSemDica.length >= 15) break;
      const s = getComputedStyle(el);
      const corta = (s.textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth + 1) || (s.webkitLineClamp !== "none" && el.scrollHeight > el.clientHeight + 1);
      if (!corta) continue;
      const comDica = [el, el.parentElement, el.parentElement?.parentElement].some(
        (x) => x && (x.hasAttribute("title") || x.hasAttribute("aria-describedby") || x.hasAttribute("data-dica")),
      );
      if (!comDica) cortadoSemDica.push(nome(el));
    }

    // 5. No portal, alvo de toque menor que 44 px.
    const alvosPequenos = ehPortal
      ? interativos
          .filter((el) => !el.matches("input[type=checkbox], input[type=radio]"))
          .filter((el) => {
            const r = el.getBoundingClientRect();
            return r.height < 44 || r.width < 44;
          })
          .slice(0, 15)
          .map((el) => {
            const r = el.getBoundingClientRect();
            return `${nome(el)} ${Math.round(r.width)}×${Math.round(r.height)}`;
          })
      : [];

    return { rolagem, foraDaCaixa, cobertos, textoSobreBotao, cortadoSemDica, alvosPequenos };
  }, ehPortal);
}

/**
 * O cookie da faixa da empresa (`c41_foco`, "tenant.usuário.empresa", sem
 * assinatura: o servidor confere se a empresa é do escritório e da pessoa).
 */
function cookieDoFoco(perfil: string) {
  const escritorio = Object.values(seed().escritorios).find((e) => e.usuarios[perfil]);
  if (!escritorio) throw new Error(`Perfil sem escritório no seed: ${perfil}`);
  const url = process.env.BASE_URL ?? "http://localhost:3100";
  return { name: "c41_foco", value: `${escritorio.tenantId}.${escritorio.usuarios[perfil]}.${escritorio.empresas[0].id}`, url };
}

for (const tela of telasDoPenteFino()) {
  test.describe(tela.nome, () => {
    test.use({ storageState: arquivoDaSessao(tela.perfil) });

    test(`pente-fino ${tela.id}`, async ({ page }, info) => {
      await page.clock.setFixedTime(DATA_FIXA);
      const erros: string[] = [];
      page.on("pageerror", (e) => erros.push(e.message));
      if (tela.foco) await page.context().addCookies([cookieDoFoco(tela.perfil)]);

      const caminho = tela.caminho();
      const resposta = await page.goto(caminho, { waitUntil: "load" });
      const status = resposta?.status() ?? 0;
      const destino = new URL(page.url()).pathname;
      await page.waitForLoadState("networkidle").catch(() => {});
      const pularTutorial = page.getByRole("button", { name: "Pular tutorial" });
      const espera = tela.perfil === "alfa-admin" ? 0 : 3_000;
      if (await pularTutorial.waitFor({ state: "visible", timeout: espera || 1 }).then(() => true, () => false)) {
        await pularTutorial.click();
        await expect(pularTutorial).toBeHidden();
      }

      let abriu: boolean | null = null;
      if (tela.abrir) {
        const botao = page.getByRole("button", { name: tela.abrir }).or(page.getByRole("link", { name: tela.abrir })).first();
        abriu = await botao.click({ timeout: 5_000 }).then(() => true, () => false);
        if (abriu) await page.waitForTimeout(600);
      }
      await page.evaluate(() => document.fonts.ready);

      const largura = page.viewportSize()?.width ?? 0;
      const achados: Achados = await conferir(page, tela.perfil.endsWith("portal"));

      const pasta = path.join(SAIDA, info.project.name);
      mkdirSync(pasta, { recursive: true });
      writeFileSync(
        path.join(pasta, `${tela.id}.json`),
        JSON.stringify({ tela: tela.nome, id: tela.id, perfil: tela.perfil, caminho, destino, status, largura, abriu, erros, ...achados }, null, 2),
      );

      // A página inteira: o casco rola dentro do <main>; solta a altura para a foto
      // pegar tudo (com uma janela aberta, fica a primeira dobra, como a pessoa vê).
      if (!abriu) {
        await page.addStyleTag({ content: "html,body{height:auto!important;overflow:visible!important} .h-dvh{height:auto!important;overflow:visible!important} main{overflow:visible!important;height:auto!important}" });
      }
      await page.screenshot({ path: path.join(pasta, `${tela.id}.png`), fullPage: !abriu, animations: "disabled", caret: "hide" });

      expect(status, `${caminho} abriu com erro`).toBeLessThan(400);
    });
  });
}
