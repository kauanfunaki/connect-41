import Link from "next/link";
import { AlertTriangle, CheckCircle2, FileWarning, FolderOpen, Timer, Workflow } from "lucide-react";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { FiltrosDaTela, type CampoDeFiltro } from "@/components/shared/FiltrosDaTela";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { Card } from "@/components/ui/Card";
import { Selo } from "@/components/ui/Selo";
import { EmptyState } from "@/components/ui/EmptyState";
import { acompanhamentoDosProcessos } from "@/lib/societario/acompanhamentoServidor";
import { SITUACAO_NO_ACOMPANHAMENTO, textoDoPrazo, usoDoPrazo } from "@/lib/societario/acompanhamento";
import { formatarNumero, formatInstantDate } from "@/lib/format";

export const dynamic = "force-dynamic";

const BARRA: Record<"perigo" | "atencao" | "sucesso" | "neutro" | "marca", string> = {
  perigo: "bg-danger",
  atencao: "bg-warning",
  sucesso: "bg-success",
  neutro: "bg-fg-muted",
  marca: "bg-brand",
};

/**
 * O acompanhamento dos processos (06/12/2026, MEL-1147 — escolha A do ponto
 * 17 da página de opções): para sócios e diretoria, só de leitura. Os números
 * do topo (abertos, fora do prazo, em exigência, concluídos no mês e o tempo
 * médio), os filtros e uma linha por processo com a barra do prazo em dias
 * úteis, a etapa de agora e a situação. A linha abre o processo, com o roteiro
 * e a data de cada etapa.
 *
 * Quem vê: o módulo abre para quem vê o Societário (`abrirTelaDoModulo`, régua
 * de "ver"): o próprio setor, Administrador e Super Admin, e a Diretoria (papel
 * Somente leitura, que lê todas as telas). Quem é só de outro setor não abre.
 * Não há botão de agir: a fila de trabalho continua em Processos.
 */
export default async function AcompanhamentoPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { ctx } = await abrirTelaDoModulo("societario_acompanhamento");
  const params = await searchParams;
  const um = (v: string | string[] | undefined) => (typeof v === "string" && v.trim() ? v.trim() : undefined);
  const agora = new Date();
  const pedido = { tipoId: um(params.tipo), responsavelId: um(params.responsavel), empresaId: um(params.empresa) };
  const { linhas, total, numeros: n, opcoes } = await acompanhamentoDosProcessos(ctx.tenantId!, pedido, agora);

  const campos: CampoDeFiltro[] = [
    { chave: "tipo", rotulo: "Tipo de processo", vazioLabel: "Todos", opcoes: opcoes.tipos.map((t) => ({ value: t.id, label: t.nome })) },
    {
      chave: "responsavel",
      rotulo: "Responsável",
      vazioLabel: "Todos",
      opcoes: [{ value: "nenhum", label: "Sem responsável" }, ...opcoes.responsaveis.map((r) => ({ value: r.id, label: r.nome }))],
    },
    { chave: "empresa", rotulo: "Empresa", vazioLabel: "Todas", opcoes: opcoes.empresas.map((e) => ({ value: e.id, label: e.nome })) },
  ];

  return (
    <PageContainer>
      <PageHeader title="Acompanhamento dos processos" subtitle={`Prazos em dias úteis · ${formatInstantDate(agora, { day: "2-digit", month: "2-digit", year: "numeric" })}`} />

      <FaixaDeTotais
        className="mb-6"
        itens={[
          { rotulo: "Abertos", valor: formatarNumero(n.abertos, 0), icone: <FolderOpen /> },
          { rotulo: "Fora do prazo", valor: formatarNumero(n.foraDoPrazo, 0), tom: n.foraDoPrazo > 0 ? "text-danger" : undefined, icone: <AlertTriangle /> },
          { rotulo: "Em exigência", valor: formatarNumero(n.emExigencia, 0), tom: n.emExigencia > 0 ? "text-warning-fg" : undefined, icone: <FileWarning /> },
          { rotulo: "Concluídos no mês", valor: formatarNumero(n.concluidosNoMes, 0), icone: <CheckCircle2 /> },
          { rotulo: "Tempo médio", valor: n.tempoMedio === null ? "—" : `${formatarNumero(n.tempoMedio, 1)} d.u.`, detalhe: "concluídos no mês", icone: <Timer /> },
        ]}
      />

      <CascoDaTabela contagem={contarItens(total, "processo aberto", "processos abertos")} filtros={<FiltrosDaTela naBarra campos={campos} />}>
      {linhas.length === 0 ? (
        <Card>
          <EmptyState icon={<Workflow />} title="Nenhum processo aberto" description={pedido.tipoId || pedido.responsavelId || pedido.empresaId ? "Nenhum processo aberto com estes filtros." : "Os processos abertos do Societário aparecem aqui."} />
        </Card>
      ) : (
        <div className="c41-tabela overflow-x-auto rounded-lg border border-border bg-surface">
          <table className="w-full">
            <thead>
              <tr>
                {["Processo", "Prazo (dias úteis)", "Etapa agora", "Situação"].map((c) => (
                  <th key={c} className="px-3 py-2">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {linhas.map((l) => {
                const s = SITUACAO_NO_ACOMPANHAMENTO[l.situacaoNoAcompanhamento];
                const uso = usoDoPrazo(l.prazo);
                const texto = textoDoPrazo(l.prazo);
                return (
                  <tr key={l.id} className="border-b border-border-soft">
                    <td className="px-3 py-2 text-left">
                      <Link href={l.numero ? `/processos/processo-${l.numero}` : `/processos/${l.id}`} className="block font-semibold text-fg transition-colors hover:text-brand">
                        {l.empresaNome}
                      </Link>
                      <span className="block text-fs-2 text-fg-muted">
                        {l.tipoNome}
                        {l.titulo ? ` · ${l.titulo}` : ""}
                        {l.responsavelNome ? ` · com ${l.responsavelNome}` : " · sem responsável"}
                      </span>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        {uso !== null && (
                          <div
                            role="meter"
                            aria-label="Prazo usado"
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={uso}
                            aria-valuetext={`${texto} dias úteis`}
                            className="h-2 min-w-16 flex-1 overflow-hidden rounded-full bg-border"
                          >
                            <div className={`h-full rounded-full ${BARRA[s.tom]}`} style={{ width: `${Math.max(uso, 2)}%` }} />
                          </div>
                        )}
                        <span className="shrink-0 tabular-nums text-fs-2 text-fg-secondary">{texto}</span>
                      </div>
                    </td>
                    <td className="px-3 py-2">{l.etapasAgora.length ? l.etapasAgora.join(", ") : "—"}</td>
                    <td className="px-3 py-2">
                      <Selo tom={s.tom}>{s.rotulo}</Selo>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      </CascoDaTabela>
      {total > linhas.length && <p className="mt-2 text-fs-2 text-fg-muted">Mostrando os {formatarNumero(linhas.length, 0)} primeiros de {formatarNumero(total, 0)}, dos fora do prazo para os no prazo.</p>}
    </PageContainer>
  );
}
