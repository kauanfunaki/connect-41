import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeftRight, ArrowRight, Briefcase, CalendarClock, Inbox, Repeat, Ticket } from "lucide-react";
import { PageContainer } from "@/components/shared/PageContainer";
import { CabecalhoDasConfiguracoesDoQuadro } from "@/components/kanban/CabecalhoDasConfiguracoesDoQuadro";
import { contagensDasConfiguracoes } from "@/lib/kanban/configuracoesDoQuadroServidor";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Selo } from "@/components/ui/Selo";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { FormularioDaAberturaDosProcessos } from "@/components/kanban/FormularioDaAberturaDosProcessos";
import { ColunasDoQuadroDaAbertura, SeletorDoQuadroDaAbertura } from "@/components/kanban/QuadroDaAbertura";
import { getAuthContext, canManageSector, canViewSector, isFullWrite, podeExcluir } from "@/lib/auth/context";
import { getSectorMaps, sectorLabel } from "@/lib/sectors";
import { getPrisma } from "@/lib/prisma";
import { formatInstantDate, formatarNumero } from "@/lib/format";
import { boardPath } from "@/lib/kanbanPaths";
import { saoPauloParts } from "@/lib/agenda";
import { painelDaAbertura } from "@/lib/kanban/aberturaAutomaticaServidor";
import { DESCRICAO_DA_ORIGEM_RECEBIDA, NOME_DA_LISTA_DOS_PROCESSOS, NOME_DO_ESPACO_DOS_PROCESSOS, ORIGENS_RECEBIDAS, ROTULO_DA_ORIGEM_RECEBIDA, resumoDoDestino } from "@/lib/kanban/aberturaAutomatica";
import { quadrosComGatilhos } from "@/lib/kanban/gatilhosServidor";
import { seloDosGatilhos } from "@/lib/kanban/gatilhos";
import { feriadosDaTela, sugestoesDoQuadro } from "@/lib/kanban/gatilhoPorDataServidor";
import { MODELOS_POR_SETOR } from "@/lib/kanban/novaTarefaServidor";
import { agentesDoChat } from "@/lib/ia/chat/agentes";
import { getSectorUsers } from "@/lib/sectorUsers";
import { GatilhosDoQuadro } from "@/components/kanban/GatilhosDoQuadro";
import { atualizarEstagios } from "@/app/(app)/kanban/actions";
import { alternarGatilho, criarGatilho, excluirGatilho, salvarAberturaDaOrigemRecebida, salvarAberturaDosProcessos } from "./actions";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { modelosProntosDosSetores } from "@/lib/obrigacoes/modelosProntos";

/**
 * "Abertura automática" do setor (27/11/2026, funcionalidade-872): de onde as
 * tarefas do setor nascem sozinhas no Quadro de tarefas, numa tela só. É a aba
 * do meio das Configurações do Quadro (06/12/2026, MEL-1136).
 *
 * 06/12/2026 (MEL-1137, alternativa A, com a observação do Kauan):
 * - o quadro se escolhe num seletor com busca, no alto, e os gatilhos ganham a
 *   largura toda (a lista de quadros à esquerda empurrava tudo para baixo);
 * - as colunas do quadro ficam numa faixa, com "Editar colunas";
 * - "A Ceci sugere" vem recolhido, e o chat fica no canto (um botão leva até ele);
 * - "Novo gatilho" abre dentro da seção, com "Quando algo acontece" ou "Numa data";
 * - as outras origens viram uma linha cada, com o detalhe ao abrir.
 */
export default async function AberturaAutomaticaPage({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { code } = await params;
  const busca = await searchParams;
  const ctx = await getAuthContext();
  if (!canViewSector(ctx, code)) notFound();

  const hoje = saoPauloParts(new Date()).dateKey;
  const [{ labels }, painel, quadros, pessoas, contagens, modelos, feriados] = await Promise.all([
    getSectorMaps(ctx.tenantId),
    painelDaAbertura(ctx.tenantId, code),
    quadrosComGatilhos(ctx.tenantId, code),
    getSectorUsers(ctx.tenantId, code),
    contagensDasConfiguracoes(ctx.tenantId, code),
    getPrisma().modeloDeTarefa.findMany({
      where: { tenantId: ctx.tenantId, sectorCode: code },
      orderBy: { nome: "asc" },
      take: MODELOS_POR_SETOR,
      select: { id: true, nome: true },
    }),
    feriadosDaTela(ctx.tenantId, hoje),
  ]);
  const setor = sectorLabel(labels, code);
  const coordena = canManageSector(ctx, code);
  const admin = isFullWrite(ctx.role);
  const p = painel.processos;
  const assuntosComCartao = painel.solicitacoes.assuntos.filter((a) => a.ativo && a.lista).length;
  const assuntosAtivos = painel.solicitacoes.assuntos.filter((a) => a.ativo).length;
  const nomeDaPadrao = `${NOME_DO_ESPACO_DOS_PROCESSOS} › ${NOME_DA_LISTA_DOS_PROCESSOS}`;

  // Os processos societários contam como gatilho do quadro que os recebe.
  const destinoDosProcessos = p.doSetor && p.moduloLigado ? (p.pipelineId ?? p.listaPadrao?.id ?? null) : null;
  const pedido = typeof busca.quadro === "string" ? busca.quadro : null;
  const gatilhosNoQuadro = (q: (typeof quadros)[number]) => q.gatilhos.length + (q.id === destinoDosProcessos ? 1 : 0);
  const quadro = quadros.find((q) => q.id === pedido) ?? quadros.find((q) => gatilhosNoQuadro(q) > 0) ?? quadros[0] ?? null;

  // A sugestão é uma regra sobre as tarefas do quadro, sem IA. O botão do chat
  // só aparece para quem tem a Ceci no canto (sem ela, o pedido cairia no vazio).
  const [sugestoes, agentes] = await Promise.all([
    coordena && quadro
      ? sugestoesDoQuadro(
          ctx.tenantId,
          quadro.id,
          hoje,
          quadro.gatilhos.filter((g) => g.porData).map((g) => g.porData!.titulo),
        )
      : Promise.resolve([]),
    coordena ? agentesDoChat(ctx).catch(() => []) : Promise.resolve([]),
  ]);

  return (
    <PageContainer>
      {/* A aba Abertura automática das Configurações do Quadro (06/12/2026,
          MEL-1136): o "Configurar" do topo do Quadro de tarefas leva para cá. */}
      <CabecalhoDasConfiguracoesDoQuadro code={code} setor={setor} ativa="abertura" coordena={coordena} contagens={contagens} />

      {quadros.length > 0 && quadro && (
        <Card as="section" aria-label={`Gatilhos de ${quadro.nome}`} className="mb-8 flex flex-col gap-4 p-4 md:p-5">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <span className="c41-rotulo">Quadro</span>
            <SeletorDoQuadroDaAbertura
              code={code}
              atual={quadro.id}
              opcoes={quadros.map((q) => ({
                value: q.id,
                label: `${q.pasta ? `${q.pasta} › ` : ""}${q.nome}`,
                descricao: `${q.espaco} · ${seloDosGatilhos(gatilhosNoQuadro(q))}`,
                busca: q.espaco,
              }))}
            />
            <Selo tom={gatilhosNoQuadro(quadro) > 0 ? "marca" : "neutro"}>{seloDosGatilhos(gatilhosNoQuadro(quadro))}</Selo>
            <Button href={boardPath({ id: quadro.id })} variant="secondary" size="sm" className="sm:ml-auto">
              Abrir quadro <ArrowRight size={12} aria-hidden />
            </Button>
          </div>

          <ColunasDoQuadroDaAbertura
            colunas={quadro.colunasParaEditar}
            salvar={atualizarEstagios.bind(null, quadro.id)}
            podeEditar={coordena}
            podeExcluirColuna={podeExcluir(ctx)}
          />

          <div className="flex flex-col gap-2">
            <p className="c41-rotulo">Gatilhos</p>
            <GatilhosDoQuadro
              gatilhos={quadro.gatilhos}
              gatilhoDosProcessos={quadro.id === destinoDosProcessos ? { ligado: p.destino.ligada } : null}
              colunas={quadro.colunas}
              pessoas={pessoas.map((u) => ({ id: u.id, name: u.name }))}
              modelos={modelos}
              feriados={feriados}
              hoje={hoje}
              sugestoes={sugestoes}
              temChatDaCeci={agentes.length > 0}
              nomeDoQuadro={quadro.nome}
              coordena={coordena}
              criar={criarGatilho.bind(null, code, quadro.id)}
              alternar={alternarGatilho}
              excluir={excluirGatilho}
            />
          </div>
        </Card>
      )}

      {/* Outras origens numa linha cada (06/12/2026, MEL-1137): o nome, a
          situação e o caminho; o que faz e o detalhe abrem no bloco. */}
      <h2 className="mb-3 text-fs-5 font-semibold text-fg">Outras origens do setor</h2>
      <div className="flex flex-col gap-2">
        <Origem
          id="processos-societarios"
          icone={<Briefcase size={16} aria-hidden />}
          nome="Processos societários"
          estado={
            !p.doSetor || !p.moduloLigado ? (
              <Selo tom="neutro">Não se aplica</Selo>
            ) : p.destino.ligada ? (
              <Selo tom="sucesso">Ligada</Selo>
            ) : (
              <Selo tom="neutro">Desligada</Selo>
            )
          }
        >
          <p className="text-fs-2 text-fg-muted">Cada processo aberto vira um cartão, na coluna da situação dele, e o cartão anda sozinho com o processo.</p>
          {!p.moduloLigado ? (
            <p className="text-fs-2 text-fg-muted">Os Processos estão desligados neste escritório.</p>
          ) : !p.doSetor ? (
            <p className="text-fs-2 text-fg-muted">
              Os processos são do setor {p.setorDoModulo ? sectorLabel(labels, p.setorDoModulo) : "que opera os Processos"}: a abertura deles se configura no
              Quadro de tarefas de lá.
            </p>
          ) : (
            <>
              <p className="text-fs-2 text-fg-secondary">{resumoDoDestino(p.destino, p.nomeDaEscolhida)}</p>
              {coordena ? (
                <FormularioDaAberturaDosProcessos
                  action={salvarAberturaDosProcessos.bind(null, code)}
                  ligada={p.destino.ligada}
                  pipelineId={p.pipelineId}
                  grupos={p.grupos.map((g) => ({ espaco: g.espaco, listas: g.listas.map((l) => ({ id: l.id, nome: l.nome })) }))}
                  nomeDaPadrao={nomeDaPadrao}
                />
              ) : (
                <p className="text-fs-2 text-fg-muted">Quem muda é a coordenação do setor.</p>
              )}
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-fs-2 text-fg-muted">
                <span>
                  {formatarNumero(p.cartoes, 0)} {p.cartoes === 1 ? "cartão aberto por processo" : "cartões abertos por processos"}
                </span>
                {p.listaPadrao && (
                  <Link href={boardPath({ id: p.listaPadrao.id })} className="text-brand hover:underline">
                    Abrir {p.listaPadrao.nome}
                  </Link>
                )}
                {p.atualizadoEm && (
                  <span>
                    Mudou em {formatInstantDate(p.atualizadoEm)}
                    {p.atualizadoPor ? ` por ${p.atualizadoPor}` : ""}
                  </span>
                )}
              </p>
              <p className="text-fs-1 text-fg-muted">
                Trocar a lista vale para os processos novos; os cartões que já existem ficam onde estão. Desligar não apaga cartão nenhum.
              </p>
            </>
          )}
        </Origem>

        {/* Transferência e chamado recebidos (18/12/2026, FUN-1472): desligadas por padrão. */}
        {ORIGENS_RECEBIDAS.map((origem) => {
          const r = painel.recebidas[origem];
          return (
            <Origem
              key={origem}
              id={origem === "TRANSFERENCIA_RECEBIDA" ? "transferencia-recebida" : "chamado-recebido"}
              icone={origem === "TRANSFERENCIA_RECEBIDA" ? <ArrowLeftRight size={16} aria-hidden /> : <Ticket size={16} aria-hidden />}
              nome={ROTULO_DA_ORIGEM_RECEBIDA[origem]}
              estado={<Selo tom={r.ligada ? "sucesso" : "neutro"}>{r.ligada ? "Ligada" : "Desligada"}</Selo>}
            >
              <p className="text-fs-2 text-fg-muted">{DESCRICAO_DA_ORIGEM_RECEBIDA[origem]}</p>
              {r.ligada && r.nomeDaLista && <p className="text-fs-2 text-fg-secondary">Ligada: a tarefa nasce em {r.nomeDaLista}.</p>}
              {coordena ? (
                painel.listasDoSetor.length === 0 ? (
                  <VazioDeSecao>O setor ainda não tem lista no Quadro de tarefas. Crie uma para ligar esta opção.</VazioDeSecao>
                ) : (
                  <FormularioDaAberturaDosProcessos
                    action={salvarAberturaDaOrigemRecebida.bind(null, code, origem)}
                    ligada={r.ligada}
                    pipelineId={r.pipelineId}
                    grupos={painel.listasDoSetor.map((g) => ({ espaco: g.espaco, listas: g.listas.map((l) => ({ id: l.id, nome: l.nome })) }))}
                    nomeDaPadrao={null}
                    rotuloDaLista="Lista onde a tarefa nasce"
                    idDoCampo={`lista-${origem.toLowerCase()}`}
                  />
                )
              ) : (
                <p className="text-fs-2 text-fg-muted">Quem muda é a coordenação do setor.</p>
              )}
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-fs-2 text-fg-muted">
                <span>
                  {formatarNumero(r.tarefas, 0)} {r.tarefas === 1 ? "tarefa aberta por esta opção" : "tarefas abertas por esta opção"}
                </span>
                {r.atualizadoEm && (
                  <span>
                    Mudou em {formatInstantDate(r.atualizadoEm)}
                    {r.atualizadoPor ? ` por ${r.atualizadoPor}` : ""}
                  </span>
                )}
              </p>
              <p className="text-fs-1 text-fg-muted">
                Vale para o que chegar depois de ligar. Concluir a tarefa no quadro não fecha a origem: a parte e o chamado se fecham na tela deles.
              </p>
            </Origem>
          );
        })}

        <Origem
          icone={<Inbox size={16} aria-hidden />}
          nome="Solicitações do cliente"
          estado={
            !painel.solicitacoes.moduloLigado ? (
              <Selo tom="neutro">Desligadas</Selo>
            ) : (
              <Selo tom={assuntosComCartao > 0 ? "sucesso" : "neutro"}>
                Por assunto · {assuntosComCartao} de {assuntosAtivos}
              </Selo>
            )
          }
          acao={admin ? { href: "/admin/portal?aba=assuntos", rotulo: "Configurar os assuntos" } : undefined}
        >
          <p className="text-fs-2 text-fg-muted">
            A solicitação vira cartão conforme o assunto: cada assunto escolhe a lista dele.
            {!admin && " Os assuntos se configuram em Configurações › Portal do cliente, pela administração."}
          </p>
          {painel.solicitacoes.assuntos.length === 0 ? (
            <VazioDeSecao>Nenhum assunto atendido por este setor.</VazioDeSecao>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {painel.solicitacoes.assuntos.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 py-1.5 text-fs-2">
                  <span className={`truncate ${a.ativo ? "text-fg" : "text-fg-muted"}`} title={a.nome}>
                    {a.nome}
                    {!a.ativo && " (inativo)"}
                  </span>
                  <span className={`truncate ${a.lista ? "text-fg-secondary" : "text-fg-muted"}`} title={a.lista ?? undefined}>
                    {a.lista ?? "Não vira cartão"}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Origem>

        <Origem
          icone={<Repeat size={16} aria-hidden />}
          nome="Obrigações recorrentes"
          estado={<Selo tom={painel.recorrentes.ativas > 0 ? "sucesso" : "neutro"}>{contagem(painel.recorrentes.ativas, "ativa", "ativas")}</Selo>}
          acao={admin ? { href: "/admin/obrigacoes", rotulo: "Ver as obrigações" } : undefined}
        >
          <p className="text-fs-2 text-fg-muted">
            Uma tarefa por período (dia, semana, quinzena ou mês), por empresa, na lista escolhida em cada obrigação.{" "}
            {painel.recorrentes.total === 0
              ? "Nenhuma obrigação recorrente deste setor."
              : `${contagem(painel.recorrentes.ativas, "ativa", "ativas")} de ${painel.recorrentes.total} deste setor.`}
            {!admin && " Quem configura é a administração."}
          </p>
        </Origem>

        <Origem
          icone={<CalendarClock size={16} aria-hidden />}
          nome="Obrigações por regime"
          estado={<Selo tom={painel.porRegime.ativos > 0 ? "sucesso" : "neutro"}>{contagem(painel.porRegime.ativos, "modelo ativo", "modelos ativos")}</Selo>}
          acao={admin || coordena ? { href: "/admin/obrigacoes/regime", rotulo: "Ver os modelos" } : undefined}
        >
          <p className="text-fs-2 text-fg-muted">
            O modelo gera as obrigações das próximas competências das empresas que batem com a regra.{" "}
            {painel.porRegime.total === 0
              ? "Nenhum modelo de obrigação por regime deste setor."
              : `${contagem(painel.porRegime.ativos, "modelo ativo", "modelos ativos")} de ${painel.porRegime.total} deste setor.`}
          </p>
          {modelosProntosDosSetores([code]).length > 0 && (
            // Os modelos prontos do setor (18/12/2026, FUN-1464): o Fechamento do mês do Contábil e as obrigações do ano.
            <p className="text-fs-2 text-fg-muted">
              Há modelos prontos para este setor ({modelosProntosDosSetores([code]).map((m) => m.nome).join(", ")}): use em Obrigações por regime, escolha o kanban e salve.
            </p>
          )}
        </Origem>
      </div>
    </PageContainer>
  );
}

function contagem(n: number, um: string, varios: string): string {
  return `${formatarNumero(n, 0)} ${n === 1 ? um : varios}`;
}

/**
 * Uma origem numa linha (06/12/2026, MEL-1137): o ícone, o nome e a situação
 * no cabeçalho do bloco, e o caminho para a tela dela à direita. O bloco
 * começa fechado; aberto, diz o que a origem faz e o detalhe.
 */
function Origem({
  id,
  icone,
  nome,
  estado,
  acao,
  children,
}: {
  id?: string;
  icone: React.ReactNode;
  nome: string;
  estado: React.ReactNode;
  acao?: { href: string; rotulo: string };
  children: React.ReactNode;
}) {
  return (
    <section id={id} aria-label={nome} className="scroll-mt-4">
      <BlocoRecolhivel
        className="bg-surface shadow-xs"
        titulo={
          <span className="inline-flex items-center gap-2">
            <span className="text-fg-muted">{icone}</span>
            {nome}
          </span>
        }
        resumo={estado}
        espacoDaAcao="pr-48"
        acao={
          acao ? (
            <Button href={acao.href} variant="ghost" size="xs">
              {acao.rotulo} <ArrowRight size={12} aria-hidden />
            </Button>
          ) : undefined
        }
      >
        <div className="flex flex-col gap-3">{children}</div>
      </BlocoRecolhivel>
    </section>
  );
}
