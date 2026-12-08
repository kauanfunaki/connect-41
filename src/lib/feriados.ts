// Os feriados que valem para o escritório: os nacionais, calculados
// (`datas/feriadosNacionais.ts`), mais as exceções cadastradas em
// /admin/feriados — estaduais, municipais, pontes e recessos (21/10/2026).
//
// Desde 07/12/2026 (FUN-1192) o cadastro guarda também os dias sem expediente
// do escritório: ponte, troca de feriado e férias coletivas
// (`datas/diasSemExpediente.ts`). Daí dois calendários:
//   - `feriadosDoEscritorio`: os dias sem expediente — prazos em dias úteis,
//     agenda, prazo interno, SLA do chamado, gatilhos do kanban, Meu dia,
//     Início e a sequência da Academia;
//   - `feriadosOficiaisDoEscritorio`: só os feriados oficiais — a data legal da
//     obrigação, a obrigação recorrente e o vencimento dos lançamentos do
//     financeiro (o escritório fechar não muda o dia em que o banco cobra).

import { getPrisma } from "@/lib/prisma";
import { anosDosFeriados, feriadosNacionais } from "@/lib/datas/feriadosNacionais";
import { hojeIso } from "@/lib/datas/calendario";
import { diasMarcados, diasSemExpediente, feriadosOficiais, lerTipoDoDia, type DiaDoCadastro } from "@/lib/datas/diasSemExpediente";

/** Os nacionais dos anos em uso, como "AAAA-MM-DD" → nome. */
export function nacionaisEmUso(agora: Date = new Date()): Map<string, string> {
  const ano = Number(hojeIso(agora).slice(0, 4));
  return new Map(anosDosFeriados(ano).flatMap((a) => feriadosNacionais(a).map((f) => [f.data, f.nome] as const)));
}

const iso = (d: Date) => d.toISOString().slice(0, 10);

/**
 * O cadastro de /admin/feriados. A data é lida em UTC (gravada como
 * meia-noite UTC, ver `chaveDoFeriado` em societario/fila.ts).
 */
export async function cadastroDoEscritorio(tenantId: string): Promise<DiaDoCadastro[]> {
  const linhas = await getPrisma().holiday.findMany({
    where: { tenantId },
    select: { date: true, name: true, kind: true, endDate: true, workedDate: true },
  });
  return linhas.map((h) => ({
    data: iso(h.date),
    nome: h.name,
    tipo: lerTipoDoDia(h.kind),
    fim: h.endDate ? iso(h.endDate) : null,
    feriadoTrabalhado: h.workedDate ? iso(h.workedDate) : null,
  }));
}

/** Os dias sem expediente do escritório, "AAAA-MM-DD" → nome. Na data que também é nacional, fica o nome do nacional. */
export async function feriadosDoEscritorio(tenantId: string): Promise<Map<string, string>> {
  return diasSemExpediente(await cadastroDoEscritorio(tenantId), nacionaisEmUso());
}

/** Só os feriados oficiais (nacionais + estaduais/municipais cadastrados), "AAAA-MM-DD" → nome. */
export async function feriadosOficiaisDoEscritorio(tenantId: string): Promise<Map<string, string>> {
  return feriadosOficiais(await cadastroDoEscritorio(tenantId), nacionaisEmUso());
}

/** Os dois calendários numa leitura só: a data legal pelos oficiais, o prazo interno pelos dias sem expediente. */
export async function calendarioDoEscritorio(tenantId: string): Promise<{ oficiais: Map<string, string>; semExpediente: Map<string, string> }> {
  const cadastro = await cadastroDoEscritorio(tenantId);
  const nacionais = nacionaisEmUso();
  return { oficiais: feriadosOficiais(cadastro, nacionais), semExpediente: diasSemExpediente(cadastro, nacionais) };
}

/** O que o calendário do campo de data marca: os dias sem expediente e os feriados oficiais. */
export async function diasMarcadosDoEscritorio(tenantId: string): Promise<Map<string, string>> {
  return diasMarcados(await cadastroDoEscritorio(tenantId), nacionaisEmUso());
}
