import { randomUUID } from "node:crypto";
import { after } from "next/server";
import { getPrisma } from "@/lib/prisma";
import type { AtorDaChave } from "@/lib/chaves-api/servidor";
import { configDoHelpdesk, type Contexto } from "@/lib/chamados/contexto";
import { comentar, finalizarRascunho, json } from "@/lib/chamados/comandos";
import { ErroApi } from "../erros";
import { lerJson } from "../http";
import { naoEncontrado, type SaidaDaRota } from "../comChave";
import { acessoDaEscrita, erroDoComando, gravarUmaVez } from "../escrita";
import { verChamado } from "../onda1/chamados";
import { corpoDoChamadoNovo, corpoDoComentario } from "./contrato";
import { impressaoDoPedido, jsonCanonico, lerChaveDeIdempotencia, lerCorpo } from "./regras";

// `POST /api/v1/chamados` e `/{id}/comentarios` (08/12/2026, fase 2 da API,
// FUN-1217): abrir e comentar chamado pela chave do escritório, com a
// Idempotency-Key. Passam pelos comandos da tela (as mesmas regras de quem
// abre, do setor de origem e de quem responde), com o acesso de quem criou a
// chave (`acessoDaEscrita`); a Auditoria leva o nome da chave e o requestId.

async function contextoDoChamado(ator: AtorDaChave): Promise<Contexto> {
  const ctx = await acessoDaEscrita(ator);
  const config = await configDoHelpdesk(ator.tenantId);
  if (!config.enabled) throw new ErroApi("module_disabled", "Os chamados estão desligados neste escritório.");
  return { ctx, config };
}

/** A triagem depois da resposta, como na tela; fora de requisição (teste), o motor de alertas retoma. */
function agendarTriagem(tenantId: string, ticketId: string) {
  try {
    after(async () => {
      try {
        const { triarChamado } = await import("@/lib/chamados/triagem-servidor");
        await triarChamado(tenantId, ticketId);
      } catch {
        console.error(`[api-v1] triagem do chamado ${ticketId} não terminou; o motor de alertas retoma`);
      }
    });
  } catch {
    // Sem requisição em curso: o motor de alertas retoma o chamado em "Aguardando triagem".
  }
}

/**
 * Abre o chamado como a tela Novo chamado: nasce em "Aguardando triagem", com
 * a categoria A classificar, e a triagem roda depois da resposta. O rascunho
 * nasce já com o pedido — sem passar pelo "começar outro descarta o anterior"
 * da tela, que apagaria o rascunho aberto de quem criou a chave.
 */
export async function abrirChamadoPelaApi(ator: AtorDaChave, request: Request): Promise<SaidaDaRota> {
  const chave = lerChaveDeIdempotencia(request.headers);
  const corpo = lerCorpo(corpoDoChamadoNovo, await lerJson(request));
  const rota = "/api/v1/chamados";
  return gravarUmaVez(ator, { chave, metodo: "POST", rota, impressao: impressaoDoPedido("POST", rota, jsonCanonico(corpo)) }, async () => {
    const c = await contextoDoChamado(ator);
    const db = getPrisma();
    const payload = {
      title: corpo.title ?? "", description: corpo.description, categoryId: "", requesterSectorCode: corpo.requesterSector,
      priority: corpo.priority ?? "MEDIA", requestData: {}, tags: [], handlingSectorCode: corpo.handlingSector ?? "",
    };
    const rascunho = await db.helpdeskDraft.create({ data: { tenantId: ator.tenantId, createdById: c.ctx.userId, payload: json(payload) }, select: { id: true, version: true } });
    let ticketId: string;
    try {
      ({ ticketId } = await finalizarRascunho(c, rascunho.id, rascunho.version, "triagem"));
    } catch (e) {
      await db.helpdeskDraft.deleteMany({ where: { id: rascunho.id, tenantId: ator.tenantId, submittedAt: null } }).catch(() => undefined);
      throw erroDoComando(e);
    }
    agendarTriagem(ator.tenantId, ticketId);
    const visto = await verChamado(ator, ticketId);
    return { status: 201, corpo: "corpo" in visto ? visto.corpo : null };
  });
}

/** Comenta no chamado do escritório da chave. O id de outro escritório é 404. */
export async function comentarChamadoPelaApi(ator: AtorDaChave, request: Request, id: string): Promise<SaidaDaRota> {
  const chave = lerChaveDeIdempotencia(request.headers);
  const corpo = lerCorpo(corpoDoComentario, await lerJson(request));
  const rota = "/api/v1/chamados/{id}/comentarios";
  return gravarUmaVez(ator, { chave, metodo: "POST", rota, impressao: impressaoDoPedido("POST", rota, id, jsonCanonico(corpo)) }, async () => {
    const db = getPrisma();
    const ler = () => db.helpdeskTicket.findFirst({ where: { id, tenantId: ator.tenantId }, select: { version: true } });
    const chamado = await ler();
    if (!chamado) naoEncontrado("Chamado não encontrado.");
    const c = await contextoDoChamado(ator);
    const requestId = randomUUID();
    const entrada = { requestId, body: corpo.body, internal: corpo.internal ?? false };
    try {
      await comentar(c, id, chamado.version, entrada);
    } catch (e) {
      // O chamado mudou entre a leitura e o comentário (outra pessoa agiu): uma tentativa com a versão nova.
      if (!(e instanceof Error && /\bmudou\b/.test(e.message))) throw erroDoComando(e);
      const deNovo = await ler();
      if (!deNovo) naoEncontrado("Chamado não encontrado.");
      try { await comentar(c, id, deNovo.version, entrada); } catch (e2) { throw erroDoComando(e2); }
    }
    const comentario = await db.helpdeskComment.findFirst({
      where: { tenantId: ator.tenantId, ticketId: id, requestId },
      select: { id: true, body: true, internal: true, createdAt: true },
    });
    if (!comentario) throw new ErroApi("internal_error", "O comentário não foi gravado.");
    return {
      status: 201,
      corpo: { id: comentario.id, ticketId: id, body: comentario.body, internal: comentario.internal, createdAt: comentario.createdAt.toISOString() },
    };
  });
}
