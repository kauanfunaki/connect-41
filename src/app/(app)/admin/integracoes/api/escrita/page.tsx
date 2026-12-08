import { redirect } from "next/navigation";

/**
 * O endereço do módulo "API (escrita)" (07/12/2026, FUN-1161). A escrita chega
 * na fase 2, e as chaves são as mesmas: leva à tela das chaves.
 */
export default function EscritaDaApiPage() {
  redirect("/admin/integracoes/api");
}
