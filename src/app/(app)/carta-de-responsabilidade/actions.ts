"use server";

// A carta de responsabilidade (18/12/2026, FUN-1468): o modelo do escritório
// (de quem gere o módulo), a geração em lote para a carteira do Contábil e a
// guarda das cartas aceitas nos Arquivos (de quem age no módulo).

import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo, type NivelNoModulo } from "@/lib/auth/modulo";
import type { ActionState } from "@/lib/actionState";
import { camposDesconhecidos, MODULO_CARTA } from "@/lib/contabil/carta/regras";
import { gerarCartasDoExercicio, guardarCartasAceitas } from "@/lib/contabil/carta/servidor";

const ROTA = "/carta-de-responsabilidade";
export type ResultadoDaCarta = { error: string } | { ok: string } | null;

async function quem(nivel: NivelNoModulo) {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !ctx.userId) return null;
  if (!(await podeNoModulo(ctx, MODULO_CARTA, nivel))) return null;
  return { tenantId: ctx.tenantId, userId: ctx.userId };
}

const exercicioValido = (n: number) => Number.isInteger(n) && n >= 2000 && n <= 2100;

export async function salvarModelo(_prev: ActionState, form: FormData): Promise<ActionState> {
  const p = await quem("gerir");
  if (!p) return { error: "Só quem gere a Carta de responsabilidade muda o modelo." };
  const titulo = String(form.get("titulo") ?? "").trim();
  const texto = String(form.get("texto") ?? "").replace(/\r\n/g, "\n").trim();
  if (!titulo || !texto) return { error: "O título e o texto não podem ficar vazios." };
  if (titulo.length > 180) return { error: "O título vai até 180 caracteres." };
  const fora = camposDesconhecidos(`${titulo}\n${texto}`);
  if (fora.length) return { error: `Campo desconhecido no modelo: ${fora.map((c) => `{${c}}`).join(", ")}. Use {empresa}, {cnpj}, {exercicio}, {data} e {responsavel}.` };
  await getPrisma().cartaResponsabilidadeModelo.upsert({
    where: { tenantId: p.tenantId },
    create: { tenantId: p.tenantId, titulo, texto, atualizadoPorId: p.userId },
    update: { titulo, texto, atualizadoPorId: p.userId },
  });
  await logAudit({ tenantId: p.tenantId, userId: p.userId, action: "contabil.carta.modelo", entityType: "CartaResponsabilidadeModelo", entityId: p.tenantId });
  revalidatePath(ROTA);
  return null;
}

export async function restaurarModelo(): Promise<ActionState> {
  const p = await quem("gerir");
  if (!p) return { error: "Só quem gere a Carta de responsabilidade muda o modelo." };
  await getPrisma().cartaResponsabilidadeModelo.deleteMany({ where: { tenantId: p.tenantId } });
  await logAudit({ tenantId: p.tenantId, userId: p.userId, action: "contabil.carta.modelo", entityType: "CartaResponsabilidadeModelo", entityId: p.tenantId, metadata: { restaurado: true } });
  revalidatePath(ROTA);
  return null;
}

export async function gerarCartas(exercicio: number): Promise<ResultadoDaCarta> {
  const p = await quem("agir");
  if (!p) return { error: "Você não pode gerar as cartas." };
  if (!exercicioValido(exercicio)) return { error: "Exercício inválido." };
  const r = await gerarCartasDoExercicio(p.tenantId, p.userId, exercicio);
  await logAudit({ tenantId: p.tenantId, userId: p.userId, action: "contabil.carta.gerada", entityType: "CartaResponsabilidade", entityId: String(exercicio), metadata: { exercicio, geradas: r.geradas, falhas: r.falhas.length } });
  revalidatePath(ROTA);
  const partes = [`${r.geradas} carta(s) gerada(s) e enviada(s) pelo portal.`];
  if (r.semPasta) partes.push(`${r.semPasta} sem a pasta Contábil nos Arquivos (só pelo portal).`);
  if (r.faltam) partes.push(`Faltam ${r.faltam}: clique de novo para o próximo lote.`);
  if (r.falhas.length) return { error: `${partes.join(" ")} Não deu para gerar: ${r.falhas.slice(0, 5).join("; ")}${r.falhas.length > 5 ? "…" : ""}.` };
  return { ok: partes.join(" ") };
}

export async function guardarAceitas(exercicio: number): Promise<ResultadoDaCarta> {
  const p = await quem("agir");
  if (!p) return { error: "Você não pode guardar as cartas." };
  if (!exercicioValido(exercicio)) return { error: "Exercício inválido." };
  const r = await guardarCartasAceitas(p.tenantId, p.userId, exercicio);
  if (r.guardadas) {
    await logAudit({ tenantId: p.tenantId, userId: p.userId, action: "contabil.carta.guardada", entityType: "CartaResponsabilidade", entityId: String(exercicio), metadata: { exercicio, guardadas: r.guardadas } });
  }
  revalidatePath(ROTA);
  if (r.semPasta) return { error: `${r.guardadas} guardada(s). ${r.semPasta} sem a pasta Contábil nos Arquivos ou com os Arquivos desligados.` };
  return { ok: r.guardadas ? `${r.guardadas} carta(s) aceita(s) guardada(s) na pasta Contábil.` : "Nenhuma carta aceita a guardar." };
}
