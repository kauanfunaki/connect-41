// Mandar um PDF ao cliente pelo portal (18/12/2026, Contábil onda 2): o mesmo
// caminho dos envios da central de Solicitações (`ClientDocument`). O envio já
// nasce publicado: aparece em Portal › Envios da empresa e, quando pede aceite,
// o cliente aceita por lá (o aceite eletrônico com nome, data e IP de
// `recordClientDocumentSignature`). Nenhum e-mail sai daqui (premissa: o lote
// não dispara e-mails para a carteira inteira; quem quiser avisar manda pelo
// envio, em Solicitações › Envios).

import "server-only";
import { getPrisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { sanitizeDocumentHtml, saveClientDocumentBytes } from "@/lib/clientDocuments";

const escapar = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Os parágrafos do texto em HTML simples, para o corpo do envio. */
export function htmlDosParagrafos(texto: string): string {
  return texto
    .split(/\n{2,}|\r\n\r\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${escapar(p).replace(/\r?\n/g, "<br>")}</p>`)
    .join("");
}

export async function publicarPdfNoPortal(input: {
  tenantId: string;
  userId: string;
  companyId: string;
  titulo: string;
  corpo: string;
  pdf: { nome: string; bytes: Uint8Array };
  pedeAceite: boolean;
}): Promise<{ id: string }> {
  const arquivo = await saveClientDocumentBytes(input.tenantId, { nome: input.pdf.nome, mime: "application/pdf", bytes: Buffer.from(input.pdf.bytes) });
  const agora = new Date();
  const doc = await getPrisma().clientDocument.create({
    data: {
      tenantId: input.tenantId,
      companyId: input.companyId,
      title: input.titulo.slice(0, 180),
      bodyHtml: sanitizeDocumentHtml(htmlDosParagrafos(input.corpo)),
      fileName: arquivo.fileName,
      fileUrl: arquivo.fileUrl,
      mimeType: arquivo.mimeType,
      fileSize: arquivo.fileSize,
      requiresSignature: input.pedeAceite,
      status: "PUBLISHED",
      publishedAt: agora,
      createdById: input.userId,
    },
    select: { id: true },
  });
  await logAudit({ tenantId: input.tenantId, userId: input.userId, action: "clientDocument.create", entityType: "ClientDocument", entityId: doc.id, metadata: { title: input.titulo, companyId: input.companyId } });
  await logAudit({ tenantId: input.tenantId, userId: input.userId, action: "clientDocument.publish", entityType: "ClientDocument", entityId: doc.id });
  return doc;
}
