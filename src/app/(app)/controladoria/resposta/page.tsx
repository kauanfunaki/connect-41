import { Clock, Inbox, MessageSquareOff, Timer, TriangleAlert } from "lucide-react";
import { PageContainer } from "@/components/shared/PageContainer";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { EmptyState } from "@/components/ui/EmptyState";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { CabecalhoDaControladoria } from "@/components/controladoria/CabecalhoDaControladoria";
import { duracaoLegivel } from "@/lib/atendimento/metricas";
import { abrirControladoria } from "@/lib/controladoria/acesso";
import { somarDias } from "@/lib/controladoria/datas";
import { inicioDoDia } from "@/lib/controladoria/relatorioServidor";
import { CANAIS, ehCanal, respostaPor, resumirContatos, ROTULO_DO_CANAL, type LinhaDaResposta } from "@/lib/controladoria/resposta";
import { contatosDoPeriodo } from "@/lib/controladoria/respostaServidor";
import { formatarNumero } from "@/lib/format";
import { hojeEmBrasilia } from "@/lib/honorarios/contrato/regras";
import { getSectorMaps, sectorLabel } from "@/lib/sectors";

export const dynamic = "force-dynamic";

const PERIODOS = [7, 30, 90] as const;
const PADRAO = 30;
const n0 = (n: number) => formatarNumero(n, 0);
const foraDoPrazo = (l: LinhaDaResposta) => (l.comPrazo > 0 ? `${n0(l.foraDoPrazo)} de ${n0(l.comPrazo)}` : null);

function Tabela({ titulo, linhas, rotulo }: { titulo: string; linhas: LinhaDaResposta[]; rotulo: (chave: string | null) => string }) {
  return (
    <TabelaPadrao>
      <table className="w-full min-w-3xl">
        <thead>
          <tr>
            <th>{titulo}</th>
            <th>Recebidos</th>
            <th>Primeira resposta</th>
            <th>Até resolver</th>
            <th>Fora do prazo</th>
            <th>Sem resposta</th>
          </tr>
        </thead>
        <tbody>
          {linhas.map((l) => (
            <tr key={l.chave ?? "sem"}>
              <td className="font-medium text-fg">{rotulo(l.chave)}</td>
              <td className="tabular-nums">{n0(l.total)}</td>
              <td className="tabular-nums">{duracaoLegivel(l.ateResponder)}</td>
              <td className="tabular-nums">{duracaoLegivel(l.ateResolver)}</td>
              <td className="tabular-nums">{foraDoPrazo(l) ?? <span className="text-fg-muted">—</span>}</td>
              <td className="tabular-nums">{n0(l.semResposta)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </TabelaPadrao>
  );
}

/** O tempo de resposta por setor e por canal (17/12/2026, FUN-1431). */
export default async function TempoDeRespostaPage({ searchParams }: { searchParams: Promise<{ dias?: string; canal?: string }> }) {
  const { tenantId, poderes } = await abrirControladoria();
  const q = await searchParams;
  const dias = PERIODOS.find((p) => String(p) === q.dias) ?? PADRAO;
  const canal = ehCanal(q.canal) ? q.canal : null;
  const agora = new Date();
  const [todos, mapas] = await Promise.all([contatosDoPeriodo(tenantId, inicioDoDia(somarDias(hojeEmBrasilia(), -dias)), agora), getSectorMaps(tenantId)]);
  const lista = canal ? todos.filter((c) => c.canal === canal) : todos;
  const geral = resumirContatos(null, lista, agora);
  const setores = respostaPor(lista, (c) => c.setor, agora);
  const canais = respostaPor(todos, (c) => c.canal, agora);

  return (
    <PageContainer>
      <CabecalhoDaControladoria ativa="resposta" verHonorarios={poderes.verHonorarios} />
      <FiltrosDaTela
        campos={[
          { chave: "dias", rotulo: "Período", padrao: String(PADRAO), sempreVisivel: true, opcoes: PERIODOS.map((p) => ({ value: String(p), label: `Últimos ${p} dias` })) },
          { chave: "canal", rotulo: "Canal", vazioLabel: "Todos os canais", opcoes: CANAIS.map((c) => ({ value: c, label: ROTULO_DO_CANAL[c] })) },
        ]}
      />
      <FaixaDeTotais
        className="my-5"
        itens={[
          { rotulo: "Primeira resposta", valor: duracaoLegivel(geral.ateResponder), icone: <Timer />, detalhe: "metade levou menos que isso" },
          { rotulo: "Até resolver", valor: duracaoLegivel(geral.ateResolver), icone: <Clock />, detalhe: "em horas corridas" },
          { rotulo: "Recebidos", valor: n0(geral.total), icone: <Inbox />, detalhe: `em ${dias} dias` },
          { rotulo: "Fora do prazo", valor: n0(geral.foraDoPrazo), icone: <TriangleAlert />, tom: geral.foraDoPrazo > 0 ? "text-warning-fg" : undefined, detalhe: `de ${n0(geral.comPrazo)} com prazo` },
          { rotulo: "Sem resposta", valor: n0(geral.semResposta), icone: <MessageSquareOff />, tom: geral.semResposta > 0 ? "text-warning-fg" : undefined, detalhe: "até agora" },
        ]}
      />
      {lista.length === 0 ? (
        <CascoDaTabela contagem={contarItens(0, "setor", "setores")}>
          <EmptyState icon={<Inbox />} title="Nenhum contato no período" description="Entram as solicitações do portal, o WhatsApp, os chamados e as transferências abertos no período." />
        </CascoDaTabela>
      ) : (
        <>
          <CascoDaTabela contagem={contarItens(setores.length, "setor", "setores")}>
            <Tabela titulo="Setor" linhas={setores} rotulo={(s) => (s ? sectorLabel(mapas.labels, s) : "Só a triagem")} />
          </CascoDaTabela>
          {!canal && (
            <CascoDaTabela className="mt-5" contagem={contarItens(canais.length, "canal", "canais")}>
              <Tabela titulo="Canal" linhas={canais} rotulo={(c) => (ehCanal(c) ? ROTULO_DO_CANAL[c] : "—")} />
            </CascoDaTabela>
          )}
        </>
      )}
    </PageContainer>
  );
}
