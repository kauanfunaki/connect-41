import { notFound } from "next/navigation";
import { Tag as TagIcon } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { PageContainer } from "@/components/shared/PageContainer";
import { CabecalhoDasConfiguracoesDoQuadro } from "@/components/kanban/CabecalhoDasConfiguracoesDoQuadro";
import { contagensDasConfiguracoes } from "@/lib/kanban/configuracoesDoQuadroServidor";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { AcoesDoItem } from "@/components/admin/AcoesDoItem";
import { JanelaDeCadastro } from "@/components/shared/JanelaDeCadastro";
import { TagForm } from "@/components/admin/TagForm";
import { getPrisma } from "@/lib/prisma";
import { getAuthContext, canManageSector, podeExcluir } from "@/lib/auth/context";
import { getSectorMaps, sectorLabel } from "@/lib/sectors";
import { atualizarTag, criarTag, excluirTag } from "./actions";

/**
 * As tags do setor (02/12/2026, melhoria-945): moravam em Configurações ›
 * Setores e módulos › Tags (/admin/tags), longe de onde são usadas — nos
 * cartões do Quadro de tarefas e no banco de talentos do Recrutamento. Agora
 * são a aba "Tags" das Configurações do Quadro (06/12/2026, MEL-1136: o
 * "Configurar" do topo do Quadro de tarefas), com a mesma regra de antes: quem
 * coordena o setor cria e edita; excluir é só do administrador. Criar e editar
 * no painel ao lado (2B, 20/10).
 */
export default async function TagsDoSetorPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<{ novo?: string; editar?: string }>;
}) {
  const [{ code }, { novo, editar }] = await Promise.all([params, searchParams]);
  const ctx = await getAuthContext();
  if (!canManageSector(ctx, code)) notFound();

  const [{ labels }, tags, contagens] = await Promise.all([
    getSectorMaps(ctx.tenantId),
    getPrisma().tag.findMany({
      where: { tenantId: ctx.tenantId, sectorCode: code },
      orderBy: { name: "asc" },
    }),
    contagensDasConfiguracoes(ctx.tenantId, code),
  ]);

  const setor = sectorLabel(labels, code);
  const aqui = `/setor/${code}/tags`;
  const emEdicao = editar ? tags.find((t) => t.id === editar) : undefined;

  return (
    <PageContainer>
      {/* A aba Tags das Configurações do Quadro (06/12/2026, MEL-1136). Sem
          subtítulo (02/12/2026, melhoria-977): a contagem está na aba e na
          barra da lista, e o setor já está na trilha. */}
      <CabecalhoDasConfiguracoesDoQuadro
        code={code}
        setor={setor}
        ativa="tags"
        coordena
        contagens={{ ...contagens, tags: tags.length }}
        acao={
          <Button href={`${aqui}?novo=1`} variant="primary" className="font-medium">
            + Nova tag
          </Button>
        }
      />
      {tags.length === 0 ? (
        <Card>
          {/* Sem repetir o "+ Nova tag": ele mora no cabeçalho, e o texto diz onde (P19, 15/10/2026). */}
          <EmptyState
            icon={<TagIcon />}
            title="Nenhuma tag cadastrada"
            description="Use “+ Nova tag”, no alto da tela, para cadastrar tags reutilizáveis que marcam as tarefas do setor."
          />
        </Card>
      ) : (
        <CascoDaTabela contagem={contarItens(tags.length, "tag", "tags")}>
        <div className="c41-casco-lista bg-surface border border-border rounded-lg shadow-[var(--c41-shadow-xs)] divide-y divide-border">
          {tags.map((t) => (
            <div key={t.id} className={`flex items-center justify-between gap-3 px-4 py-2.5 ${t.id === emEdicao?.id ? "bg-surface-hover" : ""}`}>
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-2.5 h-2.5 rounded-full flex-shrink-0" style={{ background: t.color }} />
                <p className="text-fs-3 text-fg">{t.name}</p>
              </div>
              {/* Editar é botão e Excluir vai no "⋯" (polimento de 30/09). */}
              <AcoesDoItem
                editar={`${aqui}?editar=${t.id}`}
                excluir={
                  podeExcluir(ctx)
                    ? {
                        action: excluirTag.bind(null, t.id),
                        titulo: `Excluir a tag "${t.name}"?`,
                        descricao: "Ela sai de todas as tarefas e cadastros em que estiver marcada.",
                      }
                    : undefined
                }
              />
            </div>
          ))}
        </div>
        </CascoDaTabela>
      )}

      {novo === "1" && (
        <JanelaDeCadastro titulo="Nova tag" voltarPara={aqui}>
          <TagForm action={criarTag.bind(null, code)} cancelHref={aqui} />
        </JanelaDeCadastro>
      )}
      {emEdicao && (
        <JanelaDeCadastro titulo="Editar tag" voltarPara={aqui}>
          <TagForm
            key={emEdicao.id}
            action={atualizarTag}
            cancelHref={aqui}
            defaultValues={{ id: emEdicao.id, name: emEdicao.name, color: emEdicao.color }}
          />
        </JanelaDeCadastro>
      )}
    </PageContainer>
  );
}
