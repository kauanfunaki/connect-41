"use client";

import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Selo, type TomDoSelo } from "@/components/ui/Selo";
import { TabelaFiscal } from "@/components/fiscal/previa/Compartilhados";
import { formatInstantDateTime } from "@/lib/format";
import type { StatusDaTarefa } from "@/lib/robo/tarefas";
import type { AgenteNaTela, GeracaoNaTela } from "@/lib/fiscal/sped/local/geracao";
import { CartaoDaGeracao, ROTULO_DA_OBRIGACAO, hrefDoGerado, useGeracoes } from "./AcompanhamentoDaGeracao";

const TOM: Record<StatusDaTarefa, TomDoSelo> = { PENDENTE: "neutro", EM_EXECUCAO: "marca", CONCLUIDA: "sucesso", PRECISA_DE_GENTE: "atencao", CANCELADA: "neutro" };
const TIPO = (t: "0" | "1") => (t === "1" ? "retificadora" : "original");

type Props = {
  inicial: { geracoes: GeracaoNaTela[]; agente: AgenteNaTela | null };
  empresa: string;
  competencia: string;
  revisao: number;
  pode: boolean;
  /** O que está na fila do motor (o Retentar erros pedido), já desenhado pelo servidor, nas mesmas colunas. */
  doMotor: { id: string; celulas: ReactNode[] }[];
};

/**
 * A aba Fila do Executar (04/12/2026, MIG-1056): as gerações do mês pedidas
 * pela fila do Connect, com o andamento ao vivo (`useGeracoes`) — o cartão de
 * cada uma que está na fila ou gerando, como no Gerar SPED — e, na tabela, as
 * do mês e o que está na fila do motor.
 */
export function FilaDoMes({ inicial, empresa, competencia, revisao, pode, doMotor }: Props) {
  const router = useRouter();
  const vivas = useGeracoes(inicial, { empresa, competencia }, true);
  const abertas = vivas.geracoes.filter((g) => g.aberta);
  async function cancelar(id: string) {
    const r = await fetch("/api/fiscal/sped/local/acao", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ empresa, competencia, revisao, aba: "gerar", acao: "cancelar_geracao", dados: { id } }) });
    const corpo = await r.json().catch(() => null);
    if (!r.ok) throw new Error((corpo as { error?: string } | null)?.error ?? "Não foi possível tirar da fila.");
    router.refresh();
  }
  const linhas = [
    ...vivas.geracoes.map((g) => ({ id: g.id, celulas: [
      <span key="p" className="block max-w-64">Gerar {ROTULO_DA_OBRIGACAO[g.obrigacao]} {TIPO(g.tipoSped)}<span className="block text-helper text-fg-muted">revisão {g.revisao}</span></span>,
      <Selo key="s" tom={TOM[g.estado]}>{g.rotuloDoEstado}</Selo>,
      g.pedidoPor ?? "—",
      formatInstantDateTime(new Date(g.pedidaEm)),
      g.estado === "CONCLUIDA" && g.arquivo
        ? <Button key="b" variant="ghost" size="xs" href={hrefDoGerado(g.id)} download aria-label={`Baixar ${g.arquivo.nome}`}><Download size={12} /> Baixar</Button>
        : g.estado === "PRECISA_DE_GENTE" ? <span key="m" className="block max-w-60 text-helper text-fg-secondary">{g.motivo ?? "O agente parou e chamou alguém."}</span> : "—",
    ] })),
    ...doMotor,
  ];
  return <div className="space-y-5">
    {abertas.map((g) => <CartaoDaGeracao key={g.id} geracao={g} agente={vivas.agente} revisaoAtual={revisao} pode={pode} erro={vivas.erro} cancelar={cancelar} />)}
    <TabelaFiscal vazio="Nenhum pedido neste mês." descricaoVazio="Use “Gerar SPED”, no alto, para pedir o arquivo do mês." colunas={["Pedido", "Situação", "Pedido por", "Quando", "Ações"]} linhas={linhas} />
  </div>;
}
