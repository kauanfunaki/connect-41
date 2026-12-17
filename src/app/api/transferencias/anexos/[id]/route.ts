import { NextRequest, NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit";
import { armazenamentoDoDrive } from "@/lib/drive/servidor";
import { respostaDoArquivoDoDrive } from "@/lib/drive/resposta";
import { anexoDaTransferencia } from "@/lib/transferencias/anexos";

// Abrir (`?ver=1`, só PDF e imagem) ou baixar um documento de uma transferência
// (17/12/2026, FUN-1421). Quem baixa é quem vê a transferência; o resto
// responde 404, sem dizer se o documento existe.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  const { id } = await params;
  const anexo = await anexoDaTransferencia(ctx, id);
  if (!anexo) return NextResponse.json({ error: "Documento não encontrado." }, { status: 404 });
  const conteudo = await armazenamentoDoDrive.abrirAnexo(anexo.fileUrl);
  if (!conteudo) return NextResponse.json({ error: "Arquivo não encontrado no armazenamento." }, { status: 404 });
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "handoff.attachment_download",
    entityType: "Handoff",
    entityId: anexo.handoff.id,
    metadata: { arquivo: anexo.fileName },
  });
  return respostaDoArquivoDoDrive(conteudo, { name: anexo.fileName, mimeType: anexo.mimeType }, req.nextUrl.searchParams.get("ver") === "1");
}
