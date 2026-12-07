"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { contexto } from "@/lib/chamados/contexto";
import { criarRascunho, salvarRascunho, enviarRascunho, excluirRascunho, alterar, comentar } from "@/lib/chamados/comandos";
import { triarChamado } from "@/lib/chamados/triagem-servidor";
import { motivoDaFalha } from "@/lib/chamados/falhaDaIa";
import { salvarCategoria, salvarPoliticas, salvarRegua } from "@/lib/chamados/configuracao";
import { removerAnexoRascunho } from "@/lib/chamados/anexos";
import { salvarRegraDoEscritorio, salvarSetores } from "@/lib/chamados/configuracao";
import { endereco } from "@/lib/enderecoCurto";

async function executar<T>(fn: () => Promise<T>) {
  try { const valor = await fn(); revalidatePath("/chamados", "layout"); return { ok: true as const, valor }; }
  catch (err) { return { ok: false as const, error: err instanceof Error ? err.message : "Não foi possível concluir. Tente novamente." }; }
}
export async function iniciar() { return executar(async () => criarRascunho(await contexto())); }
export async function guardar(id: string, version: number, input: unknown) { return executar(async () => salvarRascunho(await contexto(), id, version, input)); }
export async function descartar(id: string) { return executar(async () => excluirRascunho(await contexto(), id)); }
export async function mudar(id: string, version: number, operacao: string, valor: unknown) { return executar(async () => alterar(await contexto(), id, version, operacao, valor)); }
export async function responder(id: string, version: number, input: unknown) { return executar(async () => comentar(await contexto(), id, version, input)); }
/** Os prazos das quatro prioridades, com um Salvar só (02/12/2026, melhoria-964). */
export async function prazos(input: unknown) { return executar(async () => salvarPoliticas(await contexto(), input)); }
// A régua do chamado (02/12/2026, funcionalidade-980).
export async function regua(input: unknown) { return executar(async () => salvarRegua(await contexto(), input)); }
/** Cria ou edita uma categoria, pelo painel da aba Categorias (02/12/2026, melhoria-964). */
export async function categoria(input: unknown) { return executar(async () => salvarCategoria(await contexto(), input)); }
/** Os setores que administram os chamados (12/11/2026): só o administrador do escritório. */
export async function setoresQueAdministram(input: unknown) { return executar(async () => salvarSetores(await contexto(), input)); }
/** Quem abre e quem vê os chamados (04/12/2026, FUN-1071): só o administrador do escritório. */
export async function acessoDosChamados(input: unknown) { return executar(async () => salvarRegraDoEscritorio(await contexto(), input)); }
export async function retirarAnexo(draftId: string, id: string, version: number) { return executar(async () => removerAnexoRascunho(await contexto(), draftId, id, version)); }
/**
 * Abre o chamado na hora, em "Aguardando triagem" (10/11/2026), e agenda a
 * triagem para depois da resposta: quem abriu vai direto para a tela do
 * chamado. Um segundo envio do mesmo rascunho devolve o mesmo chamado, e a
 * triagem repetida não faz nada (`triarChamado` reserva a vez).
 *
 * `abertura` (16/11/2026, funcionalidade-702): o que a pessoa aprovou na
 * revisão antes de abrir — a categoria e as respostas às perguntas da IA.
 * Sem ela, o chamado abre como foi escrito, e a triagem classifica.
 */
export async function abrirChamado(id: string, version: number, abertura?: unknown) {
  return executar(async () => {
    const c = await contexto();
    const { ticketId, numero } = await enviarRascunho(c, id, version, abertura);
    const tenantId = c.ctx.tenantId;
    after(async () => {
      try { await triarChamado(tenantId, ticketId); } // nosemgrep: ajinabraham.njsscan.generic.error_disclosure.generic_error_disclosure — o erro vai só para o log do servidor (MEL-1032)
      catch (err) { console.error(`[chamados] triagem do chamado ${ticketId} (escritório ${tenantId}) não terminou; o motor de alertas retoma: ${motivoDaFalha(err)}`); }
    });
    // A tela vai ao endereço curto do chamado, /chamados/chamado-45 (10/11/2026, pedido do Kauan).
    return { ticketId, endereco: endereco("chamado", numero) };
  });
}
