import { getPrisma } from "@/lib/prisma";
import { validoAte } from "./linkDoDocumento";

// Os links de documento de antes de 07/12/2026 (MEL-1157): o token em claro
// passa para o hash, e o texto sai do banco. O link continua abrindo, agora com
// prazo, contado a partir desta passagem (LINK_DE_DOCUMENTO_VALIDADE_DIAS).
//
// Roda quando o servidor de produção sobe (src/instrumentation.ts), em segundo
// plano, e pelo scripts/seguranca/recifrar-segredos.ts. Pega também a linha que
// o código anterior criou entre a migration e o deploy. SHA2(token, 256) do
// MySQL dá o mesmo hexadecimal do `hashDoToken` (o token é ASCII).

export async function hashearTokensAntigos(opcoes: { aplicar: boolean; agora?: Date }): Promise<{ emTexto: number; passados: number }> {
  const prisma = getPrisma();
  const emTexto = await prisma.clientDocumentRecipient.count({ where: { token: { not: null } } });
  if (!opcoes.aplicar || emTexto === 0) return { emTexto, passados: 0 };
  const prazo = validoAte(opcoes.agora ?? new Date());
  const passados = await prisma.$executeRaw`
    UPDATE client_document_recipients
       SET tokenHash = SHA2(token, 256), expiresAt = COALESCE(expiresAt, ${prazo}), token = NULL
     WHERE token IS NOT NULL`;
  return { emTexto, passados };
}
