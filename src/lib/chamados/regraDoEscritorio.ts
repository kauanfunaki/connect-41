// A regra do escritório para os chamados (04/12/2026, Ajustes Gerais 2, ponto
// 13, alternativa A, FUN-1071): quem pode abrir e quem vê os chamados de um
// setor. Uma regra só, para o escritório inteiro, gravada em
// `helpdesk_acessos`; sem linha, vale o de sempre (todos abrem, sem aprovação;
// quem abriu e a coordenação veem). Sem Prisma: a tela, o servidor e os testes
// leem daqui.
import type { UserRole } from "@/generated/prisma/enums";
import { isFullWrite } from "@/lib/auth/papeis";

/**
 * Quem pode abrir chamado:
 * - `TODOS`: como sempre, o chamado vai direto para a fila de quem atende.
 * - `COORDENACAO`: só a coordenação do setor (e o administrador, e a equipe que
 *   atende os chamados); os outros pedem ao coordenador, que abre por eles.
 * - `COM_APROVACAO`: todos abrem, mas o chamado de quem não coordena o setor
 *   espera a coordenação aprovar; só então entra na fila de quem atende.
 */
export const QUEM_ABRE = ["TODOS", "COORDENACAO", "COM_APROVACAO"] as const;
export type QuemAbre = (typeof QUEM_ABRE)[number];

/**
 * Quem vê os chamados de um setor (além de quem atende, do administrador e da
 * Diretoria, que veem tudo):
 * - `QUEM_ABRIU`: como sempre, a pessoa vê os que abriu e a coordenação, os do setor.
 * - `SETOR`: quem é do setor vê os que o setor abriu, sem responder neles.
 */
export const QUEM_VE = ["QUEM_ABRIU", "SETOR"] as const;
export type QuemVe = (typeof QUEM_VE)[number];

export type RegraDoEscritorio = { quemAbre: QuemAbre; quemVe: QuemVe };
export const REGRA_PADRAO: RegraDoEscritorio = { quemAbre: "TODOS", quemVe: "QUEM_ABRIU" };

/** A linha gravada como regra; o que não for valor conhecido volta ao padrão. */
export function lerRegra(linha: { quemAbre?: string | null; quemVe?: string | null } | null | undefined): RegraDoEscritorio {
  const quemAbre = (QUEM_ABRE as readonly string[]).includes(linha?.quemAbre ?? "") ? (linha!.quemAbre as QuemAbre) : REGRA_PADRAO.quemAbre;
  const quemVe = (QUEM_VE as readonly string[]).includes(linha?.quemVe ?? "") ? (linha!.quemVe as QuemVe) : REGRA_PADRAO.quemVe;
  return { quemAbre, quemVe };
}

type Pessoa = { role: UserRole; sectors: readonly string[] };

/** Coordena o setor de onde o chamado sai: o coordenador dele, ou o administrador do escritório. */
export const coordenaOSetor = (p: Pessoa, setor: string) => isFullWrite(p.role) || (p.role === "SECTOR_ADMIN" && p.sectors.includes(setor));

/**
 * O chamado de quem abre pede a aprovação da coordenação do setor antes de ir
 * para a fila: só com `COM_APROVACAO`, e não para quem coordena o setor.
 */
export function pedeAprovacaoDoEscritorio(regra: RegraDoEscritorio, quemAbriu: Pessoa, setorDeQuemPede: string): boolean {
  return regra.quemAbre === "COM_APROVACAO" && !coordenaOSetor(quemAbriu, setorDeQuemPede);
}

/**
 * Com `COORDENACAO`, abre quem coordena algum setor, o administrador e a
 * equipe que atende os chamados (`atende`). Nas outras regras, todos abrem.
 */
export function abrePelaRegra(regra: RegraDoEscritorio, p: Pessoa, atende: boolean): boolean {
  if (regra.quemAbre !== "COORDENACAO") return true;
  return atende || isFullWrite(p.role) || (p.role === "SECTOR_ADMIN" && p.sectors.length > 0);
}

/** Os textos das escolhas, na ordem da tela. */
export const OPCOES_DE_QUEM_ABRE: { valor: QuemAbre; rotulo: string; descricao: string }[] = [
  { valor: "TODOS", rotulo: "Todos do escritório", descricao: "Como hoje: o chamado vai direto para a fila de quem atende." },
  { valor: "COORDENACAO", rotulo: "Só a coordenação", descricao: "Quem não coordena pede ao coordenador, que abre por ele." },
  { valor: "COM_APROVACAO", rotulo: "Todos, com aprovação da coordenação", descricao: "O chamado de quem não coordena espera o coordenador do setor aprovar; só então entra na fila." },
];
export const OPCOES_DE_QUEM_VE: { valor: QuemVe; rotulo: string; descricao: string }[] = [
  { valor: "QUEM_ABRIU", rotulo: "Quem abriu e a coordenação", descricao: "Como hoje: cada pessoa vê os que abriu; o coordenador, todos do setor." },
  { valor: "SETOR", rotulo: "Todo o setor", descricao: "Quem é do setor vê os chamados que o setor abriu, sem responder neles." },
];
