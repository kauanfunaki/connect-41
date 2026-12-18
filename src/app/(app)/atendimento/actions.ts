"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { contexto } from "@/lib/atendimento/contexto";
import { avaliarAoEncerrar } from "@/lib/atendimento/avaliacaoServidor";
import * as cmd from "@/lib/atendimento/comandos";
import * as midia from "@/lib/atendimento/comandosDeMidia";
import * as contato from "@/lib/atendimento/comandosDeContato";
import { empresasParaVincular, maisEncerradas, mensagensAnterioresDoAtendimento, type CartaoDaLista, type CursorDasEncerradas, type MensagemDoAtendimento } from "@/lib/atendimento/consultas";
import { lerCanal } from "@/lib/atendimento/telaDeConfiguracao";

export type Resultado = { ok: true } | { ok: false; erro: string };

/** Roda o comando com a sessão e devolve a frase do erro para a tela, sem lançar. */
async function rodar(trabalho: (c: Awaited<ReturnType<typeof contexto>>) => Promise<unknown>, caminho = "/atendimento"): Promise<Resultado> {
  try {
    const c = await contexto();
    await trabalho(c);
    revalidatePath(caminho, "layout");
    return { ok: true };
  } catch (err) {
    const erro = err instanceof Error ? err.message : "Não deu certo. Tente de novo.";
    if (!(err instanceof Error)) console.error("[atendimento:acao]", err);
    return { ok: false, erro };
  }
}

export async function assumirAction(cicloId: string) {
  return rodar((c) => cmd.assumir(c, cicloId));
}

export async function responderAction(cicloId: string, texto: string) {
  return rodar((c) => cmd.responder(c, cicloId, texto));
}

export async function anotarAction(cicloId: string, texto: string) {
  return rodar((c) => cmd.anotar(c, cicloId, texto));
}

export async function encaminharAction(p: { cicloId: string; sectorCode: string; paraUserId: string | null; nota: string; avisarCliente: string | null }) {
  return rodar((c) => cmd.encaminhar(c, p));
}

export async function pedirEncaminhamentoAction(p: { cicloId: string; paraSector: string | null; motivo: string; avisarCliente: boolean }) {
  return rodar((c) => cmd.pedirEncaminhamento(c, p));
}

export async function decidirPedidoAction(p: { pedidoId: string; aprovar: boolean; sectorCode: string | null; nota: string }) {
  return rodar((c) => cmd.decidirPedido(c, p));
}

export async function transferirAction(cicloId: string, paraUserId: string) {
  return rodar((c) => cmd.transferir(c, cicloId, paraUserId));
}

export async function encerrarAction(p: Parameters<typeof cmd.encerrar>[1]) {
  return rodar(async (c) => {
    await cmd.encerrar(c, p);
    // A nota da Avaliação (Conversas) sai depois da resposta (02/12/2026,
    // MIG-967): quem encerrou não espera a IA. Era a rotina externa do Chatwoot.
    after(() => avaliarAoEncerrar(c.ctx.tenantId, p.cicloId));
  });
}

export async function vincularContatoAction(
  p: { cicloId: string } & ({ tipo: "CLIENTE"; companyId: string } | { tipo: "NOVO" })
) {
  return rodar((c) => cmd.vincularContato(c, p));
}

/** As empresas para o "Quem é?". Falha devolve lista vazia, e a tela avisa. */
export async function empresasParaVincularAction() {
  try {
    const c = await contexto();
    return await empresasParaVincular(c);
  } catch {
    return [];
  }
}

/** O cursor que veio do navegador, conferido: data válida e id. */
function cursorConferido(cursor: { em: string; id: string } | null | undefined): { em: Date; id: string } | null {
  const em = new Date(cursor?.em ?? Number.NaN);
  if (Number.isNaN(em.getTime()) || typeof cursor?.id !== "string" || !cursor.id) return null;
  return { em, id: cursor.id };
}

/** O "Carregar mensagens anteriores" da conversa aberta (18/12/2026, MEL-1480). Só leitura. */
export async function mensagensAnterioresAction(
  cicloId: string,
  cursor: { em: string; id: string }
): Promise<{ ok: true; mensagens: MensagemDoAtendimento[]; temAnteriores: boolean } | { ok: false; erro: string }> {
  const conferido = cursorConferido(cursor);
  if (!conferido || typeof cicloId !== "string") return { ok: false, erro: "Não deu para saber de onde continuar. Recarregue a conversa." };
  try {
    const r = await mensagensAnterioresDoAtendimento(await contexto(), cicloId, conferido);
    return r ? { ok: true, ...r } : { ok: false, erro: "Conversa não encontrada." };
  } catch (err) {
    return { ok: false, erro: err instanceof Error ? err.message : "Não deu certo. Tente de novo." };
  }
}

/** O "Carregar mais" das encerradas, no pé da lista (18/12/2026, MEL-1480). Só leitura. */
export async function maisEncerradasAction(
  cursor: CursorDasEncerradas
): Promise<{ ok: true; cartoes: CartaoDaLista[]; proximo: CursorDasEncerradas | null } | { ok: false; erro: string }> {
  const conferido = cursorConferido(cursor);
  if (!conferido) return { ok: false, erro: "Não deu para saber de onde continuar. Recarregue a página." };
  try {
    return { ok: true, ...(await maisEncerradas(await contexto(), conferido)) };
  } catch (err) {
    return { ok: false, erro: err instanceof Error ? err.message : "Não deu certo. Tente de novo." };
  }
}

// ─── Configurações ───────────────────────────────────────────────────────────

export async function salvarConfiguracaoAction(p: Parameters<typeof cmd.salvarConfiguracao>[1]) {
  return rodar((c) => cmd.salvarConfiguracao(c, p));
}

/** O Horário do canal do Recrutamento (08/12/2026, MEL-1211): só a linha desse canal. */
export async function salvarConfiguracaoDoRecrutamentoAction(p: Parameters<typeof cmd.salvarConfiguracaoDoRecrutamento>[1]) {
  return rodar((c) => cmd.salvarConfiguracaoDoRecrutamento(c, p));
}

// O `canal` das actions abaixo (08/12/2026, MEL-1211) passa por `lerCanal`: o
// que não for "recrutamento" é o escritório, como antes.

export async function criarDesfechoAction(label: string, canal?: string) {
  return rodar((c) => cmd.criarDesfecho(c, label, lerCanal(canal)));
}

export async function editarDesfechoAction(id: string, p: { label?: string; ativo?: boolean }) {
  return rodar((c) => cmd.editarDesfecho(c, id, p));
}

export async function reordenarDesfechosAction(ids: string[], canal?: string) {
  return rodar((c) => cmd.reordenarDesfechos(c, ids, lerCanal(canal)));
}

export async function salvarMensagemPadraoAction(p: { id: string | null; titulo: string; sectorCode: string | null; texto: string; ativo: boolean }, canal?: string) {
  return rodar((c) => cmd.salvarMensagemPadrao(c, p, lerCanal(canal)));
}

export async function removerMensagemPadraoAction(id: string) {
  return rodar((c) => cmd.removerMensagemPadrao(c, id));
}

// ─── Modelos da Meta e convite para o portal (11/11/2026) ────────────────────

export async function retomarConversaAction(cicloId: string, modeloId: string, preenchidos: string[]) {
  return rodar((c) => midia.retomarConversa(c, cicloId, modeloId, preenchidos));
}

export async function convidarParaOPortalAction(p: { cicloId: string; nome: string; email: string }) {
  return rodar((c) => midia.convidarParaOPortal(c, p));
}

export async function salvarModeloAction(p: { id: string | null; rotulo: string; nomeNaMeta: string; idioma: string; texto: string; ativo: boolean }, canal?: string) {
  return rodar((c) => midia.salvarModelo(c, p, lerCanal(canal)));
}

export async function removerModeloAction(id: string) {
  return rodar((c) => midia.removerModelo(c, id));
}

// ─── Iniciar conversa, pedir para assumir, tirar da conversa (13/11/2026) ────

/** Os contatos para "Nova conversa". Falha devolve lista vazia, e a tela avisa. */
export async function buscarContatosAction(termo: string) {
  try {
    const c = await contexto();
    return await contato.buscarContatos(c, termo);
  } catch (err) {
    console.error("[atendimento:busca]", err);
    return [];
  }
}

export async function iniciarConversaAction(contatoId: string): Promise<{ ok: true; cicloId: string } | { ok: false; erro: string }> {
  try {
    const c = await contexto();
    const cicloId = await contato.iniciarConversa(c, contatoId);
    revalidatePath("/atendimento", "layout");
    return { ok: true, cicloId };
  } catch (err) {
    return { ok: false, erro: err instanceof Error ? err.message : "Não deu certo. Tente de novo." };
  }
}

export async function pedirParaAssumirAction(cicloId: string) {
  return rodar((c) => contato.pedirParaAssumir(c, cicloId));
}

export async function decidirPedidoDeAssumirAction(cicloId: string, aceitar: boolean) {
  return rodar((c) => contato.decidirPedidoDeAssumir(c, cicloId, aceitar));
}

export async function tirarDaConversaAction(cicloId: string, motivo: string) {
  return rodar((c) => contato.tirarDaConversa(c, cicloId, motivo));
}
