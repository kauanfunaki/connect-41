import { TriangleAlert } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Aviso } from "@/components/ui/Aviso";
import { formatInstantDateTime } from "@/lib/format";
import { MOTIVOS_DO_NAO, type MotivoDoNao } from "@/lib/ia/chat/regras";
import { DIAS_DO_PAINEL, RUINS_NO_PAINEL, type PainelDoOrquestrador } from "@/lib/ia/chat/painel";
import { NOME_DO_DESTINO, TAXA_RUIM_ALTA, linhasPorIa, nomeCurtoDaIa, porcento } from "@/lib/ia/chat/painelDaTela";
import { RespostasQueNaoAjudaram, type RespostaParaRevisar } from "./RespostasQueNaoAjudaram";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

// A aba Respostas do chat de `/admin/ia`, alternativa C dos Ajustes Gerais (2)
// (04/12/2026, MEL-1064): os números à esquerda e as respostas que não
// ajudaram à direita, desenhadas como a conversa. Os dados são os do painel do
// orquestrador (`painel.ts`) — só contagens, e por inteiro só as respostas com
// 👎, que quem marcou sabe que vêm para cá.

/** Útil em verde e não útil em vermelho, numa barra só. */
function BarraDeAvaliacao({ boas, ruins }: { boas: number; ruins: number }) {
  const total = boas + ruins;
  return (
    <span
      role="img"
      aria-label={total === 0 ? "Sem avaliação" : `${boas} úteis, ${ruins} não úteis`}
      className="flex h-2 w-20 flex-shrink-0 overflow-hidden rounded-full bg-surface-hover sm:w-28"
    >
      {total > 0 && (
        <>
          <span className="h-full bg-success" style={{ width: `${(boas / total) * 100}%` }} />
          <span className="h-full bg-danger" style={{ width: `${(ruins / total) * 100}%` }} />
        </>
      )}
    </span>
  );
}

function plural(n: number, um: string, varios: string): string {
  return `${n} ${n === 1 ? um : varios}`;
}

export function RespostasDoChat({ dados, cores }: { dados: PainelDoOrquestrador; cores: Record<string, string | undefined> }) {
  const linhas = linhasPorIa(dados);
  const semIa = Object.values(dados.semIa).reduce((n, v) => n + v, 0);

  const respostas: RespostaParaRevisar[] = dados.ruins.map((r) => ({
    id: r.id,
    nome: nomeCurtoDaIa(r.agentCode),
    cor: cores[r.agentCode],
    motivo: r.motivo,
    quando: formatInstantDateTime(new Date(r.avaliadaEm)),
    pergunta: r.pergunta,
    resposta: r.resposta,
  }));
  // Só os motivos que aparecem, na ordem da lista do 👎.
  const motivos = (Object.keys(MOTIVOS_DO_NAO) as MotivoDoNao[])
    .filter((m) => dados.ruins.some((r) => r.motivo === m))
    .map((m) => ({ key: m, label: MOTIVOS_DO_NAO[m] }));

  return (
    // Duas colunas no computador, a da esquerda mais estreita; uma no celular.
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
      <Card as="section" aria-labelledby="ia-ultimos-dias" className="flex flex-col gap-4 p-4 lg:w-108 lg:flex-none">
        <h2 id="ia-ultimos-dias" className="text-label font-semibold text-fg">
          Últimos {DIAS_DO_PAINEL} dias
        </h2>

        {linhas.length === 0 ? (
          <VazioDeSecao>Nenhuma pergunta no chat neste período.</VazioDeSecao>
        ) : (
          <div className="flex flex-col gap-1">
            <p className="c41-rotulo">Por IA — a pior taxa primeiro</p>
            <ul className="flex flex-col">
              {linhas.map((l) => {
                const alta = l.taxaRuim !== null && l.taxaRuim > TAXA_RUIM_ALTA;
                return (
                  <li key={l.agentCode} className="flex items-center gap-3 border-b border-border-soft py-2 text-ui last:border-0">
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-fg" title={l.nome}>
                        {l.nome}
                      </span>
                      <span className="text-fs-2 tabular-nums text-fg-muted">
                        {plural(l.perguntas, "pergunta", "perguntas")}
                        {l.falhas > 0 && (
                          <>
                            {" · "}
                            <span className="text-danger">{l.falhas} com falha</span>
                          </>
                        )}
                      </span>
                    </span>
                    <BarraDeAvaliacao boas={l.boas} ruins={l.ruins} />
                    <span
                      className={`w-10 flex-shrink-0 text-right font-semibold tabular-nums ${alta ? "text-danger" : "text-fg"}`}
                      title="Não ajudaram"
                    >
                      {porcento(l.taxaRuim)}
                      <span className="sr-only"> não ajudaram</span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {dados.encaminhamentos.length > 0 && (
          <div className="flex flex-col gap-1">
            <p className="c41-rotulo">Passadas para outro setor</p>
            <ul className="flex flex-col">
              {dados.encaminhamentos.map((e) => (
                <li
                  key={`${e.de}-${e.para}`}
                  className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 border-b border-border-soft py-2 text-ui last:border-0"
                >
                  <span className="min-w-0 flex-1 text-fg">
                    {nomeCurtoDaIa(e.de)} → {NOME_DO_DESTINO[e.para] ?? e.para}
                  </span>
                  {e.respondidas > 0 && <span className="tabular-nums text-success-fg">{e.respondidas} respondidas lá</span>}
                  {e.transferencias > 0 && (
                    <span className="tabular-nums text-fg">{e.transferencias} viraram sugestão de transferência</span>
                  )}
                  {e.semDestino > 0 && <span className="tabular-nums text-warning-fg">{e.semDestino} sem destino</span>}
                </li>
              ))}
            </ul>
          </div>
        )}

        {semIa > 0 && (
          <Aviso tom="atencao" icone={<TriangleAlert size={14} className="mt-0.5" />}>
            {semIa === 1 ? "1 pergunta não era" : `${semIa} perguntas não eram`} de nenhum setor com IA: é o sinal de qual
            construir a seguir.
          </Aviso>
        )}
      </Card>

      <RespostasQueNaoAjudaram respostas={respostas} motivos={motivos} maisRecentes={dados.ruins.length === RUINS_NO_PAINEL ? RUINS_NO_PAINEL : null} />
    </div>
  );
}
