// "Do Connect": os anexos que já existem nos módulos, para cada empresa, numa
// pasta só de leitura dos Arquivos (09/10/2026).
//
// Nada é copiado nem movido: cada linha é o anexo onde ele mora (a solicitação,
// a pendência, o processo...), listado aqui e baixado pela rota de download do
// próprio módulo. Por isso a régua de quem vê cada origem é a MESMA da rota de
// download dela — listar o que a pessoa não consegue baixar seria pior que não
// listar. Quando uma rota muda a régua, esta lista acompanha.
//
// Para organizar, "Guardar numa pasta" copia o arquivo para uma pasta de
// verdade dos Arquivos (`lerDoConnect` + `guardarArquivo`).

import { getPrisma } from "@/lib/prisma";
import { canActOnSector, canViewSector, type AuthContext } from "@/lib/auth/context";
import { canViewSensitiveField } from "@/lib/auth/sensitiveFields";
import { isModuleEnabled, setoresDoModulo } from "@/lib/modules";
import { getModuleDef } from "@/lib/module-catalog";
import { grupoSensivelDoDocumento, lerArquivoDoDocumentoDaFicha } from "@/lib/documents";
import { podeVerSolicitacao } from "@/lib/solicitacoes/acesso";
import { anexosDaSolicitacao } from "@/lib/solicitacoes/armazenamento";
import { lerAnexo as lerAnexoDaPendencia } from "@/lib/financeiro/pendencias/armazenamento";
import { podeAbrirPendencia, reguaDasPendencias, type ReguaDasPendencias } from "@/lib/financeiro/pendencias/acesso";
import { arquivosDoProcesso } from "@/lib/societario/conversa";
import { lerArquivoDoDocumento } from "@/lib/clientDocuments";
import { anexosDaConversa } from "@/lib/financeiro/comunicacao/armazenamento";
import { accessiblePipelineWhere, scopedHandoffWhere } from "@/lib/auth/scope";
import { enderecoDe } from "@/lib/enderecoCurto";
import { podeVerOTipo } from "@/lib/financeiro/acessoDaConta";
import { armazenamentoDosAnexos } from "@/lib/financeiro/anexos";
import { tituloDaTransferencia } from "@/lib/handoffs";
import { nomeExibicao } from "@/lib/companyName";
import { armazenamentoDoDrive, temPrevia } from "./servidor";

export const ORIGENS_DO_CONNECT = ["documentos", "solicitacoes", "pendencias", "processos", "envios", "conversa", "transferencias", "tarefas", "contas"] as const;
export type OrigemDoConnect = (typeof ORIGENS_DO_CONNECT)[number];

export const ROTULO_DA_ORIGEM: Record<OrigemDoConnect, string> = {
  documentos: "Documentos da ficha",
  solicitacoes: "Solicitações",
  pendencias: "Pendências",
  processos: "Processos do Societário",
  envios: "Envios ao cliente",
  conversa: "Conversa",
  transferencias: "Transferências entre setores",
  tarefas: "Tarefas do quadro",
  contas: "Contas a pagar e a receber",
};

export type ItemDoConnect = {
  origem: OrigemDoConnect;
  id: string;
  nome: string;
  tamanho: number | null;
  enviadoEm: string;
  enviadoPor: string | null;
  peloCliente: boolean;
  /** Onde ele está: "Solicitação nº 12 · Alteração contratual". */
  contexto: string;
  /** A rota de download do módulo, que confere o acesso de novo. */
  baixar: string;
  /** A tela do módulo onde o anexo vive, quando há uma. */
  abrirNaOrigem: string | null;
  previa: boolean;
};

export type GrupoDoConnect = { origem: OrigemDoConnect; rotulo: string; itens: ItemDoConnect[] };

/** Os setores de um módulo neste escritório (ou o do catálogo) — o dono e os que também usam (21/10/2026). */
async function setoresDe(tenantId: string, modulo: string): Promise<string[]> {
  return (await setoresDoModulo(tenantId, modulo)) ?? [getModuleDef(modulo)?.sectorCode ?? modulo];
}

/**
 * O que cada origem permite a quem pede — o mesmo que a rota de download dela
 * confere. Junto vai a régua das pendências, que (como as solicitações) são
 * conferidas uma a uma: o setor é o de cada pendência, não o do módulo.
 */
async function origensAoAlcance(ctx: AuthContext): Promise<{ ok: Set<OrigemDoConnect>; pendencias: ReguaDasPendencias; contas: ("PAGAR" | "RECEBER")[] }> {
  const t = ctx.tenantId;
  const [solicitacoes, pendencias, processos, conversa, pagar, receber] = await Promise.all([
    isModuleEnabled(t, "portal_solicitacoes"),
    reguaDasPendencias(t),
    isModuleEnabled(t, "societario_processos"),
    isModuleEnabled(t, "bpo_comunicacao"),
    podeVerOTipo(ctx, "PAGAR"),
    podeVerOTipo(ctx, "RECEBER"),
  ]);
  // A transferência e o cartão do quadro são conferidos na consulta, um a um
  // (17/12/2026, FUN-1421): quem vê a transferência, quem alcança o quadro.
  const ok = new Set<OrigemDoConnect>(["documentos", "transferencias", "tarefas"]);
  const contas = [...(pagar ? (["PAGAR"] as const) : []), ...(receber ? (["RECEBER"] as const) : [])];
  if (contas.length > 0) ok.add("contas");
  // As solicitações são conferidas uma a uma (setor ou responsável); os envios,
  // como na rota deles, só pelo escritório.
  if (solicitacoes) ok.add("solicitacoes").add("envios");
  if (pendencias.ligados) ok.add("pendencias");
  if (processos && canActOnSector(ctx, await setoresDe(t, "societario_processos"))) ok.add("processos");
  if (conversa && canViewSector(ctx, await setoresDe(t, "bpo_comunicacao"))) ok.add("conversa");
  return { ok, pendencias, contas };
}

/** Os cartões do quadro de uma ou mais empresas, com as subtarefas, nos quadros que a pessoa alcança. */
async function cartoesDasEmpresas(ctx: AuthContext, companyIds: string[]) {
  const daEmpresa = { entityType: "COMPANY" as const, entityId: { in: companyIds } };
  const cartoes = await getPrisma().pipelineItem.findMany({
    where: { tenantId: ctx.tenantId, pipeline: accessiblePipelineWhere(ctx), OR: [daEmpresa, { parent: daEmpresa }] },
    select: { id: true, number: true, title: true, entityType: true, entityId: true, parent: { select: { entityId: true } } },
  });
  return new Map(cartoes.map((c) => [c.id, { id: c.id, number: c.number, titulo: c.title, companyId: (c.entityType === "COMPANY" ? c.entityId : c.parent?.entityId) ?? null }]));
}

const iso = (d: Date) => d.toISOString();

/** Os anexos da empresa nos módulos, por origem, mais novo primeiro. Só as origens com algo para mostrar. */
export async function anexosDoConnect(ctx: AuthContext, companyId: string): Promise<GrupoDoConnect[]> {
  const prisma = getPrisma();
  const t = ctx.tenantId;
  const { ok, pendencias: regua, contas: tiposDeConta } = await origensAoAlcance(ctx);
  const LIMITE = 200;
  const cartoes = await cartoesDasEmpresas(ctx, [companyId]);

  const [documentos, solicitacoes, pendencias, processos, envios, conversa, transferencias, tarefas, contas] = await Promise.all([
    prisma.document.findMany({
      where: { tenantId: t, entityType: "COMPANY", entityId: companyId },
      orderBy: { createdAt: "desc" },
      take: LIMITE,
      select: { id: true, fileName: true, fileSize: true, mimeType: true, createdAt: true, category: true, uploadedBy: { select: { name: true } } },
    }),
    ok.has("solicitacoes")
      ? prisma.serviceRequestAttachment.findMany({
          where: { request: { tenantId: t, companyId } },
          orderBy: { createdAt: "desc" },
          take: LIMITE,
          select: {
            id: true, fileName: true, sizeBytes: true, mimeType: true, createdAt: true, uploadedByPortalUserId: true,
            uploadedByUser: { select: { name: true } }, uploadedByPortal: { select: { name: true } },
            request: { select: { id: true, number: true, sectorCode: true, assigneeId: true, subject: { select: { label: true } } } },
          },
        })
      : Promise.resolve([]),
    ok.has("pendencias")
      ? prisma.clientRequestAttachment.findMany({
          where: { request: { tenantId: t, companyId } },
          orderBy: { createdAt: "desc" },
          take: LIMITE,
          select: {
            id: true, fileName: true, sizeBytes: true, mimeType: true, createdAt: true, uploadedByPortalUserId: true,
            uploadedByUser: { select: { name: true } }, uploadedByPortal: { select: { name: true } },
            request: { select: { id: true, title: true, tenantId: true, sectorCode: true } },
          },
        })
      : Promise.resolve([]),
    ok.has("processos")
      ? prisma.processDocument.findMany({
          where: { tenantId: t, process: { companyId } },
          orderBy: { createdAt: "desc" },
          take: LIMITE,
          select: {
            id: true, fileName: true, sizeBytes: true, mimeType: true, createdAt: true, uploadedByPortalUserId: true, description: true,
            uploadedByUser: { select: { name: true } }, uploadedByPortal: { select: { name: true } },
            process: { select: { id: true, title: true, type: { select: { name: true } } } },
          },
        })
      : Promise.resolve([]),
    ok.has("envios")
      ? prisma.clientDocument.findMany({
          where: { tenantId: t, companyId, fileUrl: { not: null } },
          orderBy: { createdAt: "desc" },
          take: LIMITE,
          select: { id: true, title: true, fileName: true, fileSize: true, mimeType: true, createdAt: true, createdBy: { select: { name: true } } },
        })
      : Promise.resolve([]),
    ok.has("conversa")
      ? prisma.companyMessageAttachment.findMany({
          where: { tenantId: t, message: { companyId } },
          orderBy: { createdAt: "desc" },
          take: LIMITE,
          select: {
            id: true, fileName: true, sizeBytes: true, mimeType: true, createdAt: true,
            message: { select: { authorPortalUserId: true, authorUser: { select: { name: true } }, authorPortal: { select: { name: true } } } },
          },
        })
      : Promise.resolve([]),
    prisma.handoffAttachment.findMany({
      where: { tenantId: t, handoff: { AND: [scopedHandoffWhere(ctx), { entityType: "COMPANY", entityId: companyId }] } },
      orderBy: { createdAt: "desc" },
      take: LIMITE,
      select: {
        id: true, fileName: true, sizeBytes: true, mimeType: true, createdAt: true, uploadedByUser: { select: { name: true } },
        handoff: { select: { id: true, number: true, subject: true } },
      },
    }),
    cartoes.size > 0
      ? prisma.document.findMany({
          where: { tenantId: t, entityType: "PIPELINE_ITEM", entityId: { in: [...cartoes.keys()] } },
          orderBy: { createdAt: "desc" },
          take: LIMITE,
          select: { id: true, entityId: true, fileName: true, fileSize: true, createdAt: true, uploadedBy: { select: { name: true } } },
        })
      : Promise.resolve([]),
    ok.has("contas")
      ? prisma.financeEntryAttachment.findMany({
          where: { tenantId: t, entry: { companyId, kind: { in: tiposDeConta } } },
          orderBy: { createdAt: "desc" },
          take: LIMITE,
          select: {
            id: true, fileName: true, sizeBytes: true, mimeType: true, createdAt: true, uploadedByUser: { select: { name: true } },
            entry: { select: { description: true, kind: true } },
          },
        })
      : Promise.resolve([]),
  ]);

  const grupos: GrupoDoConnect[] = [
    {
      origem: "documentos",
      rotulo: ROTULO_DA_ORIGEM.documentos,
      itens: documentos.map((d) => ({
        origem: "documentos",
        id: d.id,
        nome: d.fileName,
        tamanho: d.fileSize,
        enviadoEm: iso(d.createdAt),
        enviadoPor: d.uploadedBy?.name ?? null,
        peloCliente: false,
        contexto: "Aba Documentos da ficha",
        baixar: `/api/documents/${d.id}`,
        abrirNaOrigem: null,
        previa: false,
      })),
    },
    {
      origem: "solicitacoes",
      rotulo: ROTULO_DA_ORIGEM.solicitacoes,
      itens: solicitacoes
        .filter((a) => podeVerSolicitacao(ctx, a.request))
        .map((a) => ({
          origem: "solicitacoes",
          id: a.id,
          nome: a.fileName,
          tamanho: a.sizeBytes,
          enviadoEm: iso(a.createdAt),
          enviadoPor: a.uploadedByPortal?.name ?? a.uploadedByUser?.name ?? null,
          peloCliente: a.uploadedByPortalUserId !== null,
          contexto: `Solicitação nº ${a.request.number} · ${a.request.subject.label}`,
          baixar: `/api/solicitacoes/anexos/${a.id}`,
          abrirNaOrigem: `/solicitacoes/${a.request.id}`,
          previa: temPrevia(a.mimeType, a.fileName),
        })),
    },
    {
      origem: "pendencias",
      rotulo: ROTULO_DA_ORIGEM.pendencias,
      itens: pendencias
        .filter((a) => podeAbrirPendencia(ctx, regua, a.request))
        .map((a) => ({
          origem: "pendencias",
          id: a.id,
          nome: a.fileName,
          tamanho: a.sizeBytes,
          enviadoEm: iso(a.createdAt),
          enviadoPor: a.uploadedByPortal?.name ?? a.uploadedByUser?.name ?? null,
          peloCliente: a.uploadedByPortalUserId !== null,
          contexto: `Pendência · ${a.request.title}`,
          baixar: `/api/pendencias/anexos/${a.id}`,
          abrirNaOrigem: `/pendencias/${a.request.id}`,
          previa: temPrevia(a.mimeType, a.fileName),
        })),
    },
    {
      origem: "processos",
      rotulo: ROTULO_DA_ORIGEM.processos,
      itens: processos.map((a) => ({
        origem: "processos",
        id: a.id,
        nome: a.fileName,
        tamanho: a.sizeBytes,
        enviadoEm: iso(a.createdAt),
        enviadoPor: a.uploadedByPortal?.name ?? a.uploadedByUser?.name ?? null,
        peloCliente: a.uploadedByPortalUserId !== null,
        contexto: [a.process.title || a.process.type.name, a.description].filter(Boolean).join(" · "),
        baixar: `/api/processos/documentos/${a.id}`,
        abrirNaOrigem: `/processos/${a.process.id}#documentos-do-processo`,
        previa: temPrevia(a.mimeType, a.fileName),
      })),
    },
    {
      origem: "envios",
      rotulo: ROTULO_DA_ORIGEM.envios,
      itens: envios.map((d) => ({
        origem: "envios",
        id: d.id,
        nome: d.fileName ?? "arquivo",
        tamanho: d.fileSize,
        enviadoEm: iso(d.createdAt),
        enviadoPor: d.createdBy?.name ?? null,
        peloCliente: false,
        contexto: `Envio · ${d.title}`,
        baixar: `/solicitacoes/envios/${d.id}/arquivo`,
        abrirNaOrigem: `/solicitacoes/envios/${d.id}`,
        previa: false,
      })),
    },
    {
      origem: "conversa",
      rotulo: ROTULO_DA_ORIGEM.conversa,
      itens: conversa.map((a) => ({
        origem: "conversa",
        id: a.id,
        nome: a.fileName,
        tamanho: a.sizeBytes,
        enviadoEm: iso(a.createdAt),
        enviadoPor: a.message.authorPortal?.name ?? a.message.authorUser?.name ?? null,
        peloCliente: a.message.authorPortalUserId !== null,
        contexto: "Conversa com o cliente",
        baixar: `/api/comunicacao/anexos/${a.id}`,
        abrirNaOrigem: `/comunicacao?empresa=${companyId}`,
        previa: false,
      })),
    },
    {
      origem: "transferencias",
      rotulo: ROTULO_DA_ORIGEM.transferencias,
      itens: transferencias.map((a) => ({
        origem: "transferencias",
        id: a.id,
        nome: a.fileName,
        tamanho: a.sizeBytes,
        enviadoEm: iso(a.createdAt),
        enviadoPor: a.uploadedByUser?.name ?? null,
        peloCliente: false,
        contexto: `Transferência nº ${a.handoff.number} · ${tituloDaTransferencia(a.handoff)}`,
        baixar: `/api/transferencias/anexos/${a.id}`,
        abrirNaOrigem: enderecoDe("transferencia", a.handoff),
        previa: temPrevia(a.mimeType, a.fileName),
      })),
    },
    {
      origem: "tarefas",
      rotulo: ROTULO_DA_ORIGEM.tarefas,
      itens: tarefas.map((d) => {
        const cartao = cartoes.get(d.entityId)!;
        return {
          origem: "tarefas",
          id: d.id,
          nome: d.fileName,
          tamanho: d.fileSize,
          enviadoEm: iso(d.createdAt),
          enviadoPor: d.uploadedBy?.name ?? null,
          peloCliente: false,
          contexto: `Tarefa nº ${cartao.number}${cartao.titulo ? ` · ${cartao.titulo}` : ""}`,
          baixar: `/api/documents/${d.id}`,
          abrirNaOrigem: enderecoDe("tarefa", cartao),
          previa: false,
        };
      }),
    },
    {
      origem: "contas",
      rotulo: ROTULO_DA_ORIGEM.contas,
      itens: contas.map((a) => ({
        origem: "contas",
        id: a.id,
        nome: a.fileName,
        tamanho: a.sizeBytes,
        enviadoEm: iso(a.createdAt),
        enviadoPor: a.uploadedByUser?.name ?? null,
        peloCliente: false,
        contexto: [a.entry.kind === "PAGAR" ? "Conta a pagar" : "Conta a receber", a.entry.description].filter(Boolean).join(" · "),
        baixar: `/api/financeiro/anexos/${a.id}`,
        abrirNaOrigem: a.entry.kind === "PAGAR" ? "/pagar" : "/receber",
        previa: false,
      })),
    },
  ];
  return grupos.filter((g) => g.itens.length > 0);
}

/**
 * Quantos anexos cada empresa tem nos módulos, ao alcance de quem pede — o
 * número da lista de empresas dos Arquivos. Uma consulta por origem para a
 * página inteira, com as mesmas réguas de `anexosDoConnect` (sem o teto de 200
 * por origem, que é da listagem).
 */
export async function totaisDoConnect(ctx: AuthContext, companyIds: string[]): Promise<Map<string, number>> {
  const total = new Map<string, number>();
  if (companyIds.length === 0) return total;
  const prisma = getPrisma();
  const t = ctx.tenantId;
  const { ok, pendencias: regua, contas: tiposDeConta } = await origensAoAlcance(ctx);
  const cartoes = await cartoesDasEmpresas(ctx, companyIds);
  const somar = (companyId: string | null | undefined, n = 1) => {
    if (companyId) total.set(companyId, (total.get(companyId) ?? 0) + n);
  };

  const [documentos, solicitacoes, pendencias, processos, envios, conversa, transferencias, tarefas, contas] = await Promise.all([
    prisma.document.groupBy({ by: ["entityId"], where: { tenantId: t, entityType: "COMPANY", entityId: { in: companyIds } }, _count: { _all: true } }),
    ok.has("solicitacoes")
      ? prisma.serviceRequestAttachment.findMany({
          where: { request: { tenantId: t, companyId: { in: companyIds } } },
          select: { request: { select: { companyId: true, sectorCode: true, assigneeId: true } } },
        })
      : Promise.resolve([]),
    ok.has("pendencias")
      ? prisma.clientRequestAttachment.findMany({
          where: { request: { tenantId: t, companyId: { in: companyIds } } },
          select: { request: { select: { companyId: true, tenantId: true, sectorCode: true } } },
        })
      : Promise.resolve([]),
    ok.has("processos")
      ? prisma.processDocument.findMany({ where: { tenantId: t, process: { companyId: { in: companyIds } } }, select: { process: { select: { companyId: true } } } })
      : Promise.resolve([]),
    ok.has("envios")
      ? prisma.clientDocument.groupBy({ by: ["companyId"], where: { tenantId: t, companyId: { in: companyIds }, fileUrl: { not: null } }, _count: { _all: true } })
      : Promise.resolve([]),
    ok.has("conversa")
      ? prisma.companyMessageAttachment.findMany({ where: { tenantId: t, message: { companyId: { in: companyIds } } }, select: { message: { select: { companyId: true } } } })
      : Promise.resolve([]),
    prisma.handoffAttachment.findMany({
      where: { tenantId: t, handoff: { AND: [scopedHandoffWhere(ctx), { entityType: "COMPANY", entityId: { in: companyIds } }] } },
      select: { handoff: { select: { entityId: true } } },
    }),
    cartoes.size > 0
      ? prisma.document.groupBy({ by: ["entityId"], where: { tenantId: t, entityType: "PIPELINE_ITEM", entityId: { in: [...cartoes.keys()] } }, _count: { _all: true } })
      : Promise.resolve([]),
    ok.has("contas")
      ? prisma.financeEntryAttachment.findMany({ where: { tenantId: t, entry: { companyId: { in: companyIds }, kind: { in: tiposDeConta } } }, select: { entry: { select: { companyId: true } } } })
      : Promise.resolve([]),
  ]);
  for (const d of documentos) somar(d.entityId, d._count._all);
  for (const a of solicitacoes) if (podeVerSolicitacao(ctx, a.request)) somar(a.request.companyId);
  for (const a of pendencias) if (podeAbrirPendencia(ctx, regua, a.request)) somar(a.request.companyId);
  for (const a of processos) somar(a.process.companyId);
  for (const d of envios) somar(d.companyId, d._count._all);
  for (const a of conversa) somar(a.message.companyId);
  for (const a of transferencias) somar(a.handoff.entityId);
  for (const d of tarefas) somar(cartoes.get(d.entityId)?.companyId, d._count._all);
  for (const a of contas) somar(a.entry.companyId);
  return total;
}

/** Quantos anexos a empresa tem nos módulos, ao alcance de quem pede — para a linha da pasta "Do Connect". */
export async function totalDoConnect(ctx: AuthContext, companyId: string): Promise<number> {
  return (await anexosDoConnect(ctx, companyId)).reduce((n, g) => n + g.itens.length, 0);
}

/**
 * O conteúdo de um anexo do "Do Connect", para copiar para uma pasta. Confere
 * de novo a régua da origem (e o sensível, nos documentos da ficha) e devolve
 * a empresa dele, que a cópia exige ser a mesma da pasta de destino.
 */
export async function lerDoConnect(
  ctx: AuthContext,
  origem: OrigemDoConnect,
  id: string
): Promise<{ nome: string; mime: string; conteudo: Buffer; companyId: string } | null> {
  const prisma = getPrisma();
  const t = ctx.tenantId;
  const { ok, pendencias: regua, contas: tiposDeConta } = await origensAoAlcance(ctx);
  if (!ok.has(origem)) return null;

  switch (origem) {
    case "documentos": {
      const d = await prisma.document.findFirst({
        where: { id, tenantId: t, entityType: "COMPANY" },
        select: { fileName: true, fileUrl: true, mimeType: true, category: true, sensitive: true, entityId: true },
      });
      if (!d) return null;
      const grupo = grupoSensivelDoDocumento(d.category, d.sensitive);
      if (grupo && !(await canViewSensitiveField(ctx, grupo))) return null;
      const conteudo = await lerArquivoDoDocumentoDaFicha(d.fileUrl);
      return conteudo ? { nome: d.fileName, mime: d.mimeType, conteudo, companyId: d.entityId } : null;
    }
    case "solicitacoes": {
      const a = await prisma.serviceRequestAttachment.findFirst({
        where: { id, request: { tenantId: t } },
        select: { fileName: true, fileUrl: true, mimeType: true, request: { select: { companyId: true, sectorCode: true, assigneeId: true } } },
      });
      if (!a || !podeVerSolicitacao(ctx, a.request)) return null;
      const conteudo = await anexosDaSolicitacao.lerAnexo(a.fileUrl);
      return conteudo ? { nome: a.fileName, mime: a.mimeType, conteudo, companyId: a.request.companyId } : null;
    }
    case "pendencias": {
      const a = await prisma.clientRequestAttachment.findFirst({
        where: { id, request: { tenantId: t } },
        select: { fileName: true, fileUrl: true, mimeType: true, request: { select: { companyId: true, tenantId: true, sectorCode: true } } },
      });
      if (!a || !podeAbrirPendencia(ctx, regua, a.request)) return null;
      const conteudo = await lerAnexoDaPendencia(a.fileUrl);
      return conteudo ? { nome: a.fileName, mime: a.mimeType, conteudo, companyId: a.request.companyId } : null;
    }
    case "processos": {
      const a = await prisma.processDocument.findFirst({
        where: { id, tenantId: t },
        select: { fileName: true, fileUrl: true, mimeType: true, process: { select: { companyId: true } } },
      });
      if (!a) return null;
      const conteudo = await arquivosDoProcesso.lerAnexo(a.fileUrl);
      return conteudo ? { nome: a.fileName, mime: a.mimeType, conteudo, companyId: a.process.companyId } : null;
    }
    case "envios": {
      const d = await prisma.clientDocument.findFirst({
        where: { id, tenantId: t },
        select: { fileName: true, fileUrl: true, mimeType: true, companyId: true },
      });
      if (!d?.fileUrl) return null;
      const conteudo = await lerArquivoDoDocumento(d.fileUrl);
      return conteudo ? { nome: d.fileName ?? "arquivo", mime: d.mimeType ?? "application/octet-stream", conteudo, companyId: d.companyId } : null;
    }
    case "conversa": {
      const a = await prisma.companyMessageAttachment.findFirst({
        where: { id, tenantId: t },
        select: { fileName: true, fileUrl: true, mimeType: true, message: { select: { companyId: true } } },
      });
      if (!a) return null;
      const conteudo = await anexosDaConversa.lerAnexo(a.fileUrl);
      return conteudo ? { nome: a.fileName, mime: a.mimeType, conteudo, companyId: a.message.companyId } : null;
    }
    case "transferencias": {
      const a = await prisma.handoffAttachment.findFirst({
        where: { id, tenantId: t, handoff: { AND: [scopedHandoffWhere(ctx), { entityType: "COMPANY" }] } },
        select: { fileName: true, fileUrl: true, mimeType: true, handoff: { select: { entityId: true } } },
      });
      if (!a) return null;
      const conteudo = await armazenamentoDoDrive.lerAnexo(a.fileUrl);
      return conteudo ? { nome: a.fileName, mime: a.mimeType, conteudo, companyId: a.handoff.entityId } : null;
    }
    case "tarefas": {
      const d = await prisma.document.findFirst({
        where: { id, tenantId: t, entityType: "PIPELINE_ITEM" },
        select: { fileName: true, fileUrl: true, mimeType: true, category: true, sensitive: true, entityId: true },
      });
      if (!d) return null;
      const cartao = await prisma.pipelineItem.findFirst({
        where: { id: d.entityId, tenantId: t, pipeline: accessiblePipelineWhere(ctx) },
        select: { entityType: true, entityId: true, parent: { select: { entityType: true, entityId: true } } },
      });
      const dono = cartao?.entityType === "COMPANY" ? cartao : cartao?.parent?.entityType === "COMPANY" ? cartao.parent : null;
      const grupo = grupoSensivelDoDocumento(d.category, d.sensitive);
      if (!dono?.entityId || (grupo && !(await canViewSensitiveField(ctx, grupo)))) return null;
      const conteudo = await lerArquivoDoDocumentoDaFicha(d.fileUrl);
      return conteudo ? { nome: d.fileName, mime: d.mimeType, conteudo, companyId: dono.entityId } : null;
    }
    case "contas": {
      const a = await prisma.financeEntryAttachment.findFirst({
        where: { id, tenantId: t, entry: { kind: { in: tiposDeConta } } },
        select: { fileName: true, fileUrl: true, mimeType: true, entry: { select: { companyId: true } } },
      });
      if (!a?.entry.companyId) return null;
      const conteudo = await armazenamentoDosAnexos.lerAnexo(a.fileUrl);
      return conteudo ? { nome: a.fileName, mime: a.mimeType, conteudo, companyId: a.entry.companyId } : null;
    }
  }
}

// ─── Busca pelo nome em todas as empresas (17/12/2026) ──────────────────────

/** Um anexo achado pela busca, com a empresa dele: a busca não parte de uma pasta. */
export type ItemDoConnectAchado = ItemDoConnect & { empresa: { id: string; nome: string } | null };

/** Quantos de cada origem a busca lê do banco antes de juntar as listas e cortar. */
const POR_ORIGEM_NA_BUSCA = 25;

/**
 * Os anexos dos módulos com todas as `palavras` no nome, em qualquer empresa,
 * com a mesma régua de `anexosDoConnect` (a da rota de download de cada
 * origem). Mais novos primeiro, até `limite`.
 *
 * Até aqui a pasta "Do Connect" só aparecia dentro de uma empresa: a busca dos
 * Arquivos e a Ceci não achavam o anexo de uma transferência ou de uma
 * solicitação sem saber de que empresa ele era.
 */
export async function buscarNoDoConnect(ctx: AuthContext, palavras: readonly string[], limite = 30): Promise<{ itens: ItemDoConnectAchado[]; temMais: boolean }> {
  if (palavras.length === 0) return { itens: [], temMais: false };
  const prisma = getPrisma();
  const t = ctx.tenantId;
  const { ok, pendencias: regua, contas: tiposDeConta } = await origensAoAlcance(ctx);
  const nome = { AND: palavras.map((p) => ({ fileName: { contains: p } })) };
  const take = POR_ORIGEM_NA_BUSCA;
  const desc = { createdAt: "desc" as const };

  const [documentos, solicitacoes, pendencias, processos, envios, conversa, transferencias, docsDeCartao, contas] = await Promise.all([
    prisma.document.findMany({
      where: { tenantId: t, entityType: "COMPANY", ...nome },
      orderBy: desc,
      take,
      select: { id: true, entityId: true, fileName: true, fileSize: true, createdAt: true, uploadedBy: { select: { name: true } } },
    }),
    ok.has("solicitacoes")
      ? prisma.serviceRequestAttachment.findMany({
          where: { request: { tenantId: t }, ...nome },
          orderBy: desc,
          take,
          select: {
            id: true, fileName: true, sizeBytes: true, mimeType: true, createdAt: true, uploadedByPortalUserId: true,
            uploadedByUser: { select: { name: true } }, uploadedByPortal: { select: { name: true } },
            request: { select: { id: true, number: true, companyId: true, sectorCode: true, assigneeId: true, subject: { select: { label: true } } } },
          },
        })
      : Promise.resolve([]),
    ok.has("pendencias")
      ? prisma.clientRequestAttachment.findMany({
          where: { request: { tenantId: t }, ...nome },
          orderBy: desc,
          take,
          select: {
            id: true, fileName: true, sizeBytes: true, mimeType: true, createdAt: true, uploadedByPortalUserId: true,
            uploadedByUser: { select: { name: true } }, uploadedByPortal: { select: { name: true } },
            request: { select: { id: true, title: true, companyId: true, tenantId: true, sectorCode: true } },
          },
        })
      : Promise.resolve([]),
    ok.has("processos")
      ? prisma.processDocument.findMany({
          where: { tenantId: t, ...nome },
          orderBy: desc,
          take,
          select: {
            id: true, fileName: true, sizeBytes: true, mimeType: true, createdAt: true, uploadedByPortalUserId: true, description: true,
            uploadedByUser: { select: { name: true } }, uploadedByPortal: { select: { name: true } },
            process: { select: { id: true, companyId: true, title: true, type: { select: { name: true } } } },
          },
        })
      : Promise.resolve([]),
    ok.has("envios")
      ? prisma.clientDocument.findMany({
          where: { tenantId: t, fileUrl: { not: null }, AND: palavras.map((p) => ({ OR: [{ fileName: { contains: p } }, { title: { contains: p } }] })) },
          orderBy: desc,
          take,
          select: { id: true, companyId: true, title: true, fileName: true, fileSize: true, createdAt: true, createdBy: { select: { name: true } } },
        })
      : Promise.resolve([]),
    ok.has("conversa")
      ? prisma.companyMessageAttachment.findMany({
          where: { tenantId: t, ...nome },
          orderBy: desc,
          take,
          select: {
            id: true, fileName: true, sizeBytes: true, createdAt: true,
            message: { select: { companyId: true, authorPortalUserId: true, authorUser: { select: { name: true } }, authorPortal: { select: { name: true } } } },
          },
        })
      : Promise.resolve([]),
    prisma.handoffAttachment.findMany({
      where: { tenantId: t, handoff: { AND: [scopedHandoffWhere(ctx), { entityType: "COMPANY" }] }, ...nome },
      orderBy: desc,
      take,
      select: {
        id: true, fileName: true, sizeBytes: true, mimeType: true, createdAt: true, uploadedByUser: { select: { name: true } },
        handoff: { select: { id: true, number: true, subject: true, entityId: true } },
      },
    }),
    prisma.document.findMany({
      where: { tenantId: t, entityType: "PIPELINE_ITEM", ...nome },
      orderBy: desc,
      take,
      select: { id: true, entityId: true, fileName: true, fileSize: true, createdAt: true, uploadedBy: { select: { name: true } } },
    }),
    ok.has("contas")
      ? prisma.financeEntryAttachment.findMany({
          where: { tenantId: t, entry: { kind: { in: tiposDeConta } }, ...nome },
          orderBy: desc,
          take,
          select: {
            id: true, fileName: true, sizeBytes: true, createdAt: true, uploadedByUser: { select: { name: true } },
            entry: { select: { companyId: true, description: true, kind: true } },
          },
        })
      : Promise.resolve([]),
  ]);

  // O cartão do quadro: só o que a pessoa alcança, e da empresa dele (ou da tarefa-mãe).
  const cartoes = docsDeCartao.length
    ? await prisma.pipelineItem.findMany({
        where: { tenantId: t, id: { in: [...new Set(docsDeCartao.map((d) => d.entityId))] }, pipeline: accessiblePipelineWhere(ctx) },
        select: { id: true, number: true, title: true, entityType: true, entityId: true, parent: { select: { entityType: true, entityId: true } } },
      })
    : [];
  const cartaoPorId = new Map(cartoes.map((c) => [c.id, c]));

  type Bruto = ItemDoConnect & { companyId: string | null };
  const brutos: Bruto[] = [
    ...documentos.map((d) => ({
      origem: "documentos" as const, id: d.id, nome: d.fileName, tamanho: d.fileSize, enviadoEm: iso(d.createdAt), enviadoPor: d.uploadedBy?.name ?? null,
      peloCliente: false, contexto: "Aba Documentos da ficha", baixar: `/api/documents/${d.id}`, abrirNaOrigem: null, previa: false, companyId: d.entityId,
    })),
    ...solicitacoes.filter((a) => podeVerSolicitacao(ctx, a.request)).map((a) => ({
      origem: "solicitacoes" as const, id: a.id, nome: a.fileName, tamanho: a.sizeBytes, enviadoEm: iso(a.createdAt),
      enviadoPor: a.uploadedByPortal?.name ?? a.uploadedByUser?.name ?? null, peloCliente: a.uploadedByPortalUserId !== null,
      contexto: `Solicitação nº ${a.request.number} · ${a.request.subject.label}`, baixar: `/api/solicitacoes/anexos/${a.id}`,
      abrirNaOrigem: `/solicitacoes/${a.request.id}`, previa: temPrevia(a.mimeType, a.fileName), companyId: a.request.companyId,
    })),
    ...pendencias.filter((a) => podeAbrirPendencia(ctx, regua, a.request)).map((a) => ({
      origem: "pendencias" as const, id: a.id, nome: a.fileName, tamanho: a.sizeBytes, enviadoEm: iso(a.createdAt),
      enviadoPor: a.uploadedByPortal?.name ?? a.uploadedByUser?.name ?? null, peloCliente: a.uploadedByPortalUserId !== null,
      contexto: `Pendência · ${a.request.title}`, baixar: `/api/pendencias/anexos/${a.id}`, abrirNaOrigem: `/pendencias/${a.request.id}`,
      previa: temPrevia(a.mimeType, a.fileName), companyId: a.request.companyId,
    })),
    ...processos.map((a) => ({
      origem: "processos" as const, id: a.id, nome: a.fileName, tamanho: a.sizeBytes, enviadoEm: iso(a.createdAt),
      enviadoPor: a.uploadedByPortal?.name ?? a.uploadedByUser?.name ?? null, peloCliente: a.uploadedByPortalUserId !== null,
      contexto: [a.process.title || a.process.type.name, a.description].filter(Boolean).join(" · "), baixar: `/api/processos/documentos/${a.id}`,
      abrirNaOrigem: `/processos/${a.process.id}#documentos-do-processo`, previa: temPrevia(a.mimeType, a.fileName), companyId: a.process.companyId,
    })),
    ...envios.map((d) => ({
      origem: "envios" as const, id: d.id, nome: d.fileName ?? "arquivo", tamanho: d.fileSize, enviadoEm: iso(d.createdAt), enviadoPor: d.createdBy?.name ?? null,
      peloCliente: false, contexto: `Envio · ${d.title}`, baixar: `/solicitacoes/envios/${d.id}/arquivo`, abrirNaOrigem: `/solicitacoes/envios/${d.id}`,
      previa: false, companyId: d.companyId,
    })),
    ...conversa.map((a) => ({
      origem: "conversa" as const, id: a.id, nome: a.fileName, tamanho: a.sizeBytes, enviadoEm: iso(a.createdAt),
      enviadoPor: a.message.authorPortal?.name ?? a.message.authorUser?.name ?? null, peloCliente: a.message.authorPortalUserId !== null,
      contexto: "Conversa com o cliente", baixar: `/api/comunicacao/anexos/${a.id}`, abrirNaOrigem: `/comunicacao?empresa=${a.message.companyId}`,
      previa: false, companyId: a.message.companyId,
    })),
    ...transferencias.map((a) => ({
      origem: "transferencias" as const, id: a.id, nome: a.fileName, tamanho: a.sizeBytes, enviadoEm: iso(a.createdAt), enviadoPor: a.uploadedByUser?.name ?? null,
      peloCliente: false, contexto: `Transferência nº ${a.handoff.number} · ${tituloDaTransferencia(a.handoff)}`, baixar: `/api/transferencias/anexos/${a.id}`,
      abrirNaOrigem: enderecoDe("transferencia", a.handoff), previa: temPrevia(a.mimeType, a.fileName), companyId: a.handoff.entityId,
    })),
    ...docsDeCartao.flatMap((d) => {
      const c = cartaoPorId.get(d.entityId);
      if (!c) return [];
      const companyId = c.entityType === "COMPANY" ? c.entityId : c.parent?.entityType === "COMPANY" ? c.parent.entityId : null;
      return [{
        origem: "tarefas" as const, id: d.id, nome: d.fileName, tamanho: d.fileSize, enviadoEm: iso(d.createdAt), enviadoPor: d.uploadedBy?.name ?? null,
        peloCliente: false, contexto: `Tarefa nº ${c.number}${c.title ? ` · ${c.title}` : ""}`, baixar: `/api/documents/${d.id}`,
        abrirNaOrigem: enderecoDe("tarefa", c), previa: false, companyId,
      }];
    }),
    ...contas.map((a) => ({
      origem: "contas" as const, id: a.id, nome: a.fileName, tamanho: a.sizeBytes, enviadoEm: iso(a.createdAt), enviadoPor: a.uploadedByUser?.name ?? null,
      peloCliente: false, contexto: [a.entry.kind === "PAGAR" ? "Conta a pagar" : "Conta a receber", a.entry.description].filter(Boolean).join(" · "),
      baixar: `/api/financeiro/anexos/${a.id}`, abrirNaOrigem: a.entry.kind === "PAGAR" ? "/pagar" : "/receber", previa: false, companyId: a.entry.companyId,
    })),
  ];
  brutos.sort((a, b) => b.enviadoEm.localeCompare(a.enviadoEm));
  const vistos = brutos.slice(0, limite);
  const ids = [...new Set(vistos.map((b) => b.companyId).filter((c): c is string => !!c))];
  const empresas = ids.length
    ? await prisma.company.findMany({ where: { tenantId: t, id: { in: ids } }, select: { id: true, name: true, displayName: true } })
    : [];
  const nomeDa = new Map(empresas.map((e) => [e.id, nomeExibicao(e)]));
  return {
    temMais: brutos.length > limite,
    itens: vistos.map(({ companyId, ...item }) => ({ ...item, empresa: companyId ? { id: companyId, nome: nomeDa.get(companyId) ?? "Empresa" } : null })),
  };
}
