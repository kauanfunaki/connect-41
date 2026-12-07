import { NextRequest, NextResponse } from "next/server";
import { getPrisma } from "@/lib/prisma";
import { lerArquivoDoDocumento, recordClientDocumentView, respostaDoArquivoDoDocumento } from "@/lib/clientDocuments";
import { clientIp } from "@/lib/rateLimit";
import { hashParaProcurar, linkVigente } from "@/lib/envios/linkDoDocumento";

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  // Pelo hash do token, e só dentro do prazo (MEL-1157).
  const prisma = getPrisma();
  const hash = hashParaProcurar(token);
  const recipient = hash
    ? await prisma.clientDocumentRecipient.findUnique({
        where: { tokenHash: hash },
        include: { clientDocument: true },
      })
    : null;

  if (!recipient || !linkVigente(recipient) || recipient.clientDocument.status !== "PUBLISHED" || !recipient.clientDocument.fileUrl) {
    return NextResponse.json({ error: "Arquivo não encontrado." }, { status: 404 });
  }

  const doc = recipient.clientDocument;
  const conteudo = await lerArquivoDoDocumento(doc.fileUrl!);
  if (!conteudo) return NextResponse.json({ error: "Arquivo não encontrado no armazenamento." }, { status: 404 });

  await recordClientDocumentView({
    recipientId: recipient.id,
    action: "DOWNLOADED",
    ipAddress: clientIp(req),
    userAgent: req.headers.get("user-agent"),
    isFirstView: false,
  });
  return respostaDoArquivoDoDocumento(conteudo, { fileUrl: doc.fileUrl!, fileName: doc.fileName, mimeType: doc.mimeType });
}
