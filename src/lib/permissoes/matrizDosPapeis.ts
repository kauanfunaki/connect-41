// A matriz papel × capacidade da aba Papéis de Configurações › Permissões
// (02/12/2026, Ajustes Gerais 6C-2, FUN-962).
//
// Gerada das regras, e não escrita à mão: cada célula chama a função de
// `src/lib/auth/papeis.ts` (a mesma que `context.ts` reexporta e que as telas
// conferem no servidor) com um contexto de exemplo do papel. Se a regra mudar,
// a tabela muda junto — uma tabela escrita à mão mentiria no primeiro ajuste.
//
// Puro, sem banco: o teste roda sem Prisma.

import type { UserRole } from "@/generated/prisma/enums";
import {
  canActOnSector,
  canManageSector,
  canViewSector,
  isFullWrite,
  podeExcluir,
  podeExportar,
} from "@/lib/auth/papeis";
import type { AuthContext } from "@/lib/auth/context";
import { ROLE_LABELS } from "@/lib/roles";

/** Onde o papel tem a capacidade. */
export type AlcanceDoPapel = "todos" | "seus" | "nenhum";

export const ROTULO_DO_ALCANCE: Record<AlcanceDoPapel, string> = {
  todos: "Todos os setores",
  seus: "Nos setores dela",
  nenhum: "—",
};

export type ChaveDaCapacidade = "ver" | "agir" | "editar" | "excluir" | "exportar" | "configurar";

type Quem = Pick<AuthContext, "role" | "sectors" | "subscriptionReadOnly">;

/** Os setores de exemplo: a pessoa é do primeiro; o segundo é de outra equipe. */
const DELA = "setor-dela";
const DE_OUTRO = "setor-de-outro";

/**
 * O alcance de uma regra por setor: liberada fora dos setores da pessoa = todos;
 * só dentro = nos setores dela; em nenhum = —.
 */
function alcancePorSetor(role: UserRole, regra: (ctx: Quem, setor: string) => boolean): AlcanceDoPapel {
  const ctx: Quem = { role, sectors: [DELA], subscriptionReadOnly: false };
  if (regra(ctx, DE_OUTRO)) return "todos";
  if (regra(ctx, DELA)) return "seus";
  return "nenhum";
}

/** O alcance de uma regra que não olha setor: vale para o escritório inteiro, ou não vale. */
function alcanceDoEscritorio(liberado: boolean): AlcanceDoPapel {
  return liberado ? "todos" : "nenhum";
}

export const CAPACIDADES: readonly { chave: ChaveDaCapacidade; rotulo: string; alcance: (role: UserRole) => AlcanceDoPapel }[] = [
  { chave: "ver", rotulo: "Ver", alcance: (role) => alcancePorSetor(role, canViewSector) },
  { chave: "agir", rotulo: "Agir", alcance: (role) => alcancePorSetor(role, canActOnSector) },
  { chave: "editar", rotulo: "Criar e editar", alcance: (role) => alcancePorSetor(role, canManageSector) },
  {
    chave: "excluir",
    rotulo: "Excluir",
    alcance: (role) => alcanceDoEscritorio(podeExcluir({ role, subscriptionReadOnly: false })),
  },
  { chave: "exportar", rotulo: "Exportar", alcance: (role) => alcancePorSetor(role, podeExportar) },
  { chave: "configurar", rotulo: "Configurar o escritório", alcance: (role) => alcanceDoEscritorio(isFullWrite(role)) },
];

/** Na ordem do mais amplo para o mais restrito; a Diretoria por último, por ser só leitura. */
export const PAPEIS_DA_MATRIZ: readonly UserRole[] = ["SUPER_ADMIN", "ADMIN", "SECTOR_ADMIN", "SECTOR_USER", "READONLY"];

export type LinhaDaMatrizDePapeis = {
  role: UserRole;
  rotulo: string;
  celulas: { chave: ChaveDaCapacidade; alcance: AlcanceDoPapel }[];
};

export function matrizDosPapeis(): LinhaDaMatrizDePapeis[] {
  return PAPEIS_DA_MATRIZ.map((role) => ({
    role,
    rotulo: ROLE_LABELS[role],
    celulas: CAPACIDADES.map((c) => ({ chave: c.chave, alcance: c.alcance(role) })),
  }));
}
