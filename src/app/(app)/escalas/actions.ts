"use server";

// Montar a escala de uma vez (09/12/2026, MEL-1280, escolhas S1 e S2 da
// página de opções do DP): os colaboradores de uma empresa, o período, os dias
// da semana, o Horário de trabalho da Configuração da empresa (o mesmo do
// contrato), as folgas e os feriados. A escala de um dia, na ficha da pessoa
// (src/app/(app)/pessoas/[id]/escala/actions.ts), segue a mesma regra: dia de
// trabalho não cai nas férias gravadas no DP.
//
// As regras puras estão em src/lib/dp/montarEscala.ts.

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { scopedPersonWhere } from "@/lib/auth/scope";
import { logAudit } from "@/lib/audit";
import { lerIso, somarDias } from "@/lib/datas/calendario";
import { fimDoGozo } from "@/lib/dp/ciclo";
import { diasDaEscala, diasNoPeriodo, MAX_DIAS_DA_ESCALA, MAX_PESSOAS_DA_ESCALA, type NoFeriado } from "@/lib/dp/montarEscala";
import { ondeAPessoaEstaNaEmpresa } from "@/lib/dp/filaDoEscritorioServidor";
import type { EstadoDoDp2 } from "@/components/dp2/Formulario";


export type HorarioDaEscala = { id: string; nome: string; dias: string; entrada: string; saida: string };
export type DadosParaMontar = { colaboradores: { value: string; label: string }[]; horarios: HorarioDaEscala[] } | { erro: string };

const iso = (d: Date) => d.toISOString().slice(0, 10);
const meiaNoite = (dia: string) => new Date(`${dia}T00:00:00.000Z`);

/** Os colaboradores (não desligados, no alcance de quem monta) e os horários de trabalho da empresa. */
export async function dadosParaMontarEscalaAction(companyId: string): Promise<DadosParaMontar> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !(await podeNoModulo(ctx, "dp_escalas", "gerir"))) return { erro: "Sem permissão para montar escala." };
  if (typeof companyId !== "string" || !companyId) return { colaboradores: [], horarios: [] };
  const prisma = getPrisma();
  const empresa = await prisma.company.findFirst({ where: { id: companyId, tenantId: ctx.tenantId }, select: { id: true } });
  if (!empresa) return { erro: "Empresa não encontrada." };
  const [pessoas, horarios] = await Promise.all([
    prisma.person.findMany({
      where: { ...(await scopedPersonWhere(ctx)), type: "COLABORADOR", employmentStatus: { not: "DESLIGADO" }, ...ondeAPessoaEstaNaEmpresa(companyId) },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
      take: 1000,
    }),
    prisma.dp2Horario.findMany({ where: { tenantId: ctx.tenantId, companyId }, orderBy: { nome: "asc" }, select: { id: true, nome: true, dias: true, entrada: true, saida: true } }),
  ]);
  return { colaboradores: pessoas.map((p) => ({ value: p.id, label: p.name })), horarios };
}

const texto = (form: FormData, chave: string) => {
  const v = form.get(chave);
  return typeof v === "string" ? v.trim() : "";
};

/**
 * Grava a escala dos colaboradores no período. Os dias que já têm escala
 * (não cancelada) ficam como estão, e o dia de trabalho que cai nas férias
 * gravadas no DP fica de fora: a resposta conta os dois.
 */
export async function montarEscalaAction(_anterior: EstadoDoDp2, form: FormData): Promise<EstadoDoDp2> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !(await podeNoModulo(ctx, "dp_escalas", "gerir"))) return { ok: false, texto: "Sem permissão para montar escala." };

  const companyId = texto(form, "companyId");
  if (!companyId) return { ok: false, texto: "Escolha a empresa." };
  const ids = [...new Set(form.getAll("personId").filter((v): v is string => typeof v === "string" && v.length > 0))];
  if (ids.length === 0) return { ok: false, texto: "Escolha ao menos um colaborador." };
  if (ids.length > MAX_PESSOAS_DA_ESCALA) return { ok: false, texto: `Monte para até ${MAX_PESSOAS_DA_ESCALA} colaboradores por vez.` };
  const de = texto(form, "de"), ate = texto(form, "ate");
  if (!lerIso(de) || !lerIso(ate) || de > ate) return { ok: false, texto: "Informe o período." };
  if (diasNoPeriodo(de, ate) > MAX_DIAS_DA_ESCALA) return { ok: false, texto: `O período vai até ${MAX_DIAS_DA_ESCALA} dias por vez.` };
  const marcados = new Set(form.getAll("dia").map((v) => Number(v)));
  const dias = Array.from({ length: 7 }, (_, i) => marcados.has(i));
  if (!dias.some(Boolean)) return { ok: false, texto: "Marque ao menos um dia da semana." };
  const noFeriado: NoFeriado = texto(form, "noFeriado") === "trabalha" ? "trabalha" : "folga";
  const lancarFolgas = texto(form, "lancarFolgas") === "1";
  const notas = texto(form, "notes").slice(0, 2000) || null;

  const prisma = getPrisma();
  const empresa = await prisma.company.findFirst({ where: { id: companyId, tenantId: ctx.tenantId }, select: { id: true } });
  if (!empresa) return { ok: false, texto: "Empresa não encontrada." };
  const pessoas = await prisma.person.findMany({
    where: { id: { in: ids }, ...(await scopedPersonWhere(ctx)), type: "COLABORADOR", ...ondeAPessoaEstaNaEmpresa(companyId) },
    select: { id: true },
  });
  if (pessoas.length !== ids.length) return { ok: false, texto: "Algum colaborador escolhido não está nesta empresa ou fora do seu escopo." };

  // O horário de trabalho da Configuração da empresa (S2): gravado pelas horas.
  const horarioId = texto(form, "horarioId");
  const horario = horarioId
    ? await prisma.dp2Horario.findFirst({ where: { id: horarioId, tenantId: ctx.tenantId, companyId }, select: { id: true, nome: true, entrada: true, saida: true } })
    : null;
  if (horarioId && !horario) return { ok: false, texto: "O horário escolhido não é desta empresa." };

  const [feriados, ferias, existentes] = await Promise.all([
    prisma.holiday.findMany({ where: { tenantId: ctx.tenantId, kind: "FERIADO", date: { gte: meiaNoite(de), lte: meiaNoite(ate) } }, select: { date: true } }),
    // O gozo tem no máximo 30 dias: só as que começam até 31 dias antes do período podem cobri-lo.
    prisma.dp2Ferias.findMany({
      where: { tenantId: ctx.tenantId, personId: { in: ids }, inicioGozo: { lte: meiaNoite(ate), gte: meiaNoite(somarDias(de, -31)) } },
      select: { personId: true, inicioGozo: true, diasGozo: true },
    }),
    prisma.scheduleEntry.findMany({
      where: { tenantId: ctx.tenantId, personId: { in: ids }, status: { not: "CANCELADA" }, date: { gte: meiaNoite(de), lte: meiaNoite(ate) } },
      select: { personId: true, date: true },
    }),
  ]);
  const dosFeriados = new Set(feriados.map((f) => iso(f.date)));
  const jaTem = new Set(existentes.map((e) => `${e.personId}|${iso(e.date)}`));
  const montados = diasDaEscala({ de, ate, dias, feriados: dosFeriados, lancarFolgas, noFeriado });
  if (montados.length === 0) return { ok: false, texto: "O período não tem nenhum dia para lançar com os dias escolhidos." };

  let pulados = 0, nasFerias = 0;
  const gravar: { tenantId: string; personId: string; date: Date; startTime: string | null; endTime: string | null; dayOff: boolean; isHoliday: boolean; notes: string | null }[] = [];
  const porPessoa = new Map<string, number>();
  for (const p of ids) {
    const gozos = ferias.filter((f) => f.personId === p).map((f) => ({ inicio: iso(f.inicioGozo), fim: fimDoGozo(f.inicioGozo, f.diasGozo) }));
    for (const d of montados) {
      if (jaTem.has(`${p}|${d.data}`)) { pulados++; continue; }
      if (!d.folga && gozos.some((g) => g.inicio <= d.data && d.data <= g.fim)) { nasFerias++; continue; }
      gravar.push({
        tenantId: ctx.tenantId,
        personId: p,
        date: meiaNoite(d.data),
        startTime: d.folga ? null : (horario?.entrada ?? null),
        endTime: d.folga ? null : (horario?.saida ?? null),
        dayOff: d.folga,
        isHoliday: d.feriado,
        notes: notas,
      });
      porPessoa.set(p, (porPessoa.get(p) ?? 0) + 1);
    }
  }
  if (gravar.length > 0) {
    try {
      await prisma.scheduleEntry.createMany({ data: gravar });
    } catch (err) {
      console.error("[montarEscalaAction]", err);
      return { ok: false, texto: "Erro ao montar a escala." };
    }
  }
  for (const [personId, n] of porPessoa) {
    await logAudit({
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      action: "folha.escala_montada",
      entityType: "Person",
      entityId: personId,
      metadata: { companyId, de, ate, dias: n, horarioId: horario?.id ?? null, horario: horario?.nome ?? null },
    });
  }
  revalidatePath("/escalas");
  for (const p of porPessoa.keys()) revalidatePath(`/pessoas/${p}`);

  const extras = [
    pulados ? `${pulados} ${pulados === 1 ? "dia já tinha" : "dias já tinham"} escala e ${pulados === 1 ? "ficou" : "ficaram"} como estava` : "",
    nasFerias ? `${nasFerias} ${nasFerias === 1 ? "dia caiu" : "dias caíram"} nas férias e ${nasFerias === 1 ? "ficou" : "ficaram"} de fora` : "",
  ].filter(Boolean);
  if (gravar.length === 0) return { ok: false, texto: `Nada foi gravado: ${extras.join("; ")}.` };
  const pessoasTexto = porPessoa.size === 1 ? "1 colaborador" : `${porPessoa.size} colaboradores`;
  return { ok: true, texto: `Escala montada: ${gravar.length} ${gravar.length === 1 ? "dia" : "dias"} para ${pessoasTexto}${extras.length ? `; ${extras.join("; ")}` : ""}.` };
}
