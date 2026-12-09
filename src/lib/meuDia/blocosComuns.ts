// O que os blocos de ação do Meu dia têm em comum (02/12/2026, FUN-948): a
// linha, os dados do bloco, a carteira da pessoa e os rótulos. Separado de
// blocosServidor.ts no 2C-2, quando as consultas dos setores ganharam arquivo
// próprio (blocosDoDp.ts, blocosDosSetores.ts…).

import { cache } from "react";
import { getPrisma } from "@/lib/prisma";
import type { AuthContext } from "@/lib/auth/context";
import { setoresDoModulo } from "@/lib/modules";
import { addDaysToKey, weekdayLabel } from "@/lib/agenda";
import { nomeExibicao } from "@/lib/companyName";
import type { TomDoSelo } from "@/components/ui/Selo";

/** Quantas linhas cada bloco de ação mostra; o resto fica no "+N" e no destino. */
export const POR_BLOCO_DE_ACAO = 6;

/** Uma linha de bloco de ação: o que é, de quem, quanto, a situação e o botão da ação. */
export type LinhaDeAcao = {
  id: string;
  titulo: string;
  detalhe: string;
  /** À direita: o valor, a data ou a quantidade. */
  valor?: string;
  selo?: { texto: string; tom: TomDoSelo };
  /**
   * Para onde a linha leva e o botão da ação. Sem eles, a linha só informa —
   * os aniversários e as ausências da galeria do Meu dia (07/12/2026).
   */
  href?: string;
  acao?: string;
};

export type DadosDoBlocoDeAcao = {
  linhas: LinhaDeAcao[];
  total: number;
  /** A tela onde o bloco inteiro se resolve. */
  verTodas: { href: string; rotulo: string };
  /** A frase do bloco vazio — diferente para quem não tem carteira. */
  vazio: string;
};

/**
 * A carteira da pessoa num setor: as empresas em que ela é a responsável pelo
 * serviço do setor (CompanyService ativo — a "Carteira do BPO" usa o mesmo).
 * Com mais de um responsável por setor (09/12/2026, MEL-1283), qualquer um
 * deles tem a empresa na carteira. Uma leitura por requisição e setores.
 */
export const carteira = cache(async (tenantId: string, userId: string, setores: string): Promise<string[]> => {
  const linhas = await getPrisma().companyServiceResponsible.findMany({
    where: { tenantId, userId, service: { status: "ACTIVE", sectorCode: { in: setores.split(",") } } },
    select: { service: { select: { companyId: true } } },
    take: 2000,
  });
  return [...new Set(linhas.map((l) => l.service.companyId))];
});

export async function carteiraDoModulo(ctx: AuthContext, modulo: string, setorDoCatalogo: string): Promise<string[]> {
  const setores = (await setoresDoModulo(ctx.tenantId, modulo)) ?? [setorDoCatalogo];
  return carteira(ctx.tenantId, ctx.userId, [...setores].sort().join(","));
}

export const SEM_CARTEIRA = "Você não é responsável por nenhuma empresa neste setor.";

/** "Hoje", "Amanhã" ou "Qui, 03/12". */
export function rotuloDoDia(dia: string, hojeKey: string): string {
  if (dia === hojeKey) return "Hoje";
  if (dia === addDaysToKey(hojeKey, 1)) return "Amanhã";
  return `${weekdayLabel(dia)}, ${dia.slice(8, 10)}/${dia.slice(5, 7)}`;
}

export const empresaDe = (c: { name: string; displayName: string | null }) => nomeExibicao(c);
export const CAMPOS_DA_EMPRESA = { select: { name: true, displayName: true } } as const;
