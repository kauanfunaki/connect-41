// Unificar cadastros duplicados (30/11/2026, funcionalidade-765).
//
// Como na Domínio (Utilitários › Unificar): dois cadastros da mesma coisa viram
// um só, levando o histórico. O que aponta para o que sai passa a apontar para
// o que fica, e o que sai é apagado, tudo numa transação.
//
// - Pessoa: as ligações do registro de exclusão (src/lib/exclusao/registro.ts)
//   dizem tudo o que aponta para uma pessoa, com chave ou sem ela; as colunas
//   "manter" (trilhas de auditoria e da IA) ficam como estão. Os ids são UUID,
//   então trocar o entityId não alcança outro tipo de cadastro.
// - Rubrica do DP 2: os lançamentos do mês, as rubricas fixas e o saldo inicial
//   das médias. As rubricas do motor (com papel) não saem.

import { getPrisma } from "@/lib/prisma";
import { COLUNAS_SOLTAS, LIGACOES } from "@/lib/exclusao/registro";

type Delegado = { updateMany: (a: { where: Record<string, unknown>; data: Record<string, unknown> }) => Promise<{ count: number }> };
type Transacao = Parameters<Parameters<ReturnType<typeof getPrisma>["$transaction"]>[0]>[0];

const delegado = (tx: Transacao, modelo: string): Delegado | null => {
  const d = (tx as unknown as Record<string, unknown>)[modelo.charAt(0).toLowerCase() + modelo.slice(1)];
  return d && typeof (d as Delegado).updateMany === "function" ? (d as Delegado) : null;
};

/** O que muda de dono quando a pessoa `sai` é unificada na `fica` (sem contar as trilhas "manter"). */
export function colunasDaPessoa(): { modelo: string; coluna: string }[] {
  const comChave = LIGACOES.Person.map((l) => ({ modelo: l.modelo, coluna: l.fk }));
  const soltas = COLUNAS_SOLTAS.Person.filter((c) => c.tratamento !== "manter").map((c) => ({ modelo: c.modelo, coluna: c.coluna }));
  const vistas = new Set<string>();
  return [...comChave, ...soltas].filter((c) => {
    const k = `${c.modelo}.${c.coluna}`;
    if (vistas.has(k)) return false;
    vistas.add(k);
    return true;
  });
}

export type ResultadoDaUnificacao = { ok: true; movidos: { modelo: string; quantos: number }[] } | { ok: false; erro: string };

/** Por que a unificação não pode acontecer, antes de mexer no banco (nulo = pode). */
export function recusaDaUnificacaoDePessoas(fica: { id: string; cpf: string | null; temContrato: boolean }, sai: { id: string; cpf: string | null; temContrato: boolean }): string | null {
  if (fica.id === sai.id) return "Escolha dois cadastros diferentes.";
  const a = (fica.cpf ?? "").replace(/\D/g, "");
  const b = (sai.cpf ?? "").replace(/\D/g, "");
  if (a && b && a !== b) return "Os dois cadastros têm CPFs diferentes: não são a mesma pessoa.";
  if (fica.temContrato && sai.temContrato) return "Os dois cadastros têm contrato no DP 2: exclua o contrato do duplicado antes de unificar.";
  return null;
}

export async function unificarPessoas(tenantId: string, ficaId: string, saiId: string): Promise<ResultadoDaUnificacao> {
  const prisma = getPrisma();
  try {
    const movidos = await prisma.$transaction(
      async (tx) => {
        const lista: { modelo: string; quantos: number }[] = [];
        for (const { modelo, coluna } of colunasDaPessoa()) {
          const d = delegado(tx, modelo);
          if (!d) continue;
          const r = await d.updateMany({ where: { [coluna]: saiId }, data: { [coluna]: ficaId } });
          if (r.count > 0) lista.push({ modelo, quantos: r.count });
        }
        // O CPF e o que faltar no cadastro que fica vêm do que sai.
        const sai = await tx.person.findFirst({ where: { id: saiId, tenantId } });
        const fica = await tx.person.findFirst({ where: { id: ficaId, tenantId } });
        if (!sai || !fica) throw new Error("cadastro sumiu");
        const completar: Record<string, unknown> = {};
        for (const campo of ["cpf", "birthDate", "admissionDate", "email", "phone", "currentCompanyId", "pis"] as const) {
          const f = (fica as Record<string, unknown>)[campo];
          const s = (sai as Record<string, unknown>)[campo];
          if ((f === null || f === undefined || f === "") && s !== null && s !== undefined && s !== "") completar[campo] = s;
        }
        await tx.person.delete({ where: { id: saiId } });
        if (Object.keys(completar).length) await tx.person.update({ where: { id: ficaId }, data: completar });
        return lista;
      },
      { timeout: 60_000 }
    );
    return { ok: true, movidos };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/Unique constraint|P2002/i.test(msg)) {
      return { ok: false, erro: "Os dois cadastros têm um registro que só pode existir uma vez por pessoa (por exemplo, cálculo na mesma competência ou o mesmo lançamento): nada mudou. Exclua o repetido no duplicado e tente de novo." };
    }
    console.error("[dp2/unificar] pessoas", e);
    return { ok: false, erro: "Não deu para unificar: nada mudou." };
  }
}

// ─── Rubricas ───────────────────────────────────────────────────────────────

export function recusaDaUnificacaoDeRubricas(fica: { id: string; tipo: string; papel: string | null }, sai: { id: string; tipo: string; papel: string | null }): string | null {
  if (fica.id === sai.id) return "Escolha duas rubricas diferentes.";
  if (sai.papel) return "A rubrica que sai é do motor (tem papel no cálculo): escolha-a como a que fica.";
  if (fica.tipo !== sai.tipo) return "As duas rubricas têm de ser do mesmo tipo (provento com provento, desconto com desconto).";
  return null;
}

export async function unificarRubricas(tenantId: string, ficaId: string, saiId: string): Promise<ResultadoDaUnificacao> {
  const prisma = getPrisma();
  try {
    const movidos = await prisma.$transaction(async (tx) => {
      const lista: { modelo: string; quantos: number }[] = [];
      const eventos = await tx.dp2Evento.updateMany({ where: { tenantId, rubricaId: saiId }, data: { rubricaId: ficaId } });
      if (eventos.count) lista.push({ modelo: "Dp2Evento", quantos: eventos.count });
      const fixas = await tx.dp2RubricaFixa.updateMany({ where: { tenantId, rubricaId: saiId }, data: { rubricaId: ficaId } });
      if (fixas.count) lista.push({ modelo: "Dp2RubricaFixa", quantos: fixas.count });
      const medias = await tx.dp2SaldoInicialMedia.updateMany({ where: { tenantId, rubricaId: saiId }, data: { rubricaId: ficaId } });
      if (medias.count) lista.push({ modelo: "Dp2SaldoInicialMedia", quantos: medias.count });
      await tx.dp2Rubrica.delete({ where: { id: saiId } });
      return lista;
    });
    return { ok: true, movidos };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/Unique constraint|P2002/i.test(msg)) {
      return { ok: false, erro: "A mesma pessoa tem as duas rubricas no saldo inicial das médias do mesmo mês: some os valores numa só e tente de novo. Nada mudou." };
    }
    console.error("[dp2/unificar] rubricas", e);
    return { ok: false, erro: "Não deu para unificar: nada mudou." };
  }
}
