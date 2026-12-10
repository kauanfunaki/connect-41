// A empresa nas filas do escritório (09/12/2026, MEL-1280, escolha X13 da
// página de opções do DP): Horas extras e Escalas mostram todas as empresas
// do alcance de quem abre, com a coluna Empresa e a Empresa no Filtros, que
// começa pela empresa em foco (a da faixa "Trabalhando em"). "Todas as
// empresas" é uma opção do Filtros (`?empresa=todas`).
//
// A empresa da pessoa é a da ficha; sem ela, a do contrato no DP — a mesma
// regra das telas do DP (src/lib/dp/irParaODpServidor.ts).

import type { AuthContext } from "@/lib/auth/context";
import { getPrisma } from "@/lib/prisma";
import { nomeExibicao } from "@/lib/companyName";
import { lerEmpresaEmFoco, podeUsarOFoco } from "@/lib/empresas/focoServidor";
import type { CampoDeFiltro, OpcaoDeFiltro } from "@/components/shared/FiltrosDaTela";

export const TODAS_AS_EMPRESAS = "todas";

export type FocoDaFila = { companyId: string; nome: string } | null;

/** A empresa em foco, se quem abre usa o foco. */
export async function focoDaFila(ctx: AuthContext): Promise<FocoDaFila> {
  if (!(await podeUsarOFoco(ctx))) return null;
  const foco = await lerEmpresaEmFoco(ctx);
  return foco ? { companyId: foco.companyId, nome: foco.nome } : null;
}

/** A empresa que a fila mostra: a da URL, a do foco sem nada na URL, ou nenhuma (todas). */
export function empresaDaFila(daUrl: string | undefined, foco: FocoDaFila): string | null {
  if (daUrl === TODAS_AS_EMPRESAS) return null;
  if (daUrl) return daUrl;
  return foco?.companyId ?? null;
}

/** A empresa da pessoa: a da ficha, ou a do contrato no DP. */
export function empresaDaPessoa(p: { currentCompanyId: string | null; dp2Vinculo?: { companyId: string } | null }): string | null {
  return p.currentCompanyId ?? p.dp2Vinculo?.companyId ?? null;
}

/** O filtro do Prisma pela empresa da pessoa (a mesma regra de `empresaDaPessoa`). */
export function ondeAPessoaEstaNaEmpresa(companyId: string) {
  return { OR: [{ currentCompanyId: companyId }, { currentCompanyId: null, dp2Vinculo: { companyId } }] };
}

/** Os nomes das empresas, para a coluna e o Filtros. */
export async function nomesDasEmpresas(tenantId: string, ids: readonly string[]): Promise<Map<string, { nome: string; logoUrl: string | null; number: number }>> {
  const unicos = [...new Set(ids.filter(Boolean))];
  if (unicos.length === 0) return new Map();
  const empresas = await getPrisma().company.findMany({
    where: { tenantId, id: { in: unicos } },
    select: { id: true, name: true, displayName: true, logoUrl: true, number: true },
  });
  return new Map(empresas.map((e) => [e.id, { nome: nomeExibicao(e), logoUrl: e.logoUrl, number: e.number }]));
}

/**
 * O campo Empresa do Filtros: com foco, o padrão é a empresa em foco e
 * "Todas as empresas" é uma opção; sem foco, o padrão já é todas.
 */
export function campoDaEmpresa(nomes: ReadonlyMap<string, { nome: string }>, foco: FocoDaFila, contagem?: ReadonlyMap<string, number>): CampoDeFiltro {
  const opcoes: OpcaoDeFiltro[] = [...nomes.entries()]
    .map(([id, e]) => ({ value: id, label: e.nome, n: contagem?.get(id) }))
    .sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
  if (foco && !nomes.has(foco.companyId)) opcoes.unshift({ value: foco.companyId, label: foco.nome, n: 0 });
  if (!foco) return { chave: "empresa", rotulo: "Empresa", vazioLabel: "Todas as empresas", opcoes, tambemTira: ["pessoa"] };
  return { chave: "empresa", rotulo: "Empresa", padrao: foco.companyId, opcoes: [{ value: TODAS_AS_EMPRESAS, label: "Todas as empresas" }, ...opcoes], tambemTira: ["pessoa"] };
}
