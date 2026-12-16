// Compartilhar um item do Apoio com outros setores (16/12/2026, FUN-1369,
// pedido do Kauan): uma senha, uma pasta de fluxos ou um manual continua sendo
// de um setor só, e os setores da lista também veem, sem editar nem excluir.
//
// Puro, sem banco: as telas de cliente importam daqui. É o lugar único da regra
// de quem alcança um item do Apoio; as telas, as ações, os anexos, a
// apresentação e a Ceci perguntam aqui.
//
// - Ver: quem alcança o setor dono, ou um dos setores da lista.
// - Editar e excluir: a regra de sempre, pelo setor DONO. A lista não dá poder.
// - Compartilhar e tirar: quem coordena o setor dono.

import type { AuthContext } from "@/lib/auth/context";
import { canActOnSector, canManageSector, canViewSector } from "@/lib/auth/papeis";

type Quem = Pick<AuthContext, "role" | "sectors" | "subscriptionReadOnly">;

export type TipoDoApoio = "senha" | "fluxos" | "manual";

export const ROTULO_DO_TIPO: Record<TipoDoApoio, string> = {
  senha: "a senha",
  fluxos: "a pasta de fluxos",
  manual: "o manual",
};

export type ItemDoApoio = {
  /** O setor dono. */
  sectorCode: string;
  /** Os outros setores que também veem. */
  compartilhadoCom: readonly string[];
};

/** Os códigos dos setores, das linhas do banco (`compartilhamentos`). */
export function setoresDasLinhas(linhas: readonly { sectorCode: string }[] | null | undefined): string[] {
  return (linhas ?? []).map((l) => l.sectorCode);
}

/**
 * A pessoa alcança o item? `regua`: "agir" nas senhas, que a Diretoria não
 * abre; "ver" nos fluxos e nos manuais (a mesma régua das telas do Apoio).
 */
export function alcancaOItem(ctx: Quem, item: ItemDoApoio, regua: "agir" | "ver"): boolean {
  const alcanca = regua === "ver" ? canViewSector : canActOnSector;
  return alcanca(ctx, item.sectorCode) || item.compartilhadoCom.some((s) => alcanca(ctx, s));
}

/** Compartilhar e tirar: só quem coordena o setor dono. */
export function podeCompartilharDoSetor(ctx: Quem, setorDono: string): boolean {
  return canManageSector(ctx, setorDono);
}

/** O filtro dos itens que a tela de um setor mostra: os dele e os compartilhados com ele. */
export function ondeNoSetor(setor: string) {
  return { OR: [{ sectorCode: setor }, { compartilhamentos: { some: { sectorCode: setor } } }] };
}

/** O mesmo, para vários setores de uma vez (a busca da Ceci nos manuais). */
export function ondeNosSetores(setores: readonly string[]) {
  const lista = [...setores];
  return { OR: [{ sectorCode: { in: lista } }, { compartilhamentos: { some: { sectorCode: { in: lista } } } }] };
}

/**
 * Os setores que ficam de verdade, do que a tela mandou: só setor ativo do
 * escritório, sem o dono e sem repetição. O que sobra cai calado (o setor
 * desativado com a janela aberta).
 */
export function setoresValidos(pedidos: readonly unknown[], ativos: readonly string[], dono: string): string[] {
  const pode = new Set(ativos);
  return [...new Set(pedidos.filter((s): s is string => typeof s === "string" && s !== dono && pode.has(s)))];
}
