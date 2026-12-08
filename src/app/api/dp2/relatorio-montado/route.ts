import { NextResponse } from "next/server";
import { dadosDoRelatorioMontado, empresaParaOPainel } from "@/lib/dp2/indicadoresServidor";
import { descreverFiltros, lerPedido, montarRelatorio, pedidoSemValores, planilhaDoRelatorio } from "@/lib/dp2/relatorioMontado";
import { hojeIso } from "@/lib/datas/calendario";

export const dynamic = "force-dynamic";

// O relatório montado pelo DP em Excel (01/12/2026, funcionalidade-865): as
// colunas e os filtros vêm no endereço, os mesmos da tela.
export async function GET(req: Request) {
  const url = new URL(req.url);
  const acesso = await empresaParaOPainel(url.searchParams.get("empresa"));
  if ("erro" in acesso) return NextResponse.json({ error: acesso.erro }, { status: acesso.status });
  // Cada nome do endereço com todos os seus valores. Montado por Object.fromEntries:
  // um parâmetro "__proto__" vira chave comum, sem mexer no protótipo (MEL-1270).
  const parametros: Record<string, string[]> = Object.fromEntries([...new Set(url.searchParams.keys())].map((k) => [k, url.searchParams.getAll(k)]));
  // Com o salário restrito, as colunas de valor saem (08/12/2026, BUG-1273; a regra em src/lib/dp2/salarioRestrito.ts).
  const pedido = acesso.restrito ? pedidoSemValores(lerPedido(parametros)) : lerPedido(parametros);
  const d = await dadosDoRelatorioMontado(acesso.ctx.tenantId!, acesso.empresa.id, pedido, hojeIso());
  const relatorio = montarRelatorio(d.pessoas, { ...pedido, competencia: d.competencia }, new Map(d.rubricas.map((r) => [r.codigo, r.nome])));
  const filtros = descreverFiltros(pedido, {
    competencia: d.competencias.find((c) => c.chave === d.competencia)?.nome ?? null,
    centroDeCusto: d.centrosDeCusto.find((c) => c.id === pedido.centroDeCusto)?.nome ?? null,
    funcao: d.funcoes.find((f) => f.id === pedido.funcao)?.nome ?? null,
  });
  const planilha = await planilhaDoRelatorio(`Relatório de colaboradores · ${acesso.empresa.nome}`, filtros, relatorio);
  return new NextResponse(new Uint8Array(planilha), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(`Relatório de colaboradores - ${acesso.empresa.nome}.xlsx`)}`,
      "Cache-Control": "no-store",
    },
  });
}
