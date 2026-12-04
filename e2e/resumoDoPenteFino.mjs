// Resumo do pente fino de responsividade (04/12/2026, MEL-1068): lê o que o
// telas/penteFino.spec.ts gravou em resultados/pente-fino/<largura>/ e escreve,
// em Markdown, os achados automáticos por tela e largura — na página do job
// ($GITHUB_STEP_SUMMARY) ou no terminal — e um resumo.json para a leitura.
//
//   node resumoDoPenteFino.mjs

import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const celula = (t) => String(t).replace(/\\/g, "\\\\").replace(/\|/g, "\\|");

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const PASTA = path.join(AQUI, "resultados", "pente-fino");
const LARGURAS = ["375", "768", "1366", "1920"];
const linhas = ["## Pente fino de responsividade — Playwright", ""];

if (!existsSync(PASTA)) {
  linhas.push("O Playwright não gravou resultado.", "");
} else {
  const porTela = new Map();
  for (const l of LARGURAS) {
    const p = path.join(PASTA, l);
    if (!existsSync(p)) continue;
    for (const f of readdirSync(p).filter((x) => x.endsWith(".json"))) {
      const r = JSON.parse(readFileSync(path.join(p, f), "utf8"));
      const t = porTela.get(r.id) ?? { id: r.id, nome: r.tela, caminho: r.caminho, perfil: r.perfil, larguras: {} };
      t.larguras[l] = r;
      porTela.set(r.id, t);
    }
  }
  const conta = (r) =>
    r
      ? (r.rolagem.pagina > 1 ? 1 : 0) + (r.rolagem.main > 1 ? 1 : 0) + r.foraDaCaixa.length + r.cobertos.length + r.textoSobreBotao.length + r.cortadoSemDica.length + r.alvosPequenos.length
      : null;
  linhas.push(`| Tela | ${LARGURAS.map((l) => `${l} px`).join(" | ")} |`, `|---|${LARGURAS.map(() => "---").join("|")}|`);
  const ordenadas = [...porTela.values()].sort((a, b) => a.nome.localeCompare(b.nome));
  for (const t of ordenadas) {
    const marca = (l) => {
      const r = t.larguras[l];
      if (!r) return "—";
      if (r.status >= 400) return `**erro ${r.status}**`;
      if (/login/.test(r.destino)) return "**caiu no login**";
      const n = conta(r);
      return n ? `${n} achado${n > 1 ? "s" : ""}` : "ok";
    };
    linhas.push(`| ${celula(t.nome)} \`${t.caminho}\` | ${LARGURAS.map(marca).join(" | ")} |`);
  }
  const detalhe = [];
  for (const t of ordenadas) {
    for (const l of LARGURAS) {
      const r = t.larguras[l];
      if (!conta(r)) continue;
      const itens = [
        r.rolagem.pagina > 1 ? `página rola ${r.rolagem.pagina} px de lado` : null,
        r.rolagem.main > 1 ? `o conteúdo rola ${r.rolagem.main} px de lado` : null,
        ...r.foraDaCaixa.map((x) => `fora da caixa: ${x}`),
        ...r.cobertos.map((x) => `coberto: ${x}`),
        ...r.textoSobreBotao.map((x) => `texto sobre botão: ${x}`),
        ...r.cortadoSemDica.map((x) => `cortado sem dica: ${x}`),
        ...r.alvosPequenos.map((x) => `alvo pequeno: ${x}`),
      ].filter(Boolean);
      detalhe.push(`- **${t.nome}** em ${l} px:`, ...itens.slice(0, 8).map((x) => `  - \`${celula(x)}\``));
    }
  }
  if (detalhe.length) linhas.push("", "### Achados automáticos", "", ...detalhe);
  linhas.push("", "As capturas de página inteira estão no artefato `verificacao-telas`, em `resultados/pente-fino/<largura>/`.", "");
  writeFileSync(path.join(PASTA, "resumo.json"), JSON.stringify(ordenadas, null, 2));
}

const texto = linhas.join("\n") + "\n";
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, texto);
process.stdout.write(texto);
