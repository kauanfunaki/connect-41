import type { ReactNode } from "react";
import { redirecionarSeSlugAntigo } from "@/lib/tenants/slugAnteriorServidor";

/**
 * O link público de pedido com o slug antigo do escritório (08/12/2026,
 * MIG-1195): redireciona (308) para o de agora, com o assunto e a query — ver
 * `src/lib/tenants/slugAnterior.ts`. O resto é da página do assunto.
 */
export default async function PedidoDoEscritorioLayout({ children, params }: { children: ReactNode; params: Promise<{ slug: string }> }) {
  await redirecionarSeSlugAntigo("pedido", (await params).slug);
  return children;
}
