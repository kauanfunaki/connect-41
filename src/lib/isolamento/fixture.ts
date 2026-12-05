// O que a bateria de isolamento (TES-1028) acrescenta ao seed de dois escritórios
// (scripts/e2e/seed.ts): um registro de cada área que o seed não cobre — documento
// com arquivo no disco, pasta e arquivo dos Arquivos, chamado com comentário, item
// do Controle interno com comentário, conta bancária, fornecedor, categoria e
// conta a pagar do BPO, pendência e documento do portal, senha do repositório.
// Tudo inventado. Os arquivos levam o texto que se procura na resposta: download
// do outro escritório que vaze traz o marcador junto.

import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { PrismaClient } from "@/generated/prisma/client";
import { encryptSecret } from "@/lib/crypto";

export interface ExtrasDoEscritorio {
  documento: string;
  pasta: string;
  arquivo: string;
  chamado: string;
  itemDoControle: string;
  contaAPagar: string;
  pendencia: string;
  documentoDoPortal: string;
  senha: string;
}

/**
 * Os cadastros auxiliares que as telas ligam por chave vinda do formulário
 * (benefício, escala, departamento, turma, competência da folha, etiqueta) e uma
 * sessão aberta do administrador: o que os casos explícitos de casos.ts pedem.
 */
async function cadastrosAuxiliares(p: PrismaClient, tenantId: string, empresaId: string, adminId: string, texto: string) {
  await p.benefitCatalog.create({ data: { tenantId, companyId: empresaId, name: `Vale ${texto}`, type: "VALE_REFEICAO" } });
  await p.workShift.create({ data: { tenantId, companyId: empresaId, name: `Turno ${texto}`.slice(0, 80), startTime: "08:00", endTime: "17:00" } });
  await p.department.create({ data: { tenantId, companyId: empresaId, name: `Departamento ${texto}` } });
  const treinamento = await p.training.create({ data: { tenantId, name: `Treinamento ${texto}` }, select: { id: true } });
  await p.trainingClass.create({ data: { tenantId, trainingId: treinamento.id, date: new Date("2026-12-10T12:00:00Z") } });
  await p.payrollCompetency.create({ data: { tenantId, companyId: empresaId, month: 11, year: 2026 } });
  await p.tag.create({ data: { tenantId, sectorCode: "tech", name: `Etiqueta ${texto}`.slice(0, 60) } });
  await p.refreshToken.create({ data: { userId: adminId, tokenHash: `bateria-${randomUUID()}`, expiresAt: new Date("2027-12-01T12:00:00Z") } });
  // O administrador vê os dados sensíveis (salário, bancários, médicos, documentos):
  // sem isso, as telas da folha e do reajuste param na permissão antes do id.
  for (const fieldGroup of ["SALARIO", "DADOS_BANCARIOS", "DADOS_MEDICOS", "DOCUMENTOS_PESSOAIS"] as const) {
    await p.fieldPermission.upsert({
      where: { tenantId_role_fieldGroup: { tenantId, role: "ADMIN", fieldGroup } },
      create: { tenantId, role: "ADMIN", fieldGroup, canView: true },
      update: { canView: true },
    });
  }
}

/** Cria os extras do escritório; `raizDoDisco` é onde os arquivos vão (o `process.cwd()` da bateria). */
export async function completarEscritorio(p: PrismaClient, tenantId: string, raizDoDisco: string, texto: string): Promise<ExtrasDoEscritorio> {
  const admin = await p.user.findFirstOrThrow({ where: { tenantId, role: "ADMIN" }, orderBy: { createdAt: "asc" }, select: { id: true, name: true } });
  const empresa = await p.company.findFirstOrThrow({ where: { tenantId }, orderBy: { createdAt: "asc" }, select: { id: true } });
  const conteudo = Buffer.from(`%PDF-1.4\n% arquivo da bateria de isolamento ${texto}\n%%EOF\n`);

  // Documento da empresa, no disco como o upload grava: storage/documents/<tenant>/<uuid>.pdf
  const nomeNoDisco = `${tenantId}/${randomUUID()}.pdf`;
  mkdirSync(path.join(raizDoDisco, "storage", "documents", tenantId), { recursive: true });
  writeFileSync(path.join(raizDoDisco, "storage", "documents", nomeNoDisco), conteudo);
  const documento = await p.document.create({
    data: { tenantId, entityType: "COMPANY", entityId: empresa.id, category: "CONTRATO", fileName: `Contrato ${texto}.pdf`, fileUrl: nomeNoDisco, mimeType: "application/pdf", fileSize: conteudo.length, uploadedById: admin.id },
    select: { id: true },
  });

  const pasta = await p.driveFolder.create({ data: { tenantId, companyId: empresa.id, name: `Pasta ${texto}`, createdById: admin.id }, select: { id: true } });
  const chave = `${tenantId}/${randomUUID()}.pdf`;
  mkdirSync(path.join(raizDoDisco, "storage", "drive", tenantId), { recursive: true });
  writeFileSync(path.join(raizDoDisco, "storage", "drive", chave), conteudo);
  const arquivo = await p.driveFile.create({
    data: { tenantId, folderId: pasta.id, name: `Arquivo ${texto}.pdf`, storageKey: chave, mimeType: "application/pdf", sizeBytes: conteudo.length, uploadedByUserId: admin.id },
    select: { id: true },
  });

  const categoria = await p.helpdeskCategory.create({
    data: { tenantId, name: `Acesso ${texto}`, descriptionTemplate: "", formSchema: [], requiredAttachments: [], checklistTemplate: [], approvalUserIds: [] },
    select: { id: true },
  });
  const rascunho = await p.helpdeskDraft.create({ data: { tenantId, createdById: admin.id, payload: {} }, select: { id: true } });
  const ultimo = await p.helpdeskTicket.aggregate({ where: { tenantId }, _max: { number: true } });
  const chamado = await p.helpdeskTicket.create({
    data: {
      tenantId, number: (ultimo._max.number ?? 0) + 1, draftId: rascunho.id, title: `Chamado ${texto}`, description: `Descrição do chamado ${texto}`,
      categoryId: categoria.id, requesterSectorCode: "dp", handlingSectorCode: "tech", createdById: admin.id, requestData: {}, tags: [], approverIds: [],
    },
    select: { id: true },
  });
  await p.helpdeskComment.create({ data: { tenantId, ticketId: chamado.id, authorId: admin.id, requestId: randomUUID(), body: `Comentário ${texto}` } });

  const ultimoItem = await p.techInternalItem.aggregate({ where: { tenantId }, _max: { number: true } });
  const item = await p.techInternalItem.create({
    data: { tenantId, number: (ultimoItem._max.number ?? 0) + 1, title: `Item ${texto}`, type: "BUG", description: `Descrição ${texto}` },
    select: { id: true },
  });
  await p.techInternalComment.create({ data: { tenantId, itemId: item.id, authorId: admin.id, authorName: admin.name, body: `Comentário ${texto}` } });

  const conta = await p.bankAccount.create({ data: { tenantId, companyId: empresa.id, nickname: `Banco ${texto}`.slice(0, 80), bankCode: "001", accountNumber: "12345", accountDigits: "6" }, select: { id: true } });
  const fornecedor = await p.financeCounterparty.create({ data: { tenantId, companyId: empresa.id, name: `Fornecedor ${texto}` }, select: { id: true } });
  const categoriaFin = await p.financeCategory.create({ data: { tenantId, companyId: empresa.id, name: `Despesa ${texto}`, kind: "PAGAR" }, select: { id: true } });
  const contaAPagar = await p.financeEntry.create({
    data: {
      tenantId, companyId: empresa.id, kind: "PAGAR", counterpartyId: fornecedor.id, categoryId: categoriaFin.id, bankAccountId: conta.id,
      competence: "2026-12", dueDate: new Date("2026-12-10T12:00:00Z"), amount: "123.45", description: `Conta ${texto}`, createdById: admin.id,
    },
    select: { id: true },
  });

  const ultimaPendencia = await p.clientRequest.aggregate({ where: { tenantId }, _max: { number: true } });
  const pendencia = await p.clientRequest.create({
    data: { tenantId, number: (ultimaPendencia._max.number ?? 0) + 1, companyId: empresa.id, kind: "DOCUMENTO", title: `Pendência ${texto}`, financeEntryId: contaAPagar.id, createdById: admin.id },
    select: { id: true },
  });
  const documentoDoPortal = await p.clientDocument.create({
    data: { tenantId, companyId: empresa.id, title: `Comunicado ${texto}`, bodyHtml: `<p>Texto ${texto}</p>`, status: "PUBLISHED", publishedAt: new Date("2026-12-01T12:00:00Z"), createdById: admin.id },
    select: { id: true },
  });
  const senha = await p.bpoCredential.create({
    data: { tenantId, companyId: empresa.id, title: `Acesso ${texto}`, username: "usuario.teste", passwordEnc: encryptSecret(`segredo-${texto}`), createdById: admin.id },
    select: { id: true },
  });

  await cadastrosAuxiliares(p, tenantId, empresa.id, admin.id, texto);

  // Logo da empresa e foto do administrador, como o upload grava (public/uploads/<pasta>/<id>.png),
  // com o texto do escritório dentro: a rota que servir a imagem do outro escritório entrega o marcador (BUG-1101).
  for (const [pasta, id] of [["companies", empresa.id], ["avatars", admin.id]] as const) {
    mkdirSync(path.join(raizDoDisco, "public", "uploads", pasta), { recursive: true });
    writeFileSync(path.join(raizDoDisco, "public", "uploads", pasta, `${id}.png`), Buffer.from(`imagem de teste ${texto}`));
  }

  return {
    documento: documento.id, pasta: pasta.id, arquivo: arquivo.id, chamado: chamado.id, itemDoControle: item.id,
    contaAPagar: contaAPagar.id, pendencia: pendencia.id, documentoDoPortal: documentoDoPortal.id, senha: senha.id,
  };
}

/**
 * Liga no escritório todo módulo do catálogo (TES-1117, 05/12/2026). O seed liga
 * só os padrões e alguns a mais: com o módulo desligado, `podeNoModulo` recusa
 * antes de qualquer consulta, e a entrada passava na bateria sem ter sido
 * testada (o DP 2 e o Contábil Core inteiros ficavam assim). Sem assinatura, o
 * plano não limita; quem decide é o TenantModule. Pode rodar sempre.
 */
export async function ligarTodosOsModulos(p: PrismaClient, tenantId: string): Promise<number> {
  const { MODULE_CATALOG } = await import("@/lib/module-catalog");
  for (const { code } of MODULE_CATALOG) {
    await p.tenantModule.upsert({
      where: { tenantId_moduleCode: { tenantId, moduleCode: code } },
      update: { enabled: true },
      create: { tenantId, moduleCode: code, enabled: true },
    });
  }
  // O seed não cria assinatura; se uma vier a existir, o plano limitaria os módulos.
  const assinaturas = await p.subscription.count({ where: { tenantId } });
  if (assinaturas) throw new Error("O escritório de teste tem assinatura: o plano limita os módulos da bateria.");
  return MODULE_CATALOG.length;
}
