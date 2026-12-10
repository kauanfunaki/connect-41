"use server";

// A aprovação das horas extras (07/12/2026, MIG-1173, etapa 3 do DP único,
// decisão 3): aprovar leva a hora extra à competência do mês, como lançamento
// da rubrica de hora extra (src/lib/dp/horasExtrasServidor.ts); reprovar tira
// da fila. Quem gere a tela de Horas extras aprova, como na ficha.
//
// Desde 09/12/2026 (MEL-1280, escolhas H1 e H2) a fila aprova e reprova em
// lote, lança horas extras numa janela (colaborador · data · tipo de dia ·
// horas · justificativa) e grava na Auditoria.

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { scopedPersonWhere } from "@/lib/auth/scope";
import { logAudit } from "@/lib/audit";
import { lancarHoraExtraNaFolha } from "@/lib/dp/horasExtrasServidor";
import { mesDaHoraExtra, textoDaEspera } from "@/lib/dp/horasExtras";
import { PERCENTUAL_PADRAO } from "@/lib/dp/filaDeHorasExtras";
import { percentualDaHoraExtraDaPessoa } from "@/lib/dp/percentualDaHoraExtraServidor";
import { recusaDaFolha } from "@/lib/dp2/acoesComuns";
import { nomeExibicao } from "@/lib/companyName";
import { DayType } from "@/generated/prisma/enums";
import type { EstadoDoDp2 } from "@/components/dp2/Formulario";
import type { Opcao } from "@/components/shared/SearchableSelect";

/** O teto de um lote: a fila mostra no máximo isto por vez. */
const TETO_DO_LOTE = 500;

/**
 * Aprova ou reprova as horas extras pendentes (lançadas ou esperando
 * aprovação) do lote. As de fora do alcance, de outro escritório ou que já
 * saíram da fila ficam de fora sem erro. Aprovar lança na competência do mês;
 * a que não pôde entrar fica em "Aprovadas fora da folha", com o motivo.
 */
export async function decidirHorasExtrasAction(ids: string[], decisao: "APROVAR" | "REPROVAR"): Promise<EstadoDoDp2> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !(await podeNoModulo(ctx, "dp_horas_extras", "gerir"))) return { ok: false, texto: "Sem permissão para aprovar horas extras." };
  // Aprovar lança na competência: só o setor dono da tela, não o "Também em…" (08/12/2026, BUG-1273).
  const semFolha = await recusaDaFolha(ctx, "dp_horas_extras");
  if (semFolha) return { ok: false, texto: semFolha };
  if (decisao !== "APROVAR" && decisao !== "REPROVAR") return { ok: false, texto: "Decisão inválida." };
  const pedidos = [...new Set((Array.isArray(ids) ? ids : []).filter((v): v is string => typeof v === "string" && v.length > 0))].slice(0, TETO_DO_LOTE);
  if (pedidos.length === 0) return { ok: false, texto: "Escolha ao menos uma hora extra." };

  const prisma = getPrisma();
  const pendentes = await prisma.overtimeEntry.findMany({
    where: { id: { in: pedidos }, tenantId: ctx.tenantId, status: { in: ["LANCADO", "PENDENTE_APROVACAO"] }, person: await scopedPersonWhere(ctx) },
    select: { id: true, personId: true, date: true, overtimeHours: true },
  });
  if (pendentes.length === 0) return { ok: false, texto: "Nenhuma das horas extras escolhidas está pendente." };

  const fora: string[] = [];
  for (const he of pendentes) {
    await prisma.overtimeEntry.update({ where: { id: he.id }, data: { status: decisao === "APROVAR" ? "APROVADO" : "REPROVADO" } });
    if (decisao === "APROVAR") {
      const r = await lancarHoraExtraNaFolha(ctx.tenantId, he.id, ctx.userId);
      if (!r.lancada && r.motivo !== "JA_LANCADA" && r.motivo !== "NAO_APROVADA") {
        const { ano, mes } = mesDaHoraExtra(he.date);
        fora.push(textoDaEspera(r.motivo, ano, mes));
      }
    }
    await logAudit({
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      action: decisao === "APROVAR" ? "folha.hora_extra_aprovada" : "folha.hora_extra_reprovada",
      entityType: "Person",
      entityId: he.personId,
      metadata: { overtimeEntryId: he.id, data: he.date.toISOString().slice(0, 10), horas: he.overtimeHours?.toString() ?? null },
    });
  }
  revalidatePath("/horas-extras");
  for (const p of new Set(pendentes.map((h) => h.personId))) revalidatePath(`/pessoas/${p}`);

  const n = pendentes.length;
  const feito = decisao === "APROVAR" ? (n === 1 ? "Hora extra aprovada" : `${n} horas extras aprovadas`) : n === 1 ? "Hora extra reprovada" : `${n} horas extras reprovadas`;
  if (fora.length === 0) return { ok: true, texto: `${feito}.` };
  const motivos = [...new Set(fora)];
  return { ok: true, texto: `${feito}; ${fora.length === 1 ? "uma ficou" : `${fora.length} ficaram`} fora da folha: ${motivos.join(" ")}` };
}

/** Aprovar uma hora extra (o endereço de antes, com o lote de uma). */
export async function aprovarHoraExtra(entryId: string): Promise<void> {
  await decidirHorasExtrasAction([entryId], "APROVAR");
}

/** Reprovar uma hora extra (o endereço de antes, com o lote de uma). */
export async function reprovarHoraExtra(entryId: string): Promise<void> {
  await decidirHorasExtrasAction([entryId], "REPROVAR");
}

const pick = (form: FormData, key: string) => (typeof form.get(key) === "string" ? (form.get(key) as string).trim() : "") || null;

/** "2,5" ou "2.5" → 2.5; o resto, nulo. Sem regex no que a pessoa digitou. */
function lerHoras(texto: string | null): number | null {
  if (!texto) return null;
  const n = Number(texto.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

/**
 * Lança horas extras (09/12/2026, MEL-1280, H2): pede só o que a folha usa —
 * colaborador, data, tipo de dia, horas extras e a justificativa. Horas
 * devidas, trabalhadas e o adicional deixaram de ser pedidos (a folha não os
 * lia; o percentual vem da convenção). Entra pendente de aprovação.
 */
export async function lancarHorasExtrasAction(_anterior: EstadoDoDp2, form: FormData): Promise<EstadoDoDp2> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !(await podeNoModulo(ctx, "dp_horas_extras", "gerir"))) return { ok: false, texto: "Sem permissão para lançar horas extras." };
  const personId = pick(form, "personId");
  if (!personId) return { ok: false, texto: "Escolha o colaborador." };
  const prisma = getPrisma();
  const pessoa = await prisma.person.findFirst({ where: { id: personId, type: "COLABORADOR", ...(await scopedPersonWhere(ctx)) }, select: { id: true } });
  if (!pessoa) return { ok: false, texto: "Pessoa não encontrada ou fora do seu escopo." };

  const data = pick(form, "date");
  if (!data || Number.isNaN(new Date(data).getTime())) return { ok: false, texto: "Informe a data." };
  const dayType = (pick(form, "dayType") ?? "UTIL") as DayType;
  if (!Object.values(DayType).includes(dayType)) return { ok: false, texto: "Tipo de dia inválido." };
  const horas = lerHoras(pick(form, "overtimeHours"));
  if (horas === null || horas <= 0 || horas > 24) return { ok: false, texto: "Informe as horas extras (de 0,25 a 24)." };

  let id: string;
  try {
    const criada = await prisma.overtimeEntry.create({
      data: {
        tenantId: ctx.tenantId,
        personId,
        date: new Date(data),
        dayType,
        overtimeHours: horas.toFixed(2),
        justification: pick(form, "justification")?.slice(0, 2000) ?? null,
        status: "PENDENTE_APROVACAO",
      },
      select: { id: true },
    });
    id = criada.id;
  } catch (err) {
    console.error("[lancarHorasExtrasAction]", err);
    return { ok: false, texto: "Erro ao lançar horas extras." };
  }
  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "folha.hora_extra_lancada",
    entityType: "Person",
    entityId: personId,
    metadata: { overtimeEntryId: id, data, horas, tipoDoDia: dayType },
  });
  revalidatePath("/horas-extras");
  revalidatePath(`/pessoas/${personId}`);
  return { ok: true, texto: "Horas extras lançadas: esperando a aprovação." };
}

/**
 * O colaborador da janela de lançar, digitando o nome (X14): os colaboradores
 * não desligados do alcance de quem abre, com a empresa embaixo.
 */
export async function buscarColaboradoresParaHoraExtra(termo: string, incluir: string[]): Promise<{ opcoes: Opcao[]; incluidas: Opcao[] }> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !(await podeNoModulo(ctx, "dp_horas_extras", "gerir"))) return { opcoes: [], incluidas: [] };
  const prisma = getPrisma();
  const escopo = await scopedPersonWhere(ctx);
  const select = { id: true, name: true, currentCompany: { select: { name: true, displayName: true } }, dp2Vinculo: { select: { company: { select: { name: true, displayName: true } } } } } as const;
  type Linha = { id: string; name: string; currentCompany: { name: string; displayName: string | null } | null; dp2Vinculo: { company: { name: string; displayName: string | null } } | null };
  const opcao = (p: Linha): Opcao => {
    const empresa = p.currentCompany ?? p.dp2Vinculo?.company ?? null;
    return { value: p.id, label: p.name, descricao: empresa ? nomeExibicao(empresa) : undefined };
  };
  const nome = (typeof termo === "string" ? termo : "").trim().slice(0, 80);
  const [achadas, incluidas] = await Promise.all([
    prisma.person.findMany({
      where: { ...escopo, type: "COLABORADOR", employmentStatus: { not: "DESLIGADO" }, ...(nome ? { name: { contains: nome } } : {}) },
      select,
      orderBy: { name: "asc" },
      take: 50,
    }),
    Array.isArray(incluir) && incluir.length > 0
      ? prisma.person.findMany({ where: { ...escopo, type: "COLABORADOR", id: { in: incluir.filter((v) => typeof v === "string").slice(0, 20) } }, select })
      : Promise.resolve([] as Linha[]),
  ]);
  return { opcoes: achadas.map(opcao), incluidas: incluidas.map(opcao) };
}

/** O percentual que a folha vai pagar à pessoa, pela convenção da empresa dela no DP. */
export async function percentualDaHoraExtraAction(personId: string): Promise<string> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || typeof personId !== "string" || !personId || !(await podeNoModulo(ctx, "dp_horas_extras", "ver"))) return PERCENTUAL_PADRAO;
  return percentualDaHoraExtraDaPessoa(ctx.tenantId, personId, await scopedPersonWhere(ctx));
}
