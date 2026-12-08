// Histórico salarial (08/12/2026, funcionalidade-760): uma mudança de salário só
// entra depois da última já registrada. O cálculo lê o salário de cada mês pelo
// histórico (`salarioNoMes`); uma mudança com data anterior a outra que já está
// lá some nos meses seguintes, porque a posterior volta a valer.

import { getPrisma } from "@/lib/prisma";

const dataBr = (iso: string) => iso.split("-").reverse().join("/");

/**
 * Recusa a mudança de salário de `data` para quem já tem outra mudança depois
 * dela no histórico. Devolve o texto do erro, ou null quando pode gravar.
 */
export async function mudancaDepoisDaData(
  tenantId: string,
  pessoas: readonly { personId: string; nome: string }[],
  data: string
): Promise<string | null> {
  if (pessoas.length === 0) return null;
  const depois = await getPrisma().dp2HistoricoSalarial.findMany({
    where: { tenantId, personId: { in: pessoas.map((p) => p.personId) }, data: { gt: new Date(`${data}T00:00:00Z`) } },
    select: { personId: true, data: true },
    orderBy: { data: "desc" },
  });
  if (depois.length === 0) return null;
  const ultima = new Map<string, string>();
  for (const h of depois) if (!ultima.has(h.personId)) ultima.set(h.personId, h.data.toISOString().slice(0, 10));
  const quem = pessoas.filter((p) => ultima.has(p.personId)).map((p) => `${p.nome} (mudou em ${dataBr(ultima.get(p.personId)!)})`);
  return `Já há mudança de salário depois de ${dataBr(data)}: ${quem.join(", ")}. Use uma data a partir da última mudança.`;
}
