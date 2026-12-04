// Resumo da verificação das telas públicas (04/12/2026, MEL-1041): lê o que o
// Lighthouse CI e o axe gravaram em resultados/ e escreve uma tabela em
// Markdown — na página do job ($GITHUB_STEP_SUMMARY) ou no terminal.
//
//   node resumo.mjs

import { appendFileSync, existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Texto numa célula de tabela Markdown: a barra invertida primeiro, depois o "|". */
const celula = (t) => String(t).replace(/\\/g, "\\\\").replace(/\|/g, "\\|");

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const RESULTADOS = path.join(AQUI, "resultados");
const MINIMO = 0.9;
const linhas = [];

const pct = (n) => (typeof n === "number" ? Math.round(n * 100) : null);
const nota = (n) => {
  const p = pct(n);
  if (p === null) return "—";
  return n >= MINIMO ? `${p}` : `**${p}** ⚠️`;
};

// Lighthouse
const manifesto = path.join(RESULTADOS, "lighthouse", "manifest.json");
linhas.push("## Lighthouse — telas públicas", "");
if (existsSync(manifesto)) {
  const execucoes = JSON.parse(readFileSync(manifesto, "utf8")).filter((e) => e.isRepresentativeRun !== false);
  linhas.push("| Tela | Acessibilidade | Boas práticas | Desempenho | SEO |", "|---|---|---|---|---|");
  for (const e of execucoes) {
    const s = e.summary ?? {};
    linhas.push(`| ${new URL(e.url).pathname} | ${nota(s.accessibility)} | ${nota(s["best-practices"])} | ${pct(s.performance) ?? "—"} | ${pct(s.seo) ?? "—"} |`);
  }
  linhas.push("", `Limite de ${MINIMO * 100} em acessibilidade e boas práticas; abaixo dele, ⚠️. Nesta etapa só avisa. O relatório completo de cada tela está no artefato \`verificacao-telas-publicas\`.`, "");
} else {
  linhas.push("O Lighthouse não gravou resultado.", "");
}

// axe
const pastaAxe = path.join(RESULTADOS, "axe");
linhas.push("## axe — telas públicas", "");
if (existsSync(pastaAxe)) {
  const arquivos = readdirSync(pastaAxe).filter((f) => f.endsWith(".json")).sort();
  const porRegra = new Map();
  linhas.push("| Tela | Largura | Violações | Graves ou críticas |", "|---|---|---|---|");
  for (const f of arquivos) {
    const r = JSON.parse(readFileSync(path.join(pastaAxe, f), "utf8"));
    const graves = r.violacoes.filter((v) => v.impacto === "serious" || v.impacto === "critical").length;
    linhas.push(`| ${r.caminho} | ${r.projeto} | ${r.violacoes.length} | ${graves ? `**${graves}**` : 0} |`);
    for (const v of r.violacoes) {
      const ja = porRegra.get(v.regra) ?? { ...v, telas: new Set() };
      ja.telas.add(r.caminho);
      porRegra.set(v.regra, ja);
    }
  }
  if (porRegra.size) {
    linhas.push("", "| Regra do axe | Impacto | Em quantas telas | O que é |", "|---|---|---|---|");
    for (const v of [...porRegra.values()].sort((a, b) => b.telas.size - a.telas.size)) {
      linhas.push(`| [${v.regra}](${v.link}) | ${v.impacto} | ${v.telas.size} | ${celula(v.ajuda)} |`);
    }
  }
  linhas.push("");
} else {
  linhas.push("O axe não gravou resultado.", "");
}

const texto = linhas.join("\n") + "\n";
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, texto);
process.stdout.write(texto);
