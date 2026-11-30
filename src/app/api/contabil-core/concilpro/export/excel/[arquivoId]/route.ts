import { NextResponse } from "next/server";
import { idValido } from "@/lib/contabil-core/conciliacao/rotaDaRevisao";
import { arquivoParaBaixar, autorizarConcilpro, erroDoConcilpro, idDoCaminho, naoEncontrado, recusaDoConcilpro, semEmpresa } from "@/lib/contabil-core/concilpro/rotaDoConcilpro";
import { ARQUIVO_NAO_ENCONTRADO, TIPOS_DO_EXCEL, type TipoDoExcel } from "@/lib/contabil-core/concilpro/servico";
import { exportarExcel } from "@/lib/contabil-core/servidor/concilpro";

export const runtime = "nodejs";

// A planilha dos fornecedores de um Razão (Bloco D, Fase D3b, 30/11/2026): porte do `GET /export/excel/{id}`
// (`tipo` completo, em_aberto ou divergencias), com o cabeçalho azul e a largura 22 do original.

type Params = { params: Promise<{ arquivoId: string }> };

export async function GET(req: Request, { params }: Params) {
  const a = await autorizarConcilpro("ver");
  if (a.recusa) return a.recusa;
  const id = idDoCaminho((await params).arquivoId);
  const q = new URL(req.url).searchParams;
  const empresaId = idValido(q.get("empresa"));
  if (!empresaId) return semEmpresa();
  if (!id) return naoEncontrado(ARQUIVO_NAO_ENCONTRADO);
  const tipo = q.get("tipo") ?? "completo";
  if (!(TIPOS_DO_EXCEL as readonly string[]).includes(tipo)) return NextResponse.json({ error: "Tipo deve ser 'completo', 'em_aberto' ou 'divergencias'." }, { status: 422 });
  try {
    const r = await exportarExcel({ tenantId: a.ctx.tenantId, empresaId }, id, tipo as TipoDoExcel);
    if (!r.ok) return recusaDoConcilpro(r);
    return arquivoParaBaixar(r.valor);
  } catch (err) {
    return erroDoConcilpro("exportação em Excel", err, "Não deu para gerar a planilha. Tente de novo.");
  }
}
