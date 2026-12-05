// Resumo da bateria de isolamento (TES-1028) em Markdown, para o resumo do job
// no GitHub e para quem roda na máquina: node src/lib/isolamento/resumo.mjs
import { existsSync, readFileSync } from "node:fs";

const arquivo = ".local/isolamento/relatorio.json";
if (!existsSync(arquivo)) {
  console.log("## Isolamento entre escritórios\n\nA bateria não gerou relatório (o preparo falhou antes?).");
  process.exit(0);
}
const { chamadas, achados, naoCarregou } = JSON.parse(readFileSync(arquivo, "utf8"));
const porTipo = (t) => achados.filter((a) => a.tipo === t);
const linhas = ["## Isolamento entre escritórios", ""];
linhas.push(`${chamadas} chamadas · ${porTipo("escrita").length} escritas recusadas · ${porTipo("leitura").length} leituras do outro escritório · ${porTipo("leitura-setor").length} leituras de outro setor (aviso) · ${naoCarregou.length} módulos que não carregaram`, "");
for (const [titulo, tipo] of [["Escrita no outro escritório (ou em outro setor)", "escrita"], ["Leitura do outro escritório", "leitura"], ["Leitura de outro setor pelo perfil do DP (aviso, não falha)", "leitura-setor"]]) {
  const lista = porTipo(tipo);
  if (!lista.length) continue;
  linhas.push(`### ${titulo}`, "", "| Entrada | Perfil | Alvo | Detalhe |", "|---|---|---|---|");
  for (const a of lista.slice(0, 200)) linhas.push(`| \`${a.chave.replace(/^src\/app\//, "")}\` | ${a.perfil} | ${a.alvo} | ${a.detalhe.replace(/\|/g, "\\|").slice(0, 200)} |`);
  linhas.push("");
}
if (naoCarregou.length) {
  linhas.push("### Módulos que não carregaram na bateria", "");
  for (const n of naoCarregou.slice(0, 50)) linhas.push(`- \`${n.chave}\`: ${n.erro.slice(0, 160)}`);
}
console.log(linhas.join("\n"));
