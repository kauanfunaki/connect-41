"use server";

import { foraDoEscritorio, mensagemDeForaDoEscritorio } from "@/lib/auth/doEscritorio";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { criarComNumero } from "@/lib/enderecoCurtoNumeracao";
import { endereco } from "@/lib/enderecoCurto";
import { PersonType, PersonEmploymentStatus } from "@/generated/prisma/enums";
import { getAuthContext } from "@/lib/auth/context";
import { canWriteEntity } from "@/lib/auth/policy";
import { scopedPersonWhere } from "@/lib/auth/scope";
import { podeNoModulo } from "@/lib/auth/modulo";
import { MODULO_DA_EQUIPE } from "@/lib/pessoas/equipe";
import { empresaDaEquipe } from "@/lib/empresas/doEscritorio";
import { empresasDoEscritorio } from "@/lib/empresas/doEscritorioServidor";
import { canViewSensitiveField } from "@/lib/auth/sensitiveFields";
import { pick, pickDate } from "@/lib/forms";
import { isPrismaUniqueError } from "@/lib/prismaErrors";
import { validatePersonForm } from "@/lib/validation/person";
import type { ActionState } from "@/lib/actionState";
import { logAudit } from "@/lib/audit";
import { recusaDaFolha } from "@/lib/dp2/acoesComuns";
import { contaDaFichaParaOContrato, escolaridadeDoGrau, mesclarDadosPessoais, semOsAusentes } from "@/lib/pessoas/dadosDaFichaNoContrato";
import type { Prisma } from "@/generated/prisma/client";

export type PessoaState = ActionState;

// Só criarPessoa devolve `createdId` — sinaliza ao formulário que a pessoa
// existe e que ele pode subir os documentos represados e navegar. Tipo à parte
// para não alargar o retorno de atualizarPessoa/excluirPessoa, que continuam
// no ActionState comum.
// `endereco` é o curto da ficha, /pessoas/pessoa-12 (10/11/2026).
export type PessoaCreateState = ActionState | { createdId: string; endereco: string };

async function pessoaData(form: FormData, ctx: Awaited<ReturnType<typeof getAuthContext>>) {
  const [canBank, canSalary] = await Promise.all([
    canViewSensitiveField(ctx, "DADOS_BANCARIOS"),
    canViewSensitiveField(ctx, "SALARIO"),
  ]);

  return {
    name:             (form.get("name") as string)?.trim(),
    cpf:              pick(form, "cpf"),
    email:            pick(form, "email"),
    phone:            pick(form, "phone"),
    birthDate:        pickDate(form, "birthDate"),
    // Pessoas só cadastra colaboradores — candidatos entram pelo módulo de Recrutamento.
    type:             PersonType.COLABORADOR,
    currentCompanyId: pick(form, "currentCompanyId"),
    isInternal:       form.get("isInternal") === "true",

    // Dados trabalhistas
    rg:               pick(form, "rg"),
    pis:              pick(form, "pis"),
    ctps:             pick(form, "ctps"),
    ctpsSerie:        pick(form, "ctpsSerie"),
    education:        pick(form, "education"),
    notes:            pick(form, "notes"),
    admissionDate:    pickDate(form, "admissionDate"),
    dismissalDate:    pickDate(form, "dismissalDate"),
    employmentStatus: (form.get("employmentStatus") as PersonEmploymentStatus) ?? PersonEmploymentStatus.ADMISSAO_EM_ANDAMENTO,
    cargoId:          pick(form, "cargoId"),
    departmentId:     pick(form, "departmentId"),
    monthlyWorkHours: pick(form, "monthlyWorkHours"),
    weeklyWorkHours:  pick(form, "weeklyWorkHours"),
    workShift:        pick(form, "workShift"),

    // Endereço
    zipCode:           pick(form, "zipCode"),
    addressStreet:     pick(form, "addressStreet"),
    addressNumber:     pick(form, "addressNumber"),
    addressComplement: pick(form, "addressComplement"),
    neighborhood:      pick(form, "neighborhood"),
    city:              pick(form, "city"),
    stateCode:         pick(form, "stateCode"),

    // Dados sensíveis — só entram no data se quem está salvando tem grant.
    // Sem grant, o campo simplesmente não é tocado (mantém o valor anterior).
    ...(canBank
      ? {
          bankName:        pick(form, "bankName"),
          bankAgency:      pick(form, "bankAgency"),
          bankAccount:     pick(form, "bankAccount"),
          bankAccountType: pick(form, "bankAccountType"),
        }
      : {}),
    ...(canSalary ? { currentSalary: pick(form, "currentSalary") } : {}),
  };
}

export async function criarPessoa(
  _prev: PessoaCreateState,
  form: FormData
): Promise<PessoaCreateState> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: "Não autenticado" };
  if (!canWriteEntity(ctx)) return { error: "Sem permissão para criar pessoas." };
  // A equipe do escritório é do módulo dos Colaboradores (06/12/2026, MEL-1141).
  if (form.get("isInternal") === "true" && !(await podeNoModulo(ctx, MODULO_DA_EQUIPE, "agir"))) {
    return { error: "Só quem cuida dos Colaboradores cadastra a equipe do escritório." };
  }

  const validationError = validatePersonForm(form);
  if (validationError) return { error: validationError };

  const data = await pessoaData(form, ctx);
  // A escolaridade é o grau de instrução do eSocial desde 09/12/2026 (EP2).
  if (!form.has("education")) data.education = escolaridadeDoGrau(pick(form, "grauInstrucao"));
  // O funcionário interno sem empresa entra na do escritório, quando há uma só
  // (06/12/2026, MEL-1141): a equipe é o quadro dela nos Colaboradores do DP.
  if (data.isInternal && !data.currentCompanyId) {
    data.currentCompanyId = empresaDaEquipe(await empresasDoEscritorio(ctx.tenantId));
  }
  const fora = await foraDoEscritorio(ctx.tenantId, { empresa: data.currentCompanyId, cargo: data.cargoId, departamento: data.departmentId });
  if (fora) return { error: mensagemDeForaDoEscritorio(fora) };

  let id: string;
  let number: number;

  try {
    // O número da pessoa no escritório, o do endereço curto
    // /pessoas/pessoa-12 (10/11/2026, pedido do Kauan).
    const tenantId = ctx.tenantId;
    const person = await criarComNumero("pessoa", tenantId, (tx, numero) =>
      tx.person.create({ data: { tenantId, number: numero, ...data }, select: { id: true, number: true } })
    );
    ({ id, number } = person);
  } catch (err) {
    if (isPrismaUniqueError(err)) {
      return { error: "Já existe uma pessoa cadastrada com este CPF." };
    }
    console.error("[criarPessoa]", err);
    return { error: "Erro ao criar pessoa. Tente novamente." };
  }

  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "person.create",
    entityType: "Person",
    entityId: id,
    metadata: { name: data.name },
  });

  // Devolve o id em vez de redirecionar aqui: a etapa "Documentos" do formulário
  // segura os arquivos escolhidos em memória (não existe entityId antes de a
  // pessoa existir) e precisa do id pra subir os anexos logo depois. Quem navega
  // pra ficha é o próprio formulário, terminado o upload.
  return { createdId: id, endereco: endereco("pessoa", number) };
}

export async function atualizarPessoa(
  // Prev vem tipado como PessoaCreateState só porque as duas actions dividem o
  // mesmo formulário; o valor é ignorado aqui e o retorno segue no ActionState.
  _prev: PessoaCreateState,
  form: FormData
): Promise<PessoaState> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: "Não autenticado" };
  if (!canWriteEntity(ctx)) return { error: "Sem permissão para editar pessoas." };

  const validationError = validatePersonForm(form);
  if (validationError) return { error: validationError };

  const id = form.get("id") as string;
  const data = await pessoaData(form, ctx);
  const fora = await foraDoEscritorio(ctx.tenantId, { empresa: data.currentCompanyId, cargo: data.cargoId, departamento: data.departmentId });
  if (fora) return { error: mensagemDeForaDoEscritorio(fora) };

  const prisma = getPrisma();

  const existing = await prisma.person.findFirst({
    where: { id, type: PersonType.COLABORADOR, ...(await scopedPersonWhere(ctx)) },
    select: { id: true, number: true, dp2Vinculo: { select: { id: true, dadosEsocial: true } } },
  });
  if (!existing) return { error: "Pessoa não encontrada ou fora do seu escopo." };
  // Com contrato no DP, o salário é o do contrato, e o campo da ficha fica só
  // para leitura (08/12/2026, BUG-1273; src/lib/dp/salarioDaPessoa.ts): o que
  // vier no formulário não grava.
  // Desde 09/12/2026 (MEL-1280, EP2) o salário, a jornada, as cargas, o status
  // e a demissão são só leitura na edição: o que não veio no formulário fica
  // como está, em vez de virar vazio (src/lib/pessoas/dadosDaFichaNoContrato.ts).
  // A escolaridade da ficha passa a ser o nome do grau de instrução do eSocial.
  const semAusentes = semOsAusentes(data, (c) => form.has(c));
  const grau = form.has("grauInstrucao") ? pick(form, "grauInstrucao") : undefined;
  const gravar = {
    ...(existing.dp2Vinculo ? { ...semAusentes, currentSalary: undefined } : semAusentes),
    // "Não informado" não apaga o texto antigo da escolaridade.
    education: grau ? (escolaridadeDoGrau(grau) ?? undefined) : form.has("education") ? data.education : undefined,
  };
  // O que é da pessoa e mora no contrato do DP (sexo, raça/cor, estado civil,
  // grau de instrução, município) e a conta do pagamento, que a folha e a
  // remessa leem do contrato (X1).
  const doContrato = existing.dp2Vinculo
    ? {
        dadosEsocial: mesclarDadosPessoais(existing.dp2Vinculo.dadosEsocial, {
          sexo: form.has("sexo") ? pick(form, "sexo") : undefined,
          racaCor: form.has("racaCor") ? pick(form, "racaCor") : undefined,
          estadoCivil: form.has("estadoCivil") ? pick(form, "estadoCivil") : undefined,
          grauInstrucao: grau,
          codigoMunicipio: form.has("codigoMunicipio") ? pick(form, "codigoMunicipio") : undefined,
        }) as Prisma.InputJsonValue,
        ...("bankName" in data && form.has("bankName")
          ? contaDaFichaParaOContrato({ bankName: data.bankName ?? null, bankAgency: data.bankAgency ?? null, bankAccount: data.bankAccount ?? null, bankAccountType: data.bankAccountType ?? null })
          : {}),
      }
    : null;

  try {
    await prisma.person.update({ where: { id }, data: gravar });
    // O nome e as datas da pessoa saem na API do DP pelo vínculo, que ordena
    // pelo updatedAt dele: muda junto (08/12/2026, BUG-1273).
    if (existing.dp2Vinculo) await prisma.dp2Vinculo.updateMany({ where: { personId: id, tenantId: ctx.tenantId }, data: { updatedAt: new Date(), ...doContrato } });
  } catch (err) {
    if (isPrismaUniqueError(err)) {
      return { error: "Já existe uma pessoa cadastrada com este CPF." };
    }
    console.error("[atualizarPessoa]", err);
    return { error: "Erro ao atualizar pessoa." };
  }

  await logAudit({
    tenantId: ctx.tenantId,
    userId: ctx.userId,
    action: "person.update",
    entityType: "Person",
    entityId: id,
    // `contrato`: a ficha gravou também os dados da pessoa no contrato do DP (X1).
    metadata: { name: data.name, ...(doContrato ? { contrato: true } : {}) },
  });

  // Os campos customizados não se gravam mais aqui (02/12/2026, melhoria-945):
  // saíram do formulário, e regravar com o vazio apagaria os valores do banco.

  revalidatePath(`/pessoas/${id}`);
  redirect(endereco("pessoa", existing.number));
}

// A exclusão de uma pessoa saiu daqui em 13/10/2026: é o diálogo
// ExcluirCadastro (src/components/exclusao), com a prévia do que está ligado,
// pelas ações de src/app/(app)/exclusao-actions.ts. Só administrador exclui.

/**
 * Liga/desliga pessoas em massa.
 *
 * Substituiu `inativarPessoasEmMassa`, que só sabia inativar: com a listagem passando a
 * esconder inativos por padrão, sem caminho de volta a pessoa sumia da tela e não havia
 * como trazê-la de novo pela interface.
 */
export async function definirAtivoPessoasEmMassa(ids: string[], ativo: boolean): Promise<{ error: string } | void> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !canWriteEntity(ctx) || ids.length === 0) return;
  // Ativar e inativar mudam quem entra no cálculo da folha: quem vê os
  // Colaboradores só pelo "Também em…" não muda (08/12/2026, BUG-1273).
  const semFolha = await recusaDaFolha(ctx, MODULO_DA_EQUIPE);
  if (semFolha) return { error: semFolha };

  const prisma = getPrisma();
  await prisma.person.updateMany({
    where: { id: { in: ids }, type: PersonType.COLABORADOR, ...(await scopedPersonWhere(ctx)) },
    data: { active: ativo },
  });

  revalidatePath("/pessoas");
}

// Vincula/desvincula um funcionário interno (Person.isInternal=true) à conta
// de acesso (User) correspondente — gestão de dados gerais fica em Pessoas,
// gestão de acesso continua exclusivamente em /admin/usuarios (não cria nem
// edita o User por aqui, só associa um já existente).
// Devolve `{ error }` quando não grava (30/10/2026): o painel do usuário avisa
// "Vínculo salvo" e precisa saber quando não salvou.
export async function vincularUsuarioPessoa(personId: string, userId: string | null): Promise<{ error: string } | void> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !canWriteEntity(ctx)) return { error: "Você não tem permissão para vincular pessoas." };

  const prisma = getPrisma();
  const person = await prisma.person.findFirst({
    where: { id: personId, isInternal: true, ...(await scopedPersonWhere(ctx)) },
    select: { id: true },
  });
  if (!person) return { error: "Este colaborador interno não está mais disponível." };

  if (userId) {
    // O usuário técnico "Integração" (FUN-1217) não se liga a uma ficha.
    const user = await prisma.user.findFirst({ where: { id: userId, tenantId: ctx.tenantId, technical: false }, select: { id: true } });
    if (!user) return { error: "Este usuário não existe mais." };
  }

  try {
    await prisma.person.update({ where: { id: personId }, data: { linkedUserId: userId } });
  } catch (err) {
    console.error("[vincularUsuarioPessoa]", err);
    return { error: "Não foi possível salvar o vínculo. Tente de novo." };
  }

  revalidatePath(`/pessoas/${personId}`);
}
