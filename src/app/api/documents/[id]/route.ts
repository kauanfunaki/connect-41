import { NextRequest, NextResponse } from "next/server";
import { readFile } from "fs/promises";
import path from "path";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit";
import { canViewSensitiveField } from "@/lib/auth/sensitiveFields";
import { grupoSensivelDoDocumento } from "@/lib/documents";

const STORAGE_DIR = path.join(process.cwd(), "storage", "documents");

// A régua do sensível (ASO e atestado sempre; os demais pela flag) mora em
// src/lib/documents.ts, compartilhada com os Arquivos.

const CONTENT_TYPES: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  pdf: "application/pdf",
};

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) {
    return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  }

  const { id } = await params;
  const prisma = getPrisma();
  const document = await prisma.document.findFirst({ where: { id, tenantId: ctx.tenantId } });
  if (!document) {
    return NextResponse.json({ error: "Documento não encontrado." }, { status: 404 });
  }

  const requiredGroup = grupoSensivelDoDocumento(document.category, document.sensitive);
  if (requiredGroup) {
    const allowed = await canViewSensitiveField(ctx, requiredGroup);
    if (!allowed) {
      return NextResponse.json({ error: "Sem permissão para ver este documento." }, { status: 403 });
    }
  }

  // fileUrl é sempre "<tenantId>/<uuid>.<ext>" gravado por nós no upload — nunca
  // vem de input do usuário, então não há risco de path traversal aqui.
  const ext = document.fileUrl.split(".").pop() ?? "";
  const filePath = path.join(STORAGE_DIR, document.fileUrl);

  try {
    const buffer = await readFile(filePath);
    // A miniatura da imagem (DocumentsSection) pede esta mesma rota a cada vez
    // que a ficha abre: uma linha por pessoa e documento a cada 30 minutos basta
    // para dizer quem viu, sem encher a trilha. Sem parâmetro que pule o
    // registro — ele serviria para baixar sem deixar rastro.
    const recente = await prisma.auditLog
      .findFirst({
        where: {
          tenantId: ctx.tenantId,
          userId: ctx.userId,
          action: "drive.download.documento",
          createdAt: { gte: new Date(Date.now() - 30 * 60_000) },
          metadata: { path: "$.documentoId", equals: document.id },
        },
        select: { id: true },
      })
      .catch(() => null);
    if (!recente) await logAudit({
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      action: "drive.download.documento",
      metadata: { documentoId: document.id, categoria: document.category, sensivel: Boolean(requiredGroup), cadastro: document.entityType, cadastroId: document.entityId, arquivo: document.fileName },
    });
    return new NextResponse(buffer, {
      headers: {
        "Content-Type": CONTENT_TYPES[ext] ?? document.mimeType,
        "Content-Disposition": `attachment; filename="${encodeURIComponent(document.fileName)}"`,
        "Cache-Control": "private, max-age=0, must-revalidate",
      },
    });
  } catch {
    return NextResponse.json({ error: "Arquivo não encontrado no armazenamento." }, { status: 404 });
  }
}
