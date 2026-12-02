import Link from "next/link";
import { notFound } from "next/navigation";
import { FolderKanban, FolderClosed, ListTodo, Tag, UserCog, Zap } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageContainer } from "@/components/shared/PageContainer";
import { JanelaDoEspaco } from "@/components/kanban/JanelaDoEspaco";
import { CriarNosQuadros } from "@/components/kanban/CriarNosQuadros";
import { QuadradoDoEspaco } from "@/components/kanban/QuadradoDoEspaco";
import { DeleteEntityMenu } from "@/components/kanban/DeleteEntityMenu";
import {
  criarEspaco,
  excluirEspaco,
  criarListaNoLocalEscolhido,
  criarPastaNoEspacoEscolhido,
} from "@/app/(app)/kanban/spaces-actions";
import { getAuthContext, canViewSector, canManageSector, podeExcluir } from "@/lib/auth/context";
import { getSectorMaps, sectorLabel } from "@/lib/sectors";
import { getPrisma } from "@/lib/prisma";
import { boardPath } from "@/lib/kanbanPaths";
import { poderesNoEspaco, ROTULO_DA_PERMISSAO } from "@/lib/kanban/permissaoDoEspaco";
import { separarAutomaticos } from "@/lib/kanban/aberturaAutomatica";
import { SeloAutomatico } from "@/components/kanban/SeloAutomatico";
import { VisaoDosQuadros } from "@/components/kanban/VisaoDosQuadros";
import { visaoDoSetor } from "@/lib/kanban/visaoDoQuadro";
import { salvarVisaoDosQuadros } from "./actions";

/** Quantas listas o cartão do espaço mostra pelo nome antes do "+N". */
const LISTAS_NO_CARTAO = 4;

/**
 * Os espaços do setor — e só eles.
 *
 * Até 30/09 esta tela abria com os cartões de todas as telas do setor e os
 * espaços só no fim. O Kauan pediu que "Espaços" fosse exclusivo da separação
 * espaço → pasta → lista → tarefa: as telas o menu já mostra (e agora vivem em
 * `/setor/[code]/telas`). Cada cartão mostra as listas do espaço, para achar a
 * lista sem abrir espaço por espaço.
 *
 * 14/10/2026: a tela passou a se chamar "Quadros" (no menu e no título), a
 * pedido do Kauan. Os espaços, os cartões desta tela, continuam "espaço".
 *
 * 25/11/2026 (melhoria-842): "Quadro de tarefas", o nome novo no menu e aqui.
 * "Tarefas" sozinho confundiria com as tarefas de dentro da tela e com
 * "Todas as tarefas" (/kanban).
 */
export default async function EspacosDoSetorPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const ctx = await getAuthContext();
  if (!canViewSector(ctx, code)) notFound();

  const prisma = getPrisma();
  const [{ labels, colors }, spaces] = await Promise.all([
    getSectorMaps(ctx.tenantId),
    prisma.space.findMany({
      where: { tenantId: ctx.tenantId, sectorCode: code },
      orderBy: { order: "asc" },
      select: {
        id: true,
        name: true,
        color: true,
        icon: true,
        defaultPermission: true,
        systemKey: true,
        folders: { orderBy: { order: "asc" }, select: { id: true, name: true } },
        _count: { select: { folders: true, pipelines: { where: { active: true } } } },
        pipelines: {
          where: { active: true },
          orderBy: { createdAt: "asc" },
          take: LISTAS_NO_CARTAO,
          select: { id: true, name: true, color: true },
        },
      },
    }),
  ]);

  const setor = sectorLabel(labels, code);
  const corDoSetor = colors[code] ?? "#586577";
  // Criar espaço: quem coordena o setor. O que cada um faz dentro de um espaço
  // vem da permissão padrão dele (05/11/2026) — no lugar do interruptor por
  // setor de 28/10.
  const podeCriar = canManageSector(ctx, code);
  const comPoderes = spaces.map((s) => ({ ...s, poderes: poderesNoEspaco(ctx, { sectorCode: code, defaultPermission: s.defaultPermission }) }));
  const { automaticos, daEquipe } = separarAutomaticos(comPoderes);
  // A visão dos quadros do setor (02/12/2026, melhoria-953): só quem coordena escolhe.
  const visao = podeCriar
    ? visaoDoSetor((await prisma.sector.findUnique({ where: { tenantId_code: { tenantId: ctx.tenantId, code } }, select: { boardView: true } }))?.boardView)
    : null;

  return (
    <PageContainer>
      <PageHeader
        title="Quadro de tarefas"
        subtitle={
          <span className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full flex-shrink-0" style={{ background: corDoSetor }} aria-hidden />
            {/* Só o setor (17/11/2026, melhoria-707): o que é o Quadro de tarefas está no artigo de ajuda. */}
            {setor}
          </span>
        }
        action={
          <div className="flex items-center gap-2">
            {/* O "+ Criar" (05/11/2026): lista ou pasta sem entrar no espaço. */}
            <CriarNosQuadros
              espacos={comPoderes.map((s) => ({
                id: s.id,
                name: s.name,
                podeCriarLista: s.poderes.editar,
                podeCriarPasta: s.poderes.criarPasta,
                pastas: s.folders,
              }))}
              criarLista={criarListaNoLocalEscolhido}
              criarPasta={criarPastaNoEspacoEscolhido}
            />
            {/* Lista ou Kanban para todos os quadros do setor (02/12/2026,
                melhoria-953): o botão de troca saiu de dentro do quadro. */}
            {visao && <VisaoDosQuadros visao={visao} salvar={salvarVisaoDosQuadros.bind(null, code)} />}
            {/* De onde as tarefas do setor nascem sozinhas (27/11/2026,
                funcionalidade-872): quem coordena o setor vê e configura. */}
            {podeCriar && (
              <Button href={`/setor/${code}/abertura-automatica`} variant="secondary">
                <Zap size={14} aria-hidden /> Abertura automática
              </Button>
            )}
            {/* As tags do setor saíram de Configurações para cá, onde são
                usadas (02/12/2026, melhoria-945): mesma regra, quem coordena o setor. */}
            {podeCriar && (
              <Button href={`/setor/${code}/tags`} variant="secondary">
                <Tag size={14} aria-hidden /> Tags
              </Button>
            )}
            {podeCriar && <JanelaDoEspaco modo="criar" action={criarEspaco.bind(null, code)} />}
          </div>
        }
      />

      {spaces.length === 0 ? (
        <Card>
          <EmptyState
            icon={<FolderKanban />}
            title="Nenhum espaço criado ainda"
            description={
              podeCriar
                ? "Um espaço agrupa as pastas e as tarefas do setor. Crie o primeiro no botão acima."
                : "Um espaço agrupa as pastas e as tarefas do setor. Quem coordena o setor é quem cria."
            }
          />
        </Card>
      ) : (
        <div className="flex flex-col gap-6">
          {/* O que o sistema criou sozinho fica no topo, separado do que a
              equipe criou (27/11/2026, funcionalidade-844). Sem automático, a
              tela é a de sempre, sem os títulos das seções. */}
          {automaticos.length > 0 && (
            <section aria-labelledby="espacos-automaticos">
              <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <h2 id="espacos-automaticos" className="text-section font-semibold text-fg">
                  Automáticos
                </h2>
                <p className="text-fs-2 text-fg-muted">O sistema abre as tarefas daqui sozinho. Dá para renomear e mexer à mão; não dá para excluir.</p>
              </div>
              {grade(automaticos)}
            </section>
          )}
          {daEquipe.length > 0 && (
            <section aria-labelledby={automaticos.length > 0 ? "espacos-da-equipe" : undefined}>
              {automaticos.length > 0 && (
                <h2 id="espacos-da-equipe" className="mb-3 text-section font-semibold text-fg">
                  Criados pela equipe
                </h2>
              )}
              {grade(daEquipe)}
            </section>
          )}
        </div>
      )}
    </PageContainer>
  );

  function grade(lista: typeof comPoderes) {
    return (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4 items-stretch">
          {lista.map((s, i) => {
            const restantes = s._count.pipelines - s.pipelines.length;
            return (
              // O menu "…" é irmão do <Link>, não filho: <button> dentro de <a>
              // é inválido e o clique navegaria junto.
              <div key={s.id} style={{ animationDelay: `${Math.min(i, 8) * 35}ms` }} className="reveal-in relative">
                {/* Cartão-link no desenho único (07/10/2026): o mesmo hover e o
                    mesmo tamanho de título dos cartões do Kanban e das pastas. */}
                <div className="h-full flex flex-col bg-surface border border-border rounded-lg shadow-[var(--c41-shadow-xs)] transition-[border-color,box-shadow,transform] duration-150 hover:border-brand/40 hover:shadow-[var(--c41-shadow-md)] hover:-translate-y-0.5 overflow-hidden">
                  <span className="h-[3px] flex-shrink-0" style={{ background: s.color }} aria-hidden />
                  <Link href={`/setor/${code}/espacos/${s.id}`} className="group block px-4 pt-3.5 pb-3">
                    <p className="flex items-center gap-2.5 pr-8 min-w-0">
                      <QuadradoDoEspaco nome={s.name} cor={s.color} icone={s.icon} tamanho="sm" />
                      <span className="text-card-title font-semibold text-fg group-hover:text-brand transition-colors truncate" title={s.name}>
                        {s.name}
                      </span>
                    </p>
                    {s.systemKey && <SeloAutomatico className="mt-1.5" />}
                    <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-fs-2 text-fg-muted">
                      <span className="inline-flex items-center gap-1">
                        <FolderClosed size={13} /> {s._count.folders} {s._count.folders === 1 ? "pasta" : "pastas"}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <ListTodo size={13} /> {s._count.pipelines} {s._count.pipelines === 1 ? "tarefa" : "tarefas"}
                      </span>
                      {/* A permissão dos colaboradores, à vista de todos: quem só
                          comenta sabe por que não há "+ Nova tarefa". */}
                      <span className="inline-flex items-center gap-1" title="Permissão padrão dos colaboradores">
                        <UserCog size={13} aria-hidden />
                        <span className="sr-only">Permissão dos colaboradores:</span> {ROTULO_DA_PERMISSAO[s.defaultPermission]}
                      </span>
                    </p>
                  </Link>
                  {s.pipelines.length > 0 && (
                    <ul className="mt-auto border-t border-border px-2 py-1.5">
                      {s.pipelines.map((p) => (
                        <li key={p.id}>
                          <Link
                            href={boardPath(p)}
                            className="flex items-center gap-2 rounded-md px-2 py-1.5 text-ui text-fg-secondary hover:bg-surface-hover hover:text-fg transition-colors"
                          >
                            <span className="size-1.5 rounded-full flex-shrink-0" style={{ background: p.color ?? s.color }} aria-hidden />
                            <span className="truncate">{p.name}</span>
                          </Link>
                        </li>
                      ))}
                      {restantes > 0 && (
                        <li>
                          <Link
                            href={`/setor/${code}/espacos/${s.id}`}
                            className="block rounded-md px-2 py-1.5 text-fs-2 text-fg-muted hover:text-brand transition-colors"
                          >
                            + {restantes} {restantes === 1 ? "outra tarefa" : "outras tarefas"}
                          </Link>
                        </li>
                      )}
                    </ul>
                  )}
                </div>
                {/* Excluir espaço: só o administrador (13/10/2026) — o gestor do setor cria. */}
                {/* O automático não se exclui: desliga-se a abertura automática. */}
                {podeExcluir(ctx) && !s.systemKey && (
                  <div className="absolute top-3 right-2.5">
                    <DeleteEntityMenu kind="espaço" name={s.name} action={excluirEspaco.bind(null, s.id)} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
    );
  }
}
