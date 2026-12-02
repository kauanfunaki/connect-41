// Telefone brasileiro na forma E.164. Morava em `src/lib/chatwoot/linking.ts`
// até 02/12/2026 (MIG-967, retirada do Chatwoot): o link do teste do
// Recrutamento usa, e não tem nada de Chatwoot.

/**
 * Normalização E.164 simplificada para números brasileiros — não tenta ser uma
 * libphonenumber completa. Remove tudo que não é dígito; se já começa com 55 e
 * tem 12-13 dígitos, assume que já é BR com DDI; se tem 10-11 dígitos, prefixa
 * +55. Número de outro país fica sem normalizar (devolve null): comparar
 * literal seria enganoso.
 */
export function normalizePhoneBR(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 0) return null;

  if (digits.startsWith("55") && (digits.length === 12 || digits.length === 13)) {
    return `+${digits}`;
  }
  if (digits.length === 10 || digits.length === 11) {
    return `+55${digits}`;
  }
  return null;
}
