import { NextResponse, type NextRequest } from "next/server";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { logAudit } from "@/lib/audit";
import { recusaDoFoco } from "@/lib/empresas/focoServidor";
import { formatoDaUrl } from "@/lib/bpo/arquivosDaNota";
import { arquivoDaNotaEmitida, notaEmitidaParaArquivo } from "@/lib/bpo/arquivosDaNotaServidor";

export const dynamic = "force-dynamic";

const MODULO = "bpo_notas_emitidas";

const erro = (mensagem: string, status: number) => NextResponse.json({ error: mensagem }, { status });

/**
 * O PDF ou o XML de uma nota das Notas emitidas (09/12/2026, MEL-1293):
 * `GET /api/notas-emitidas/{id}?formato=pdf|xml`. De onde vem cada arquivo:
 * src/lib/bpo/arquivosDaNota.ts.
 *
 * A régua é a da tela: o setor do módulo e o módulo ligado (fora disso, 404,
 * como a tela); a nota deste escritório e emitida pela empresa dela (id de
 * outro escritório, de nota de entrada ou inexistente, 404); com uma empresa
 * em foco, só a nota dela (403). Cada arquivo entregue vai para a Auditoria,
 * como os outros downloads (FUN-1111).
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return erro("Não autenticado.", 401);
  if (!(await podeNoModulo(ctx, MODULO, "ver"))) return erro("Não encontrado.", 404);

  const formato = formatoDaUrl(req.nextUrl.searchParams.get("formato"));
  if (!formato) return erro("Formato inválido: use pdf ou xml.", 400);

  const { id } = await params;
  const nota = await notaEmitidaParaArquivo(ctx.tenantId, id);
  if (!nota || !nota.daEmpresa) return erro("Nota não encontrada.", 404);
  // Uma empresa por vez no BPO: o arquivo sai pelo endereço, sem passar pela tela.
  const foraDoFoco = await recusaDoFoco(ctx, [nota.companyId]);
  if (foraDoFoco) return erro(foraDoFoco, 403);

  const r = await arquivoDaNotaEmitida(ctx.tenantId, nota, formato);
  if (!r.ok) return erro(r.erro, r.status);

  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: formato === "pdf" ? "financeiro.download.pdf_nota_emitida" : "financeiro.download.xml_nota_emitida",
    entityType: "FiscalDocument",
    entityId: nota.id,
    metadata: { companyId: nota.companyId, arquivo: r.nome, fonte: r.fonte, ...("link" in r ? { pelo: "link do Omie" } : {}) },
  });

  // O link que o servidor não busca (fora do omie.com.br): o navegador abre.
  // A tela pede em JSON (Accept) e abre numa aba; o endereço digitado redireciona.
  if ("link" in r) {
    if ((req.headers.get("accept") ?? "").includes("application/json")) return NextResponse.json({ link: r.link, nome: r.nome });
    return NextResponse.redirect(r.link, 302);
  }
  return new Response(r.bytes as Uint8Array<ArrayBuffer>, {
    status: 200,
    headers: {
      "Content-Type": r.tipo,
      "Content-Disposition": `attachment; filename="${r.nome}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
