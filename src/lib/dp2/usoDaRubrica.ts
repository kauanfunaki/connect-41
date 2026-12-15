// O uso das rubricas livres no banco, para decidir a exclusão (15/12/2026,
// MEL-1349, item 7). A regra é a de `exclusaoDeRubrica.ts`.
//
// Os lançamentos, as rubricas fixas e o saldo das médias são contados de uma
// vez (groupBy). Os cálculos guardam o código dentro do JSON das linhas: essa
// busca só roda para a rubrica que não tem nenhum outro uso, porque a livre só
// entra num cálculo por um lançamento ou uma fixa — e a que já tem um deles
// não se exclui de qualquer jeito.

import { getPrisma } from "@/lib/prisma";
import { SEM_USO, basesComARubrica, type UsoDaRubrica } from "@/lib/dp2/exclusaoDeRubrica";

type Rubrica = { id: string; codigo: string };

export async function usoDasRubricas(tenantId: string, rubricas: readonly Rubrica[]): Promise<Map<string, UsoDaRubrica>> {
  const uso = new Map<string, UsoDaRubrica>(rubricas.map((r) => [r.id, { ...SEM_USO, bases: [] }]));
  if (rubricas.length === 0) return uso;
  const prisma = getPrisma();
  const ids = rubricas.map((r) => r.id);
  const [eventos, fixas, saldos, bases] = await Promise.all([
    prisma.dp2Evento.groupBy({ by: ["rubricaId"], where: { tenantId, rubricaId: { in: ids } }, _count: { _all: true } }),
    prisma.dp2RubricaFixa.groupBy({ by: ["rubricaId"], where: { tenantId, rubricaId: { in: ids } }, _count: { _all: true } }),
    prisma.dp2SaldoInicialMedia.groupBy({ by: ["rubricaId"], where: { tenantId, rubricaId: { in: ids } }, _count: { _all: true } }),
    prisma.dp2BaseDeCalculo.findMany({ where: { tenantId }, select: { codigo: true, termos: true } }),
  ]);
  for (const e of eventos) uso.get(e.rubricaId)!.lancamentos = e._count._all;
  for (const f of fixas) uso.get(f.rubricaId)!.fixas = f._count._all;
  for (const s of saldos) uso.get(s.rubricaId)!.saldosDeMedia = s._count._all;
  for (const r of rubricas) uso.get(r.id)!.bases = basesComARubrica(r.codigo, bases);

  const semOutroUso = rubricas.filter((r) => {
    const u = uso.get(r.id)!;
    return u.lancamentos + u.fixas + u.saldosDeMedia === 0;
  });
  const calculos = await Promise.all(
    // JSON_CONTAINS no MySQL: a linha do holerite com o mesmo código.
    semOutroUso.map((r) => prisma.dp2Calculo.count({ where: { tenantId, itens: { array_contains: [{ codigo: r.codigo }] } } })),
  );
  semOutroUso.forEach((r, i) => {
    uso.get(r.id)!.calculos = calculos[i];
  });
  return uso;
}
