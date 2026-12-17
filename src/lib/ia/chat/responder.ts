// O miolo da pergunta do chat de IA do canto da tela.
//
// A rota `/api/ia/chat` passa por aqui, e a bateria de testes dos agentes
// (script) também — é assim que o teste exercita o mesmo caminho que a tela, e
// não uma cópia dele.
//
// A rota responde em NDJSON — uma linha JSON por evento — para a tela mostrar o
// passo ("consultando a fila…") enquanto o agente trabalha. Uma pergunta com
// duas ou três consultas leva de 10 a 40 s; sem sinal de vida, parece travado.
//
// Eventos: `conversa` (id, logo no início), `passo`, `mensagem` (a pergunta e a
// resposta gravadas) e `erro`. A resposta não vem token a token nesta versão:
// o laço com ferramentas só sabe o texto final quando o modelo para de pedir
// consulta.

import type { AuthContext } from "@/lib/auth/context";
import { ajudaDaPessoa } from "@/lib/ajuda/acessoServidor";
import { GERAR_PERIODICOS } from "@/lib/ajuda/artigos/dp";
import { normalizar } from "@/lib/ajuda/texto";
import { getSectorMaps } from "@/lib/sectors";
import { conversarComAgente } from "@/lib/ai";
import { logAudit } from "@/lib/audit";
import {
  agentesDoChat,
  contextoParaOAgente,
  escopoDoAgente,
  podeAbrirTransferencia,
  primeiroNomeDaPessoa,
  rotularPropostas,
  setorDaTransferencia,
  sistemaDoChat,
  GUARDA_DO_ENCAMINHADO,
  GUARDA_DO_PROPRIO_SETOR,
  type AgenteDoChat,
} from "@/lib/ia/chat/agentes";
import {
  apagarConversasVencidas,
  comCitados,
  conversaParaPerguntar,
  gravarMensagem,
  historicoDaConversa,
  perguntasDeHoje,
} from "@/lib/ia/chat/conversas";
import type { SessaoDoPedido } from "@/lib/ia/lerTela";
import { filtrarCitacoes, idsNoTexto } from "@/lib/ia/chat/citacoes";
import { filtrarLinks, linksDasFerramentas, trocarIdsPorLinks } from "@/lib/ia/chat/links";
import { linhaDosAnexos, type AnexoDaPergunta } from "@/lib/ia/chat/anexos";
import { nomeDaAssistente, semCumprimento } from "@/lib/ia/ceci";
import {
  contextoDaTela,
  descricaoDaTransferencia,
  encaminhamentoPedido,
  IA_DO_SETOR,
  LIMITE_DE_PERGUNTAS_POR_DIA,
  MAX_CARACTERES_DA_PERGUNTA,
  opcoesDeRespostaRapida,
  SUGERIR_RESPOSTAS,
  textoDoPasso,
  type PropostaGravada,
} from "@/lib/ia/chat/regras";

export type EventoDoChat =
  | { tipo: "conversa"; id: string }
  | { tipo: "passo"; texto: string }
  | { tipo: "mensagem"; mensagem: Awaited<ReturnType<typeof gravarMensagem>> }
  | { tipo: "erro"; texto: string };

export type PedidoDoChat = {
  conversaId?: unknown;
  agentCode?: unknown;
  pergunta?: unknown;
  caminho?: unknown;
  /**
   * A tela já mostrou as boas-vindas da Ceci com o "Oi, {nome}!" (13/10/2026):
   * a primeira resposta não cumprimenta de novo.
   */
  jaCumprimentada?: unknown;
  /** Já lidos e conferidos pela rota (`lerAnexos`). Vão só com esta pergunta. */
  anexos?: AnexoDaPergunta[];
};

export type PreparoDaPergunta =
  | { erro: string; status: number }
  | { executar: (enviar: (e: EventoDoChat) => void) => Promise<void> };

/**
 * Confere o pedido e prepara a pergunta. Recusa antes de qualquer gasto; se
 * passar, devolve `executar`, que grava, pergunta ao agente (e ao do outro
 * setor, se ele encaminhar) e emite os eventos.
 *
 * `limiteDiario` só existe para a bateria de testes, que faz mais perguntas
 * num dia do que uma pessoa pode; a rota nunca passa. `sessao` é o contrário: só
 * a rota tem, e sem ela a Ceci não lê telas (`ler_tela`).
 */
export async function prepararPerguntaDoChat(
  ctx: AuthContext,
  corpo: PedidoDoChat,
  opcoes: { limiteDiario?: number; sessao?: SessaoDoPedido | null } = {}
): Promise<PreparoDaPergunta> {
  if (!ctx.tenantId || !ctx.userId) return { erro: "Não autenticado.", status: 401 };
  const dono = { tenantId: ctx.tenantId, userId: ctx.userId };
  const pergunta = typeof corpo.pergunta === "string" ? corpo.pergunta.trim() : "";
  if (!pergunta) return { erro: "Escreva a pergunta.", status: 400 };
  if (pergunta.length > MAX_CARACTERES_DA_PERGUNTA) return { erro: "Pergunta muito longa.", status: 400 };

  // O agente pedido tem de estar entre os que esta pessoa pode abrir agora —
  // mesma lista que desenhou o botão, recalculada aqui.
  const agentes = await agentesDoChat(ctx);
  if (agentes.length === 0) return { erro: "A Ceci não está disponível para você.", status: 403 };

  const agora = new Date();
  const limite = opcoes.limiteDiario ?? LIMITE_DE_PERGUNTAS_POR_DIA;
  if ((await perguntasDeHoje(dono, agora)) >= limite) {
    return { erro: `Você chegou ao limite de ${limite} perguntas de hoje. Volta amanhã.`, status: 429 };
  }

  const conversaId = typeof corpo.conversaId === "string" && corpo.conversaId ? corpo.conversaId : null;
  const pedido = typeof corpo.agentCode === "string" ? corpo.agentCode : "";
  const agenteNovo = agentes.find((a) => a.code === pedido) ?? agentes[0]!;

  if (!conversaId) await apagarConversasVencidas(ctx.tenantId, agora);
  const conversa = await conversaParaPerguntar(dono, conversaId, agenteNovo.code, pergunta);
  if (!conversa) return { erro: "Conversa não encontrada.", status: 404 };
  // Conversa antiga continua com o agente dela — se ele saiu do alcance da
  // pessoa (setor trocado, agente desligado), a pergunta não passa.
  const agente = agentes.find((a) => a.code === conversa.agentCode);
  if (!agente) return { erro: "A Ceci não atende mais este setor para você. Comece uma nova conversa.", status: 403 };

  const tela = contextoDaTela(typeof corpo.caminho === "string" ? corpo.caminho : "");
  const contexto = await contextoParaOAgente(ctx, agente.code, tela);
  const historico = await historicoDaConversa(conversa.id);

  const { labels } = await getSectorMaps(ctx.tenantId);
  const escopo = await escopoDoAgente(ctx, agente.code, Object.keys(labels));
  // Para a Ceci cumprimentar pelo nome na primeira resposta (13/10/2026) —
  // e só nela: com histórico, ou depois das boas-vindas da tela, não.
  const primeiroNome = await primeiroNomeDaPessoa(ctx.userId);
  const jaCumprimentada = corpo.jaCumprimentada === true || corpo.jaCumprimentada === "1";
  const podeCumprimentar = historico.length === 0 && !jaCumprimentada;

  return {
    executar: async (enviar) => {
      enviar({ tipo: "conversa", id: conversa.id });
      // O arquivo não fica: a conversa guarda só "📎 nome" (ver `anexos.ts`).
      const anexos = corpo.anexos ?? [];
      const textoGravado = anexos.length ? `${pergunta}\n\n${linhaDosAnexos(anexos)}` : pergunta;
      const minha = await gravarMensagem({ conversaId: conversa.id, papel: "usuario", texto: textoGravado, contexto: contexto?.rotulo ?? null });
      enviar({ tipo: "mensagem", mensagem: minha });

      // Os ids que esta execução viu de verdade — o resultado das ferramentas e o
      // contexto da tela, que o servidor conferiu. Só eles viram cartão com foto
      // na resposta (ver `citacoes.ts`).
      const idsVistos = new Set<string>(idsNoTexto(contexto?.texto ?? ""));
      // O que as ferramentas devolveram, como foi ao modelo: é daqui que saem os
      // links que podem ficar na resposta (ver `links.ts`).
      const resultados: string[] = [];

      /** Uma ida a um agente do chat, com o recorte e o contexto dele. */
      const perguntarA = async (alvo: AgenteDoChat, comHistorico: boolean, aviso: "encaminhada" | "proprio_setor" | null = null) => {
        const ctxDoAlvo = alvo.code === agente.code ? contexto : await contextoParaOAgente(ctx, alvo.code, tela);
        return conversarComAgente({
          tenantId: dono.tenantId,
          agentCode: alvo.code,
          system:
            // O "Oi, Camila!" só na primeira resposta da conversa — e não na
            // passada por outro setor, que chega logo depois do primeiro "Oi".
            sistemaDoChat(alvo.code, { primeiroNome, primeiraResposta: podeCumprimentar && aviso !== "encaminhada" }) +
            (ctxDoAlvo ? `\n\n${ctxDoAlvo.texto}` : "") +
            (aviso === "encaminhada" ? GUARDA_DO_ENCAMINHADO : aviso === "proprio_setor" ? GUARDA_DO_PROPRIO_SETOR : ""),
          pergunta,
          historico: comHistorico ? historico : [],
          escopo: alvo.code === agente.code ? escopo : await escopoDoAgente(ctx, alvo.code, Object.keys(labels)),
          pessoa: ctx,
          sessao: opcoes.sessao,
          contexto: { userId: dono.userId, entityType: "chat", entityId: conversa.id },
          aoUsarFerramenta: (nome) => enviar({ tipo: "passo", texto: textoDoPasso(nome) }),
          anexos,
          aoReceberResultado: (_nome, conteudo, erro) => {
            if (erro) return;
            for (const id of idsNoTexto(conteudo)) idsVistos.add(id);
            resultados.push(conteudo);
          },
        });
      };
      /**
       * O texto que fica gravado: citação só com id visto, link só com caminho
       * que uma ferramenta devolveu, id solto trocado pelo link do item, e sem
       * "Oi" onde não cabe cumprimento.
       */
      const textoFinal = (valor: string, cumprimenta: boolean) => {
        const links = linksDasFerramentas(resultados);
        const t = trocarIdsPorLinks(filtrarLinks(filtrarCitacoes(valor, idsVistos), links), links);
        return cumprimenta ? t : semCumprimento(t);
      };
      const propostasDe = (r: Awaited<ReturnType<typeof perguntarA>>): PropostaGravada[] =>
        r.propostas
          .filter((p) => p.ferramenta !== "encaminhar_pergunta")
          .flatMap((p) => {
            // Resposta rápida: grava só as opções limpas (2 a 4, curtas); sem
            // opção que preste, não vira nada.
            if (p.ferramenta === SUGERIR_RESPOSTAS) {
              const opcoes = opcoesDeRespostaRapida({ ferramenta: p.ferramenta, argumentos: p.argumentos ?? {} });
              return opcoes.length ? [{ ferramenta: p.ferramenta, descricao: "Respostas rápidas", argumentos: { opcoes } }] : [];
            }
            return [{ ferramenta: p.ferramenta, descricao: p.descricao, argumentos: p.argumentos ?? {} }];
          });

      try {
        // A orientação é a mesma em Início e no DP. Perguntas de situação,
        // correção ou envio seguem para o agente com o histórico e os anexos.
        const evento = normalizar(pergunta).replace(/\s+/g, " ").match(
          /^(?:onde|como) (?:eu )?(?:posso |consigo |faco para )?(?:gero|gerar|gera) (?:o )?(?:evento )?s?(1200|1210|1280|1299)[?!.]*$/,
        );
        if (evento && !anexos.length) {
          const { abre } = await ajudaDaPessoa(ctx);
          if (abre.has("dp2_esocial")) {
            const data = evento[1] === "1210" ? " Para o S-1210, confira a data do pagamento antes de gerar." : "";
            const texto = `S-${evento[1]} · ${GERAR_PERIODICOS}${data}\n\n[Abrir eSocial na aba Gerar](/dp/esocial?aba=gerar)`;
            const mensagem = await gravarMensagem({ conversaId: conversa.id, papel: "assistente", texto });
            enviar({ tipo: "mensagem", mensagem });
            return;
          }
        }
        let r = await perguntarA(agente, true);
        let pedido = encaminhamentoPedido(r.propostas.map((p) => ({ ferramenta: p.ferramenta, argumentos: p.argumentos ?? {} })));
        // A IA "encaminhou" para o próprio setor (visto na bateria de 25/09: a
        // Ajuda respondeu só "pergunta encaminhada para o setor ajuda"). Em vez
        // de devolver a frase vazia, pergunta de novo, avisando que é com ela.
        if (pedido && IA_DO_SETOR[pedido.setor] === agente.code) {
          r = await perguntarA(agente, true, "proprio_setor");
          pedido = null;
        }

        // ─── Orquestrador ───────────────────────────────────────────────
        // A IA disse que a pergunta é de outro setor. Se a pessoa tem a IA
        // daquele setor, a pergunta vai para ela; se não tem (ou o setor não
        // tem IA), o cartão oferece abrir uma transferência.
        const codigoDoDestino = pedido ? IA_DO_SETOR[pedido.setor] : null;
        const destino =
          pedido && codigoDoDestino && codigoDoDestino !== agente.code
            ? agentes.find((a) => a.code === codigoDoDestino) ?? null
            : null;
        const extras: PropostaGravada[] = [];
        if (pedido && !destino && codigoDoDestino !== agente.code && podeAbrirTransferencia(ctx)) {
          const setor = await setorDaTransferencia(ctx.tenantId, pedido.setor, Object.keys(labels));
          if (setor) {
            extras.push({
              ferramenta: "abrir_transferencia",
              descricao: "Abrir uma transferência",
              argumentos: { setor, descricao: descricaoDaTransferencia(pergunta, pedido.motivo) },
              alvo: labels[setor] ?? setor,
            });
          }
        }

        const resposta = await gravarMensagem({
          conversaId: conversa.id,
          papel: "assistente",
          texto: textoFinal(r.valor || (pedido ? "Essa pergunta é de outro setor." : "Não consegui montar uma resposta."), podeCumprimentar),
          propostas: [...(await rotularPropostas(dono.tenantId, propostasDe(r))), ...extras],
          runId: (r as { runId?: string }).runId ?? null,
          truncada: r.truncado,
        });
        enviar({ tipo: "mensagem", mensagem: await comCitados(dono.tenantId, resposta) });

        if (pedido) {
          await logAudit({
            tenantId: dono.tenantId,
            userId: dono.userId,
            action: pedido.setor === "outro" ? "ia.chat.sem_ia" : "ia.chat.encaminhada",
            entityType: "AgentConversation",
            entityId: conversa.id,
            // Só os setores e o desfecho — o painel do orquestrador conta,
            // nunca lê a pergunta (a conversa é da pessoa).
            metadata: {
              de: agente.code,
              para: pedido.setor,
              desfecho: destino ? "respondida" : extras.length > 0 ? "transferencia_oferecida" : "sem_destino",
            },
          });
        }

        if (destino) {
          enviar({ tipo: "passo", texto: `Passando para a ${nomeDaAssistente(destino.especialidade)}…` });
          const r2 = await perguntarA(destino, false, "encaminhada");
          const resposta2 = await gravarMensagem({
            conversaId: conversa.id,
            papel: "assistente",
            texto: textoFinal(r2.valor || "Não consegui montar uma resposta.", false),
            propostas: await rotularPropostas(dono.tenantId, propostasDe(r2)),
            runId: (r2 as { runId?: string }).runId ?? null,
            truncada: r2.truncado,
            contexto: `Resposta da ${nomeDaAssistente(destino.especialidade)}`,
          });
          enviar({ tipo: "mensagem", mensagem: await comCitados(dono.tenantId, resposta2) });
        }
      } catch (err) {
        console.error("[chat-ia]", agente.code, err);
        const texto = err instanceof Error ? err.message : "Não consegui responder agora. Tente de novo.";
        const falha = await gravarMensagem({ conversaId: conversa.id, papel: "assistente", texto, falhou: true }).catch(() => null);
        if (falha) enviar({ tipo: "mensagem", mensagem: falha });
        else enviar({ tipo: "erro", texto });
      }
    },
  };
}
