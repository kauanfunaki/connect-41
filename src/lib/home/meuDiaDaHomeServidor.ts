// A leitura do "Meu dia" do Início (02/12/2026, MEL-946, decisão 62): a mesma
// da tela Meu dia — `itensDaGestao` com responsável = a pessoa, as origens que
// o Meu dia dela mostra e a mesma ordem —, e não mais os cards com prazo de todo
// o escopo. O título só das linhas que aparecem (`comTitulos`, melhoria-662).

import { getPrisma } from "@/lib/prisma";
import { scopedSectors, type AuthContext } from "@/lib/auth/context";
import { agendaDosSetores } from "@/lib/agendaDoSetorServidor";
import { AGENDA_DO_SETOR_PADRAO } from "@/lib/agendaDoSetor";
import { blocosDaPessoa, blocosDoSetor } from "@/lib/meuDia/configuracao";
import { meuDiaDasPessoas } from "@/lib/meuDia/configuracaoServidor";
import { padraoDoSetor, type TaskWidgetKey } from "@/lib/taskWidgets";
import { comTitulos, itensDaGestao, type ItemClassificado } from "@/lib/gestao/itens";
import type { ItemDeTrabalho } from "@/lib/gestao/regras";
import { abertosNaOrdemDoDia, CHAVE_DA_ORIGEM } from "@/lib/meuDia";
import { contarPrazos, etapaPeloEstado } from "@/lib/home/meuDiaDaHome";

export type LinhaDoMeuDia = ItemClassificado<ItemDeTrabalho> & { etapa: { nome: string; cor: string | null } };

export type MeuDiaDaHome = {
  /** As primeiras `limite` linhas, na ordem da tela Meu dia. */
  linhas: LinhaDoMeuDia[];
  /** Todos os em aberto da pessoa — o número do "Ver todas". */
  total: number;
  /** As fichas de prazo do cabeçalho, sobre os mesmos itens. */
  atrasadas: number;
  hoje: number;
};

const VAZIO: MeuDiaDaHome = { linhas: [], total: 0, atrasadas: 0, hoje: 0 };

/** As origens ligadas no Meu dia da pessoa — a mesma conta da tela /tarefas. */
async function blocosVisiveis(ctx: AuthContext): Promise<Set<TaskWidgetKey>> {
  const [taskViews, { porSetor }, proprios] = await Promise.all([
    getPrisma().sectorTaskView.findMany({ where: { tenantId: ctx.tenantId }, select: { sectorCode: true, widgets: true } }),
    agendaDosSetores(ctx.tenantId),
    meuDiaDasPessoas(ctx.tenantId, [ctx.userId]),
  ]);
  const usa = (code: string) => (porSetor[code] ?? AGENDA_DO_SETOR_PADRAO).usaReunioes;
  const porSetorConfig: Record<string, TaskWidgetKey[]> = {};
  for (const v of taskViews) porSetorConfig[v.sectorCode] = blocosDoSetor(v.widgets, usa(v.sectorCode));
  return new Set(blocosDaPessoa(proprios.get(ctx.userId), scopedSectors(ctx) ?? ctx.sectors, porSetorConfig, (c) => padraoDoSetor(usa(c))));
}

export async function meuDiaDaHome(ctx: AuthContext, agora: Date, limite = 5): Promise<MeuDiaDaHome> {
  if (!ctx.userId || !ctx.tenantId) return VAZIO;
  // O recorte da visão "Meu dia" da tela /tarefas: o setor ativo, quando há.
  const [todos, visiveis] = await Promise.all([
    itensDaGestao(ctx.tenantId, ctx.activeSector ? [ctx.activeSector] : "todos", agora, { responsavel: ctx.userId }),
    blocosVisiveis(ctx),
  ]);
  const abertos = abertosNaOrdemDoDia(todos.filter((x) => visiveis.has(CHAVE_DA_ORIGEM[x.item.origem])));
  const { atrasadas, hoje } = contarPrazos(
    abertos.map((x) => x.item),
    agora
  );
  const naTela = await comTitulos(ctx.tenantId, abertos.slice(0, limite));

  // A coluna do card, só dos que aparecem.
  const idsDosCards = naTela.filter((x) => x.item.origem === "CARD").map((x) => x.item.id);
  const colunas = idsDosCards.length
    ? await getPrisma().pipelineItem.findMany({
        where: { tenantId: ctx.tenantId, id: { in: idsDosCards } },
        select: { id: true, stage: { select: { name: true, color: true } } },
      })
    : [];
  const colunaDe = new Map(colunas.map((c) => [c.id, c.stage]));

  const linhas = naTela.map((x) => {
    const coluna = x.item.origem === "CARD" ? colunaDe.get(x.item.id) : undefined;
    return { ...x, etapa: coluna ? { nome: coluna.name, cor: coluna.color } : { nome: etapaPeloEstado(x.item.origem, x.item.estado), cor: null } };
  });
  return { linhas, total: abertos.length, atrasadas, hoje };
}
