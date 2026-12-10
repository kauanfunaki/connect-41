import { NextResponse, type NextRequest } from "next/server";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { logAudit } from "@/lib/audit";
import { gerarPlanilhaDeTabelas, TIPO_DO_XLSX } from "@/lib/planilha/tabelaDoExcel";
import { empresasDosIndicadores, getIndicadoresRH } from "@/lib/indicadoresRH";
import { recorteDaEmpresaPedida } from "@/lib/indicadoresRHRecorte";
import { getRelatorioDistorcoes, getRelatorioFerias, getRelatorioPendencias, getRelatorioTreinamentos } from "@/lib/relatoriosRH";
import {
  csvDaTabela,
  filtrarDistorcoes,
  filtrarFerias,
  filtrarPendencias,
  filtrarTreinamentos,
  NOME_DO_RELATORIO,
  relatorioPedido,
  tabelaDasDistorcoes,
  tabelaDasFerias,
  tabelaDasPendencias,
  tabelaDosTreinamentos,
  type TabelaDoRelatorio,
} from "@/lib/desenvolvimento/relatoriosDePessoas";

export const dynamic = "force-dynamic";

/**
 * O "Exportar ▾" dos Indicadores de RH (09/12/2026, MEL-1280, X18 e D-IRH-1):
 * `?relatorio=inicio` são os números da tela de cima (o PDF segue na rota de
 * antes, /api/indicadores-rh/export); os relatórios de pessoas saem com o
 * recorte da tela (empresa, busca e situação). `?formato=csv|xlsx`. Mesmo
 * acesso da tela; Distorções só com a permissão de salário.
 */
export async function GET(req: NextRequest) {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !(await podeNoModulo(ctx, "gestao_indicadores_rh", "ver"))) {
    return NextResponse.json({ error: "Não encontrado" }, { status: 404 });
  }
  const p = req.nextUrl.searchParams;
  const formato = p.get("formato") === "csv" ? "csv" : "xlsx";
  const inicio = p.get("relatorio") === "inicio";
  const relatorio = relatorioPedido(p.get("relatorio") ?? undefined);
  const { empresaId, recorte } = recorteDaEmpresaPedida(p.get("empresa") ?? undefined, (await empresasDosIndicadores(ctx.tenantId)).map((e) => e.id));
  const filtro = empresaId ? { companyIds: [empresaId] } : {};
  const recorteDaTela = { busca: p.get("search") ?? "", situacao: p.get("situacao") ?? "" };

  let tabela: TabelaDoRelatorio;
  let nome: string;
  if (inicio) {
    const cartoes = await getIndicadoresRH(ctx, recorte);
    tabela = { colunas: [{ nome: "Métrica", tipo: "texto", largura: 40 }, { nome: "Valor", tipo: "texto", largura: 24 }], linhas: cartoes.map((c) => [c.label, c.value]) };
    nome = "Indicadores de RH";
  } else if (relatorio === "distorcoes") {
    const { permitido, rows } = await getRelatorioDistorcoes(ctx, filtro);
    if (!permitido) return NextResponse.json({ error: "Não encontrado" }, { status: 404 });
    tabela = tabelaDasDistorcoes(filtrarDistorcoes(rows, recorteDaTela));
    nome = NOME_DO_RELATORIO.distorcoes;
  } else if (relatorio === "treinamentos") {
    tabela = tabelaDosTreinamentos(filtrarTreinamentos(await getRelatorioTreinamentos(ctx, new Date(), filtro), recorteDaTela));
    nome = `Relatório de ${NOME_DO_RELATORIO.treinamentos.toLowerCase()}`;
  } else if (relatorio === "pendencias") {
    tabela = tabelaDasPendencias(filtrarPendencias(await getRelatorioPendencias(ctx, new Date(), filtro), recorteDaTela));
    nome = NOME_DO_RELATORIO.pendencias;
  } else {
    tabela = tabelaDasFerias(filtrarFerias(await getRelatorioFerias(ctx, new Date(), filtro), recorteDaTela));
    nome = `Relatório de ${NOME_DO_RELATORIO.ferias.toLowerCase()}`;
  }

  const arquivo = `${nome} - ${new Date().toISOString().slice(0, 10)}`;
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: inicio ? "gestao.exportacao.indicadores_rh" : "gestao.exportacao.relatorio_de_pessoas",
    metadata: { formato, relatorio: inicio ? "inicio" : relatorio, linhas: tabela.linhas.length, arquivo: `${arquivo}.${formato}`, ...(empresaId ? { empresaId } : {}) },
  });

  const disposicao = (ext: string) => `attachment; filename*=UTF-8''${encodeURIComponent(`${arquivo}.${ext}`)}`;
  if (formato === "csv") {
    return new NextResponse(csvDaTabela(tabela), { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": disposicao("csv"), "Cache-Control": "no-store" } });
  }
  const planilha = await gerarPlanilhaDeTabelas({
    abas: [{ aba: nome.slice(0, 31), tabela: nome, colunas: tabela.colunas, linhas: tabela.linhas, semLinhas: "Nenhuma linha neste recorte." }],
    filtros: [["Recorte", empresaId ? "A empresa escolhida na tela" : "Todas as empresas"], ["Linhas", String(tabela.linhas.length)]],
  });
  return new NextResponse(new Uint8Array(planilha), { headers: { "Content-Type": TIPO_DO_XLSX, "Content-Disposition": disposicao("xlsx"), "Cache-Control": "no-store" } });
}
