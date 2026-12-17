import { FormularioDeFiltro } from "@/components/shared/NavegacaoSemRecarregar";
import { notFound } from "next/navigation";
import { Plus, SquareKanban } from "lucide-react";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ItemDoMenu } from "@/components/ui/Popover";
import { VisaoDosProcessos } from "@/components/societario/VisaoDosProcessos";
import { listaDosProcessosParaVer } from "@/lib/kanban/cartaoDoProcessoServidor";
import { boardPath } from "@/lib/kanbanPaths";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { contarItens } from "@/components/shared/CascoDaTabela";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { Button } from "@/components/ui/Button";
import { getAuthContext, canActOnSector, canViewSector } from "@/lib/auth/context";
import { isModuleEnabled, setoresDoModulo } from "@/lib/modules";
import { getModuleDef } from "@/lib/module-catalog";
import { getPrisma } from "@/lib/prisma";
import { getSectorUsers } from "@/lib/sectorUsers";
import { listarFilaLeve, feriadosDoTenant, filtrarPelaBusca, TETO_DA_FILA_SEM_PAGINA } from "@/lib/societario/fila";
import { PRIORIDADES, PRIORIDADE_LABEL, ehPrioridade } from "@/lib/societario/prioridade";
import { colunasDoKanban, DIAS_DE_CONCLUIDOS_RECENTES } from "@/lib/societario/prazos";
import { listarConcluidosRecentes } from "@/lib/societario/painel-data";
import { KanbanDeProcessos } from "@/components/societario/KanbanDeProcessos";

// Sub-rota de Processos, e não módulo próprio: é outra leitura da mesma fila.
// Não confundir com `/kanban`, que é o pipeline genérico de handoff.
const MODULE = "societario_processos";
// `SECTOR` é o setor de origem, usado só como padrão: acesso e equipe seguem o
// setor que opera o módulo neste tenant — ver `setorDoModulo`.
const SECTOR = getModuleDef(MODULE)!.sectorCode;

export const dynamic = "force-dynamic";

export default async function KanbanDeProcessosPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) notFound();
  const setoresDaTela = (await setoresDoModulo(ctx.tenantId, MODULE)) ?? SECTOR;
  if (!canViewSector(ctx, setoresDaTela)) notFound();
  if (!(await isModuleEnabled(ctx.tenantId, MODULE))) notFound();

  const params = await searchParams;
  const prisma = getPrisma();
  const [responsaveis, tipos, feriados] = await Promise.all([
    getSectorUsers(ctx.tenantId, setoresDaTela),
    prisma.processType.findMany({
      where: { tenantId: ctx.tenantId, active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    feriadosDoTenant(ctx.tenantId),
  ]);

  // Mesmo cuidado de /processos: parâmetro desconhecido é ignorado, não vira
  // um quadro vazio sem explicação.
  const filtro = {
    responsavelId:
      params.responsavel === "nenhum" || responsaveis.some((r) => r.id === params.responsavel)
        ? params.responsavel
        : undefined,
    prioridade: ehPrioridade(params.prioridade) ? params.prioridade : undefined,
    tipoId: tipos.some((t) => t.id === params.tipo) ? params.tipo : undefined,
  };
  // A busca da lista (/processos), aqui também: aparada e com teto.
  const busca = (params.q ?? "").trim().slice(0, 100);

  const agora = new Date();
  const [abertos, concluidos] = await Promise.all([
    // O cartão não mostra as etapas liberadas: a leitura leve basta. O quadro
    // mostra todos os cartões de uma vez, sem página: segue com o teto.
    listarFilaLeve(ctx.tenantId, filtro, feriados, agora, { teto: TETO_DA_FILA_SEM_PAGINA }),
    listarConcluidosRecentes(ctx.tenantId, filtro, feriados, agora, DIAS_DE_CONCLUIDOS_RECENTES),
  ]);
  const noQuadro = filtrarPelaBusca([...abertos, ...concluidos], busca);
  const colunas = colunasDoKanban(noQuadro);
  // O atalho para a lista dos Quadros onde os processos viram cartão (27/11/2026,
  // funcionalidade-844). Esta tela fica; o redirecionamento é para depois.
  const listaNosQuadros = await listaDosProcessosParaVer(ctx.tenantId);
  const verNoQuadro = listaNosQuadros && canViewSector(ctx, listaNosQuadros.sectorCode) ? boardPath(listaNosQuadros) : null;

  return (
    <PageContainer>
      {/* Trilha no lugar do "← Voltar" (P04, 15/10/2026): o quadro sai de Processos. */}
      <Breadcrumb items={[{ label: "Processos", href: "/processos" }, { label: "Kanban de processos" }]} />
      <PageHeader
        title="Kanban de processos"
        action={
          <div className="flex flex-wrap items-center gap-2">
            {verNoQuadro && (
              <MenuDeMaisAcoes rotulo="Mais ações do kanban" size="md" width={260} sempreMenu classeDoGatilho="h-9! w-9!">
                <ItemDoMenu href={verNoQuadro} icone={<SquareKanban />} descricao="A lista dos Quadros em que os processos viram cartão.">
                  Ver no quadro
                </ItemDoMenu>
              </MenuDeMaisAcoes>
            )}
            {canActOnSector(ctx, setoresDaTela) && (
              <Button href="/processos/novo">
                <Plus size={14} /> Abrir processo
              </Button>
            )}
          </div>
        }
      />

      {/* A barra das listas: a busca e o "Filtros" à esquerda e a contagem à
          direita, como no casco das tabelas e no
          kanban dos Quadros — o "Filtros" ficava sozinho numa fileira acima
          do quadro. Sem o casco em volta: o quadro não é tabela, e as colunas
          já são cartões. As classes são as da barra do `CascoDaTabela`. */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 min-h-[52px] px-4 py-2.5 mb-4 bg-surface border border-border rounded-lg shadow-xs">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {/* GET, como na lista: os filtros escolhidos vão junto nos campos
              escondidos — sem eles, buscar os apagaria. */}
          <FormularioDeFiltro action="/processos/kanban" className="max-w-full">
            {filtro.responsavelId && <input type="hidden" name="responsavel" value={filtro.responsavelId} />}
            {filtro.prioridade && <input type="hidden" name="prioridade" value={filtro.prioridade} />}
            {filtro.tipoId && <input type="hidden" name="tipo" value={filtro.tipoId} />}
            <CampoDeBusca
              compact
              name="q"
              defaultValue={busca}
              placeholder="Empresa, tipo ou responsável…"
              aria-label="Buscar processo"
              className="w-80 max-w-full"
            />
          </FormularioDeFiltro>
          {/* Responsável, prioridade e tipo no botão "Filtros" — era um
              formulário com três selects e "Filtrar" (conferência de 30/09). */}
          <FiltrosDaTela
            naBarra
            campos={[
              {
                chave: "responsavel",
                rotulo: "Responsável",
                vazioLabel: "Todos",
                opcoes: [{ value: "nenhum", label: "Sem responsável" }, ...responsaveis.map((r) => ({ value: r.id, label: r.name }))],
              },
              { chave: "prioridade", rotulo: "Prioridade", vazioLabel: "Todas", opcoes: PRIORIDADES.map((p) => ({ value: p, label: PRIORIDADE_LABEL[p] })) },
              { chave: "tipo", rotulo: "Tipo", vazioLabel: "Todos", opcoes: tipos.map((t) => ({ value: t.id, label: t.name })) },
            ]}
          />
          <VisaoDosProcessos ativa="kanban" filtros={{ responsavel: filtro.responsavelId, prioridade: filtro.prioridade, q: busca }} />
        </div>
        <p className="ml-auto text-ui font-semibold text-fg min-w-0">{contarItens(noQuadro.length, "processo", "processos")}</p>
      </div>

      <KanbanDeProcessos colunas={colunas} agora={agora} />
    </PageContainer>
  );
}
