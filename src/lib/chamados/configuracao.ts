import { z } from "zod";
import { getPrisma } from "@/lib/prisma";
import { logAudit } from "@/lib/audit";
import { exigirGestao, type Contexto } from "./contexto";
import { categoriaSchema, MODULO, PRIORIDADES } from "./regras";
import { podeEscolherSetores } from "./acesso";
import { setModuleSector, setModuleSharedSectors } from "@/lib/modules";
import { getModuleDef } from "@/lib/module-catalog";
import { setorParaGravar } from "@/lib/modulo-setor";
import { json, travarEscritorio } from "./comandos";
import { A_CLASSIFICAR } from "./catalogo";
import { daListaPadrao, filhaDaListaPadrao, MAXIMO_DE_MINUTOS } from "./configuracaoDaTela";
import { reguaSchema } from "./regua";
import { QUEM_ABRE, QUEM_VE } from "./regraDoEscritorio";

/**
 * Cria ou edita uma categoria. Desde 02/12/2026 (melhoria-964) é a tela
 * Configurar chamados › Categorias que chama; até lá, só os testes. As
 * conferências da tela: o nome não repete; a categoria da lista padrão não
 * troca de nome nem fica sem grupo (`daListaPadrao`); o grupo é uma raiz, e um
 * grupo não entra em outro.
 */
export async function salvarCategoria(c: Contexto, input: unknown) {
  exigirGestao(c);
  const lido = categoriaSchema.safeParse(input);
  // A frase da regra da categoria ("Informe as opções de…"); a do zod, em inglês, não vai para a tela.
  if (!lido.success) throw new Error(lido.error.issues.find(i => i.code === "custom")?.message ?? "Confira os campos da categoria.");
  const dados = lido.data, { id, ...values } = dados;
  await getPrisma().$transaction(async tx => {
    await travarEscritorio(tx, c.ctx.tenantId);
    const atual = id ? await tx.helpdeskCategory.findFirst({ where: { id, tenantId: c.ctx.tenantId }, select: { name: true } }) : null;
    if (id && !atual) throw new Error("Categoria não encontrada.");
    if (await tx.helpdeskCategory.count({ where: { tenantId: c.ctx.tenantId, name: dados.name, ...(id ? { id: { not: id } } : {}) } })) throw new Error("Já existe uma categoria com esse nome.");
    if (atual && daListaPadrao(atual.name) && atual.name !== dados.name) throw new Error("O nome de uma categoria da lista padrão não muda.");
    if (filhaDaListaPadrao(atual?.name ?? dados.name) && !dados.parentId) throw new Error("Esta categoria da lista padrão precisa de um grupo.");
    if (dados.parentId) {
      const grupo = await tx.helpdeskCategory.findFirst({ where: { id: dados.parentId, tenantId: c.ctx.tenantId }, select: { name: true, parentId: true } });
      if (grupo && (grupo.parentId || grupo.name === A_CLASSIFICAR)) throw new Error("Escolha um grupo da lista.");
      if (id && await tx.helpdeskCategory.count({ where: { tenantId: c.ctx.tenantId, parentId: id } })) throw new Error("Um grupo não entra em outro grupo.");
    }
    let parentId = dados.parentId;
    const visitados = new Set(id ? [id] : []);
    while (parentId) {
      if (visitados.has(parentId)) throw new Error("A hierarquia de categorias não pode conter ciclos.");
      visitados.add(parentId);
      const parent = await tx.helpdeskCategory.findFirst({ where: { id: parentId, tenantId: c.ctx.tenantId }, select: { parentId: true } });
      if (!parent) throw new Error("Categoria pai de outro escritório ou inexistente.");
      parentId = parent.parentId;
    }
    if (dados.approvalUserIds.length && await tx.user.count({ where: { tenantId: c.ctx.tenantId, id: { in: dados.approvalUserIds }, active: true, role: { not: "READONLY" } } }) !== dados.approvalUserIds.length) throw new Error("Aprovador inválido.");
    const data = { ...values, tenantId: c.ctx.tenantId, formSchema: json(values.formSchema), requiredAttachments: json(values.requiredAttachments), checklistTemplate: json(values.checklistTemplate), approvalUserIds: values.approvalUserIds };
    if (id) await tx.helpdeskCategory.update({ where: { id }, data: { ...data, version: { increment: 1 } } });
    else await tx.helpdeskCategory.create({ data });
  });
  await logAudit({ tenantId: c.ctx.tenantId, userId: c.ctx.userId, action: "helpdesk.category", entityType: "HelpdeskCategory", entityId: id ?? "new" });
}
const politicaSchema = z.object({ priority: z.enum(PRIORIDADES), firstResponseMinutes: z.number().int().min(1).max(MAXIMO_DE_MINUTOS), resolutionMinutes: z.number().int().min(1).max(MAXIMO_DE_MINUTOS) });
export async function salvarPolitica(c: Contexto, input: unknown) {
  exigirGestao(c);
  const d = politicaSchema.parse(input);
  await getPrisma().helpdeskSlaPolicy.upsert({ where: { tenantId_priority: { tenantId: c.ctx.tenantId, priority: d.priority } }, create: { tenantId: c.ctx.tenantId, ...d }, update: d });
  await logAudit({ tenantId: c.ctx.tenantId, userId: c.ctx.userId, action: "helpdesk.sla", entityType: "HelpdeskSlaPolicy", entityId: d.priority });
}
/**
 * Os prazos das prioridades de uma vez (02/12/2026, melhoria-964): a tabela
 * da aba Prazos tem um Salvar só. Mesma validação de `salvarPolitica`, uma
 * prioridade por linha, tudo numa transação.
 */
export async function salvarPoliticas(c: Contexto, input: unknown) {
  exigirGestao(c);
  const lido = z.array(politicaSchema).min(1).max(PRIORIDADES.length).safeParse(input);
  if (!lido.success) throw new Error("Os prazos vão de 1 minuto a 1 ano de horas úteis.");
  const politicas = lido.data;
  if (new Set(politicas.map(p => p.priority)).size !== politicas.length) throw new Error("Prioridade repetida.");
  const tenantId = c.ctx.tenantId;
  await getPrisma().$transaction(politicas.map(d => getPrisma().helpdeskSlaPolicy.upsert({ where: { tenantId_priority: { tenantId, priority: d.priority } }, create: { tenantId, ...d }, update: d })));
  await logAudit({ tenantId, userId: c.ctx.userId, action: "helpdesk.sla", entityType: "HelpdeskSlaPolicy", entityId: politicas.map(p => p.priority).join(","), metadata: { politicas } });
}

/**
 * Os setores que administram os chamados (12/11/2026, funcionalidade-640): um
 * ou mais, e o padrão — o que atende quando quem abre não escolhe. Moram onde
 * moram os setores de qualquer tela: o padrão é o dono do módulo
 * (`TenantModule.sectorCode`) e os outros, os setores ligados
 * (`TenantModuleSector`). Um setor com chamado em aberto só sai depois de a
 * equipe redirecionar esses chamados.
 */
export async function salvarSetores(c: Contexto, input: unknown) {
  if (!podeEscolherSetores(c.ctx, c.config)) throw new Error("Só o administrador do escritório escolhe os setores que administram os chamados.");
  const d = z.object({ setores: z.array(z.string().trim().min(1).max(40)).min(1, "Escolha ao menos um setor.").max(30), padrao: z.string().trim().min(1).max(40) }).parse(input);
  const setores = [...new Set(d.setores)];
  if (!setores.includes(d.padrao)) throw new Error("O setor padrão precisa estar entre os que administram.");
  const tenantId = c.ctx.tenantId, db = getPrisma();
  const ativos = new Set((await db.sector.findMany({ where: { tenantId, code: { in: setores }, active: true }, select: { code: true } })).map(s => s.code));
  if (setores.some(s => !ativos.has(s))) throw new Error("Setor inativo ou inexistente.");
  const saindo = c.config.sectorCodes.filter(s => !setores.includes(s));
  if (saindo.length) {
    const abertos = await db.helpdeskTicket.groupBy({ by: ["handlingSectorCode"], where: { tenantId, handlingSectorCode: { in: saindo }, status: { notIn: ["RESOLVIDO", "CANCELADO"] } }, _count: { _all: true } });
    if (abertos.length) {
      const nomes = new Map((await db.sector.findMany({ where: { tenantId, code: { in: abertos.map(a => a.handlingSectorCode) } }, select: { code: true, label: true } })).map(s => [s.code, s.label]));
      throw new Error(`Redirecione antes os chamados em aberto de ${abertos.map(a => `${nomes.get(a.handlingSectorCode) ?? a.handlingSectorCode} (${a._count._all})`).join(", ")}.`);
    }
  }
  const def = getModuleDef(MODULO);
  if (!def) throw new Error("Módulo de chamados fora do catálogo.");
  await setModuleSector(tenantId, MODULO, setorParaGravar(def.sectorCode, d.padrao));
  await setModuleSharedSectors(tenantId, MODULO, setores.filter(s => s !== d.padrao));
  await logAudit({ tenantId, userId: c.ctx.userId, action: "helpdesk.sectors", entityType: "TenantModule", entityId: MODULO, metadata: { setores, padrao: d.padrao, antes: c.config.sectorCodes } });
}

/**
 * A régua do chamado (02/12/2026, funcionalidade-980): os dias úteis dos
 * lembretes, do encerramento sem retorno e da janela do Resolvido. Quem
 * gerencia os chamados ajusta, na aba Prazos.
 */
export async function salvarRegua(c: Contexto, input: unknown) {
  exigirGestao(c);
  const lido = reguaSchema.safeParse(input);
  if (!lido.success) throw new Error(lido.error.issues[0]?.message ?? "Os dias vão de 1 a 30.");
  const tenantId = c.ctx.tenantId;
  await getPrisma().helpdeskRegua.upsert({ where: { tenantId }, create: { tenantId, ...lido.data }, update: lido.data });
  await logAudit({ tenantId, userId: c.ctx.userId, action: "helpdesk.regua", entityType: "HelpdeskRegua", entityId: tenantId, metadata: { ...lido.data } });
}

const regraSchema = z.object({ quemAbre: z.enum(QUEM_ABRE), quemVe: z.enum(QUEM_VE) });
/**
 * A regra do escritório (04/12/2026, Ajustes Gerais 2, FUN-1071): quem abre e
 * quem vê os chamados. Como os setores que administram, é do administrador do
 * escritório, na aba Acesso.
 */
export async function salvarRegraDoEscritorio(c: Contexto, input: unknown) {
  if (!podeEscolherSetores(c.ctx, c.config)) throw new Error("Só o administrador do escritório define quem abre e quem vê os chamados.");
  const lido = regraSchema.safeParse(input);
  if (!lido.success) throw new Error("Escolha quem abre e quem vê.");
  const tenantId = c.ctx.tenantId;
  await getPrisma().helpdeskAcesso.upsert({ where: { tenantId }, create: { tenantId, ...lido.data }, update: lido.data });
  await logAudit({ tenantId, userId: c.ctx.userId, action: "helpdesk.regra", entityType: "HelpdeskAcesso", entityId: tenantId, metadata: { ...lido.data, antes: c.config.regra ?? null } });
}
