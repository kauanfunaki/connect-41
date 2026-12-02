import { notFound, redirect } from "next/navigation";
import { PageContainer } from "@/components/shared/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { NovoChamado, type RascunhoDaTela } from "@/components/chamados/NovoChamado";
import { contexto } from "@/lib/chamados/contexto";
import { podeAbrir, setoresQuePodemAbrir } from "@/lib/chamados/acesso";
import { categorias, rascunho } from "@/lib/chamados/consultas";
import { categoriaSchema, dadosRascunhoSchema, type DadosDoChamado } from "@/lib/chamados/regras";
import { getActiveSectors } from "@/lib/sectors";
import { setorDeOrigemAtivo } from "@/lib/auth/setorDeOrigemServidor";

export const dynamic = "force-dynamic";
export default async function NovoPage({ searchParams }: { searchParams: Promise<{ rascunho?: string }> }) {
  const c = await contexto().catch(() => null); if (!c || !podeAbrir(c.ctx, c.config)) notFound();
  const params = await searchParams;
  const [cats, setores, d, origem] = await Promise.all([categorias(c), getActiveSectors(c.ctx.tenantId), params.rascunho ? rascunho(c, params.rascunho).catch(() => null) : null, setorDeOrigemAtivo(c.ctx)]);
  if (params.rascunho && !d) notFound(); if (d?.ticket) redirect(`/chamados/${d.ticket.id}`);
  const vazios: DadosDoChamado = { title: "", description: "", categoryId: "", requesterSectorCode: "", priority: "MEDIA", requestData: {}, tags: [], handlingSectorCode: "" };
  const lidos = dadosRascunhoSchema.safeParse(d?.payload);
  const inicial: RascunhoDaTela | null = d ? { id: d.id, version: d.version, dados: lidos.success ? lidos.data : vazios, anexos: d.attachments.map(a => ({ id: a.id, fileName: a.fileName, attachmentKey: a.attachmentKey })) } : null;
  return <PageContainer><PageHeader title="Novo chamado" /><NovoChamado inicial={inicial} categorias={cats.map(cat => ({ ...categoriaSchema.parse(cat), id: cat.id }))} setores={setoresQuePodemAbrir(c.ctx, c.config, setores, origem).map(s => ({ code: s.code, label: s.label }))} setorPadrao={origem ?? c.ctx.activeSector ?? undefined} atendem={c.config.sectorCodes.map(code => ({ code, label: setores.find(s => s.code === code)?.label ?? code, cor: setores.find(s => s.code === code)?.color }))} /></PageContainer>;
}
