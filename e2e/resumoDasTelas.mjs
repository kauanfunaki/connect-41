// Resumo das telas com login (04/12/2026, MEL-1044): lê o que o
// telas/telas.spec.ts gravou em resultados/telas/ e escreve, em Markdown, o
// que vaza na horizontal e as violações do axe — na página do job
// ($GITHUB_STEP_SUMMARY) ou no terminal.
//
//   node resumoDasTelas.mjs

import { appendFileSync, existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Texto numa célula de tabela Markdown: a barra invertida primeiro, depois o "|". */
const celula = (t) => String(t).replace(/\\/g, "\\\\").replace(/\|/g, "\\|");

const AQUI = path.dirname(fileURLToPath(import.meta.url));
const PASTA = path.join(AQUI, "resultados", "telas");
const LARGURAS = ["375", "768", "1366", "1920"];
const linhas = ["## Telas com login — Playwright", ""];

if (!existsSync(PASTA)) {
  linhas.push("O Playwright não gravou resultado.", "");
} else {
  const porTela = new Map();
  for (const f of readdirSync(PASTA).filter((x) => x.endsWith(".json"))) {
    const r = JSON.parse(readFileSync(path.join(PASTA, f), "utf8"));
    const t = porTela.get(r.id) ?? { nome: r.tela, caminho: r.caminho, larguras: {}, violacoes: [], erros: new Set() };
    t.larguras[String(r.largura)] = r.vazamento;
    if (r.violacoes?.length) t.violacoes = r.violacoes;
    for (const e of r.erros ?? []) t.erros.add(e);
    porTela.set(r.id, t);
  }
  linhas.push(`| Tela | ${LARGURAS.map((l) => `${l} px`).join(" | ")} | axe (1366 px) |`, `|---|${LARGURAS.map(() => "---").join("|")}|---|`);
  const marca = (v) => (v === undefined ? "—" : v === null ? "ok" : `**vaza ${v.sobra} px**`);
  for (const [, t] of [...porTela].sort((a, b) => a[1].nome.localeCompare(b[1].nome))) {
    const graves = t.violacoes.filter((v) => v.impacto === "serious" || v.impacto === "critical").length;
    const axe = t.violacoes.length ? `${t.violacoes.length} (${graves} graves)` : "0";
    linhas.push(`| ${t.nome} \`${t.caminho}\` | ${LARGURAS.map((l) => marca(t.larguras[l])).join(" | ")} | ${axe} |`);
  }
  const vazamentos = [...porTela.values()].flatMap((t) =>
    Object.entries(t.larguras)
      .filter(([, v]) => v)
      .map(([l, v]) => `- ${t.nome} em ${l} px: ${v.culpados.map((c) => `\`${c}\``).join(", ") || "sem elemento identificado"}`),
  );
  if (vazamentos.length) linhas.push("", "**O que passa da borda direita:**", "", ...vazamentos);
  const regras = new Map();
  for (const t of porTela.values()) for (const v of t.violacoes) regras.set(v.regra, { ...v, telas: (regras.get(v.regra)?.telas ?? 0) + 1 });
  if (regras.size) {
    linhas.push("", "| Regra do axe | Impacto | Telas | O que é |", "|---|---|---|---|");
    for (const v of [...regras.values()].sort((a, b) => b.telas - a.telas)) linhas.push(`| [${v.regra}](${v.link}) | ${v.impacto} | ${v.telas} | ${celula(v.ajuda)} |`);
  }
  const comErro = [...porTela.values()].filter((t) => t.erros.size);
  if (comErro.length) linhas.push("", "**Erro de JavaScript na tela:**", "", ...comErro.map((t) => `- ${t.nome}: ${[...t.erros][0].slice(0, 200)}`));
  linhas.push("", "Nesta etapa o vazamento e o axe só registram. A diferença de imagem falha o teste; as imagens comparadas estão no artefato `verificacao-telas`.", "");
}

const texto = linhas.join("\n") + "\n";
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, texto);
process.stdout.write(texto);
