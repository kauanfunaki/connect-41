"use client";

import { Fragment, useState, type ReactNode } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  Briefcase,
  CircleDot,
  Hand,
  Link2,
  Phone,
  Send,
  Undo2,
  Unlink,
  User,
  UserRound,
  Users,
  XCircle,
  Gauge,
  Archive,
  ClipboardList,
  MessageCircle,
} from "lucide-react";
import { Selo } from "@/components/ui/Selo";
import { Button } from "@/components/ui/Button";
import { AlinhadoAoCampo, CampoForm } from "@/components/ui/CampoForm";
import { FieldGrid } from "@/components/ui/FieldGrid";
import { Select } from "@/components/ui/Select";
import { Aviso } from "@/components/ui/Aviso";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ItemDoMenu } from "@/components/ui/Popover";
import { useConfirm } from "@/components/ui/useConfirm";
import { AcaoRapida, BarraDoPainel, LinhasDeInfo, PainelDeConversa } from "@/components/conversas/caixa/Caixa";
import { AbasDoPainel } from "@/components/conversas/caixa/Interativos";
import { AreaDaConversa } from "@/components/shared/AreaDaConversa";
import { AnexoNaBolha, BolhaDaConversa, ConversaVazia, MarcaNaConversa, NoLugarDoCompositor, SeparadorDeDia, TextoDaBolha } from "@/components/shared/PecasDaConversa";
import { BotaoDeMensagensPadrao, CampoDaMensagem, CompositorDaConversa } from "@/components/shared/CompositorDaConversa";
import { abreDiaNovo, diaDaConversa, horaDaConversa } from "@/lib/conversas/dias";
import { formatInstantDateTime } from "@/lib/format";
import {
  situacaoDaConversa,
  podeResponder,
  podeDevolverAoRobo,
  podeAssumir,
  podeSoltar,
  podeEncerrar,
  podeTransferir,
  telefoneLegivel,
  intercalarEncerramentos,
  mesclarMensagens,
  SITUACAO_LABEL,
  SITUACAO_TOM,
} from "@/lib/whatsapp/conversas";
import {
  mensagensAnteriores,
  responderConversa,
  devolverAoRobo,
  assumirConversa,
  soltarConversa,
  encerrarAtendimento,
  transferirConversa,
  vincularCandidatura,
  desvincularCandidatura,
  type AcaoNaConversa,
} from "@/app/(app)/whatsapp/actions";
import type { ConversaDetalhada } from "@/lib/whatsapp/data";
import { navegacaoDoPainel } from "@/lib/whatsapp/caixa";
import { useCaixaDoWhatsapp } from "@/components/whatsapp/contextoDaCaixa";
import { rotuloDoDesfecho } from "@/lib/whatsapp/atendimentos";
import { preencherCampos } from "@/lib/atendimento/regras";
import { ROTULO_DA_FAIXA } from "@/lib/recrutamento/triagem";
import { FichaNaConversa } from "./FichaNaConversa";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

type Props = {
  conversa: ConversaDetalhada;
  agora: Date;
  /** Candidaturas em andamento, para ligar a conversa a uma pessoa. */
  candidaturas: { id: string; rotulo: string }[];
};

/**
 * Uma conversa do WhatsApp do Recrutamento no painel da caixa de conversas
 * (09/10/2026): as ações de sempre — assumir, transferir, encerrar, devolver
 * ao assistente, ligar à candidatura, responder — com o desenho novo.
 *
 * Desde 14/10/2026 o painel tem altura fixa: o cabeçalho e a caixa de escrever
 * ficam parados, e só as mensagens rolam. Quem está olhando, para quem dá para
 * transferir e o ↑↓ vêm da lista ao lado (`useCaixaDoWhatsapp`).
 */
export function Conversa({ conversa, agora, candidaturas }: Props) {
  const { userId, pessoas, visiveis, recorte, desfechos, mensagensProntas, meuNome } = useCaixaDoWhatsapp();
  const navegacao = navegacaoDoPainel(visiveis, conversa.id, recorte);
  const [texto, setTexto] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const { dialog: dialogoDeConfirmar, requestConfirm } = useConfirm();
  const [escolhida, setEscolhida] = useState("");
  const [encerrando, setEncerrando] = useState(false);
  const [desfecho, setDesfecho] = useState("");
  const [transferindo, setTransferindo] = useState(false);
  const [paraQuem, setParaQuem] = useState("");

  // As anteriores que a pessoa pediu. `base` é a página das mais novas que o
  // servidor mandou por último: quando ela muda (mensagem nova, ação), o que
  // saiu dela fica nas `antigas` — senão abriria um buraco entre as duas.
  const [carregadas, setCarregadas] = useState<{ base: Mensagem[]; antigas: Mensagem[]; temAnteriores: boolean | null }>({
    base: conversa.mensagens,
    antigas: [],
    temAnteriores: null,
  });
  if (carregadas.base !== conversa.mensagens) {
    setCarregadas({
      base: conversa.mensagens,
      antigas: carregadas.antigas.length > 0 ? mesclarMensagens(carregadas.antigas, carregadas.base) : [],
      temAnteriores: carregadas.temAnteriores,
    });
  }
  const mensagens = carregadas.antigas.length > 0 ? mesclarMensagens(carregadas.antigas, conversa.mensagens) : conversa.mensagens;
  const temAnteriores = carregadas.temAnteriores ?? conversa.temAnteriores;
  const [carregandoAnteriores, setCarregandoAnteriores] = useState(false);

  async function carregarAnteriores() {
    const primeira = mensagens[0];
    if (!primeira) return;
    setCarregandoAnteriores(true);
    setErro(null);
    try {
      const r = await mensagensAnteriores(conversa.id, { em: primeira.createdAt, id: primeira.id });
      if ("error" in r) setErro(r.error);
      else setCarregadas((c) => ({ ...c, antigas: mesclarMensagens(r.mensagens, c.antigas), temAnteriores: r.temAnteriores }));
    } catch {
      setErro("Não deu para falar com o servidor. Confira a conexão e tente de novo.");
    } finally {
      setCarregandoAnteriores(false);
    }
  }

  const situacao = situacaoDaConversa(conversa, agora);
  const resposta = podeResponder(conversa, agora);
  const devolucao = podeDevolverAoRobo(conversa);
  const assumir = podeAssumir({ optedOutAt: conversa.optedOutAt, assignedToId: conversa.responsavel?.id ?? null }, userId);
  const soltar = podeSoltar({ assignedToId: conversa.responsavel?.id ?? null }, userId);
  const encerrar = podeEncerrar(conversa);
  // Para quem dá: todo mundo do atendimento menos quem já está com ela.
  const destinos = pessoas.filter((p) => podeTransferir({ ...conversa, assignedToId: conversa.responsavel?.id ?? null }, p.id).pode);
  const ultimoEncerramento = conversa.encerramentos.at(-1) ?? null;
  const telefone = telefoneLegivel(conversa.waPhone);

  async function correr(fn: () => Promise<AcaoNaConversa>, limparTexto = false) {
    setOcupado(true);
    setErro(null);
    // Com `finally` (auditoria de UX, 30/10/2026): se a action lançava — rede
    // caiu, deploy no meio —, `ocupado` ficava ligado e todos os botões da
    // conversa travavam até recarregar a página, sem mensagem.
    try {
      const r = await fn();
      if (r && "error" in r) setErro(r.error);
      else if (limparTexto) setTexto("");
    } catch {
      setErro("Não deu para falar com o servidor. Confira a conexão e tente de novo.");
    } finally {
      setOcupado(false);
    }
  }

  const comQuem = conversa.responsavel ? (
    conversa.responsavel.id === userId ? (
      "Com você"
    ) : (
      `Com ${conversa.responsavel.nome}`
    )
  ) : conversa.handoffAt && !conversa.optedOutAt ? (
    <span className="text-danger font-medium">Ninguém assumiu</span>
  ) : (
    "Com o assistente"
  );

  // O que sai do topo: os secundários vão para o "…" da barra.
  const temMenu = soltar.pode || devolucao.pode || !!conversa.candidaturaId;
  const menu = temMenu ? (
    <MenuDeMaisAcoes rotulo="Mais ações da conversa" size="md">
      {({ close }) => (
        <>
          {soltar.pode && (
            <ItemDoMenu
              icone={<Hand />}
              disabled={ocupado}
              onClick={() => {
                close();
                void correr(() => soltarConversa(conversa.id));
              }}
            >
              Soltar a conversa
            </ItemDoMenu>
          )}
          {devolucao.pode && (
            <ItemDoMenu
              icone={<Undo2 />}
              disabled={ocupado}
              onClick={() => {
                close();
                void correr(() => devolverAoRobo(conversa.id));
              }}
            >
              Devolver ao assistente
            </ItemDoMenu>
          )}
          {conversa.candidaturaId && (
            <ItemDoMenu
              icone={<Unlink />}
              // Desfazer fica no "⋯" mesmo quando é a única ação (D3, 15/10/2026).
              danger
              disabled={ocupado}
              onClick={() => {
                close();
                // Confirmado (30/10): depois disso o assistente não religa a
                // conversa à candidatura sozinho.
                requestConfirm(
                  {
                    title: "Desfazer o vínculo com a candidatura?",
                    description: "A conversa deixa de aparecer na candidatura, e o assistente não volta a ligá-las sozinho.",
                    confirmLabel: "Desfazer o vínculo",
                    destructive: true,
                  },
                  () => correr(() => desvincularCandidatura(conversa.id))
                );
              }}
            >
              Desfazer o vínculo com a candidatura
            </ItemDoMenu>
          )}
        </>
      )}
    </MenuDeMaisAcoes>
  ) : null;

  const acoes = (
    <>
      {assumir.pode && (
        <AcaoRapida icone={<Hand />} tom="marca" disabled={ocupado} onClick={() => correr(() => assumirConversa(conversa.id))}>
          Assumir
        </AcaoRapida>
      )}
      {destinos.length > 0 && (
        <AcaoRapida icone={<Users />} disabled={ocupado} onClick={() => setTransferindo((v) => !v)}>
          Transferir
        </AcaoRapida>
      )}
      {encerrar.pode && (
        <AcaoRapida icone={<XCircle />} disabled={ocupado} onClick={() => setEncerrando((v) => !v)}>
          Encerrar atendimento
        </AcaoRapida>
      )}
      {conversa.ficha && (
        <AcaoRapida icone={<ArrowRight />} href={`/vagas/${conversa.ficha.vagaId}/candidaturas/${conversa.ficha.candidaturaId}`}>
          Abrir candidatura
        </AcaoRapida>
      )}
    </>
  );

  const paineisDeAcao = (
    <div className="flex flex-col gap-3">
      {conversa.handoffReason && (
        <Aviso tom="atencao" icone={<AlertTriangle />}>
          O assistente passou para você: {conversa.handoffReason}
        </Aviso>
      )}
      {erro && <Aviso>{erro}</Aviso>}

      {transferindo && (
        <div className="bg-surface-hover border border-border rounded-md p-3">
          <FieldGrid columns="sm:grid-cols-[minmax(0,1fr)_auto]">
            <CampoForm
              label="Passar esta conversa para"
              htmlFor="transferir-para"
              dica="Nada é enviado ao candidato. A conversa passa a ser de quem recebe, e essa pessoa é avisada no sino."
            >
              <Select id="transferir-para" value={paraQuem} onChange={(e) => setParaQuem(e.target.value)}>
                <option value="">Selecione…</option>
                {destinos.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.id === userId ? `${p.nome} (você)` : p.nome}
                  </option>
                ))}
              </Select>
            </CampoForm>
            <AlinhadoAoCampo>
              <Button
                variant="secondary"
                disabled={ocupado}
                onClick={() => {
                  setTransferindo(false);
                  setParaQuem("");
                }}
              >
                Cancelar
              </Button>
              <Button
                disabled={ocupado || !paraQuem}
                onClick={() =>
                  correr(async () => {
                    const r = await transferirConversa(conversa.id, paraQuem);
                    if (r && "success" in r) {
                      setTransferindo(false);
                      setParaQuem("");
                    }
                    return r;
                  })
                }
              >
                Transferir
              </Button>
            </AlinhadoAoCampo>
          </FieldGrid>
        </div>
      )}

      {encerrando && (
        <div className="bg-surface-hover border border-border rounded-md p-3">
          <FieldGrid columns="sm:grid-cols-[minmax(0,1fr)_auto]">
            <CampoForm
              label="Como terminou este atendimento?"
              htmlFor="desfecho"
              dica="Nada é enviado ao candidato. A conversa volta ao assistente, sem responsável, e a próxima mensagem dele abre um novo atendimento."
            >
              <Select id="desfecho" value={desfecho} onChange={(e) => setDesfecho(e.target.value)}>
                <option value="">Selecione…</option>
                {desfechos.map((d) => (
                  <option key={d.valor} value={d.valor}>
                    {d.rotulo}
                  </option>
                ))}
              </Select>
            </CampoForm>
            <AlinhadoAoCampo>
              <Button
                variant="secondary"
                disabled={ocupado}
                onClick={() => {
                  setEncerrando(false);
                  setDesfecho("");
                }}
              >
                Cancelar
              </Button>
              <Button
                disabled={ocupado || !desfecho}
                onClick={() =>
                  correr(async () => {
                    const r = await encerrarAtendimento(conversa.id, desfecho);
                    if (r && "success" in r) {
                      setEncerrando(false);
                      setDesfecho("");
                    }
                    return r;
                  })
                }
              >
                Encerrar
              </Button>
            </AlinhadoAoCampo>
          </FieldGrid>
        </div>
      )}
    </div>
  );

  const temAviso = !!conversa.handoffReason || !!erro || transferindo || encerrando;

  const infos = (
    <LinhasDeInfo
      itens={[
        { icone: <Phone />, rotulo: "Telefone", valor: <span className="tabular-nums">{telefone}</span>, copiar: telefone },
        { icone: <Briefcase />, rotulo: "Vaga", valor: conversa.vaga ?? <span className="text-fg-muted">sem vaga ligada</span> },
        { icone: <UserRound />, rotulo: "Responsável", valor: comQuem },
        {
          icone: <Gauge />,
          rotulo: "Triagem",
          valor: conversa.ficha?.nota ? (
            <span className="tabular-nums">
              {conversa.ficha.nota.score} · {ROTULO_DA_FAIXA[conversa.ficha.nota.faixa]}
            </span>
          ) : (
            <span className="text-fg-muted">{conversa.candidaturaId ? "sem nota ainda" : "—"}</span>
          ),
        },
        {
          icone: <CircleDot />,
          rotulo: "Situação",
          valor: <Selo tom={SITUACAO_TOM[situacao]}>{SITUACAO_LABEL[situacao]}</Selo>,
        },
      ]}
    />
  );

  // A conversa ocupa o resto do painel: as mensagens rolam (abrem no fim, na
  // mais nova) e a caixa de escrever fica parada embaixo. Era uma caixa de no
  // máximo 28rem dentro de um painel que rolava inteiro — o Kauan rolava a
  // cada três mensagens lidas (14/10/2026). Desde 06/12/2026 (MEL-1140), nas
  // peças de conversa do Connect, as mesmas do Atendimento e das Solicitações:
  // a hora e quem mandou dentro da bolha, e a data no separador do dia.
  const abaConversa = (
    <>
      <AreaDaConversa fim={mensagens.at(-1)?.id ?? null}>
        {temAnteriores && mensagens.length > 0 && (
          <div className="flex justify-center pb-1">
            <Button size="sm" variant="secondary" disabled={carregandoAnteriores} onClick={() => void carregarAnteriores()}>
              {carregandoAnteriores ? "Carregando…" : "Carregar mensagens anteriores"}
            </Button>
          </div>
        )}
        {mensagens.length === 0 ? (
          <ConversaVazia />
        ) : (
          comMarcasDeEncerramento(mensagens, conversa.encerramentos, temAnteriores, (m, anterior) => {
            const minha = m.direction === "SAIDA";
            return (
              <Fragment key={m.id}>
                {abreDiaNovo(m.createdAt, anterior?.createdAt) && <SeparadorDeDia>{diaDaConversa(m.createdAt)}</SeparadorDeDia>}
                <BolhaDaConversa
                  lado={minha ? "saida" : "entrada"}
                  tom={m.status === "BLOQUEADA" ? "bloqueada" : "normal"}
                  autor={
                    minha ? (
                      m.doRobo ? (
                        <>
                          <Bot aria-hidden /> Assistente
                        </>
                      ) : (
                        <>
                          <User aria-hidden /> Equipe
                        </>
                      )
                    ) : null
                  }
                  hora={horaDaConversa(m.createdAt)}
                  situacao={
                    // Bloqueada é o rascunho que o robô ia mandar e não mandou —
                    // quem assumiu aproveita ou descarta sabendo.
                    m.status === "BLOQUEADA" ? (
                      <span className="text-warning-fg"> · não enviada</span>
                    ) : m.status === "FALHOU" ? (
                      <span className="text-danger"> · falhou</span>
                    ) : null
                  }
                >
                  {m.body && <TextoDaBolha>{m.body}</TextoDaBolha>}
                  {m.anexo && <AnexoNaBolha href={`/api/whatsapp/midia/${m.id}`} nome={m.anexo.nome} />}
                  {m.error && <p className={`mt-0.5 text-micro ${m.status === "FALHOU" ? "text-danger" : "text-fg-muted"}`}>motivo: {m.error}</p>}
                </BolhaDaConversa>
              </Fragment>
            );
          })
        )}
        {/* O fim do atendimento fica onde a conversa parou, e não na caixa de
            escrever: a parte parada embaixo é só a resposta. */}
        {situacao === "encerrada" && ultimoEncerramento && (
          <p className="text-fs-2 text-fg-secondary text-center pt-1">
            Atendimento encerrado{ultimoEncerramento.por ? ` por ${ultimoEncerramento.por}` : ""} em {formatInstantDateTime(ultimoEncerramento.em)} ·{" "}
            {rotuloDoDesfecho(ultimoEncerramento.desfecho)}. A próxima mensagem do candidato abre um novo atendimento com o assistente.
          </p>
        )}
      </AreaDaConversa>

      {resposta.pode ? (
        <CompositorDaConversa
          folgaDaCeci
          acoes={
            <Button size="sm" disabled={ocupado || !texto.trim()} onClick={() => correr(() => responderConversa(conversa.id, texto), true)}>
              <Send size={14} /> {ocupado ? "Enviando…" : "Enviar"}
            </Button>
          }
          ferramentas={
            <>
              {/* As mensagens prontas do canal do Recrutamento (08/12/2026, MEL-1211), o mesmo botão do Atendimento. */}
              <BotaoDeMensagensPadrao
                itens={mensagensProntas.map((m) => ({ id: m.id, titulo: m.titulo, texto: m.texto }))}
                aoEscolher={(m) => {
                  const pronto = preencherCampos(m.texto, { nomeDoContato: conversa.nome, empresa: null, seuNome: meuNome, seuSetor: null });
                  setTexto((t) => (t.trim() ? `${t.trim()}\n${pronto}` : pronto));
                }}
              />
              <p className="min-w-0 px-1 text-micro text-fg-muted">
                {situacao === "encerrada"
                  ? "Responder abre um novo atendimento e assume a conversa."
                  : "Responder assume a conversa — o assistente para de responder aqui."}{" "}
                Ctrl+Enter envia.
              </p>
            </>
          }
        >
          <CampoDaMensagem
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            onKeyDown={(e) => {
              // Ctrl+Enter envia; Enter sozinho quebra a linha, como antes.
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && texto.trim() && !ocupado) {
                e.preventDefault();
                void correr(() => responderConversa(conversa.id, texto), true);
              }
            }}
            placeholder="Escreva para o candidato…"
            aria-label="Resposta ao candidato"
          />
        </CompositorDaConversa>
      ) : (
        <NoLugarDoCompositor>{resposta.motivo}</NoLugarDoCompositor>
      )}
    </>
  );

  // O vínculo é o que faz o assistente saber de quem está falando. Telefone
  // sozinho é palpite — palpite errado mostra o processo de uma pessoa para
  // outra —, então o robô só liga sozinho quando o candidato confirma o nome
  // (`src/lib/whatsapp/vinculo.ts`). Fora disso, é de gente: aqui.
  const abaCandidatura = conversa.candidaturaId ? (
    <div className="flex flex-col gap-2">
      <p className="flex items-center gap-1.5 text-fs-2 text-fg-secondary">
        <Link2 size={13} /> Ligada a uma candidatura. Para desfazer, use o “…” no topo.
      </p>
      {conversa.ficha ? <FichaNaConversa ficha={conversa.ficha} /> : <p className="text-ui text-fg-muted">A candidatura não está mais disponível.</p>}
    </div>
  ) : (
    <div className="flex flex-col gap-3">
      {conversa.vinculoAutomatico === "confirmando" && (
        <p className="text-fs-2 text-fg-muted">O assistente achou uma inscrição com este telefone e pediu o nome completo para confirmar.</p>
      )}
      {conversa.vinculoAutomatico === "nao_confirmou" && (
        <p className="text-fs-2 text-warning-fg">O vínculo automático não confirmou quem é (ou foi desfeito). Só se liga à mão.</p>
      )}
      <FieldGrid columns="sm:grid-cols-[minmax(0,1fr)_auto]">
        <CampoForm label="Quem é esta pessoa?" htmlFor="vinculo" dica="O assistente só consulta o processo depois disto.">
          <Select id="vinculo" value={escolhida} onChange={(e) => setEscolhida(e.target.value)}>
            <option value="">Selecione a candidatura…</option>
            {candidaturas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.rotulo}
              </option>
            ))}
          </Select>
        </CampoForm>
        <AlinhadoAoCampo>
          <Button variant="secondary" disabled={ocupado || !escolhida} onClick={() => correr(() => vincularCandidatura(conversa.id, escolhida))}>
            Ligar
          </Button>
        </AlinhadoAoCampo>
      </FieldGrid>
    </div>
  );

  const abaHistorico =
    conversa.encerramentos.length === 0 ? (
      <VazioDeSecao>Nenhum atendimento encerrado nesta conversa ainda.</VazioDeSecao>
    ) : (
      <ol className="flex flex-col gap-2">
        {[...conversa.encerramentos].reverse().map((e, i) => (
          <li key={i} className="flex items-start gap-3 rounded-md border border-border px-3 py-2">
            <XCircle size={15} className="text-fg-muted mt-0.5 shrink-0" />
            <div className="min-w-0 text-ui">
              <p className="text-fg">{rotuloDoDesfecho(e.desfecho)}</p>
              <p className="text-micro text-fg-muted">
                {formatInstantDateTime(e.em)}
                {e.por ? ` · por ${e.por}` : " · o candidato pediu para parar"}
              </p>
            </div>
          </li>
        ))}
      </ol>
    );

  const ultima = mensagens.at(-1)?.createdAt ?? conversa.ultimaMensagemEm;

  return (
    <PainelDeConversa
      barra={
        <BarraDoPainel
          fecharHref={navegacao.fechar}
          anteriorHref={navegacao.anterior}
          proximaHref={navegacao.proxima}
          data={ultima ? `Última mensagem: ${formatInstantDateTime(ultima)}` : null}
          direita={
            <>
              {menu}
              {dialogoDeConfirmar}
            </>
          }
        />
      }
      etiquetas={[
        <Selo key="s" tom={SITUACAO_TOM[situacao]}>
          {SITUACAO_LABEL[situacao]}
        </Selo>,
        conversa.vaga ? <span key="v">{conversa.vaga}</span> : null,
        <span key="r">{comQuem}</span>,
      ]}
      titulo={conversa.nome ?? telefone}
      subtitulo={conversa.nome ? <span className="tabular-nums">{telefone}</span> : null}
      acoes={acoes}
      aviso={temAviso ? paineisDeAcao : undefined}
      infos={infos}
      corpo="fixo"
    >
      <AbasDoPainel
        abas={[
          { chave: "conversa", rotulo: "Conversa", icone: <MessageCircle />, conteudo: abaConversa, cheia: true },
          { chave: "candidatura", rotulo: conversa.candidaturaId ? "Candidatura" : "Ligar à candidatura", icone: <ClipboardList />, conteudo: abaCandidatura },
          { chave: "historico", rotulo: "Atendimentos encerrados", icone: <Archive />, conteudo: abaHistorico },
        ]}
      />
    </PainelDeConversa>
  );
}

type Mensagem = ConversaDetalhada["mensagens"][number];

/**
 * As mensagens com uma linha onde cada atendimento terminou: é o que mostra,
 * numa conversa longa, que o "oi" de hoje abriu um atendimento novo. Com
 * mensagens anteriores por carregar, as marcas de antes da primeira carregada
 * esperam (`intercalarEncerramentos`).
 */
function comMarcasDeEncerramento(
  mensagens: Mensagem[],
  encerramentos: ConversaDetalhada["encerramentos"],
  temAnteriores: boolean,
  mensagem: (m: Mensagem, anterior: Mensagem | null) => ReactNode
): ReactNode[] {
  const itens = intercalarEncerramentos(mensagens, encerramentos, temAnteriores);
  // A mensagem de antes de cada item (pulando as marcas): decide o separador do dia.
  let ultima: Mensagem | null = null;
  const anteriores = itens.map((x) => {
    const antes = ultima;
    if (x.tipo === "mensagem") ultima = x.mensagem;
    return antes;
  });
  return itens.map((item, i) => {
    if (item.tipo === "mensagem") return mensagem(item.mensagem, anteriores[i] ?? null);
    const e = item.encerramento;
    return (
      <MarcaNaConversa key={`fim-${item.indice}`}>
        Atendimento encerrado · {rotuloDoDesfecho(e.desfecho)}
        {e.por ? ` · por ${e.por}` : ""} · {formatInstantDateTime(e.em)}
      </MarcaNaConversa>
    );
  });
}
