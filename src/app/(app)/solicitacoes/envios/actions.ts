"use server";

// As ações dos envios ao cliente — o antigo "Documentos para cliente", que até
// 08/10/2026 morava na ficha da empresa (/empresas/{id}/documentos-cliente) e
// agora é a aba "Envios" da central de Solicitações. As regras não mudaram:
// mesmo alcance (`scopedCompanyWhere`), mesmo papel para escrever (`canWrite`),
// e documento enviado não se edita nem se exclui.

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, canWrite, podeExcluir } from "@/lib/auth/context";
import { scopedCompanyWhere } from "@/lib/auth/scope";
import { logAudit } from "@/lib/audit";
import { guardarTambemNosArquivos } from "@/lib/drive/guardarTambem";
import {
  sanitizeDocumentHtml,
  saveClientDocumentFile,
} from "@/lib/clientDocuments";
import { sendClientDocumentEmail } from "@/lib/email/sendMail";
import { Prisma } from "@/generated/prisma/client";
import { emailDoDestinatario, rotaDoEnvio, rotaDosEnvios } from "@/lib/envios/regras";
import { lerAgendamento } from "@/lib/envios/agendamento";
import { lerDiasDoLembrete } from "@/lib/envios/lembrete";
import { entregarPorEmail, publicarEnvioAgendado } from "@/lib/envios/agendador";
import { buscarContatosDoEnvio } from "@/lib/envios/contatosDoEnvio";
import { linkParaEnviar } from "@/lib/envios/linkDoDocumento";
import { anexoDosArquivos, arquivosParaOEnvio, type ArquivoParaOEnvio } from "@/lib/envios/anexoDosArquivos";
import { ligarGuiaAoEnvio } from "@/lib/guias/servidor";

export type ClientDocumentState = { error: string } | { success: true } | null;

/** Os arquivos da empresa que cabem como anexo do envio, buscados pelo nome. */
export async function buscarArquivosParaOEnvio(companyId: string, termo: string): Promise<ArquivoParaOEnvio[]> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !ctx.userId || !canWrite(ctx.role) || !companyId) return [];
  if (!(await assertCompanyInScope(companyId, ctx))) return [];
  return arquivosParaOEnvio(ctx, companyId, termo);
}

/** A lista e a ficha do envio, depois de qualquer mudança. */
function revalidarEnvio(id?: string) {
  revalidatePath(rotaDosEnvios());
  if (id) revalidatePath(rotaDoEnvio(id));
}

async function assertCompanyInScope(companyId: string, ctx: Awaited<ReturnType<typeof getAuthContext>>) {
  const prisma = getPrisma();
  const company = await prisma.company.findFirst({
    where: { id: companyId, ...(await scopedCompanyWhere(ctx)) },
    select: { id: true, name: true, email: true },
  });
  return company;
}

function parseExtraEmails(raw: string): string[] {
  return Array.from(
    new Set(
      raw
        .split(/[\n,;]+/)
        // Minúsculas, como o portal guarda o e-mail de quem entra: é por ele que
        // a pessoa do portal reencontra a linha que o e-mail criou (08/10/2026).
        .map(emailDoDestinatario)
        .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))
    )
  );
}

/**
 * O "Quando enviar" do formulário do envio (22/10/2026): o lembrete de não
 * lido e, marcado "Agendar o envio", a data/hora (Brasília) e os e-mails que
 * saem nela — o da empresa e os dos contatos "Recebe guias", se marcados, e os
 * avulsos, resolvidos agora.
 */
async function lerEnvioDoFormulario(
  form: FormData,
  company: { id: string; email: string | null },
  tenantId: string,
  agora: Date
): Promise<{ error: string } | { reminderDays: number | null; scheduledFor: Date | null; scheduledEmails: string[] | null }> {
  const reminderDays = lerDiasDoLembrete(form.get("reminderDays"));
  if (form.get("agendar") !== "on") return { reminderDays, scheduledFor: null, scheduledEmails: null };
  const agendamento = lerAgendamento({ data: form.get("agendarData"), hora: form.get("agendarHora") }, agora);
  if (!agendamento.ok) return { error: agendamento.erro };
  if (!agendamento.quando) return { error: "Escolha a data do agendamento, ou desmarque \u201cAgendar o envio\u201d." };
  const emails = new Set(parseExtraEmails(String(form.get("agendarEmails") ?? "")));
  if (form.get("agendarEmailEmpresa") === "on" && company.email) emails.add(emailDoDestinatario(company.email));
  if (form.get("agendarContatos") === "on") {
    for (const c of await buscarContatosDoEnvio(tenantId, company.id)) if (c.recebeGuias) emails.add(c.email);
  }
  return { reminderDays, scheduledFor: agendamento.quando, scheduledEmails: [...emails] };
}

export async function criarDocumento(_prev: ClientDocumentState, form: FormData): Promise<ClientDocumentState> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: "Não autenticado" };
  if (!canWrite(ctx.role)) return { error: "Sem permissão para criar documentos." };

  // A empresa vem do campo da tela de novo envio (ou já escolhida pelo
  // `?empresa=`, quando se chega pela ficha da empresa).
  const companyId = String(form.get("companyId") ?? "");
  if (!companyId) return { error: "Escolha a empresa do envio." };
  const company = await assertCompanyInScope(companyId, ctx);
  if (!company) return { error: "Empresa não encontrada ou fora do seu escopo." };

  const title = (form.get("title") as string)?.trim();
  const bodyHtmlRaw = (form.get("bodyHtml") as string) ?? "";
  if (!title) return { error: "Título é obrigatório." };
  if (!bodyHtmlRaw.trim()) return { error: "O conteúdo do documento não pode ficar vazio." };
  const envio = await lerEnvioDoFormulario(form, company, ctx.tenantId, new Date());
  if ("error" in envio) return envio;

  const file = form.get("file");
  let fileData: { fileName: string; fileUrl: string; mimeType: string; fileSize: number } | null = null;
  if (file instanceof File && file.size > 0) {
    try {
      fileData = await saveClientDocumentFile(ctx.tenantId, file);
    } catch (err) {
      return { error: err instanceof Error ? err.message : "Erro ao salvar arquivo anexo." };
    }
  }
  // Um arquivo que já está nos Arquivos da empresa (28/10/2026). O anexo novo,
  // se a pessoa escolheu os dois, vale no lugar.
  const arquivoId = String(form.get("arquivoId") ?? "");
  let veioDosArquivos: string | null = null;
  if (!fileData && arquivoId) {
    const r = await anexoDosArquivos(ctx, companyId, arquivoId);
    if (!r.ok) return { error: r.erro };
    fileData = r.anexo;
    veioDosArquivos = arquivoId;
  }

  const prisma = getPrisma();
  const document = await prisma.clientDocument.create({
    data: {
      tenantId: ctx.tenantId,
      companyId,
      title,
      bodyHtml: sanitizeDocumentHtml(bodyHtmlRaw),
      fileName: fileData?.fileName,
      fileUrl: fileData?.fileUrl,
      mimeType: fileData?.mimeType,
      fileSize: fileData?.fileSize,
      requiresSignature: form.get("requiresSignature") === "true",
      reminderDays: envio.reminderDays,
      scheduledFor: envio.scheduledFor,
      scheduledEmails: envio.scheduledEmails ?? Prisma.DbNull,
      createdById: ctx.userId,
    },
  });

  await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "clientDocument.create", entityType: "ClientDocument", entityId: document.id, metadata: { title, companyId } });
  // A guia emitida que foi como anexo passa a saber do envio (Guias pelo Connect, 28/10/2026).
  if (veioDosArquivos) await ligarGuiaAoEnvio(ctx.tenantId, veioDosArquivos, document.id);
  if (envio.scheduledFor) {
    await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "clientDocument.schedule", entityType: "ClientDocument", entityId: document.id, metadata: { title, quando: envio.scheduledFor.toISOString(), emails: envio.scheduledEmails } });
  }

  // "Guardar também em Arquivos". A action termina em redirect, sem onde mostrar
  // aviso: a falha da cópia fica só no log (o envio foi salvo de qualquer jeito).
  if (fileData && file instanceof File) await guardarTambemNosArquivos(ctx, form, companyId, [file]);

  revalidarEnvio();
  redirect(rotaDoEnvio(document.id));
}

export async function atualizarDocumento(_prev: ClientDocumentState, form: FormData): Promise<ClientDocumentState> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: "Não autenticado" };
  if (!canWrite(ctx.role)) return { error: "Sem permissão para editar documentos." };

  const id = form.get("id") as string;
  const companyId = form.get("companyId") as string;
  const company = await assertCompanyInScope(companyId, ctx);
  if (!company) return { error: "Empresa não encontrada ou fora do seu escopo." };

  const prisma = getPrisma();
  const existing = await prisma.clientDocument.findFirst({
    where: { id, tenantId: ctx.tenantId, companyId },
    include: { recipients: { select: { sentAt: true, firstViewedAt: true } } },
  });
  if (!existing) return { error: "Documento não encontrado." };

  // Trava de integridade: uma vez enviado, o conteúdo não pode mais mudar —
  // senão o link já aberto pelo cliente mostraria algo diferente do que foi
  // de fato visualizado, o que invalida a prova de recebimento. Desde que o
  // publicado aparece no portal (08/10/2026), publicar já é mandar: a tela só
  // oferece "Editar" no rascunho, e a ação confere o mesmo.
  if (existing.status !== "DRAFT" || existing.recipients.some((r) => r.sentAt || r.firstViewedAt)) {
    return { error: "Este documento já foi enviado a algum destinatário e não pode mais ser editado. Crie um novo documento se precisar alterar o conteúdo." };
  }

  const title = (form.get("title") as string)?.trim();
  const bodyHtmlRaw = (form.get("bodyHtml") as string) ?? "";
  if (!title) return { error: "Título é obrigatório." };
  if (!bodyHtmlRaw.trim()) return { error: "O conteúdo do documento não pode ficar vazio." };
  const envio = await lerEnvioDoFormulario(form, company, ctx.tenantId, new Date());
  if ("error" in envio) return envio;

  const file = form.get("file");
  let fileData: { fileName: string; fileUrl: string; mimeType: string; fileSize: number } | null = null;
  if (file instanceof File && file.size > 0) {
    try {
      fileData = await saveClientDocumentFile(ctx.tenantId, file);
    } catch (err) {
      return { error: err instanceof Error ? err.message : "Erro ao salvar arquivo anexo." };
    }
  }
  // Um arquivo que já está nos Arquivos da empresa (28/10/2026). O anexo novo,
  // se a pessoa escolheu os dois, vale no lugar.
  const arquivoId = String(form.get("arquivoId") ?? "");
  let veioDosArquivos: string | null = null;
  if (!fileData && arquivoId) {
    const r = await anexoDosArquivos(ctx, companyId, arquivoId);
    if (!r.ok) return { error: r.erro };
    fileData = r.anexo;
    veioDosArquivos = arquivoId;
  }

  // Só o rascunho ainda não publicado muda (22/10/2026): se o agendador
  // publicou o envio enquanto o formulário estava aberto, nada é gravado.
  const gravado = await prisma.clientDocument.updateMany({
    where: { id, status: "DRAFT" },
    data: {
      title,
      bodyHtml: sanitizeDocumentHtml(bodyHtmlRaw),
      requiresSignature: form.get("requiresSignature") === "true",
      reminderDays: envio.reminderDays,
      scheduledFor: envio.scheduledFor,
      scheduledEmails: envio.scheduledEmails ?? Prisma.DbNull,
      ...(fileData
        ? { fileName: fileData.fileName, fileUrl: fileData.fileUrl, mimeType: fileData.mimeType, fileSize: fileData.fileSize }
        : {}),
    },
  });
  if (gravado.count !== 1) return { error: "Este envio acabou de ser publicado e não pode mais ser editado." };

  await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "clientDocument.update", entityType: "ClientDocument", entityId: id, metadata: { title } });
  if (veioDosArquivos) await ligarGuiaAoEnvio(ctx.tenantId, veioDosArquivos, id);
  const agendouAntes = existing.scheduledFor?.getTime() ?? null;
  const agendaAgora = envio.scheduledFor?.getTime() ?? null;
  if (agendouAntes !== agendaAgora) {
    await logAudit({
      tenantId: ctx.tenantId,
      userId: ctx.userId,
      action: envio.scheduledFor ? "clientDocument.schedule" : "clientDocument.unschedule",
      entityType: "ClientDocument",
      entityId: id,
      metadata: { title, quando: envio.scheduledFor?.toISOString() ?? null, emails: envio.scheduledEmails },
    });
  }

  if (fileData && file instanceof File) await guardarTambemNosArquivos(ctx, form, companyId, [file]);

  revalidarEnvio(id);
  redirect(rotaDoEnvio(id));
}

/**
 * Descartar o rascunho de um envio. Fica fora da regra "excluir só o
 * administrador" (13/10/2026): é rascunho que ninguém recebeu — envio com
 * destinatário nunca se exclui. Mas deixou de ser de qualquer gestor: só quem
 * escreveu o rascunho, ou o administrador.
 */
export async function excluirDocumento(id: string, companyId: string): Promise<{ error: string } | void> {
  // Cada recusa diz o motivo (30/10/2026): o `DeleteButton` lia o retorno vazio
  // como sucesso e mostrava "excluído" sem ter excluído nada.
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !canWrite(ctx.role)) return { error: "Você não tem permissão para excluir documentos." };
  if (ctx.subscriptionReadOnly) return { error: "A assinatura está em modo somente leitura." };
  if (!(await assertCompanyInScope(companyId, ctx))) return { error: "Você não tem acesso a esta empresa." };

  const prisma = getPrisma();
  const existing = await prisma.clientDocument.findFirst({
    where: { id, tenantId: ctx.tenantId, companyId },
    include: { recipients: { select: { id: true } } },
  });
  if (!existing) return { error: "Este documento já foi excluído." };
  // Nunca excluir documento já enviado.
  if (existing.recipients.length > 0) return { error: "Documento já enviado não pode ser excluído: ele é a prova do envio." };
  if (existing.createdById !== ctx.userId && !podeExcluir(ctx)) {
    return { error: "Só quem escreveu o rascunho, ou o administrador, pode excluí-lo." };
  }

  await prisma.clientDocument.delete({ where: { id } });
  await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "clientDocument.delete", entityType: "ClientDocument", entityId: id });

  revalidarEnvio();
  // De volta à lista (achado do polimento de 30/09): a exclusão é chamada da
  // página do próprio documento, que deixa de existir. A lista volta filtrada
  // na empresa do envio, como quem chega pela ficha da empresa.
  redirect(rotaDosEnvios(companyId));
}

/**
 * `contatos` (16/12/2026, MEL-1389): o "Publicar e enviar" — os contatos da
 * empresa que a confirmação mostrou, e que recebem o e-mail logo em seguida.
 */
export async function publicarDocumento(id: string, companyId: string, contatos: string[] = []): Promise<{ error: string } | void> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !canWrite(ctx.role)) return;
  const company = await assertCompanyInScope(companyId, ctx);
  if (!company) return;

  const prisma = getPrisma();
  const existing = await prisma.clientDocument.findFirst({ where: { id, tenantId: ctx.tenantId, companyId } });
  if (!existing || existing.status !== "DRAFT") return;
  // O agendado publicado à mão é o "Enviar agora": leva os e-mails do agendamento.
  if (existing.scheduledFor) {
    await publicarEnvioAgendado(id, { agora: new Date(), por: { userId: ctx.userId, tenantId: ctx.tenantId } });
    revalidarEnvio(id);
    return;
  }

  // Trava condicional (22/10/2026): o rascunho que o agendador publicou no
  // mesmo instante não é publicado de novo.
  const publicou = await prisma.clientDocument.updateMany({ where: { id, status: "DRAFT" }, data: { status: "PUBLISHED", publishedAt: new Date() } });
  if (publicou.count !== 1) return;
  await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "clientDocument.publish", entityType: "ClientDocument", entityId: id });

  // Só contatos desta empresa: o id que veio da tela é procurado entre eles.
  const escolhidos = new Set(Array.isArray(contatos) ? contatos : []);
  const emails = escolhidos.size ? (await buscarContatosDoEnvio(ctx.tenantId, companyId)).filter((c) => escolhidos.has(c.id)).map((c) => c.email) : [];
  if (emails.length > 0) {
    const sender = await prisma.user.findUnique({ where: { id: ctx.userId }, select: { name: true } });
    const { enviados, falhas } = await entregarPorEmail({
      tenantId: ctx.tenantId,
      documento: existing,
      empresaNome: company.name,
      remetente: sender?.name ?? "Equipe",
      emails,
    });
    if (enviados.length > 0) {
      await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "clientDocument.send", entityType: "ClientDocument", entityId: id, metadata: { emails: enviados } });
    }
    revalidarEnvio(id);
    if (falhas.length > 0) return { error: `Publicado, mas o e-mail não saiu para: ${falhas.join("; ")}` };
    return;
  }

  revalidarEnvio(id);
}

export async function enviarDocumento(_prev: ClientDocumentState, form: FormData): Promise<ClientDocumentState> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) return { error: "Não autenticado" };
  if (!canWrite(ctx.role)) return { error: "Sem permissão para enviar documentos." };

  const documentId = form.get("documentId") as string;
  const companyId = form.get("companyId") as string;
  const company = await assertCompanyInScope(companyId, ctx);
  if (!company) return { error: "Empresa não encontrada ou fora do seu escopo." };

  const prisma = getPrisma();
  const document = await prisma.clientDocument.findFirst({ where: { id: documentId, tenantId: ctx.tenantId, companyId } });
  if (!document) return { error: "Documento não encontrado." };
  if (document.status !== "PUBLISHED") return { error: "Publique o documento antes de enviar." };

  const useCompanyEmail = form.get("useCompanyEmail") === "on";
  const extraEmailsRaw = (form.get("extraEmails") as string) ?? "";
  const emails = new Set(parseExtraEmails(extraEmailsRaw));
  if (useCompanyEmail && company.email) emails.add(emailDoDestinatario(company.email));
  // Os contatos marcados (16/12/2026, MEL-1389), procurados entre os da empresa.
  const contatos = new Set(form.getAll("contatoId").map(String));
  if (contatos.size > 0) {
    for (const c of await buscarContatosDoEnvio(ctx.tenantId, companyId)) if (contatos.has(c.id)) emails.add(c.email);
  }

  if (emails.size === 0) {
    return { error: "Marque um contato ou informe ao menos um e-mail de destino." };
  }

  const sender = await prisma.user.findUnique({ where: { id: ctx.userId }, select: { name: true } });

  // O lembrete de não lido escolhido no envio (22/10/2026). Depois que o
  // lembrete saiu, não se programa outro: é um por envio.
  if (form.has("reminderDays") && !document.reminderSentAt) {
    await prisma.clientDocument.update({ where: { id: documentId }, data: { reminderDays: lerDiasDoLembrete(form.get("reminderDays")) } });
  }

  const { falhas: failures } = await entregarPorEmail({
    tenantId: ctx.tenantId,
    documento: document,
    empresaNome: company.name,
    remetente: sender?.name ?? "Equipe",
    emails,
  });

  if (failures.length > 0) {
    return { error: `Falha ao enviar para: ${failures.join("; ")}` };
  }

  await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "clientDocument.send", entityType: "ClientDocument", entityId: documentId, metadata: { emails: Array.from(emails) } });

  revalidarEnvio(documentId);
  return { success: true };
}

/** "Enviar agora" do envio agendado (22/10/2026): publica e manda os e-mails do agendamento já. */
export async function enviarAgendadoAgora(id: string, companyId: string): Promise<void> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || ctx.subscriptionReadOnly || !canWrite(ctx.role)) return;
  if (!(await assertCompanyInScope(companyId, ctx))) return;
  const existe = await getPrisma().clientDocument.findFirst({ where: { id, tenantId: ctx.tenantId, companyId }, select: { id: true } });
  if (!existe) return;
  await publicarEnvioAgendado(id, { agora: new Date(), por: { userId: ctx.userId, tenantId: ctx.tenantId } });
  revalidarEnvio(id);
}

/** Cancela o agendamento (22/10/2026): o envio volta a ser rascunho comum, sem data nem e-mails guardados. */
export async function cancelarAgendamento(id: string, companyId: string): Promise<void> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || ctx.subscriptionReadOnly || !canWrite(ctx.role)) return;
  if (!(await assertCompanyInScope(companyId, ctx))) return;
  const cancelado = await getPrisma().clientDocument.updateMany({
    where: { id, tenantId: ctx.tenantId, companyId, status: "DRAFT", scheduledFor: { not: null } },
    data: { scheduledFor: null, scheduledEmails: Prisma.DbNull },
  });
  if (cancelado.count === 1) {
    await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "clientDocument.unschedule", entityType: "ClientDocument", entityId: id });
  }
  revalidarEnvio(id);
}

export async function reenviarParaDestinatario(recipientId: string, companyId: string): Promise<void> {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !canWrite(ctx.role)) return;
  const company = await assertCompanyInScope(companyId, ctx);
  if (!company) return;

  const prisma = getPrisma();
  const recipient = await prisma.clientDocumentRecipient.findFirst({
    where: { id: recipientId, clientDocument: { tenantId: ctx.tenantId, companyId } },
    include: { clientDocument: true },
  });
  if (!recipient) return;

  const sender = await prisma.user.findUnique({ where: { id: ctx.userId }, select: { name: true } });

  // O mesmo link, refeito do id, com o prazo renovado (MEL-1157).
  const link = linkParaEnviar(recipient.id);
  await prisma.clientDocumentRecipient.update({ where: { id: recipient.id }, data: link.dados });
  const result = await sendClientDocumentEmail({
    tenantId: ctx.tenantId,
    to: recipient.email,
    documentTitle: recipient.clientDocument.title,
    viewToken: link.token,
    companyName: company.name,
    senderName: sender?.name ?? "Equipe",
    hasAttachment: !!recipient.clientDocument.fileUrl,
  });

  if (result.ok) {
    await prisma.clientDocumentRecipient.update({ where: { id: recipientId }, data: { sentAt: new Date() } });
    await logAudit({ tenantId: ctx.tenantId, userId: ctx.userId, action: "clientDocument.resend", entityType: "ClientDocument", entityId: recipient.clientDocumentId, metadata: { email: recipient.email } });
  }

  revalidarEnvio(recipient.clientDocumentId);
}
