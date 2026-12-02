import type { TomDoSelo } from "@/components/ui/Selo";
import type { ManagementMode, SubscriptionStatus } from "@/generated/prisma/enums";

// Os rótulos do cartão da lista de Workspaces (escolha 9A dos Ajustes de
// 15/10), também na capa do detalhe do Workspace e da Empresa (Ajustes Gerais
// 6B, 02/12/2026). Puros: servem a componente de cliente.

/** Os tons das situações da assinatura, os mesmos de Administração › Assinaturas. */
export const TOM_DA_ASSINATURA: Record<SubscriptionStatus, TomDoSelo> = {
  ACTIVE: "sucesso",
  TRIAL: "marca",
  PAST_DUE: "perigo",
  CANCELED: "neutro",
};

export const MODO_DO_WORKSPACE: Record<ManagementMode, string> = { MANAGED: "Gerenciado", SELF_SERVICE: "Autoatendimento" };

export const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

/** "starter" → "Starter": o `plan` antigo do tenant é um código em minúsculas. */
export const nomeDoPlano = (nome: string) => nome.charAt(0).toUpperCase() + nome.slice(1);
