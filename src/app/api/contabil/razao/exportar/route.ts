import { NextResponse, type NextRequest } from "next/server";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { logAudit } from "@/lib/audit";
import { competenciaValida } from "@/lib/financeiro/periodo";
import { txtDaDominio, xlsxDaDominio } from "@/lib/financeiro/dominio/planilha";
import { contentDispositionDeAnexo } from "@/lib/drive/zip";
import { empresaContabilVisivel } from "@/lib/contabil/servidor";
import { exportacaoDoMes } from "@/lib/contabil/razao/servidor";

export const dynamic = "force-dynamic";

/**
 * O arquivo de importação da Domínio com os lotes do razão próprio no mês
 * (18/12/2026, FUN-893): o "suporte à Domínio" da onda 3, até o fim dos testes
 * dos setores. Os lotes com conta sem código reduzido ficam fora — a tela avisa
 * antes de baixar.
 */
export async function GET(req: NextRequest) {
  const auth = await getAuthContext();
  const naoAchou = () => NextResponse.json({ error: "Não encontrado." }, { status: 404 });
  if (!auth.tenantId || !(await podeNoModulo(auth, "contabil_lancamentos", "ver"))) return naoAchou();
  const p = req.nextUrl.searchParams;
  const mes = competenciaValida(p.get("mes") ?? undefined);
  const formato = p.get("formato") === "txt" ? "txt" : "xlsx";
  const id = p.get("empresa") ?? "";
  if (!mes || !/^[0-9a-f-]{36}$/i.test(id)) return naoAchou();
  const empresa = await empresaContabilVisivel(auth, id);
  if (!empresa) return naoAchou();
  const e = await exportacaoDoMes(auth.tenantId, empresa.id, empresa.baseId, mes);
  if (!e.linhas.length) return NextResponse.json({ error: "Nenhum lote para exportar no mês." }, { status: 409 });
  const corpo = formato === "txt" ? txtDaDominio(e.linhas) : await xlsxDaDominio(e.linhas);
  await logAudit({
    tenantId: auth.tenantId, userId: auth.userId, action: "contabil.razao.exportado", entityType: "ContabilLote", entityId: empresa.id,
    metadata: { mes, formato, lotes: e.lotesExportados, foraDoArquivo: e.lotesFora.length },
  });
  return new Response(new Uint8Array(corpo), {
    headers: {
      "Content-Type": formato === "txt" ? "text/plain; charset=iso-8859-1" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": contentDispositionDeAnexo(`razao_dominio_${empresa.cnpj || "empresa"}_${mes}.${formato}`),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
