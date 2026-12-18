// O lado servidor dos livros do razão próprio (18/12/2026, FUN-895): monta o
// conteúdo do Diário, do Razão e do balancete de um período a partir dos lotes
// e saldos do Connect, e a capa com o cadastro da empresa.

import "server-only";
import { getPrisma } from "@/lib/prisma";
import { contrapartidaNoLote, razaoDaConta, type MovimentoDaConta } from "./partidas";
import { balanceteHierarquico, diasDoPeriodo, linhasDoDiario } from "./livros";
import { dataDoKey, lotesDoIntervalo, planoDaEmpresa, saldosAntes, saldosNoIntervalo } from "./servidor";
import type { CapaDoLivro, ConteudoDoLivro, LivroDoRazao, RazaoDeUmaConta } from "./livrosArquivos";
import { compararClassificacao } from "./plano";

/** O intervalo [início, fim) de competências "AAAA-MM" de/até, inclusive. */
export function intervaloDasCompetencias(de: string, ate: string): { inicio: Date; fim: Date; dias: { de: string; ate: string } } {
  const dias = diasDoPeriodo(de, ate);
  const fim = dataDoKey(dias.ate);
  fim.setUTCDate(fim.getUTCDate() + 1);
  return { inicio: dataDoKey(dias.de), fim, dias };
}

export async function capaDaEmpresa(tenantId: string, companyId: string, numero: number, de: string, ate: string): Promise<CapaDoLivro | null> {
  const c = await getPrisma().company.findFirst({ where: { id: companyId, tenantId }, select: { name: true, cnpj: true, nire: true, city: true, stateCode: true } });
  if (!c) return null;
  const dias = diasDoPeriodo(de, ate);
  return { numero, nomeEmpresarial: c.name, cnpj: c.cnpj ?? "", nire: c.nire?.trim() || null, cidade: c.city?.trim() || null, uf: c.stateCode?.trim() || null, de: dias.de, ate: dias.ate };
}

/** O balancete hierárquico do período (a tela e o livro usam o mesmo). */
export async function balanceteDoPeriodo(tenantId: string, companyId: string, baseId: string, de: string, ate: string) {
  const { inicio, fim } = intervaloDasCompetencias(de, ate);
  const [plano, saldos] = await Promise.all([planoDaEmpresa(tenantId, baseId), saldosNoIntervalo(tenantId, companyId, inicio, fim)]);
  return balanceteHierarquico(plano.contas, saldos);
}

/** O conteúdo de um livro do período. */
export async function conteudoDoLivro(tenantId: string, companyId: string, baseId: string, livro: LivroDoRazao, de: string, ate: string): Promise<ConteudoDoLivro> {
  if (livro === "balancete") return { livro, balancete: await balanceteDoPeriodo(tenantId, companyId, baseId, de, ate) };
  const { inicio, fim } = intervaloDasCompetencias(de, ate);
  const lotes = await lotesDoIntervalo(tenantId, companyId, inicio, fim);
  if (livro === "diario") return { livro, ...linhasDoDiario(lotes) };
  // O Razão: toda conta com saldo anterior ou movimento no período, em ordem de classificação.
  const [plano, anteriores] = await Promise.all([planoDaEmpresa(tenantId, baseId), saldosAntes(tenantId, companyId, inicio)]);
  const movimentos = new Map<string, MovimentoDaConta[]>();
  for (const l of lotes) {
    const doLote = l.partidas.map((p) => ({ natureza: p.natureza, conta: p.classificacao }));
    for (const p of l.partidas) {
      const lista = movimentos.get(p.contaId) ?? [];
      lista.push({ loteNumero: l.numero, dataKey: l.dataKey, natureza: p.natureza, centavos: p.centavos, historico: p.historico, contrapartida: contrapartidaNoLote(p.natureza, doLote) });
      movimentos.set(p.contaId, lista);
    }
  }
  const contas: RazaoDeUmaConta[] = [];
  for (const c of plano.contas) {
    const anterior = anteriores.get(c.id) ?? 0;
    const doPeriodo = movimentos.get(c.id) ?? [];
    if (!anterior && !doPeriodo.length) continue;
    const r = razaoDaConta(anterior, doPeriodo);
    contas.push({ classificacao: c.classificacao, descricao: c.descricao, saldoAnterior: anterior, ...r });
  }
  contas.sort((a, b) => compararClassificacao(a.classificacao, b.classificacao));
  return { livro, contas };
}
