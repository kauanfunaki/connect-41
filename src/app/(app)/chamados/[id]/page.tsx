import { notFound } from "next/navigation";
import { PageContainer } from "@/components/shared/PageContainer";
import { Breadcrumb } from "@/components/shared/Breadcrumb";
import { DetalheDoChamado } from "@/components/chamados/DetalheDoChamado";
import { contexto } from "@/lib/chamados/contexto";
import { detalhe, categorias, usuarios, strings, marcarChamadoVisto } from "@/lib/chamados/consultas";
import { permissoesDaTela } from "@/lib/chamados/permissoesDaTela";
import { getActiveSectors } from "@/lib/sectors";
import { categoriaSchema } from "@/lib/chamados/regras";
import { podeNoModulo } from "@/lib/auth/modulo";
import { MODULO_OPS } from "@/lib/ops/regras";
import { abrirPeloEndereco } from "@/lib/enderecoCurtoServidor";
import Link from "next/link";
import { enderecoDaTarefa, idCurto } from "@/lib/enderecoCurto";
import { Aviso } from "@/components/ui/Aviso";
import { tarefaDoChamado } from "@/lib/kanban/origensRecebidasServidor";
import { feriadosDoEscritorio } from "@/lib/feriados";
import { addDaysToKey, saoPauloParts } from "@/lib/agenda";
import { MAXIMO_DE_DIAS_DO_TESTE, atalhosDoTeste } from "@/lib/chamados/teste";
import { pessoasDaOrigem } from "@/lib/chamados/origem";

export const dynamic = "force-dynamic";
export default async function DetalhePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const c = await contexto().catch(() => null); if (!c) notFound();
  // O endereço curto (10/11/2026, pedido do Kauan): /chamados/chamado-45. O do
  // uuid passa para ele; quem confere se a pessoa vê o chamado é o `detalhe`.
  const { id } = await abrirPeloEndereco("chamado", c.ctx.tenantId, (await params).id, await searchParams);
  const t = await detalhe(c, id).catch(() => null); if (!t) notFound();
  // Abrir o chamado apaga o número dele no menu (06/11/2026). Falhar aqui não impede a tela.
  const [cats, users, setores, verOrquestrador] = await Promise.all([categorias(c, true), usuarios(c), getActiveSectors(c.ctx.tenantId), podeNoModulo(c.ctx, MODULO_OPS, "ver").catch(() => false), marcarChamadoVisto(c, t.id).catch(() => {})]);
  const permissoes = permissoesDaTela(c.ctx, c.config, { ...t, approverIds: strings(t.approverIds) }, verOrquestrador);
  const operar = permissoes.operar;
  // O prazo do teste (26/11/2026, funcionalidade-853): os atalhos em dias úteis
  // já com a data, contando os feriados do escritório. Só para quem atende.
  const hoje = saoPauloParts(new Date()).dateKey;
  const feriados = operar ? await feriadosDoEscritorio(c.ctx.tenantId).then(m => new Set(m.keys())).catch(() => new Set<string>()) : new Set<string>();
  const prazosDoTeste = operar ? { atalhos: atalhosDoTeste(hoje, feriados), hoje, maximo: addDaysToKey(hoje, MAXIMO_DE_DIAS_DO_TESTE) } : null;
  // A tarefa que o chamado abriu no Quadro do setor que atende (18/12/2026, FUN-1472): o link, para quem atende.
  const tarefa = operar ? await tarefaDoChamado(c.ctx.tenantId, t.id).catch(() => null) : null;
  const avisoDaTarefa = tarefa ? (
    <Aviso tom="info" className="mb-4">
      Este chamado virou a{" "}
      <Link href={enderecoDaTarefa(tarefa.pipelineId, tarefa)} className="text-brand hover:underline">
        tarefa nº {tarefa.number}
      </Link>{" "}
      no Quadro do setor. Resolver ou cancelar o chamado conclui a tarefa.
    </Aviso>
  ) : null;
  // O cabeçalho (título, situação e ações) mora no DetalheDoChamado desde 18/11/2026 (melhoria-782):
  // o seletor de situação e o menu "…" dividem o estado da tela. A trilha fica no lugar do "Voltar".
  return <PageContainer><Breadcrumb items={[{ label: "Chamados", href: "/chamados" }, { label: idCurto("chamado", t.number) }]} />{avisoDaTarefa}<DetalheDoChamado key={t.version} chamado={t} eu={c.ctx.userId} agora={new Date().toISOString()} usuarios={users.map(u => ({ id: u.id, name: u.name, photoUrl: u.photoUrl, atendente: u.role !== "READONLY" && u.sectors.some(s => s.sectorCode === t.handlingSectorCode) }))} pessoasDoHub={pessoasDaOrigem(t.originPeople)} categorias={cats.map(cat => ({ ...categoriaSchema.parse(cat), id: cat.id }))} setores={setores.map(s => ({ code: s.code, label: s.label }))} setoresQueAtendem={c.config.sectorCodes.map(code => ({ code, label: setores.find(s => s.code === code)?.label ?? code }))} prazosDoTeste={prazosDoTeste} permissoes={permissoes} /></PageContainer>;
}
