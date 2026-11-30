import { NextResponse } from "next/server";
import { idValido } from "@/lib/contabil-core/conciliacao/rotaDaRevisao";
import { arquivoParaBaixar, autorizarConcilpro, erroDoConcilpro, idDoCaminho, naoEncontrado, recusaDoConcilpro, semEmpresa } from "@/lib/contabil-core/concilpro/rotaDoConcilpro";
import { ARQUIVO_NAO_ENCONTRADO, FORMATOS_DOS_LANCAMENTOS, type FormatoDosLancamentos } from "@/lib/contabil-core/concilpro/servico";
import { exportarLancamentos } from "@/lib/contabil-core/servidor/concilpro";

export const runtime = "nodejs";

// Os lançamentos de um Razão no layout de importação contábil (Bloco D, Fase D3b, 30/11/2026): porte do
// `GET /export/lancamentos/{id}` (`formato` xlsx, csv ou txt; o TXT sem cabeçalho e com o valor brasileiro).

type Params = { params: Promise<{ arquivoId: string }> };

export async function GET(req: Request, { params }: Params) {
  const a = await autorizarConcilpro("ver");
  if (a.recusa) return a.recusa;
  const id = idDoCaminho((await params).arquivoId);
  const q = new URL(req.url).searchParams;
  const empresaId = idValido(q.get("empresa"));
  if (!empresaId) return semEmpresa();
  if (!id) return naoEncontrado(ARQUIVO_NAO_ENCONTRADO);
  const formato = q.get("formato") ?? "xlsx";
  if (!(FORMATOS_DOS_LANCAMENTOS as readonly string[]).includes(formato)) return NextResponse.json({ error: "Formato deve ser 'xlsx', 'csv' ou 'txt'." }, { status: 422 });
  try {
    const r = await exportarLancamentos({ tenantId: a.ctx.tenantId, empresaId }, id, formato as FormatoDosLancamentos);
    if (!r.ok) return recusaDoConcilpro(r);
    return arquivoParaBaixar(r.valor);
  } catch (err) {
    return erroDoConcilpro("exportação dos lançamentos", err, "Não deu para gerar o arquivo. Tente de novo.");
  }
}
