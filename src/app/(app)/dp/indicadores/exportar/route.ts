import { NextResponse, type NextRequest } from "next/server";
import { logAudit } from "@/lib/audit";
import { dadosDoRelatorioMontado, empresaParaOPainel, indicadoresDaEmpresa } from "@/lib/dp2/indicadoresServidor";
import { COLUNAS_DOS_INDICADORES, planilhaDosIndicadores } from "@/lib/dp2/indicadores";
import { descreverFiltros, lerPedido, montarRelatorio, pedidoSemValores, planilhaDoRelatorio } from "@/lib/dp2/relatorioMontado";
import { TEXTO_DO_SALARIO_RESTRITO } from "@/lib/dp2/salarioRestrito";
import { hojeIso } from "@/lib/datas/calendario";
import { csvDaTabela, type TabelaDoRelatorio } from "@/lib/desenvolvimento/relatoriosDePessoas";

export const dynamic = "force-dynamic";

const TIPO_DO_XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/**
 * O "Exportar ▾" de DP › Indicadores e relatórios (09/12/2026, MEL-1280, X18):
 * um por aba — `?aba=custos` (os indicadores dos meses fechados) ou
 * `?aba=relatorio` (o relatório montado, com as colunas e os filtros do
 * endereço) —, em Excel ou CSV (`?formato=`). Era "Baixar em Excel" duas
 * vezes na tela, com conteúdos diferentes. O Excel é o mesmo das rotas de
 * antes; o salário restrito vale igual: os custos não saem, o relatório sai
 * sem as colunas de valor (08/12/2026, BUG-1273).
 */
export async function GET(req: NextRequest) {
  const url = req.nextUrl;
  const acesso = await empresaParaOPainel(url.searchParams.get("empresa"));
  if ("erro" in acesso) return NextResponse.json({ error: acesso.erro }, { status: acesso.status });
  const formato = url.searchParams.get("formato") === "csv" ? "csv" : "xlsx";
  const aba = url.searchParams.get("aba") === "relatorio" ? "relatorio" : "custos";
  const tenantId = acesso.ctx.tenantId!;

  let nome: string;
  let tabela: TabelaDoRelatorio;
  let planilha: () => Promise<Buffer>;
  if (aba === "custos") {
    if (acesso.restrito) return NextResponse.json({ error: TEXTO_DO_SALARIO_RESTRITO[acesso.restrito] }, { status: 403 });
    const meses = await indicadoresDaEmpresa(tenantId, acesso.empresa.id);
    if (meses.length === 0) return NextResponse.json({ error: "A empresa não tem competência mensal fechada." }, { status: 404 });
    nome = `Custos da folha - ${acesso.empresa.nome}`;
    tabela = {
      colunas: [
        { nome: "Competência", tipo: "mes" },
        ...COLUNAS_DOS_INDICADORES.map((c) => ({ nome: c.titulo, tipo: c.formato === "moeda" ? ("reais" as const) : c.formato === "inteiro" ? ("inteiro" as const) : ("decimal" as const) })),
      ],
      linhas: meses.map((m) => [m.competencia, ...COLUNAS_DOS_INDICADORES.map((c) => (c.formato === "moeda" ? Math.round(Number(m[c.chave]) * 100) : Number(m[c.chave])))]),
    };
    planilha = () => planilhaDosIndicadores(`Indicadores da folha · ${acesso.empresa.nome}`, meses);
  } else {
    // Cada nome do endereço com todos os seus valores, por Object.fromEntries (um "__proto__" vira chave comum).
    const parametros: Record<string, string[]> = Object.fromEntries([...new Set(url.searchParams.keys())].map((k) => [k, url.searchParams.getAll(k)]));
    const pedido = acesso.restrito ? pedidoSemValores(lerPedido(parametros)) : lerPedido(parametros);
    const d = await dadosDoRelatorioMontado(tenantId, acesso.empresa.id, pedido, hojeIso());
    const relatorio = montarRelatorio(d.pessoas, { ...pedido, competencia: d.competencia }, new Map(d.rubricas.map((r) => [r.codigo, r.nome])));
    const filtros = descreverFiltros(pedido, {
      competencia: d.competencias.find((c) => c.chave === d.competencia)?.nome ?? null,
      centroDeCusto: d.centrosDeCusto.find((c) => c.id === pedido.centroDeCusto)?.nome ?? null,
      funcao: d.funcoes.find((f) => f.id === pedido.funcao)?.nome ?? null,
    });
    nome = `Relatório de colaboradores - ${acesso.empresa.nome}`;
    tabela = {
      colunas: relatorio.colunas.map((c) => ({ nome: c.titulo, tipo: c.formato === "moeda" ? ("reais" as const) : c.formato === "data" ? ("data" as const) : c.formato === "numero" ? ("decimal" as const) : ("texto" as const) })),
      linhas: relatorio.linhas.map((l) => l.map((v, i) => (v !== null && relatorio.colunas[i].formato === "moeda" ? Math.round(Number(v) * 100) : v))),
    };
    planilha = () => planilhaDoRelatorio(`Relatório de colaboradores · ${acesso.empresa.nome}`, filtros, relatorio);
  }

  await logAudit({
    tenantId,
    userId: acesso.ctx.userId,
    action: "folha.exportacao_indicadores",
    metadata: { formato, aba, empresaId: acesso.empresa.id, linhas: tabela.linhas.length, arquivo: `${nome}.${formato}` },
  });

  const disposicao = `attachment; filename*=UTF-8''${encodeURIComponent(`${nome}.${formato}`)}`;
  if (formato === "csv") {
    return new NextResponse(csvDaTabela(tabela), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": disposicao, "Cache-Control": "no-store" } });
  }
  return new NextResponse(new Uint8Array(await planilha()), { headers: { "Content-Type": TIPO_DO_XLSX, "Content-Disposition": disposicao, "Cache-Control": "no-store" } });
}
