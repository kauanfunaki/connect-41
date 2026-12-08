// O que a bateria de isolamento (TES-1028) acrescenta ao seed de dois escritórios
// (scripts/e2e/seed.ts): um registro de cada área que o seed não cobre — documento
// com arquivo no disco, pasta e arquivo dos Arquivos, chamado com comentário, item
// do Controle interno com comentário, conta bancária, fornecedor, categoria e
// conta a pagar do BPO, pendência e documento do portal, senha do repositório.
// Tudo inventado. Os arquivos levam o texto que se procura na resposta: download
// do outro escritório que vaze traz o marcador junto.

import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { PrismaClient } from "@/generated/prisma/client";
import { encryptSecret } from "@/lib/crypto";
import { SLUG_DA_BATERIA } from "./casos";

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

export { SLUG_DA_BATERIA };

/**
 * Os cadastros que as telas do admin editam pelo id (TES-1117, 07/12/2026): os
 * setores padrão — o Connect os cria na primeira leitura, e a sessão do A nunca
 * lê os do B, então o B ficava sem setor para os casos pedirem — e um modelo de
 * obrigação por regime. Antes do preparo, para o B ter dono anotado neles. Pode
 * rodar sempre.
 */
export async function cadastrosDoAdmin(p: PrismaClient, tenantId: string): Promise<void> {
  const { DEFAULT_SECTORS } = await import("@/lib/sector-constants");
  await p.sector.createMany({ data: DEFAULT_SECTORS.map((s, i) => ({ tenantId, order: i, ...s })), skipDuplicates: true });
  if (!(await p.modeloDeObrigacao.count({ where: { tenantId } }))) {
    const quadro = await p.pipeline.findFirst({ where: { tenantId, active: true }, orderBy: { createdAt: "asc" }, select: { id: true, sectorCode: true } });
    if (quadro) await p.modeloDeObrigacao.create({ data: { tenantId, nome: "Obrigação da bateria", sectorCode: quadro.sectorCode, pipelineId: quadro.id, diaLegal: 20 } });
  }
}

export interface CredenciaisDeServico {
  /** Token pessoal do administrador (`c41_…`), com todos os escopos: a API v1 e o MCP. */
  pessoal: string;
  /** Credencial das automações do escritório (`ops_…`): os robôs e o Ops Center. */
  ops: string;
  /** A chave de API do escritório (`c41k_…`, 07/12/2026, FUN-1161), com todos os escopos de leitura: a leitura da onda 1. */
  escritorio: string;
}

/**
 * Os tokens com que as integrações chamam o Connect (TES-1117, 06/12/2026): sem
 * eles, a API v1, o MCP e as rotas dos robôs recusam no token e o id do outro
 * escritório nunca chega ao banco. Cada token é derivado do id do escritório
 * (o mesmo a cada rodada) e só existe no banco da bateria. Pode rodar sempre.
 */
export async function credenciaisDeServico(p: PrismaClient, tenantId: string): Promise<CredenciaisDeServico> {
  const derivar = (prefixo: string) => `${prefixo}_${createHash("sha256").update(`bateria-de-isolamento:${prefixo}:${tenantId}`).digest("hex")}`;
  const hash = (token: string) => createHash("sha256").update(token).digest("hex");
  const pessoal = derivar("c41");
  const ops = derivar("ops");
  const escritorio = derivar("c41k");
  const admin = await p.user.findFirstOrThrow({ where: { tenantId, role: "ADMIN" }, orderBy: { createdAt: "asc" }, select: { id: true } });
  const { LISTA_DE_ESCOPOS } = await import("@/lib/tokens-pessoais/regras");
  await p.personalApiToken.upsert({
    where: { tokenHash: hash(pessoal) },
    update: { revokedAt: null, expiresAt: new Date("2030-12-01T12:00:00Z"), scopes: LISTA_DE_ESCOPOS.join(",") },
    create: { tenantId, userId: admin.id, name: "Bateria de isolamento", tokenHash: hash(pessoal), hint: pessoal.slice(-4), scopes: LISTA_DE_ESCOPOS.join(","), expiresAt: new Date("2030-12-01T12:00:00Z") },
  });
  await p.opsApiCredential.upsert({ where: { tenantId }, update: { tokenHash: hash(ops) }, create: { tenantId, tokenHash: hash(ops) } });
  const { LISTA_DE_ESCOPOS_DA_CHAVE } = await import("@/lib/chaves-api/regras");
  await p.apiKey.upsert({
    where: { keyHash: hash(escritorio) },
    update: { revokedAt: null, expiresAt: null, scopes: LISTA_DE_ESCOPOS_DA_CHAVE.join(","), allowedIps: null },
    create: { tenantId, name: "Bateria de isolamento", hint: escritorio.slice(-4), keyHash: hash(escritorio), scopes: LISTA_DE_ESCOPOS_DA_CHAVE.join(","), createdById: admin.id },
  });
  // A automação genérica e a do robô de Contratos e honorários, que só atende com ela ativa.
  const { SLUG_DO_ROBO } = await import("@/lib/honorarios/robo");
  for (const slug of [SLUG_DA_BATERIA, SLUG_DO_ROBO]) {
    await p.opsWatcher.upsert({
      where: { tenantId_slug: { tenantId, slug } },
      update: { isActive: true },
      create: { tenantId, slug, name: `Automação da bateria (${slug})`, ownerId: admin.id },
    });
  }
  // Uma tarefa de robô em execução na automação, com o pedido de ajuda aberto, e uma
  // varredura do robô de Contratos em andamento: o que as rotas dos robôs procuram
  // pelo id. Uma vez por escritório.
  if (!(await p.robotTask.count({ where: { tenantId, machineSlug: SLUG_DA_BATERIA } }))) {
    const tarefa = await p.robotTask.create({
      data: { tenantId, kind: "teste_bateria", payload: "{}", status: "EM_EXECUCAO", machineSlug: SLUG_DA_BATERIA, claimedAt: new Date("2026-12-01T12:00:00Z"), attempts: 1 },
      select: { id: true },
    });
    await p.robotAssist.create({ data: { tenantId, taskId: tarefa.id, attempt: 1, reason: "captcha", deadlineAt: new Date("2030-12-01T12:00:00Z") } });
  }
  if (!(await p.honorarioSyncJob.count({ where: { tenantId } }))) {
    await p.honorarioSyncJob.create({ data: { tenantId, status: "executando", origem: "manual", solicitadoEm: new Date("2026-12-01T12:00:00Z"), iniciadoEm: new Date("2026-12-01T12:00:00Z"), ativoTenantId: tenantId } });
  }
  // Um site, um app e uma chave adicional do Ops Center: o que as telas dele editam pelo id.
  if (!(await p.opsSite.count({ where: { tenantId } }))) {
    await p.opsSite.create({ data: { tenantId, name: "Site da bateria", url: "https://exemplo.com.br" } });
    await p.opsApp.create({ data: { tenantId, name: "App da bateria" } });
    await p.opsApiKey.create({ data: { tenantId, name: "Chave da bateria" } });
  }
  return { pessoal, ops, escritorio };
}
