// A carga do Resumo do Controle interno (02/12/2026, melhoria-956): a tela e o
// PDF do Exportar leem a mesma coisa daqui. O resumo do período (resumoTech),
// os números de entrega, o fluxo de agora e a tabela por pessoa — as contas do
// Painel da Produtividade — e o GitHub de cada pessoa, para quem vê o módulo.

import type { AuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { getPrisma } from "@/lib/prisma";
import { GITHUB_MODULE } from "@/lib/github/types";
import { contribuicoesPorPessoa } from "@/lib/github/queries";
import { entregasDoIntervalo } from "./entregas";
import { fluxoAberto } from "./produtividade";
import { fluxoAgora, numerosDeEntrega, pessoasDoResumo } from "./resumoPorPessoa";
import { opcoesTech, resumoTech } from "./servidor";
import { NOME_DO_PERIODO_DO_RESUMO, deslocarPeriodo, intervaloDoResumo, type PeriodoDoResumo } from "./resumo";

export async function carregarResumo(ctx: AuthContext, periodo: PeriodoDoResumo, dataIso: string, pessoaPedida: string | null, agora = new Date()) {
  // A pessoa tem de ser do escritório; um id que não acha ninguém vale "todas".
  const pessoa = pessoaPedida
    ? await getPrisma().user.findFirst({ where: { id: pessoaPedida, tenantId: ctx.tenantId }, select: { id: true, name: true } })
    : null;
  const [r, opcoes, veGithub] = await Promise.all([
    resumoTech(ctx, periodo, dataIso, pessoa?.id ?? null),
    opcoesTech(ctx),
    podeNoModulo(ctx, GITHUB_MODULE, "ver"),
  ]);
  const [entregas, fluxo, github] = await Promise.all([
    // O resumo é [inicio, fim); as entregas incluem o fim.
    entregasDoIntervalo(ctx.tenantId, r.inicio, new Date(r.fim.getTime() - 1)),
    fluxoAberto(ctx.tenantId),
    // undefined: sem acesso ao GitHub (a coluna e o quadro nem aparecem);
    // null: o GitHub não está conectado.
    veGithub ? contribuicoesPorPessoa(ctx.tenantId, r.primeiroDia, r.ultimoDia).catch(() => null) : Promise.resolve(undefined),
  ]);
  const doTime = new Set(opcoes.users.map((u) => u.id));
  const pessoaId = pessoa?.id ?? null;
  return {
    resumo: r,
    pessoa,
    /** As pessoas do filtro: as do Tech e, se for o caso, a escolhida que saiu dele. */
    pessoas: pessoa && !doTime.has(pessoa.id) ? [...opcoes.users, pessoa] : opcoes.users,
    numeros: numerosDeEntrega(entregas.entregues, entregas.ciclos, pessoaId, doTime),
    fluxo: fluxoAgora(fluxo.abertos, fluxo.mudancas, agora, pessoaId),
    porPessoa: pessoasDoResumo(entregas.pessoas, doTime),
    github,
  };
}
export type ResumoCarregado = Awaited<ReturnType<typeof carregarResumo>>;

/**
 * Os números de entrega do período anterior, do time ou da pessoa (04/12/2026,
 * MEL-1052): a comparação da página da diretoria no PDF. Só as entregas, sem
 * o resto da carga do Resumo.
 */
export async function numerosDoPeriodoAnterior(ctx: AuthContext, periodo: PeriodoDoResumo, dataIso: string, pessoaId: string | null) {
  const intervalo = intervaloDoResumo(periodo, deslocarPeriodo(periodo, dataIso, -1));
  const [entregas, opcoes] = await Promise.all([
    entregasDoIntervalo(ctx.tenantId, intervalo.inicio, new Date(intervalo.fim.getTime() - 1)),
    opcoesTech(ctx),
  ]);
  return {
    nome: `${NOME_DO_PERIODO_DO_RESUMO[periodo]} de ${intervalo.rotulo}`,
    numeros: numerosDeEntrega(entregas.entregues, entregas.ciclos, pessoaId, new Set(opcoes.users.map((u) => u.id))),
  };
}
