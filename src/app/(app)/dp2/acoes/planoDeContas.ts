"use server";

// O plano de contas no seletor das contas contábeis do DP (09/12/2026,
// MEL-1280, escolha RUB4 da página de opções do DP): a conta de débito e de
// crédito da rubrica e as contas da folha eram digitadas, e o Connect já tem o
// plano de contas carregado no Contábil (`ContabilConta`). Só leitura: nada
// muda, então não vai para a Auditoria (como a busca de colaboradores das
// horas extras).
//
// As rubricas valem para todas as empresas, e o plano é de cada empresa. A
// busca procura no plano das empresas do escritório (o padrão do DP, que
// calcula a folha da própria equipe); sem plano nelas, no de todas. A conta é
// o código reduzido, o que vai na planilha de importação.

import { getPrisma } from "@/lib/prisma";
import { acesso } from "@/lib/dp2/acoesComuns";
import { empresasDoEscritorio } from "@/lib/empresas/doEscritorioServidor";
import type { Opcao } from "@/components/shared/SearchableSelect";

const TETO = 50;

async function empresasDoPlano(tenantId: string): Promise<string[] | null> {
  const doEscritorio = await empresasDoEscritorio(tenantId);
  if (doEscritorio.length === 0) return null;
  const comPlano = await getPrisma().contabilConta.findFirst({ where: { tenantId, companyId: { in: doEscritorio } }, select: { id: true } });
  return comPlano ? doEscritorio : null;
}

export async function buscarContasDoPlanoAction(termo: string, incluir: string[]): Promise<{ opcoes: Opcao[]; incluidas: Opcao[] }> {
  const a = await acesso("dp2_rubricas", "ver");
  if (!a) return { opcoes: [], incluidas: [] };
  const prisma = getPrisma();
  const empresas = await empresasDoPlano(a.tenantId);
  const base = { tenantId: a.tenantId, ...(empresas ? { companyId: { in: empresas } } : {}) };
  const t = (typeof termo === "string" ? termo : "").trim().slice(0, 60);
  const select = { reduzido: true, classificacao: true, nome: true } as const;
  const opcao = (c: { reduzido: string; classificacao: string; nome: string }): Opcao => ({ value: c.reduzido, label: `${c.reduzido} · ${c.nome}`, descricao: c.classificacao, busca: `${c.reduzido} ${c.classificacao}` });
  const unicas = <T extends { reduzido: string }>(lista: T[]) => [...new Map(lista.map((c) => [c.reduzido, c])).values()];
  const pedidas = (Array.isArray(incluir) ? incluir : []).filter((v): v is string => typeof v === "string" && v.trim() !== "").slice(0, 20);
  const [achadas, incluidas] = await Promise.all([
    prisma.contabilConta.findMany({
      where: { ...base, analitica: true, ...(t ? { OR: [{ reduzido: { startsWith: t } }, { classificacao: { startsWith: t } }, { nome: { contains: t } }] } : {}) },
      select,
      orderBy: { classificacao: "asc" },
      take: TETO * 4,
    }),
    pedidas.length ? prisma.contabilConta.findMany({ where: { ...base, reduzido: { in: pedidas } }, select }) : Promise.resolve([]),
  ]);
  const doPlano = unicas(incluidas).map(opcao);
  // A conta gravada que não está no plano continua aparecendo, só com o código.
  const foraDoPlano = pedidas.filter((p) => !doPlano.some((o) => o.value === p)).map((p) => ({ value: p, label: p }));
  return { opcoes: unicas(achadas).slice(0, TETO).map(opcao), incluidas: [...doPlano, ...foraDoPlano] };
}
