"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, canManageSector, podeExcluir, SO_ADMIN_EXCLUI } from "@/lib/auth/context";
import { logAudit } from "@/lib/audit";
import { parseHexColor } from "@/lib/color";
import { boardPath } from "@/lib/kanbanPaths";
import { lerPermissao, PERMISSAO_PADRAO, ROTULO_DA_PERMISSAO, poderesNoEspaco } from "@/lib/kanban/permissaoDoEspaco";
import { colunasDoModelo, lerIcone, modeloDeEspaco } from "@/lib/kanban/modelosDeEspaco";
import { apagarTarefaComAtividades, type TarefaApagada } from "@/lib/kanban/exclusaoDeAtividade";
import { NOME_DA_TAREFA_NAO_CONFERE, TAREFA_GANHOU_ATIVIDADES } from "@/lib/kanban/exclusaoDeTarefa";
import { confirmacaoConfere } from "@/lib/exclusaoConfirmada";
import { NAO_EXCLUI_AUTOMATICO, NAO_EXCLUI_DESTINO, NAO_EXCLUI_LISTA_AUTOMATICA } from "@/lib/kanban/aberturaAutomatica";
import type { PipelineState } from "@/app/(app)/kanban/actions";

// Estágios padrão usados pelas Listas criadas pelo fluxo simplificado
// ("Nova lista") — mesmo conjunto já em uso nos boards do BPO.
const DEFAULT_STAGES = [
  { name: "A fazer", order: 0, color: "#586577", isTerminal: false },
  { name: "Em andamento", order: 1, color: "#2563EB", isTerminal: false },
  { name: "Aguardando cliente", order: 2, color: "#CA8A04", isTerminal: false },
  { name: "Concluído", order: 3, color: "#059669", isTerminal: true },
];

const COR_PADRAO = "#586577";

function texto(form: FormData, campo: string): string {
  const v = form.get(campo);
  return typeof v === "string" ? v.trim() : "";
}

/** O que a janela do espaço manda — igual para criar e para editar. */
function lerEspaco(form: FormData) {
  const cor = texto(form, "color");
  return {
    name: texto(form, "name"),
    description: texto(form, "description") || null,
    color: parseHexColor(cor) ? cor.toUpperCase() : COR_PADRAO,
    icon: lerIcone(texto(form, "icon")),
    defaultPermission: lerPermissao(texto(form, "defaultPermission")) ?? PERMISSAO_PADRAO,
  };
}

/**
 * A janela "Criar espaço" (05/11/2026): nome, ícone e cor, descrição, a
 * permissão padrão dos colaboradores e, se escolhido, um modelo — as listas e
 * as colunas prontas (`MODELOS_DE_ESPACO`). Só quem coordena o setor.
 */
export async function criarEspaco(sectorCode: string, _prev: PipelineState, form: FormData): Promise<PipelineState> {
  const ctx = await getAuthContext();
  const { tenantId } = ctx;
  if (!tenantId) return { error: "Não autenticado" };
  if (!canManageSector(ctx, sectorCode)) return { error: "Sem permissão para criar espaço neste setor." };

  const dados = lerEspaco(form);
  if (!dados.name) return { error: "Nome do espaço é obrigatório" };
  if (dados.name.length > 80) return { error: "O nome do espaço vai até 80 letras." };
  const modelo = modeloDeEspaco(texto(form, "modelo"));

  const prisma = getPrisma();
  let espacoId: string;
  try {
    const ordem = await prisma.space.count({ where: { tenantId, sectorCode } });
    espacoId = await prisma.$transaction(async (tx) => {
      const espaco = await tx.space.create({ data: { tenantId, sectorCode, order: ordem, ...dados } });
      for (const lista of modelo?.listas ?? []) {
        await tx.pipeline.create({
          data: {
            tenantId,
            sectorCode,
            spaceId: espaco.id,
            name: lista.nome,
            description: lista.descricao ?? null,
            entityType: "COMPANY",
            stages: { create: colunasDoModelo(modelo!) },
          },
        });
      }
      return espaco.id;
    });
  } catch (err) {
    console.error("[criarEspaco]", err);
    return { error: "Erro ao criar espaço. Já existe um espaço com esse nome neste setor?" };
  }

  revalidatePath(`/setor/${sectorCode}`);
  redirect(`/setor/${sectorCode}/espacos/${espacoId}`);
}

/**
 * As configurações do espaço — a mesma janela, sem o modelo. Só quem coordena
 * o setor (o colaborador nunca, em nenhum nível). Mudar a permissão fica na
 * auditoria: decide o que os colaboradores fazem.
 */
export async function editarEspaco(spaceId: string, _prev: PipelineState, form: FormData): Promise<PipelineState> {
  const ctx = await getAuthContext();
  const { tenantId } = ctx;
  if (!tenantId) return { error: "Não autenticado" };

  const prisma = getPrisma();
  const space = await prisma.space.findFirst({ where: { id: spaceId, tenantId } });
  if (!space) return { error: "Espaço não encontrado." };
  if (!poderesNoEspaco(ctx, space).gerenciar) return { error: "Só quem coordena o setor muda o espaço." };

  const dados = lerEspaco(form);
  if (!dados.name) return { error: "Nome do espaço é obrigatório" };
  if (dados.name.length > 80) return { error: "O nome do espaço vai até 80 letras." };

  try {
    await prisma.space.update({ where: { id: spaceId }, data: dados });
  } catch (err) {
    console.error("[editarEspaco]", err);
    return { error: "Erro ao salvar o espaço. Já existe um espaço com esse nome neste setor?" };
  }

  if (dados.defaultPermission !== space.defaultPermission) {
    const setor = await prisma.sector.findFirst({ where: { tenantId, code: space.sectorCode }, select: { id: true } });
    await logAudit({
      tenantId,
      userId: ctx.userId,
      action: "sector.quadros.permissao",
      entityType: "Sector",
      entityId: setor?.id ?? space.sectorCode,
      metadata: {
        sectorCode: space.sectorCode,
        espaco: dados.name,
        de: ROTULO_DA_PERMISSAO[space.defaultPermission],
        para: ROTULO_DA_PERMISSAO[dados.defaultPermission],
      },
    });
  }

  revalidatePath(`/setor/${space.sectorCode}`, "layout");
  return null;
}

/** A pasta, com o espaço já conferido. Devolve o id ou o erro. */
async function gravarPasta(spaceId: string, form: FormData): Promise<{ id: string; sectorCode: string } | { error: string }> {
  const ctx = await getAuthContext();
  const { tenantId } = ctx;
  if (!tenantId) return { error: "Não autenticado" };

  const prisma = getPrisma();
  const space = await prisma.space.findFirst({ where: { id: spaceId, tenantId } });
  if (!space) return { error: "Espaço não encontrado." };
  // Criar pasta: a coordenação e, com "Edição total", o colaborador (05/11/2026).
  if (!poderesNoEspaco(ctx, space).criarPasta) return { error: "Sem permissão para criar pasta neste espaço." };

  const name = texto(form, "name");
  if (!name) return { error: "Nome da pasta é obrigatório" };

  try {
    const pasta = await prisma.folder.create({ data: { tenantId, spaceId, name } });
    revalidatePath(`/setor/${space.sectorCode}/espacos/${spaceId}`);
    return { id: pasta.id, sectorCode: space.sectorCode };
  } catch (err) {
    console.error("[criarPasta]", err);
    return { error: "Erro ao criar pasta." };
  }
}

export async function criarPasta(spaceId: string, _prev: PipelineState, form: FormData): Promise<PipelineState> {
  const r = await gravarPasta(spaceId, form);
  return "error" in r ? r : null;
}

/**
 * "Criar pasta" pelo "+" da tela de Quadros (05/11/2026): o espaço vem da
 * janela, não da página. Abre a pasta criada.
 */
export async function criarPastaNoEspacoEscolhido(_prev: PipelineState, form: FormData): Promise<PipelineState> {
  const spaceId = texto(form, "spaceId");
  if (!spaceId) return { error: "Escolha o espaço da pasta." };
  const r = await gravarPasta(spaceId, form);
  if ("error" in r) return r;
  redirect(`/setor/${r.sectorCode}/pastas/${r.id}`);
}

// Fluxo "Nova lista" simplificado — só pede nome (+ descrição opcional).
// Estágios/entityType usam o padrão do setor; ajustes finos continuam
// disponíveis no board da lista depois de criada.
export async function criarListaSimples(
  spaceId: string,
  folderId: string | null,
  _prev: PipelineState,
  form: FormData
): Promise<PipelineState> {
  const ctx = await getAuthContext();
  const { tenantId } = ctx;
  if (!tenantId) return { error: "Não autenticado" };

  const prisma = getPrisma();
  const space = await prisma.space.findFirst({ where: { id: spaceId, tenantId } });
  if (!space) return { error: "Espaço não encontrado." };
  // Criar lista: quem edita no espaço — a coordenação e, com "Editar" ou
  // "Edição total", o colaborador (05/11/2026).
  if (!poderesNoEspaco(ctx, space).editar) return { error: "Sem permissão para criar lista neste espaço." };

  if (folderId) {
    const folder = await prisma.folder.findFirst({ where: { id: folderId, spaceId } });
    if (!folder) return { error: "Pasta não encontrada." };
  }

  const name = texto(form, "name");
  if (!name) return { error: "Nome da lista é obrigatório" };
  const description = texto(form, "description") || null;

  let destination: string;
  try {
    const pipeline = await prisma.pipeline.create({
      data: {
        tenantId,
        sectorCode: space.sectorCode,
        spaceId,
        folderId,
        name,
        description,
        entityType: "COMPANY",
        stages: { create: DEFAULT_STAGES },
      },
    });
    destination = boardPath(pipeline);
  } catch (err) {
    console.error("[criarListaSimples]", err);
    return { error: "Erro ao criar a lista." };
  }

  redirect(destination);
}

/**
 * "Criar lista" pelo "+" da tela de Quadros (05/11/2026): a localização vem da
 * janela — "espaço" ou "espaço/pasta".
 */
export async function criarListaNoLocalEscolhido(prev: PipelineState, form: FormData): Promise<PipelineState> {
  const [spaceId, folderId] = texto(form, "local").split("/");
  if (!spaceId) return { error: "Escolha onde fica a lista." };
  return criarListaSimples(spaceId, folderId || null, prev, form);
}

// ─── Exclusão ──────────────────────────────────────────────────────────────
// Espaço → Pasta → Tarefa → Atividade é uma hierarquia, e o espaço e a pasta
// se recusam a sair com coisa dentro. Cascata seria uma destruição em massa
// disparada por um clique, sem lixeira pra desfazer — exigir esvaziar antes é
// a mesma regra que a exclusão de estágio já aplica ("Mova as tarefas de X
// antes de excluir esse estágio").
//
// A tarefa é a exceção (10/11/2026): sai com as atividades dentro, como a
// atividade já saía com as subatividades. Apagar atividade por atividade era o
// único caminho, e a confirmação forte — os números e o nome digitado — faz o
// papel do "esvazie antes".
//
// Excluir é só do administrador (13/10/2026) — antes era o gestor do setor,
// o mesmo teto de quem cria. Criar segue com o gestor.

export async function excluirEspaco(spaceId: string): Promise<PipelineState> {
  const ctx = await getAuthContext();
  const { tenantId } = ctx;
  if (!tenantId) return { error: "Não autenticado" };
  if (!podeExcluir(ctx)) return { error: SO_ADMIN_EXCLUI };

  const prisma = getPrisma();
  const space = await prisma.space.findFirst({
    where: { id: spaceId, tenantId },
    include: { _count: { select: { folders: true, pipelines: true } } },
  });
  if (!space) return { error: "Espaço não encontrado." };
  if (!canManageSector(ctx, space.sectorCode)) return { error: "Sem permissão para excluir este espaço." };
  // O espaço criado pelo sistema não se exclui: desliga-se a abertura automática (27/11/2026).
  if (space.systemKey) return { error: NAO_EXCLUI_AUTOMATICO };

  if (space._count.pipelines > 0 || space._count.folders > 0) {
    const partes: string[] = [];
    if (space._count.folders > 0) partes.push(`${space._count.folders} ${space._count.folders === 1 ? "pasta" : "pastas"}`);
    if (space._count.pipelines > 0) partes.push(`${space._count.pipelines} ${space._count.pipelines === 1 ? "tarefa" : "tarefas"}`);
    return { error: `Esvazie o espaço antes de excluir — ele ainda tem ${partes.join(" e ")}.` };
  }

  try {
    await prisma.space.delete({ where: { id: spaceId } });
  } catch (err) {
    console.error("[excluirEspaco]", err);
    return { error: "Erro ao excluir o espaço." };
  }

  revalidatePath(`/setor/${space.sectorCode}`);
  return null;
}

export async function excluirPasta(folderId: string): Promise<PipelineState> {
  const ctx = await getAuthContext();
  const { tenantId } = ctx;
  if (!tenantId) return { error: "Não autenticado" };
  if (!podeExcluir(ctx)) return { error: SO_ADMIN_EXCLUI };

  const prisma = getPrisma();
  const folder = await prisma.folder.findFirst({
    where: { id: folderId, tenantId },
    include: { space: true, _count: { select: { pipelines: true } } },
  });
  if (!folder) return { error: "Pasta não encontrada." };
  if (!canManageSector(ctx, folder.space.sectorCode)) return { error: "Sem permissão para excluir esta pasta." };

  if (folder._count.pipelines > 0) {
    return {
      error: `Mova ou exclua as ${folder._count.pipelines === 1 ? "tarefa" : `${folder._count.pipelines} tarefas`} desta pasta antes de excluí-la.`,
    };
  }

  try {
    await prisma.folder.delete({ where: { id: folderId } });
  } catch (err) {
    console.error("[excluirPasta]", err);
    return { error: "Erro ao excluir a pasta." };
  }

  revalidatePath(`/setor/${folder.space.sectorCode}/espacos/${folder.spaceId}`);
  return null;
}

/**
 * Exclui a tarefa com tudo o que tem dentro (10/11/2026): as atividades, as
 * subatividades de todos os níveis, os comentários, o histórico, as horas e os
 * anexos, numa transação; os arquivos saem do disco depois do commit
 * (`apagarTarefaComAtividades`). Antes, a tarefa com atividade era recusada.
 *
 * Com atividade dentro, `confirmacao` é o nome da tarefa digitado na janela e
 * tem de conferir — a tela pede, e a action não confia só nela. Continuam
 * travando a configuração que aponta para a tarefa: obrigações recorrentes,
 * obrigações por regime e assuntos de solicitação.
 */
export async function excluirLista(pipelineId: string, confirmacao?: string): Promise<PipelineState> {
  const ctx = await getAuthContext();
  const { tenantId } = ctx;
  if (!tenantId) return { error: "Não autenticado" };
  if (!podeExcluir(ctx)) return { error: SO_ADMIN_EXCLUI };

  const prisma = getPrisma();
  const pipeline = await prisma.pipeline.findFirst({
    where: { id: pipelineId, tenantId },
    include: { space: true, _count: { select: { items: true, recurringObligations: true, modelosDeObrigacao: true, assuntosDeSolicitacao: true, aberturasAutomaticas: true } } },
  });
  if (!pipeline) return { error: "Tarefa não encontrada." };
  if (!canManageSector(ctx, pipeline.sectorCode)) return { error: "Sem permissão para excluir esta tarefa." };

  // A lista criada pelo sistema não se exclui, e a escolhida para os processos
  // societários também trava, como a dos assuntos (27/11/2026, funcionalidade-844).
  if (pipeline.systemKey) return { error: NAO_EXCLUI_LISTA_AUTOMATICA };
  if (pipeline._count.aberturasAutomaticas > 0) return { error: NAO_EXCLUI_DESTINO };

  // Obrigação recorrente aponta pra Lista e continuaria gerando tarefa num
  // destino que não existe mais — some da checagem de "vazio" porque não é
  // conteúdo visível no board, mas trava a exclusão do mesmo jeito.
  if (pipeline._count.recurringObligations > 0) {
    return { error: "Esta tarefa é destino de obrigações recorrentes. Aponte-as para outra tarefa antes de excluí-la." };
  }
  // O mesmo para as obrigações por regime (22/10/2026): o modelo gera as
  // atividades da carteira nesta tarefa, e o banco recusa apagá-la por baixo.
  if (pipeline._count.modelosDeObrigacao > 0) {
    return { error: "Esta tarefa é destino de obrigações por regime. Aponte-as para outra tarefa antes de excluí-la." };
  }
  // E para os assuntos das solicitações que viram cartão nela (09/11/2026): o
  // banco desligaria o assunto calado, e o setor deixaria de receber os cartões.
  if (pipeline._count.assuntosDeSolicitacao > 0) {
    return { error: "Solicitações de clientes viram cartão nesta tarefa. Mude a lista dos assuntos em Configurações › Atendimento ao cliente › Assuntos das solicitações antes de excluí-la." };
  }

  // Exclusão em massa: o nome digitado tem de conferir. A tarefa vazia segue
  // com a confirmação simples, que não manda nome.
  if (pipeline._count.items > 0) {
    if (confirmacao === undefined) return { error: TAREFA_GANHOU_ATIVIDADES };
    if (!confirmacaoConfere(confirmacao, [pipeline.name])) return { error: NOME_DA_TAREFA_NAO_CONFERE };
  }

  let apagada: TarefaApagada;
  try {
    apagada = await apagarTarefaComAtividades(tenantId, pipelineId);
  } catch (err) {
    console.error("[excluirLista]", err);
    return { error: "Erro ao excluir a tarefa. Nada foi apagado." };
  }

  // O histórico das atividades vai junto com elas: o rastro fica na Auditoria,
  // com os números.
  if (ctx.userId) {
    await logAudit({
      tenantId,
      userId: ctx.userId,
      action: "kanban.tarefa.excluir",
      entityType: "Pipeline",
      entityId: pipelineId,
      metadata: {
        name: pipeline.name,
        setor: pipeline.sectorCode,
        atividades: apagada.atividades,
        subatividades: apagada.subatividades,
        anexos: apagada.anexos,
      },
    });
  }

  revalidatePath(`/setor/${pipeline.sectorCode}/espacos/${pipeline.spaceId}`);
  if (pipeline.folderId) revalidatePath(`/setor/${pipeline.sectorCode}/pastas/${pipeline.folderId}`);
  revalidatePath("/kanban");
  return null;
}
