// A leitura das Questões fiscais (05/12/2026, MIG-1056): o lado com Prisma de
// `questoes.ts`. Toda consulta leva o escritório; a raiz já vem conferida
// contra o alcance (`prepararTelaDoMotor` na tela, a ação na gravação).
//
// Sem a tabela (a migration ainda não rodou), a tela não cai: volta a lista
// vazia com `semTabela`, e o número da Entrega fica em zero.

import "server-only";
import { getPrisma } from "@/lib/prisma";
import { isPrismaMissingTableError } from "@/lib/prismaErrors";
import { ordenarQuestoes, type QuestaoFiscal, type SituacaoDaQuestao } from "./questoes";

export type RecorteDaQuestao = {
  raiz: string;
  /** O estabelecimento do filtro; nulo: todos os da raiz. */
  companyId: string | null;
  competencia: string;
};

/**
 * As questões que valem para o recorte: as da raiz toda e as do
 * estabelecimento escolhido (com "todos", as de qualquer um), da competência
 * do filtro e as que valem para qualquer competência.
 */
export function ondeDoRecorte(tenantId: string, r: RecorteDaQuestao) {
  return {
    tenantId,
    raiz: r.raiz,
    AND: [
      ...(r.companyId ? [{ OR: [{ companyId: r.companyId }, { companyId: null }] }] : []),
      { OR: [{ competence: r.competencia }, { competence: null }] },
    ],
  };
}

const TETO = 500;

export async function lerQuestoes(tenantId: string, recorte: RecorteDaQuestao): Promise<{ questoes: QuestaoFiscal[]; semTabela: boolean }> {
  const db = getPrisma();
  let linhas;
  try {
    linhas = await db.spedFiscalQuestion.findMany({ where: ondeDoRecorte(tenantId, recorte), orderBy: { createdAt: "desc" }, take: TETO });
  } catch (err) {
    if (isPrismaMissingTableError(err)) return { questoes: [], semTabela: true };
    throw err;
  }
  const idsDePessoas = [...new Set(linhas.flatMap((l) => [l.askedById, l.answeredById]).filter((id): id is string => !!id))];
  const idsDeEmpresas = [...new Set(linhas.map((l) => l.companyId).filter((id): id is string => !!id))];
  const [pessoas, empresas] = await Promise.all([
    idsDePessoas.length ? db.user.findMany({ where: { id: { in: idsDePessoas } }, select: { id: true, name: true } }) : [],
    idsDeEmpresas.length ? db.company.findMany({ where: { tenantId, id: { in: idsDeEmpresas } }, select: { id: true, name: true, displayName: true } }) : [],
  ]);
  const nome = new Map(pessoas.map((p) => [p.id, p.name]));
  const empresa = new Map(empresas.map((c) => [c.id, c.displayName?.trim() || c.name]));
  const questoes: QuestaoFiscal[] = linhas.map((l) => ({
    id: l.id,
    pergunta: l.question,
    contexto: l.context,
    valor: l.amount === null ? null : Number(l.amount.toString()),
    bloqueia: l.blocksDelivery,
    situacao: (l.status === "respondida" ? "respondida" : "aberta") as SituacaoDaQuestao,
    resposta: l.answer,
    empresa: l.companyId ? empresa.get(l.companyId) ?? "Empresa removida" : null,
    competencia: l.competence,
    perguntadoPor: nome.get(l.askedById) ?? "Usuário removido",
    perguntadoEm: l.createdAt.toISOString(),
    respondidoPor: l.answeredById ? nome.get(l.answeredById) ?? "Usuário removido" : null,
    respondidoEm: l.answeredAt?.toISOString() ?? null,
  }));
  return { questoes: ordenarQuestoes(questoes), semTabela: false };
}

/** Quantas questões abertas que bloqueiam a entrega valem para o recorte: o aviso da Entrega. Sem a tabela, zero. */
export async function contarQuestoesQueBloqueiam(tenantId: string, recorte: RecorteDaQuestao): Promise<number> {
  try {
    return await getPrisma().spedFiscalQuestion.count({ where: { ...ondeDoRecorte(tenantId, recorte), status: "aberta", blocksDelivery: true } });
  } catch (err) {
    if (isPrismaMissingTableError(err)) return 0;
    throw err;
  }
}
