import type { UserRole } from "@/generated/prisma/enums";
import { isFullAccess } from "./papeis";

// "Todos os setores" no lugar da lista (02/12/2026, melhoria-974, item 8 da
// varredura de padrão visual). Quem vê o escritório inteiro — Super Admin,
// Administrador e Diretoria (`isFullAccess`) — aparecia com a lista de todos os
// setores marcados no cadastro: na Sua conta, na tabela de Usuários, na aba
// Acesso da pessoa e em Gestão › Coordenadores. A lista não dizia nada (o
// acesso é ao escritório inteiro, marcados ou não) e empurrava o resto da
// linha. A troca de contexto e o menu do perfil já diziam "Todos os setores";
// agora todas as telas dizem.
//
// Só o papel decide: quem tem todos os setores marcados sem o papel de acesso
// total não vê o setor que for criado amanhã, então continua com a lista.
//
// Puro (sem Prisma nem cabeçalho): roda no servidor e no cliente.

export const TODOS_OS_SETORES = "Todos os setores";

/** Se a pessoa vê todos os setores do escritório — o papel de acesso total. */
export function veTodosOsSetores(role: UserRole): boolean {
  return isFullAccess(role);
}

/**
 * Os setores da pessoa em texto corrido: "Todos os setores" para quem vê
 * todos; senão os nomes unidos por vírgula; sem nenhum, o `vazio`.
 */
export function rotuloDosSetores(role: UserRole, nomes: readonly string[], vazio = "—"): string {
  if (veTodosOsSetores(role)) return TODOS_OS_SETORES;
  return nomes.length ? nomes.join(", ") : vazio;
}
