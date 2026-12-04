import { notFound } from "next/navigation";
import { PageContainer } from "@/components/shared/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { PrazosDosChamados, SetoresQueAdministram } from "@/components/chamados/ConfiguracaoDosChamados";
import { ReguaDosChamados } from "@/components/chamados/ReguaDosChamados";
import { RegraDoEscritorioDosChamados } from "@/components/chamados/RegraDoEscritorio";
import { REGRA_PADRAO } from "@/lib/chamados/regraDoEscritorio";
import { reguaDoEscritorio } from "@/lib/chamados/reguaServidor";
import { CategoriasDosChamados } from "@/components/chamados/CategoriasDosChamados";
import { contexto } from "@/lib/chamados/contexto";
import { podeEscolherSetores, podeGerenciar } from "@/lib/chamados/acesso";
import { prepararCatalogo } from "@/lib/chamados/catalogo-servidor";
import { campoSchema, requisitoAnexoSchema, checklistSchema } from "@/lib/chamados/regras";
import { strings } from "@/lib/chamados/consultas";
import { getActiveSectors } from "@/lib/sectors";
import { getPrisma } from "@/lib/prisma";
import { Button } from "@/components/ui/Button";
import { Clock, FolderTree, History, ShieldCheck } from "lucide-react";
import { z } from "zod";

export const dynamic = "force-dynamic";

const ENDERECO = "/chamados/configuracoes";
// A aba Setores virou Acesso (04/12/2026, MEL-1070): quem atende e, com a
// regra do escritório, quem abre e quem vê. O endereço antigo (?aba=setores,
// do link de Permissões › Módulos) abre Acesso.
const ABAS = [
  { chave: "categorias", rotulo: "Categorias", href: ENDERECO, icone: <FolderTree /> },
  { chave: "prazos", rotulo: "Prazos", href: `${ENDERECO}?aba=prazos`, icone: <Clock /> },
  { chave: "acesso", rotulo: "Acesso", href: `${ENDERECO}?aba=acesso`, icone: <ShieldCheck /> },
];
const ABA_ANTIGA: Record<string, string> = { setores: "acesso" };
/** A janela da coluna "Chamados nos últimos 90 dias". */
const DIAS_DA_CONTAGEM = 90;
// O JSON gravado lido com a mesma regra da gravação; o que não passa vira lista vazia, para a tela abrir.
const lista = <T,>(schema: z.ZodType<T>, valor: unknown): T[] => { const r = z.array(schema).safeParse(valor); return r.success ? r.data : []; };

/**
 * A configuração dos chamados (lote 6, 28/10/2026). Em abas desde 02/12/2026
 * (melhoria-964, alternativa A do Kauan): Categorias (a tela inteira, com
 * criar e editar categoria, que nenhuma tela fazia desde 26/10), Prazos (uma
 * tabela, em horas úteis, com um Salvar) e Setores.
 *
 * Ajustes Gerais 2, ponto 13 (04/12/2026, MEL-1070, alternativa A): Setores
 * vira Acesso; as categorias recolhem pelo grupo; em Prazos, o SLA e os
 * lembretes ficam em dois cartões lado a lado, na mesma altura.
 */
export default async function ConfiguracaoPage({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const c = await contexto().catch(() => null); if (!c || !podeGerenciar(c.ctx, c.config)) notFound();
  const { aba: bruta } = await searchParams;
  const pedida = bruta ? ABA_ANTIGA[bruta] ?? bruta : bruta;
  const aba = ABAS.some(a => a.chave === pedida) ? pedida! : "categorias";
  const tenantId = c.ctx.tenantId, db = getPrisma();

  let conteudo: React.ReactNode;
  if (aba === "prazos") {
    const politicas = await db.helpdeskSlaPolicy.findMany({ where: { tenantId }, select: { priority: true, firstResponseMinutes: true, resolutionMinutes: true } });
    // A régua (02/12/2026, funcionalidade-980): lembretes e fechamento, abaixo dos prazos.
    const regua = await reguaDoEscritorio(tenantId);
    // Lado a lado e na mesma altura (MEL-1070); no celular, um embaixo do outro.
    conteudo = <div className="grid items-stretch gap-4 lg:grid-cols-2"><PrazosDosChamados politicas={politicas} /><ReguaDosChamados regua={regua} /></div>;
  } else if (aba === "acesso") {
    // Quem atende e, ao lado, quem abre e quem vê (04/12/2026, FUN-1071): a
    // regra do escritório pede mais largura, pelos cartões de escolha.
    const [ativos, comAprovacao] = await Promise.all([
      getActiveSectors(tenantId),
      db.helpdeskCategory.count({ where: { tenantId, active: true, requiresApproval: true } }),
    ]);
    conteudo = <div className="grid items-stretch gap-4 xl:grid-cols-5">
      <div className="xl:col-span-2">
        <SetoresQueAdministram todos={ativos.map(s => ({ code: s.code, label: s.label, cor: s.color }))} administram={c.config.sectorCodes} padrao={c.config.sectorCode} editavel={podeEscolherSetores(c.ctx, c.config)} />
      </div>
      <div className="xl:col-span-3">
        <RegraDoEscritorioDosChamados regra={c.config.regra ?? REGRA_PADRAO} editavel={podeEscolherSetores(c.ctx, c.config)} categoriasComAprovacao={comAprovacao} />
      </div>
    </div>;
  } else {
    conteudo = await abaDasCategorias(tenantId);
  }
  return (
    <PageContainer>
      <Breadcrumb items={[{ label: "Chamados", href: "/chamados" }, { label: "Configurações" }]} />
      <PageHeader
        title="Configurar chamados"
        // O histórico de chamados do Hub, para a triagem aprender (17/11/2026).
        action={<Button href="/chamados/configuracoes/historico" variant="secondary"><History size={14} aria-hidden /> Histórico do Hub</Button>}
      />
      <AbasDeLink abas={ABAS} ativa={aba} aria-label="Configurações dos chamados" />
      {conteudo}
    </PageContainer>
  );
}

/** A aba Categorias, com o que ela lê: as categorias, a contagem dos últimos 90 dias e quem pode aprovar. */
async function abaDasCategorias(tenantId: string) {
  // A lista padrão nasce no primeiro rascunho; aqui também, para a tabela não abrir vazia.
  await prepararCatalogo(tenantId);
  const db = getPrisma(), desde = new Date(Date.now() - DIAS_DA_CONTAGEM * 24 * 60 * 60 * 1000);
  const [linhas, contagem, pessoas] = await Promise.all([
    db.helpdeskCategory.findMany({ where: { tenantId }, orderBy: { name: "asc" } }),
    db.helpdeskTicket.groupBy({ by: ["categoryId"], where: { tenantId, createdAt: { gte: desde } }, _count: { _all: true } }),
    db.user.findMany({ where: { tenantId, active: true, role: { not: "READONLY" } }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const categorias = linhas.map(l => ({
    id: l.id, name: l.name, parentId: l.parentId, active: l.active,
    descriptionTemplate: l.descriptionTemplate, templateApplyMode: l.templateApplyMode === "append" ? "append" as const : "replace_if_empty" as const,
    formSchema: lista(campoSchema, l.formSchema), requiredAttachments: lista(requisitoAnexoSchema, l.requiredAttachments), checklistTemplate: lista(checklistSchema, l.checklistTemplate),
    requiresApproval: l.requiresApproval, approvalMode: l.approvalMode === "SPECIFIC_USERS" ? "SPECIFIC_USERS" as const : "REQUESTER_COORDINATOR" as const, approvalUserIds: strings(l.approvalUserIds),
  }));
  return <CategoriasDosChamados categorias={categorias} contagem={Object.fromEntries(contagem.map(g => [g.categoryId, g._count._all]))} pessoas={pessoas} />;
}
