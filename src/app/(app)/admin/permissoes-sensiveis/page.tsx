import { notFound, redirect } from "next/navigation";
import { getAuthContext, isFullWrite } from "@/lib/auth/context";

// "Campos sensíveis" virou a aba Dados sensíveis de Configurações › Permissões
// em 02/12/2026 (Ajustes Gerais 6C-2, FUN-962). Este endereço fica para os
// links antigos.
export default async function PermissoesSensiveisPage() {
  const ctx = await getAuthContext();
  if (!isFullWrite(ctx.role)) notFound();
  redirect("/admin/permissoes?aba=sensiveis");
}
