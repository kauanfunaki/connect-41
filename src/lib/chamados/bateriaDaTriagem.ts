// O relatório da bateria da triagem (02/12/2026, TES-982): a parte pura do
// roteiro scripts/bateria-triagem.ts, que passa os casos pela classificação real.
import { formatInstantDateTime } from "@/lib/format";
import { caminhoDaCategoria } from "./catalogo";

/** Um caso rodado: a categoria esperada (o nome da folha), a descrição usada e o que a IA devolveu. */
export type Resultado = { esperada: string; descricao: string; obtida: string | null; motivo: string; falha: string | null };

/** O relatório em Markdown: o resumo, a tabela por categoria e os erros com a descrição usada. */
export function montarRelatorio(resultados: Resultado[], cats: { id: string; name: string; parentId: string | null }[], puladas: string[]): string {
  const caminho = (nome: string) => { const c = cats.find(x => x.name === nome); return c ? caminhoDaCategoria(cats, c.id) : nome; };
  const acertou = (r: Resultado) => r.obtida === caminho(r.esperada);
  const total = resultados.length, certos = resultados.filter(acertou).length, falhas = resultados.filter(r => r.falha).length;
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
  const linhas: string[] = [
    `# Bateria da triagem dos chamados — ${formatInstantDateTime(new Date())}`,
    "",
    `- Casos: **${total}**; acertos: **${certos}** (${pct(certos, total)}); sem categoria: ${resultados.filter(r => !r.obtida && !r.falha).length}; falhas da IA: ${falhas}.`,
    ...(puladas.length ? [`- Categorias dos casos que não existem neste banco (puladas): ${puladas.join(", ")}.`] : []),
    "",
    "## Por categoria",
    "",
    "| Categoria esperada | Casos | Acertos | Taxa | Para onde foram os erros |",
    "| --- | ---: | ---: | ---: | --- |",
  ];
  const porCategoria = new Map<string, Resultado[]>();
  for (const r of resultados) porCategoria.set(r.esperada, [...(porCategoria.get(r.esperada) ?? []), r]);
  for (const [nome, rs] of porCategoria) {
    const ok = rs.filter(acertou).length;
    const destinos = rs.filter(r => !acertou(r)).map(r => r.falha ? "falha" : r.obtida ?? "sem categoria");
    linhas.push(`| ${caminho(nome)} | ${rs.length} | ${ok} | ${pct(ok, rs.length)} | ${destinos.join("; ") || "—"} |`);
  }
  const erros = resultados.filter(r => !acertou(r));
  linhas.push("", "## Os casos em que a IA errou", "");
  if (!erros.length) linhas.push("Nenhum.");
  for (const r of erros) {
    linhas.push(`- **Esperada:** ${caminho(r.esperada)} · **IA:** ${r.falha ? `falha (${r.falha})` : r.obtida ?? "sem categoria"}`, `  - Descrição: ${r.descricao}`, ...(r.motivo ? [`  - Motivo da IA: ${r.motivo}`] : []));
  }
  return `${linhas.join("\n")}\n`;
}
