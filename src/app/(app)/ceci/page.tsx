import { Activity, AlertTriangle, Bot, CircleDollarSign, CircleHelp, LineChart, MessagesSquare, ThumbsUp, Timer, CheckCircle2, Info, Users, Wallet } from "lucide-react";
import { abrirTelaDoModulo } from "@/lib/auth/modulo";
import { getPrisma } from "@/lib/prisma";
import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { AbasDeLink } from "@/components/ui/AbasDeLink";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { Card } from "@/components/ui/Card";
import { Aviso } from "@/components/ui/Aviso";
import { Button } from "@/components/ui/Button";
import { Selo } from "@/components/ui/Selo";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { Colunas } from "@/components/shared/Graficos";
import { ChamadasDeIA } from "@/components/admin/ChamadasDeIA";
import { PublicoDoChat } from "@/components/admin/PublicoDoChat";
import { CartaoDoAgenteDoChat, ListaDeOutrasUtilizacoes, type GrupoDeOutras } from "@/components/ia/AgentesDeIA";
import { RespostasDoChat } from "@/components/ia/RespostasDoChat";
import { getSectorMaps } from "@/lib/sectors";
import { DIAS_DO_PAINEL, painelDoOrquestrador } from "@/lib/ia/chat/painel";
import { AGENT_CATALOG } from "@/lib/ia/catalogo";
import { audienciaDoChat } from "@/lib/ia/chat/agentes";
import { fracaoUtil, nomeCurtoDaIa, numerosDaIa, oQueRespondeNoChat, porcento } from "@/lib/ia/chat/painelDaTela";
import { AGENTES_DO_CHAT } from "@/lib/ia/chat/regras";
import { listarAgentes, ultimasChamadas, type LinhaDeAgente } from "@/lib/ia/data";
import { PRECOS_ESCRITOS_EM } from "@/lib/ia/custo";
import { moeda } from "@/lib/ia/tela";
import { acompanhamentoDaCeci, pontosDaCeci, type PontoDaCeci } from "@/lib/ia/acompanhamentoDaCeci";
import { ABAS_DA_CECI, hrefDaAbaDaCeci, lerAbaDaCeci, podeAjustarIa, type AbaDaCeci } from "@/lib/ia/abasDaCeci";
import { formatarNumero, formatarReaisDeCentavos, formatInstantDate, formatInstantDateTime } from "@/lib/format";

export const dynamic = "force-dynamic";

const segundos = (ms: number | null) => (ms === null ? "—" : `${formatarNumero(ms / 1000, 1)} s`);
const pct = (parte: number, todo: number) => (todo ? Math.round((parte / todo) * 100) : null);
const dataDaSemana = (k: string) => k.split("-").reverse().slice(0, 2).join("/");

const ICONE_DO_PONTO: Record<PontoDaCeci["tom"], React.ReactNode> = {
  perigo: <AlertTriangle size={16} className="text-danger" aria-hidden />,
  atencao: <AlertTriangle size={16} className="text-warning-fg" aria-hidden />,
  sucesso: <CheckCircle2 size={16} className="text-success-fg" aria-hidden />,
  neutro: <Info size={16} className="text-fg-muted" aria-hidden />,
};

const ICONE_DA_ABA: Record<AbaDaCeci, React.ReactNode> = {
  acompanhamento: <LineChart />,
  agentes: <Bot />,
  respostas: <MessagesSquare />,
  chamadas: <Activity />,
  "quem-usa": <Users />,
};

/** O provedor da chave, no selo do topo. */
const PROVEDOR: Record<string, string> = { ANTHROPIC: "Anthropic", OPENAI: "OpenAI" };

/**
 * A Ceci na Tech: a casa da IA do Connect (08/12/2026, Notion 07/12, ponto 17,
 * tema 18B, MEL-1194). Cinco abas: o Acompanhamento (o que a tela já era desde
 * o lote C de 03/11/2026 — se ela está melhorando, como está o processamento e
 * o que pede atenção) e, vindas de Configurações › Inteligência artificial
 * (/admin/ia, que agora redireciona para cá), os Agentes, as Respostas, as
 * Chamadas e o Quem usa. Nas Configurações fica só a chave, em Integrações.
 *
 * Quem entra é o módulo "Ceci" do setor — só ele: a Ceci é módulo da Tech
 * (decisão do Kauan, 08/12/2026: um escritório que contrate o Connect para
 * usar sem a 41 por perto ainda é raro; vendê-la fora da Tech fica para
 * depois). Ligar, configurar e restaurar um
 * agente e mudar quem vê o chat seguem do Administrador e do Super Admin
 * (`podeAjustarIa`, o mesmo `isFullWrite` das actions); para os outros, os
 * controles ficam travados e o "Configurar" vira "Ver".
 */
export default async function CeciPage({ searchParams }: { searchParams: Promise<{ aba?: string | string[] }> }) {
  const { ctx } = await abrirTelaDoModulo("tech_ceci");
  const tenantId = ctx.tenantId!;
  const podeAjustar = podeAjustarIa(ctx.role);
  // As Respostas mostram o texto das perguntas e respostas com 👎: até 07/12 só o
  // Administrador via (em /admin/ia). Continua assim até o Kauan decidir (tema 18B).
  const lida = lerAbaDaCeci((await searchParams).aba);
  const aba: AbaDaCeci = lida === "respostas" && !podeAjustar ? "acompanhamento" : lida;
  const agora = new Date();

  // Sem config de tenant não há IA (a chave pelo ambiente saiu em 23/09).
  const config = await getPrisma().tenantAiConfig.findUnique({ where: { tenantId }, select: { provider: true, model: true } });

  const abas = ABAS_DA_CECI.filter((a) => a.chave !== "respostas" || podeAjustar).map((a) => ({ chave: a.chave, rotulo: a.rotulo, href: hrefDaAbaDaCeci(a.chave), icone: ICONE_DA_ABA[a.chave] }));

  return (
    <PageContainer>
      <PageHeader
        title="Ceci"
        meta={
          config ? (
            <Selo tom="sucesso">IA ligada · {PROVEDOR[config.provider] ?? config.provider}</Selo>
          ) : (
            <Selo tom="atencao">Sem chave de IA</Selo>
          )
        }
        subtitle={aba === "acompanhamento" ? "Últimos 30 dias; a evolução, as últimas 8 semanas." : undefined}
      />

      {!config && (
        <Aviso tom="atencao" className="mb-5 flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className="text-fg">Nenhuma chave de IA cadastrada para esta empresa — nenhum agente roda sem ela.</p>
          {podeAjustar ? (
            <Button href="/admin/integracoes?integracao=ia" variant="secondary" size="sm">
              Cadastrar em Integrações
            </Button>
          ) : (
            <p className="text-fg-secondary">Quem cadastra é o Administrador, em Configurações › Integrações.</p>
          )}
        </Aviso>
      )}

      <AbasDeLink abas={abas} ativa={aba} aria-label="O que ver da Ceci" />

      {aba === "acompanhamento" && <Acompanhamento tenantId={tenantId} agora={agora} />}
      {aba === "agentes" && <Agentes tenantId={tenantId} agora={agora} config={config} podeAjustar={podeAjustar} />}
      {aba === "respostas" && podeAjustar && <Respostas tenantId={tenantId} agora={agora} />}
      {aba === "chamadas" && <Chamadas tenantId={tenantId} agora={agora} />}
      {aba === "quem-usa" && <QuemUsa tenantId={tenantId} podeAjustar={podeAjustar} />}
    </PageContainer>
  );
}

// ── Acompanhamento ─────────────────────────────────────────────────────────
// A tela da Ceci de antes, inteira: os números, os pontos importantes, a melhora
// e o processamento. Só números — o que as pessoas perguntam fica na aba
// Respostas, e lá só as respostas com 👎.

async function Acompanhamento({ tenantId, agora }: { tenantId: string; agora: Date }) {
  const [dados, painel, { labels }] = await Promise.all([acompanhamentoDaCeci(tenantId, agora), painelDoOrquestrador(tenantId, agora), getSectorMaps(tenantId)]);

  const { semanas, agentes, motivos, falhas } = dados;
  const totais = agentes.reduce(
    (a, g) => ({ chamadas: a.chamadas + g.chamadas, erros: a.erros + g.erros, custo: a.custo + g.custoCents, boas: a.boas + g.boas, ruins: a.ruins + g.ruins }),
    { chamadas: 0, erros: 0, custo: 0, boas: 0, ruins: 0 }
  );
  const perguntas30 = painel?.perguntas.reduce((s, p) => s + p.perguntas, 0) ?? 0;
  const tempos = agentes.filter((g) => g.mediaMs !== null);
  const mediaGeral = tempos.length ? tempos.reduce((s, g) => s + g.mediaMs! * g.chamadas, 0) / tempos.reduce((s, g) => s + g.chamadas, 0) : null;
  const pontos = pontosDaCeci({ semanas, agentes, motivos, semIa: painel?.semIa ?? {}, nomeDoSetor: (c) => labels[c] ?? c });
  const taxaBoa = pct(totais.boas, totais.boas + totais.ruins);

  return (
    <>
      <FaixaDeTotais
        className="mb-6"
        itens={[
          { rotulo: "Perguntas", valor: formatarNumero(perguntas30, 0), icone: <MessagesSquare /> },
          {
            rotulo: "Respostas boas",
            valor: taxaBoa === null ? "—" : `${taxaBoa}%`,
            detalhe: `${totais.boas} 👍 · ${totais.ruins} 👎`,
            tom: taxaBoa !== null && taxaBoa < 70 ? "text-warning-fg" : undefined,
            icone: <ThumbsUp />,
          },
          {
            rotulo: "Chamadas com erro",
            valor: formatarNumero(totais.erros, 0),
            detalhe: `de ${formatarNumero(totais.chamadas, 0)} chamadas`,
            tom: totais.erros > 0 ? "text-danger" : undefined,
            icone: <Activity />,
          },
          { rotulo: "Tempo médio", valor: segundos(mediaGeral), icone: <Timer /> },
          { rotulo: "Custo", valor: formatarReaisDeCentavos(totais.custo), icone: <CircleDollarSign /> },
        ]}
      />

      <div className="flex flex-col gap-5">
        {/* O que pede atenção primeiro: é o que se procura ao abrir. */}
        <Card as="section" aria-labelledby="pontos" className="p-4 flex flex-col gap-3">
          <h2 id="pontos" className="text-section font-semibold text-fg">
            Pontos importantes
          </h2>
          <ul className="flex flex-col gap-2">
            {pontos.map((p, i) => (
              <li key={i} className="flex items-start gap-2 text-ui text-fg">
                <span className="mt-0.5 shrink-0">{ICONE_DO_PONTO[p.tom]}</span>
                {p.texto}
              </li>
            ))}
          </ul>
        </Card>

        <div className="grid gap-5 xl:grid-cols-2">
          <Card as="section" aria-labelledby="melhora" className="p-4 flex flex-col gap-3 min-w-0">
            <h2 id="melhora" className="text-section font-semibold text-fg">
              Melhora
            </h2>
            <Colunas
              titulo="% de respostas boas"
              formatar={(n) => `${n}%`}
              formatarCurto={(n) => `${n}%`}
              vazio="Nenhuma resposta avaliada nas últimas 8 semanas."
              colunas={semanas.map((s, i) => ({
                chave: s.inicio,
                rotulo: dataDaSemana(s.inicio),
                valor: pct(s.boas, s.boas + s.ruins) ?? 0,
                dica: `${s.boas} 👍 · ${s.ruins} 👎 · ${s.perguntas} perguntas · ${s.falhas} falhas`,
                destaque: i === semanas.length - 1,
              }))}
            />
            <div className="c41-tabela overflow-x-auto rounded-lg border border-border">
              <table className="w-full min-w-[480px]">
                <thead>
                  <tr>
                    {["Semana de", "Perguntas", "👍", "👎", "Falhas", "Custo"].map((c) => (
                      <th key={c} className="px-3 py-2">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {[...semanas].reverse().map((s) => (
                    <tr key={s.inicio} className="border-b border-border-soft tabular-nums">
                      <td className="px-3 py-2">{dataDaSemana(s.inicio)}</td>
                      <td className="px-3 py-2">{s.perguntas}</td>
                      <td className="px-3 py-2">{s.boas}</td>
                      <td className={`px-3 py-2 ${s.ruins > 0 ? "text-warning-fg" : ""}`}>{s.ruins}</td>
                      <td className={`px-3 py-2 ${s.falhas > 0 ? "text-danger" : ""}`}>{s.falhas}</td>
                      <td className="px-3 py-2">{formatarReaisDeCentavos(s.custoCents)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {motivos.length > 0 && (
              <p className="text-fs-2 text-fg-secondary">
                Motivos do 👎 nos últimos 30 dias: {motivos.map((m) => `${m.rotulo} (${m.vezes})`).join(" · ")}.
              </p>
            )}
          </Card>

          <Card as="section" aria-labelledby="processamento" className="p-4 flex flex-col gap-3 min-w-0">
            <h2 id="processamento" className="text-section font-semibold text-fg">
              Processamento
            </h2>
            {agentes.length === 0 ? (
              <VazioDeSecao>Nenhuma chamada nos últimos 30 dias.</VazioDeSecao>
            ) : (
              <div className="c41-tabela overflow-x-auto rounded-lg border border-border">
                <table className="w-full min-w-[560px]">
                  <thead>
                    <tr>
                      {["Agente", "Chamadas", "Erros", "Média", "P90", "Custo"].map((c) => (
                        <th key={c} className="px-3 py-2">
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {agentes.map((g) => (
                      <tr key={g.chave} className="border-b border-border-soft tabular-nums">
                        <td className="px-3 py-2 font-medium max-w-[16rem] truncate" title={g.nome}>
                          {g.nome}
                        </td>
                        <td className="px-3 py-2">{g.chamadas}</td>
                        <td className={`px-3 py-2 ${g.erros > 0 ? "text-danger font-medium" : ""}`}>
                          {g.erros}
                          {g.travadas > 0 && <span className="block text-micro text-warning-fg">{g.travadas} sem terminar</span>}
                        </td>
                        <td className="px-3 py-2">{segundos(g.mediaMs)}</td>
                        <td className="px-3 py-2">{segundos(g.p90Ms)}</td>
                        <td className="px-3 py-2">
                          {formatarReaisDeCentavos(g.custoCents)}
                          {g.semCusto > 0 && <span className="block text-micro text-warning-fg">{g.semCusto} sem custo</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {falhas.length > 0 && (
              <div className="flex flex-col gap-1.5">
                <h3 className="text-label font-semibold text-fg">Últimos erros</h3>
                <ul className="flex flex-col divide-y divide-border-soft rounded-md border border-border">
                  {falhas.map((f, i) => (
                    <li key={i} className="px-3 py-2 text-fs-2">
                      <span className="text-fg">{f.nome}</span>
                      <span className="text-fg-muted"> · {formatInstantDateTime(f.quando)}</span>
                      <span className="block break-words font-mono text-micro text-danger">{f.erro}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Card>
        </div>
      </div>
    </>
  );
}

// ── Agentes ────────────────────────────────────────────────────────────────
// A aba Agentes de /admin/ia (alternativa A dos Ajustes Gerais (2), 04/12/2026,
// MEL-1064), com os números do mês e o "Como funciona" dela.

async function Agentes({
  tenantId,
  agora,
  config,
  podeAjustar,
}: {
  tenantId: string;
  agora: Date;
  config: { provider: Parameters<typeof listarAgentes>[1]; model: string | null } | null;
  podeAjustar: boolean;
}) {
  const [linhas, painel, { labels: nomesDosSetores, colors: coresDosSetores }] = await Promise.all([
    listarAgentes(tenantId, config?.provider ?? null, config?.model ?? null, agora),
    painelDoOrquestrador(tenantId, agora),
    getSectorMaps(tenantId),
  ]);

  // Duas coisas diferentes: os agentes, que conversam no chat do canto da
  // tela, e as funções de IA que rodam dentro de uma tela (triagem de
  // currículo, resumo, WhatsApp). Misturadas, ninguém sabia qual liga o chat.
  const doChat = linhas.filter((l) => AGENTES_DO_CHAT.has(l.def.code));
  const outras = linhas.filter((l) => !AGENTES_DO_CHAT.has(l.def.code));
  const corDo = (l: LinhaDeAgente) => (l.def.sectorCode ? coresDosSetores[l.def.sectorCode] : undefined);
  const porSetor = new Map<string, GrupoDeOutras>();
  for (const l of outras) {
    const setor = l.def.sectorCode ? (nomesDosSetores[l.def.sectorCode] ?? l.def.sectorCode) : "Geral";
    const grupo = porSetor.get(setor) ?? { setor, linhas: [] };
    grupo.linhas.push({ linha: l, cor: corDo(l) });
    porSetor.set(setor, grupo);
  }
  const perguntasDoChat = doChat.reduce((n, l) => n + numerosDaIa(painel, l.def.code).perguntas, 0);
  const gastoDe = (ls: LinhaDeAgente[]) => ls.reduce((n, l) => n + l.gasto.centavos, 0);

  const totalCentavos = linhas.reduce((n, l) => n + l.gasto.centavos, 0);
  const totalChamadas = linhas.reduce((n, l) => n + l.gasto.chamadas, 0);
  const totalSemCusto = linhas.reduce((n, l) => n + l.gasto.semCusto, 0);

  return (
    <>
      {/* Os números do mês: "Sem custo apurado" ao lado do total, porque o
          total só significa alguma coisa quando esse cartão está em zero. */}
      <FaixaDeTotais
        className=""
        itens={[
          { rotulo: "Gasto no mês", valor: moeda(totalCentavos), icone: <Wallet /> },
          { rotulo: "Chamadas", valor: formatarNumero(totalChamadas, 0), icone: <Activity /> },
          {
            rotulo: "Sem custo apurado",
            valor: formatarNumero(totalSemCusto, 0),
            icone: <CircleHelp />,
            tom: totalSemCusto > 0 ? "text-warning-fg" : "text-fg-muted",
          },
        ]}
      />

      <BlocoRecolhivel titulo="Como funciona" className="mt-4 mb-5 bg-surface">
        <div className="space-y-2 text-fs-3 text-fg-secondary">
          <p>
            <span className="font-medium text-fg">Agentes do chat.</span> A Ceci, assistente do Connect, no chat do canto
            inferior direito: um agente por setor e a Ajuda do Connect, todos com o mesmo nome e o mesmo jeito de falar.
            Ligar um agente aqui é o que o faz aparecer no chat para quem opera aquele setor. O do Societário também
            atende o cartão de perguntas da fila de processos.
          </p>
          <p>
            <span className="font-medium text-fg">Outras utilizações.</span> Funções que usam IA dentro de uma tela ou em
            segundo plano — ler currículo, pontuar candidato, resumir empresa, atender no WhatsApp. Não aparecem no chat.
          </p>
          <p>
            <span className="font-medium text-fg">Os valores.</span> O mês começa à meia-noite de São Paulo. Os valores
            usam a tabela de preço escrita em {formatInstantDate(new Date(PRECOS_ESCRITOS_EM))} — enquanto ela não for
            conferida contra a página de preços do provedor, quem protege de verdade é o teto de chamadas.
          </p>
          <p>
            <span className="font-medium text-fg">Quem ajusta.</span> Ligar, desligar e configurar um agente é do
            Administrador e do Super Admin. Quem mais abre a Ceci vê os agentes e os tetos, sem mudar.
          </p>
        </div>
      </BlocoRecolhivel>

      <div className="space-y-8">
        <section className="flex flex-col gap-3" aria-labelledby="agentes-do-chat">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="agentes-do-chat" className="text-section font-semibold text-fg">
              Chat da Ceci
            </h2>
            <p className="text-ui tabular-nums text-fg-secondary">
              {moeda(gastoDe(doChat))} no mês
              {painel && ` · ${perguntasDoChat} ${perguntasDoChat === 1 ? "pergunta" : "perguntas"} em ${DIAS_DO_PAINEL} dias`}
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {doChat.map((linha) => {
              const n = numerosDaIa(painel, linha.def.code);
              return (
                <CartaoDoAgenteDoChat
                  key={linha.def.code}
                  linha={linha}
                  nome={nomeCurtoDaIa(linha.def.code)}
                  oQueResponde={oQueRespondeNoChat(linha.def.code)}
                  cor={corDo(linha)}
                  perguntas={painel ? n.perguntas : null}
                  util={porcento(fracaoUtil(n))}
                  podeAjustar={podeAjustar}
                />
              );
            })}
          </div>
        </section>

        <section className="flex flex-col gap-3" aria-labelledby="outras-funcoes">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="outras-funcoes" className="text-section font-semibold text-fg">
              Outras utilizações de IA
            </h2>
            <p className="text-ui tabular-nums text-fg-secondary">{moeda(gastoDe(outras))} no mês</p>
          </div>
          <ListaDeOutrasUtilizacoes grupos={[...porSetor.values()]} podeAjustar={podeAjustar} />
        </section>
      </div>
    </>
  );
}

// ── Respostas, Chamadas e Quem usa ─────────────────────────────────────────

async function Respostas({ tenantId, agora }: { tenantId: string; agora: Date }) {
  const [painel, { colors }] = await Promise.all([painelDoOrquestrador(tenantId, agora), getSectorMaps(tenantId)]);
  if (!painel)
    return (
      <Card className="p-4">
        <VazioDeSecao>O painel do chat ainda não está disponível neste escritório.</VazioDeSecao>
      </Card>
    );
  // A cor de cada Ceci é a do setor dela, como nos cartões da aba Agentes.
  const cores = Object.fromEntries(
    AGENT_CATALOG.filter((a) => AGENTES_DO_CHAT.has(a.code)).map((a) => [a.code, a.sectorCode ? colors[a.sectorCode] : undefined])
  );
  return <RespostasDoChat dados={painel} cores={cores} />;
}

async function Chamadas({ tenantId, agora }: { tenantId: string; agora: Date }) {
  const chamadas = await ultimasChamadas(tenantId, 30);
  return (
    <section className="flex flex-col gap-3" aria-label="Últimas chamadas">
      <ChamadasDeIA chamadas={chamadas} agora={agora} />
    </section>
  );
}

async function QuemUsa({ tenantId, podeAjustar }: { tenantId: string; podeAjustar: boolean }) {
  const audiencia = await audienciaDoChat(tenantId);
  return <PublicoDoChat todos={audiencia === "TODOS"} disponivel={audiencia !== null} podeAjustar={podeAjustar} />;
}
