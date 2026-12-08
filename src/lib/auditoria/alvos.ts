// Os cadastros que as linhas da auditoria citam, procurados no banco: o nome
// para a frase, o endereço para o link (só se o cadastro ainda existe) e a
// empresa de cada um ("… da Padaria Pão de Mel"). Também os nomes dos ids que
// o "de → para" guarda (pasta, centro de custo, responsável) e dos setores.
//
// Uma consulta por tipo de cadastro, só com os ids das linhas que estão na
// tela. Cada consulta é independente: se uma falhar, as linhas daquele tipo só
// ficam sem link.

import { getPrisma } from "@/lib/prisma";
import { nomeExibicao } from "@/lib/companyName";
import { TIPO_LABEL } from "@/lib/fiscal/rotulos";
import { getModuleDef } from "@/lib/module-catalog";
import { enderecoDoItem } from "@/lib/tech-interno/regras";
import { enderecoDe } from "@/lib/enderecoCurto";
import { configDoHelpdesk } from "@/lib/chamados/contexto";
import { empresaNosDetalhes, idsCitados, nomeDoChamado } from "./metadados";

export type Referencia = { entityType: string | null; entityId: string | null; metadata: unknown };

export type AlvoResolvido = { nome: string | null; href: string | null; empresaId: string | null };

export type Resolvidos = {
  /** Por `${entityType}:${entityId}` — só o que existe. */
  alvos: Map<string, AlvoResolvido>;
  empresas: Map<string, { nome: string; href: string }>;
  /** id (ou código de setor) → nome, para o "de → para" e os fatos da linha. */
  nomes: Map<string, string>;
};

export function chaveDoAlvo(entityType: string | null, entityId: string | null): string {
  return `${entityType ?? ""}:${entityId ?? ""}`;
}

const REAIS = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

type Buscador = (tenantId: string, ids: string[]) => Promise<Array<{ id: string } & AlvoResolvido>>;

/** Como achar cada tipo de cadastro que tem nome ou tela. Tipo fora daqui fica com o nome guardado na linha. */
const BUSCADORES: Readonly<Record<string, Buscador>> = {
  Company: async (tenantId, ids) =>
    (await getPrisma().company.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, number: true, name: true, displayName: true } })).map((r) => ({
      id: r.id,
      nome: nomeExibicao(r),
      // Os links pelo endereço curto (10/11/2026, pedido do Kauan).
      href: enderecoDe("empresa", r),
      empresaId: null,
    })),
  Person: async (tenantId, ids) =>
    (await getPrisma().person.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, number: true, name: true } })).map((r) => ({
      id: r.id,
      nome: r.name,
      href: enderecoDe("pessoa", r),
      empresaId: null,
    })),
  User: async (tenantId, ids) =>
    (await getPrisma().user.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, name: true } })).map((r) => ({
      id: r.id,
      nome: r.name,
      href: `/admin/usuarios/${r.id}/editar`,
      empresaId: null,
    })),
  FiscalDocument: async (tenantId, ids) =>
    (
      await getPrisma().fiscalDocument.findMany({
        where: { tenantId, id: { in: ids } },
        select: { id: true, type: true, number: true, companyId: true },
      })
    ).map((r) => ({
      id: r.id,
      nome: `${TIPO_LABEL[r.type] ?? r.type} ${Number.isFinite(Number(r.number)) ? new Intl.NumberFormat("pt-BR").format(Number(r.number)) : r.number}`,
      href: `/documentos-fiscais/${r.id}`,
      empresaId: r.companyId,
    })),
  FinanceEntry: async (tenantId, ids) =>
    (
      await getPrisma().financeEntry.findMany({
        where: { tenantId, id: { in: ids } },
        select: { id: true, kind: true, amount: true, companyId: true, counterparty: { select: { name: true } } },
      })
    ).map((r) => ({
      id: r.id,
      nome: `${r.counterparty.name} · ${REAIS.format(Number(r.amount))}`,
      href: `/${r.kind === "PAGAR" ? "pagar" : "receber"}?empresa=${r.companyId}`,
      empresaId: r.companyId,
    })),
  DriveFolder: async (tenantId, ids) =>
    (await getPrisma().driveFolder.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, name: true, companyId: true } })).map((r) => ({
      id: r.id,
      nome: r.name,
      href: `/arquivos/pasta/${r.id}`,
      empresaId: r.companyId,
    })),
  DriveFile: async (tenantId, ids) =>
    (
      await getPrisma().driveFile.findMany({
        where: { tenantId, id: { in: ids } },
        select: { id: true, name: true, folderId: true, folder: { select: { companyId: true } } },
      })
    ).map((r) => ({ id: r.id, nome: r.name, href: `/arquivos/pasta/${r.folderId}`, empresaId: r.folder.companyId })),
  Process: async (tenantId, ids) =>
    (
      await getPrisma().process.findMany({
        where: { tenantId, id: { in: ids } },
        select: { id: true, number: true, title: true, companyId: true, type: { select: { name: true } } },
      })
    ).map((r) => ({ id: r.id, nome: r.title || r.type.name, href: enderecoDe("processo", r), empresaId: r.companyId })),
  // A versão publicada pela tela de roteiros (09/11/2026) leva à tela do roteiro do tipo.
  ProcessTemplate: async (tenantId, ids) =>
    (
      await getPrisma().processTemplate.findMany({
        where: { tenantId, id: { in: ids } },
        select: { id: true, version: true, typeId: true, type: { select: { name: true } } },
      })
    ).map((r) => ({ id: r.id, nome: `${r.type.name}, versão ${r.version}`, href: `/processos/roteiros/${r.typeId}`, empresaId: null })),
  // A cor do tipo no quadro (27/11/2026, funcionalidade-845) leva à lista dos roteiros.
  ProcessType: async (tenantId, ids) =>
    (await getPrisma().processType.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, name: true } })).map((r) => ({
      id: r.id,
      nome: r.name,
      href: "/processos/roteiros",
      empresaId: null,
    })),
  Lead: async (tenantId, ids) =>
    (await getPrisma().lead.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, name: true } })).map((r) => ({
      id: r.id,
      nome: r.name,
      href: `/leads/${r.id}`,
      empresaId: null,
    })),
  ServiceRequest: async (tenantId, ids) =>
    (await getPrisma().serviceRequest.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, number: true, companyId: true } })).map((r) => ({
      id: r.id,
      nome: `nº ${r.number}`,
      href: enderecoDe("solicitacao", r),
      empresaId: r.companyId,
    })),
  ClientRequest: async (tenantId, ids) =>
    (await getPrisma().clientRequest.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, number: true, title: true, companyId: true } })).map((r) => ({
      id: r.id,
      nome: r.title,
      href: enderecoDe("pendencia", r),
      empresaId: r.companyId,
    })),
  ClientDocument: async (tenantId, ids) =>
    (await getPrisma().clientDocument.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, title: true, companyId: true } })).map((r) => ({
      id: r.id,
      nome: r.title,
      href: `/solicitacoes/envios/${r.id}`,
      empresaId: r.companyId,
    })),
  Handoff: async (tenantId, ids) =>
    (await getPrisma().handoff.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, number: true } })).map((r) => ({
      id: r.id,
      nome: null,
      href: enderecoDe("transferencia", r),
      empresaId: null,
    })),
  Candidatura: async (tenantId, ids) =>
    (
      await getPrisma().candidatura.findMany({
        where: { tenantId, id: { in: ids } },
        select: { id: true, vagaId: true, person: { select: { name: true } } },
      })
    ).map((r) => ({ id: r.id, nome: r.person.name, href: `/vagas/${r.vagaId}/candidaturas/${r.id}`, empresaId: null })),
  Vaga: async (tenantId, ids) =>
    (await getPrisma().vaga.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, title: true, companyId: true } })).map((r) => ({
      id: r.id,
      nome: r.title,
      href: `/vagas/${r.id}`,
      empresaId: r.companyId,
    })),
  Sector: async (tenantId, ids) =>
    (await getPrisma().sector.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, label: true } })).map((r) => ({
      id: r.id,
      nome: r.label,
      href: `/admin/setores?editar=${r.id}`,
      empresaId: null,
    })),
  Tag: async (tenantId, ids) =>
    (await getPrisma().tag.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, name: true, sectorCode: true } })).map((r) => ({
      id: r.id,
      nome: r.name,
      // No Quadro de tarefas do setor desde 02/12/2026 (melhoria-945).
      href: `/setor/${r.sectorCode}/tags?editar=${r.id}`,
      empresaId: null,
    })),
  CustomField: async (tenantId, ids) =>
    (await getPrisma().customField.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, label: true } })).map((r) => ({
      id: r.id,
      nome: r.label,
      // Sem tela desde 02/12/2026 (melhoria-945): os campos saíram das telas e os dados ficaram no banco.
      href: null,
      empresaId: null,
    })),
  FinanceCategory: async (tenantId, ids) =>
    (await getPrisma().financeCategory.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, name: true, companyId: true } })).map((r) => ({
      id: r.id,
      nome: r.name,
      // Só a do escritório tem tela própria; a de uma empresa mora no cadastro financeiro dela.
      href: r.companyId ? null : `/admin/plano-de-contas?editar=${r.id}`,
      empresaId: r.companyId,
    })),
  ServiceRequestSubject: async (tenantId, ids) =>
    (await getPrisma().serviceRequestSubject.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, label: true } })).map((r) => ({
      id: r.id,
      nome: r.label,
      href: `/admin/portal?aba=assuntos&editar=${r.id}`,
      empresaId: null,
    })),
  AssessmentTemplate: async (tenantId, ids) =>
    (await getPrisma().assessmentTemplate.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, name: true } })).map((r) => ({
      id: r.id,
      nome: r.name,
      href: `/testes/templates/${r.id}/editar`,
      empresaId: null,
    })),
  PortalUser: async (tenantId, ids) =>
    (await getPrisma().portalUser.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, name: true } })).map((r) => ({
      id: r.id,
      nome: r.name,
      href: "/admin/portal",
      empresaId: null,
    })),
  SubscriptionPlan: async (_tenantId, ids) =>
    (await getPrisma().subscriptionPlan.findMany({ where: { id: { in: ids } }, select: { id: true, name: true } })).map((r) => ({
      id: r.id,
      nome: r.name,
      href: "/admin/planos",
      empresaId: null,
    })),
  CompanyPartner: async (tenantId, ids) =>
    (await getPrisma().companyPartner.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, name: true, companyId: true } })).map((r) => ({
      id: r.id,
      nome: r.name,
      href: `/empresas/${r.companyId}/socios`,
      empresaId: r.companyId,
    })),
  AgendaRegistro: async (tenantId, ids) =>
    (await getPrisma().agendaRegistro.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, titulo: true, companyId: true } })).map((r) => ({
      id: r.id,
      nome: r.titulo,
      href: null,
      empresaId: r.companyId,
    })),
  Meeting: async (tenantId, ids) =>
    (await getPrisma().meeting.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, title: true, companyId: true } })).map((r) => ({
      id: r.id,
      nome: r.title,
      href: null,
      empresaId: r.companyId,
    })),
  CostCenter: async (tenantId, ids) =>
    (await getPrisma().costCenter.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, name: true, companyId: true } })).map((r) => ({
      id: r.id,
      nome: r.name,
      href: null,
      empresaId: r.companyId,
    })),
  FinanceProject: async (tenantId, ids) =>
    (await getPrisma().financeProject.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, name: true, companyId: true } })).map((r) => ({
      id: r.id,
      nome: r.name,
      href: null,
      empresaId: r.companyId,
    })),
  FinanceCounterparty: async (tenantId, ids) =>
    (await getPrisma().financeCounterparty.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, name: true, companyId: true } })).map((r) => ({
      id: r.id,
      nome: r.name,
      href: null,
      empresaId: r.companyId,
    })),
  BankAccount: async (tenantId, ids) =>
    (await getPrisma().bankAccount.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, nickname: true, companyId: true } })).map((r) => ({
      id: r.id,
      nome: r.nickname,
      href: null,
      empresaId: r.companyId,
    })),
  // O chamado (18/11/2026, melhoria-785): "#12 · Impressora não imprime", com o
  // título de agora — também nas linhas antigas, que não guardaram nenhum dos dois.
  // A Auditoria é só do SUPER_ADMIN, que vê todo chamado do escritório
  // (`podeVer`, src/lib/chamados/acesso.ts); com o módulo desligado a tela do
  // chamado não abre, e o nome fica sem link.
  HelpdeskTicket: async (tenantId, ids) => {
    const [linhas, config] = await Promise.all([
      getPrisma().helpdeskTicket.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, number: true, title: true } }),
      configDoHelpdesk(tenantId),
    ]);
    return linhas.map((r) => ({ id: r.id, nome: nomeDoChamado(r.number, r.title), href: config.enabled ? enderecoDe("chamado", r) : null, empresaId: null }));
  },
  // O item do Controle interno abre no endereço curto (10/11/2026), com o título de agora.
  TechInternalItem: async (tenantId, ids) =>
    (await getPrisma().techInternalItem.findMany({ where: { tenantId, id: { in: ids } }, select: { id: true, title: true, type: true, number: true } })).map((r) => ({
      id: r.id,
      nome: r.title,
      href: enderecoDoItem(r),
      empresaId: null,
    })),
};

/** Tipos que se resolvem sem banco: o id já é o código. */
function alvoSemBanco(entityType: string, entityId: string): AlvoResolvido | null {
  if (entityType === "TenantModule") {
    const def = getModuleDef(entityId);
    return def ? { nome: def.label.split(" — ")[0]!.trim(), href: null, empresaId: null } : null;
  }
  return null;
}

async function semFalhar<T>(rotulo: string, p: Promise<T>, vazio: T): Promise<T> {
  try {
    return await p;
  } catch (err) {
    console.error(`[auditoria] ${rotulo}`, err);
    return vazio;
  }
}

/**
 * Procura os cadastros, as empresas e os ids citados das linhas da tela.
 * `setores` (código → nome) entra nos nomes, para "Setor: dp → fiscal" sair
 * com o nome de cada setor.
 */
export async function resolverReferencias(
  tenantId: string,
  referencias: readonly Referencia[],
  setores: Readonly<Record<string, string>>
): Promise<Resolvidos> {
  const porTipo = new Map<string, Set<string>>();
  const alvos = new Map<string, AlvoResolvido>();
  const citados = new Set<string>();
  const empresaIds = new Set<string>();

  for (const r of referencias) {
    if (r.entityType && r.entityId) {
      const semBanco = alvoSemBanco(r.entityType, r.entityId);
      if (semBanco) alvos.set(chaveDoAlvo(r.entityType, r.entityId), semBanco);
      else if (BUSCADORES[r.entityType]) {
        if (!porTipo.has(r.entityType)) porTipo.set(r.entityType, new Set());
        porTipo.get(r.entityType)!.add(r.entityId);
      }
      if (r.entityType === "Company") empresaIds.add(r.entityId);
    }
    const empresa = empresaNosDetalhes(r.metadata);
    if (empresa) empresaIds.add(empresa);
    for (const id of idsCitados(r.metadata)) citados.add(id);
  }

  const encontrados = await Promise.all(
    [...porTipo.entries()].map(async ([tipo, ids]) => ({
      tipo,
      linhas: await semFalhar(`busca de ${tipo}`, BUSCADORES[tipo](tenantId, [...ids]), []),
    }))
  );
  for (const { tipo, linhas } of encontrados) {
    for (const l of linhas) {
      alvos.set(chaveDoAlvo(tipo, l.id), { nome: l.nome, href: l.href, empresaId: l.empresaId });
      if (l.empresaId) empresaIds.add(l.empresaId);
    }
  }

  // Os ids que o "de → para" cita: pasta, centro de custo, responsável,
  // empresa — e, desde a edição de lançamento (19/10), projeto, categoria e
  // contraparte; e a conta corrente prevista (lote D, 20/10).
  const ids = [...citados].slice(0, 300);
  for (const id of ids) empresaIds.add(id);
  const [empresas, pastas, centros, usuarios, projetos, categorias, contrapartes, contasBancarias] = await Promise.all([
    semFalhar("empresas", BUSCADORES.Company(tenantId, [...empresaIds]), []),
    ids.length ? semFalhar("pastas citadas", BUSCADORES.DriveFolder(tenantId, ids), []) : Promise.resolve([]),
    ids.length ? semFalhar("centros citados", BUSCADORES.CostCenter(tenantId, ids), []) : Promise.resolve([]),
    ids.length ? semFalhar("usuários citados", BUSCADORES.User(tenantId, ids), []) : Promise.resolve([]),
    ids.length ? semFalhar("projetos citados", BUSCADORES.FinanceProject(tenantId, ids), []) : Promise.resolve([]),
    ids.length ? semFalhar("categorias citadas", BUSCADORES.FinanceCategory(tenantId, ids), []) : Promise.resolve([]),
    ids.length ? semFalhar("contrapartes citadas", BUSCADORES.FinanceCounterparty(tenantId, ids), []) : Promise.resolve([]),
    ids.length ? semFalhar("contas bancárias citadas", BUSCADORES.BankAccount(tenantId, ids), []) : Promise.resolve([]),
  ]);

  const nomes = new Map<string, string>(Object.entries(setores));
  for (const l of [...pastas, ...centros, ...usuarios, ...projetos, ...categorias, ...contrapartes, ...contasBancarias, ...empresas]) if (l.nome) nomes.set(l.id, l.nome);
  for (const [chave, a] of alvos) {
    const id = chave.slice(chave.indexOf(":") + 1);
    if (a.nome && !nomes.has(id)) nomes.set(id, a.nome);
  }

  return {
    alvos,
    empresas: new Map(empresas.map((e) => [e.id, { nome: e.nome ?? "", href: e.href ?? `/empresas/${e.id}` }])),
    nomes,
  };
}
