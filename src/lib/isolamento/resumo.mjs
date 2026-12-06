// Resumo da bateria de isolamento (TES-1028) em Markdown, para o resumo do job
// no GitHub e para quem roda na máquina: node src/lib/isolamento/resumo.mjs
import { readFileSync } from "node:fs";

const arquivo = ".local/isolamento/relatorio.json";

// Lido direto (sem conferir antes se existe): sem relatório, o preparo falhou antes.
let relatorio;
try {
  relatorio = JSON.parse(readFileSync(arquivo, "utf8"));
} catch (erro) {
  if (erro?.code !== "ENOENT") throw erro;
  console.log("## Isolamento entre escritórios\n\nA bateria não gerou relatório (o preparo falhou antes?).");
  process.exit(0);
}
const { chamadas, achados, naoCarregou } = relatorio;
const naoAlcancou = relatorio.naoAlcancou ?? [];

/** Texto numa célula de tabela do Markdown: a barra invertida primeiro, depois a barra vertical; sem quebra de linha. */
const celula = (texto, max = 200) =>
  String(texto ?? "")
    .slice(0, max)
    .replace(/\\/g, "\\\\")
    .replace(/\|/g, "\\|")
    .replace(/\r?\n/g, " ");
/** Texto dentro de crase: crase vira aspa simples, e o resto como na célula. */
const codigo = (texto) => celula(texto, 300).replace(/`/g, "'");

const porTipo = (t) => achados.filter((a) => a.tipo === t);
const linhas = ["## Isolamento entre escritórios", ""];
linhas.push(`${chamadas} chamadas · ${porTipo("escrita").length} escritas recusadas · ${porTipo("leitura").length} leituras do outro escritório · ${porTipo("leitura-setor").length} leituras de outro setor (aviso) · ${naoCarregou.length} módulos que não carregaram · ${naoAlcancou.length} entradas em que o id do outro não chegou ao banco`, "");
for (const [titulo, tipo] of [["Escrita no outro escritório (ou em outro setor)", "escrita"], ["Leitura do outro escritório", "leitura"], ["Leitura de outro setor pelo perfil do DP (aviso, não falha)", "leitura-setor"]]) {
  const lista = porTipo(tipo);
  if (!lista.length) continue;
  linhas.push(`### ${titulo}`, "", "| Entrada | Perfil | Alvo | Detalhe |", "|---|---|---|---|");
  for (const a of lista.slice(0, 200)) linhas.push(`| \`${codigo(a.chave.replace(/^src\/app\//, ""))}\` | ${celula(a.perfil)} | ${celula(a.alvo)} | ${celula(a.detalhe)} |`);
  linhas.push("");
}
if (naoAlcancou.length) {
  // Informativo (TES-1117): a entrada recebeu id do B e parou antes de qualquer
  // consulta com ele (validação, permissão, nome de campo que o genérico não
  // acertou). Pede caso explícito ou isenção com motivo.
  linhas.push("<details><summary>Entradas em que o id do outro escritório não chegou ao banco</summary>", "", "| Entrada | No inventário |", "|---|---|");
  for (const n of naoAlcancou.slice(0, 400)) linhas.push(`| \`${codigo(n.chave.replace(/^src\/app\//, ""))}\` | ${celula(n.conferido, 80)} |`);
  linhas.push("", "</details>", "");
}
if (naoCarregou.length) {
  linhas.push("### Módulos que não carregaram na bateria", "");
  for (const n of naoCarregou.slice(0, 50)) linhas.push(`- \`${codigo(n.chave)}\`: ${celula(n.erro, 160)}`);
}
console.log(linhas.join("\n"));
