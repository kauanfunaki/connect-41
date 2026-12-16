"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { criarComNumero } from "@/lib/enderecoCurtoNumeracao";
import { PersonType } from "@/generated/prisma/enums";
import { getAuthContext } from "@/lib/auth/context";
import { podeNoModulo } from "@/lib/auth/modulo";
import { pick, pickDate } from "@/lib/forms";
import { isPrismaUniqueError } from "@/lib/prismaErrors";
import { validatePersonForm } from "@/lib/validation/person";
import type { ActionState } from "@/lib/actionState";

export type CandidatoState = ActionState;

function candidatoData(form: FormData) {
  return {
    name:      (form.get("name") as string)?.trim(),
    cpf:       pick(form, "cpf"),
    email:     pick(form, "email"),
    phone:     pick(form, "phone"),
    birthDate: pickDate(form, "birthDate"),
    rg:        pick(form, "rg"),
    education: pick(form, "education"),

    zipCode:           pick(form, "zipCode"),
    addressStreet:     pick(form, "addressStreet"),
    addressNumber:     pick(form, "addressNumber"),
    addressComplement: pick(form, "addressComplement"),
    neighborhood:      pick(form, "neighborhood"),
    city:              pick(form, "city"),
    stateCode:         pick(form, "stateCode"),
  };
}

// Candidatos são sempre criados com type=CANDIDATO — a promoção pra COLABORADOR
// só acontece ao marcar a candidatura como CONTRATADO (ver vagas/[id]/actions.ts).
export async function criarCandidato(
  _prev: CandidatoState,
  form: FormData
): Promise<CandidatoState> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: "Não autenticado" };
  if (!(await podeNoModulo(ctx, "recrutamento_candidatos", "gerir"))) return { error: "Sem permissão para criar candidatos." };

  const validationError = validatePersonForm(form);
  if (validationError) return { error: validationError };

  const data = candidatoData(form);

  let id: string;

  try {
    // O número da pessoa no escritório (10/11/2026, pedido do Kauan): o
    // candidato entra na mesma sequência de /pessoas/pessoa-12.
    const tenantId = ctx.tenantId;
    const person = await criarComNumero("pessoa", tenantId, (tx, number) =>
      tx.person.create({ data: { tenantId, number, type: PersonType.CANDIDATO, ...data } })
    );
    id = person.id;
  } catch (err) {
    if (isPrismaUniqueError(err)) {
      return { error: "Já existe uma pessoa cadastrada com este CPF." };
    }
    console.error("[criarCandidato]", err);
    return { error: "Erro ao criar candidato. Tente novamente." };
  }

  redirect(`/candidatos/${id}`);
}

// A edição do candidato inteiro (`atualizarCandidato`, o formulário de
// /candidatos/[id]/editar) saiu em 14/10/2026: a ficha edita cada bloco no
// próprio lugar — ver `salvarSecaoDoCandidato` em [id]/ficha-actions.ts.

// A exclusão do candidato saiu daqui em 13/10/2026: é o diálogo
// ExcluirCadastro (src/components/exclusao), o mesmo da ficha de pessoa — com a
// prévia das candidaturas e do resto que está ligado. Só administrador exclui;
// antes, quem geria o Recrutamento também podia.

// Banco de talentos: tag/skill do candidato, preservada mesmo se ele for
// reprovado/desistir de uma vaga específica — é o que o torna pesquisável pra
// oportunidades futuras. Mesmo catálogo de Tag do setor "recrutamento" já
// usado no Kanban (gerenciado no Quadro de tarefas do setor, /setor/[code]/tags, desde 02/12/2026), só um join novo.
// Devolve `{ error }` quando não grava (30/10/2026): a ficha marca a tag na hora
// e precisa saber quando desfazer.
export async function alternarTagPessoa(personId: string, tagId: string, marcado: boolean): Promise<{ error: string } | void> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !(await podeNoModulo(ctx, "recrutamento_candidatos", "gerir"))) {
    return { error: "Você não tem permissão para mudar as tags do candidato." };
  }

  const prisma = getPrisma();
  const person = await prisma.person.findFirst({
    where: { id: personId, tenantId: ctx.tenantId, type: PersonType.CANDIDATO },
    select: { id: true },
  });
  if (!person) return { error: "Este candidato não está mais no banco de talentos." };

  const tag = await prisma.tag.findFirst({ where: { id: tagId, tenantId: ctx.tenantId, sectorCode: "recrutamento" } });
  if (!tag) return { error: "Essa tag foi excluída. Recarregue a página." };

  try {
    if (marcado) {
      await prisma.personTag.upsert({
        where: { personId_tagId: { personId, tagId } },
        create: { personId, tagId },
        update: {},
      });
    } else {
      await prisma.personTag.delete({ where: { personId_tagId: { personId, tagId } } });
    }
  } catch (err) {
    console.error("[alternarTagPessoa]", err);
    return { error: "Não foi possível salvar a tag. Tente de novo." };
  }

  revalidatePath(`/candidatos/${personId}`);
  revalidatePath("/candidatos");
}

async function mudarSituacaoEmMassa(ids: string[], active: boolean): Promise<void> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !(await podeNoModulo(ctx, "recrutamento_candidatos", "gerir")) || ids.length === 0) return;

  const prisma = getPrisma();
  await prisma.person.updateMany({
    where: { id: { in: ids }, tenantId: ctx.tenantId, type: PersonType.CANDIDATO },
    data: { active },
  });

  revalidatePath("/candidatos");
}

export async function inativarCandidatosEmMassa(ids: string[]): Promise<void> {
  await mudarSituacaoEmMassa(ids, false);
}

/** A volta do inativado (BUG-1401): até 16/12/2026 nenhuma tela trazia o candidato de novo. */
export async function reativarCandidatosEmMassa(ids: string[]): Promise<void> {
  await mudarSituacaoEmMassa(ids, true);
}
