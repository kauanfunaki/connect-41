// Conversa do chamado como uma linha do tempo só (26/10/2026): mensagens,
// arquivos e eventos em ordem. Compartilhado com o navegador; não importa o banco.
import { formatInstantDateTime, formatarNumero } from "@/lib/format";
import { ROTULOS, ROTULOS_EXISTENTE, ROTULOS_PRIORIDADE, textoDaTriagem, triagemSchema, type Prioridade, type Status } from "./regras";
import { ROTULOS_EVENTO } from "./eventos";
import { descreverEventoDoTeste } from "./teste";
import { TEXTO_DO_AVISO, type AvisoDoPrazo } from "./sla";

type Quando = Date | string;
export type MensagemDaLinha = { id: string; authorId: string; body: string; internal: boolean; createdAt: Quando };
export type AnexoDaLinha = { id: string; fileName: string; mimeType: string; sizeBytes: number; internal: boolean; commentId: string | null; uploadedById: string; createdAt: Quando };
export type EventoDaLinha = { id: string; type: string; actorId: string | null; data: unknown; internal: boolean; createdAt: Quando };
export type ItemDaLinha =
  | { tipo: "mensagem"; id: string; quando: Date; mensagem: MensagemDaLinha; anexos: AnexoDaLinha[] }
  | { tipo: "anexo"; id: string; quando: Date; anexo: AnexoDaLinha }
  | { tipo: "evento"; id: string; quando: Date; evento: EventoDaLinha };

// "comment" e "attachment" só repetiriam a mensagem e o arquivo, que já estão na linha.
const ESPELHOS = new Set(["comment", "attachment"]);
export function montarLinhaDoTempo({ mensagens, anexos, eventos }: { mensagens: MensagemDaLinha[]; anexos: AnexoDaLinha[]; eventos: EventoDaLinha[] }): ItemDaLinha[] {
  const daMensagem = new Map<string, AnexoDaLinha[]>();
  for (const a of anexos) if (a.commentId && mensagens.some(m => m.id === a.commentId)) daMensagem.set(a.commentId, [...daMensagem.get(a.commentId) ?? [], a]);
  const itens: ItemDaLinha[] = [
    ...mensagens.map(m => ({ tipo: "mensagem" as const, id: m.id, quando: new Date(m.createdAt), mensagem: m, anexos: daMensagem.get(m.id) ?? [] })),
    ...anexos.filter(a => !a.commentId || !daMensagem.has(a.commentId)).map(a => ({ tipo: "anexo" as const, id: a.id, quando: new Date(a.createdAt), anexo: a })),
    ...eventos.filter(e => !ESPELHOS.has(e.type)).map(e => ({ tipo: "evento" as const, id: e.id, quando: new Date(e.createdAt), evento: e })),
  ];
  return itens.sort((a, b) => a.quando.getTime() - b.quando.getTime() || a.id.localeCompare(b.id));
}

export type EventoNaLinha = Extract<ItemDaLinha, { tipo: "evento" }>;
export type BlocoDaLinha = { tipo: "item"; item: ItemDaLinha } | { tipo: "eventos"; id: string; eventos: EventoNaLinha[] };
/**
 * A conversa com os eventos recolhidos (18/11/2026, melhoria-782): dois ou mais
 * eventos seguidos viram um bloco ("3 alterações") que abre; um evento sozinho,
 * as mensagens e os arquivos ficam como estão. `soMensagens` tira os eventos e
 * deixa mensagens e arquivos.
 */
export function agruparLinha(itens: ItemDaLinha[], { soMensagens = false }: { soMensagens?: boolean } = {}): BlocoDaLinha[] {
  const blocos: BlocoDaLinha[] = [];
  let seguidos: EventoNaLinha[] = [];
  const fechar = () => {
    if (seguidos.length === 1) blocos.push({ tipo: "item", item: seguidos[0] });
    else if (seguidos.length > 1) blocos.push({ tipo: "eventos", id: `eventos-${seguidos[0].id}`, eventos: seguidos });
    seguidos = [];
  };
  for (const item of itens) {
    if (item.tipo === "evento") { if (!soMensagens) seguidos.push(item); continue; }
    fechar(); blocos.push({ tipo: "item", item });
  }
  fechar();
  return blocos;
}
/** O nome do bloco recolhido: "3 alterações", "2 alterações internas" quando todas são só da equipe. */
export function rotuloDoBloco(eventos: Pick<EventoDaLinha, "internal">[]): string {
  const internas = eventos.every(e => e.internal);
  return `${eventos.length} ${eventos.length === 1 ? "alteração" : "alterações"}${internas ? eventos.length === 1 ? " interna" : " internas" : ""}`;
}

const corrigiu = (quem: string, campos: unknown) => {
  const quais = Array.isArray(campos) ? campos.filter((c): c is string => typeof c === "string") : [];
  return { texto: `${quem} corrigiu o chamado concluído${quais.length ? `: ${quais.join(", ")}` : ""}` };
};
const lista = (ids: unknown, nome: (id: string) => string) => Array.isArray(ids) ? ids.filter((v): v is string => typeof v === "string").map(nome).join(", ") : null;
/**
 * Quem fez e o quê, numa frase: "Ana alterou a situação para Em andamento".
 * `quemAgiu` troca só o sujeito da frase (a lista dos chamados diz "Suporte",
 * não o nome); as pessoas citadas depois dele seguem pelo nome.
 */
export function descreverEvento(e: Pick<EventoDaLinha, "type" | "actorId" | "data">, nome: (id: string) => string, quemAgiu?: string): { texto: string; detalhe?: string } {
  const quem = quemAgiu ?? (e.actorId ? nome(e.actorId) : "O Connect"), d = (e.data ?? {}) as Record<string, unknown>;
  switch (e.type) {
    case "created": return { texto: `${quem} abriu o chamado${d.semAnalise ? " sem a revisão da IA" : ""}` };
    // A solução ou o motivo do encerramento vêm como detalhe (02/12/2026, funcionalidade-980).
    // Reabrir pela equipe (03/12/2026, FUN-1008): o motivo da lista, ou o texto do "Outro".
    case "status": if (d.reaberto) return { texto: `${quem} reabriu o chamado${d.estavaFechado ? " fechado" : ""}`, ...(typeof d.motivo === "string" && d.motivo ? { detalhe: `Motivo: ${d.motivo}` } : {}) };
      return { texto: d.to === "RESOLVIDO" && typeof d.solucao === "string" ? `${quem} resolveu o chamado` : d.to === "CANCELADO" && typeof d.motivo === "string" ? `${quem} cancelou o chamado` : `${quem} alterou a situação para ${ROTULOS[d.to as Status] ?? "outra situação"}`, ...(typeof d.solucao === "string" && d.solucao ? { detalhe: `Solução: ${d.solucao}` } : typeof d.motivo === "string" && d.motivo ? { detalhe: `Motivo: ${d.motivo}` } : {}) };
    case "assignees": {
      if (d.assumiu) return { texto: `${quem} assumiu o chamado` };
      const nomes = lista(d.userIds, nome);
      // Concluído sem responsável (03/12/2026, MEL-1006): quem concluiu, ou quem entregou para teste, fica.
      if (d.aoConcluir && nomes) return { texto: `${nomes} ficou como responsável: o chamado foi concluído sem ninguém atribuído` };
      return { texto: nomes === null ? `${quem} alterou os responsáveis` : nomes ? `${quem} definiu os responsáveis: ${nomes}` : `${quem} retirou todos os responsáveis` };
    }
    case "participants": {
      const nomes = lista(d.userIds, nome);
      return { texto: nomes === null ? `${quem} alterou os participantes` : nomes ? `${quem} definiu os participantes: ${nomes}` : `${quem} retirou os participantes adicionais` };
    }
    case "priority": return { texto: `${quem} alterou a prioridade para ${ROTULOS_PRIORIDADE[d.priority as Prioridade] ?? "outra prioridade"}` };
    case "checklist": return { texto: `${quem} atualizou o checklist` };
    case "deadline": return { texto: typeof d.prazo === "string" ? `${quem} ajustou o prazo de resolução para ${formatInstantDateTime(new Date(d.prazo))}` : `${quem} ajustou o prazo de resolução`, ...(typeof d.motivo === "string" && d.motivo ? { detalhe: d.motivo } : {}) };
    case "queue": return { texto: typeof d.posicao === "number" ? `${quem} moveu o chamado para a posição ${d.posicao} da fila` : `${quem} mudou a posição na fila` };
    case "approval": return { texto: d.aprovado ? `${quem} aprovou o chamado` : `${quem} recusou o chamado` };
    case "reopen_requested": return { texto: `${quem} pediu a reabertura` };
    case "reopen_decided": return { texto: d.aprovado ? `${quem} aceitou a reabertura` : `${quem} recusou a reabertura` };
    case "sla": return { texto: TEXTO_DO_AVISO[d.tipo as AvisoDoPrazo] ?? "O prazo de atendimento venceu" };
    // A correção do concluído (03/12/2026, MEL-1007) diz o que mudou.
    case "category": return d.corrigido ? corrigiu(quem, d.campos) : { texto: d.aoResolver ? `${quem} corrigiu a categoria ao resolver` : `${quem} alterou a categoria` };
    case "details": return d.corrigido ? corrigiu(quem, d.campos) : { texto: `${quem} atualizou os dados do chamado` };
    // A régua (02/12/2026, funcionalidade-980).
    case "lembrete": return { texto: `Lembrete ${d.n === 2 ? "2" : "1"} enviado a quem pediu${typeof d.encerraEm === "string" ? `: encerra em ${d.encerraEm} sem resposta` : ""}` };
    case "fechado": return { texto: `O chamado foi fechado: passaram ${typeof d.dias === "number" ? d.dias : 3} dias úteis da resolução sem resposta` };
    case "setor": {
      // Os tipos de envio (16/11/2026, funcionalidade-709); o evento antigo, sem tipo, segue como "redirecionou".
      const de = typeof d.fromLabel === "string" ? ` de ${d.fromLabel}` : "", para = typeof d.toLabel === "string" ? d.toLabel : "outro setor";
      const detalhe = typeof d.motivo === "string" && d.motivo ? { detalhe: d.motivo } : {};
      if (d.pelaTriagem) return { texto: `A triagem automática enviou o chamado para ${para}` };
      if (d.tipo === "continuar") return { texto: `${quem} encaminhou o chamado${de} para ${para} continuar`, ...detalhe };
      if (d.tipo === "corrigir") return { texto: `${quem} corrigiu o setor do chamado${de} para ${para}`, ...detalhe };
      return { texto: `${quem} redirecionou o chamado${de} para ${para}`, ...detalhe };
    }
    case "triagem": {
      const t = triagemSchema.safeParse(d);
      if (!t.success) return { texto: "A triagem automática terminou" };
      const { existente, categoria, confirmadaPorQuemAbriu: confirmada } = t.data;
      if (existente) return { texto: `A triagem automática encontrou no Orquestrador o ${ROTULOS_EXISTENTE[existente.tipo]} ${existente.nome}${categoria ? confirmada ? ` e manteve a categoria ${categoria}, confirmada por quem abriu` : ` e classificou o chamado em ${categoria}` : " e deixou a classificação para a equipe"}`, ...(existente.reason ? { detalhe: existente.reason } : {}) };
      if (categoria) return { texto: confirmada ? `A triagem manteve a categoria ${categoria}, confirmada por quem abriu` : `A triagem automática classificou o chamado em ${categoria}` };
      return { texto: "A triagem automática deixou o chamado para a equipe classificar", detalhe: textoDaTriagem(t.data) };
    }
    // O período de teste (26/11/2026, funcionalidade-853).
    case "teste": return descreverEventoDoTeste(d, quem);
    default: return { texto: `${quem} · ${ROTULOS_EVENTO[e.type] ?? "Atualização"}` };
  }
}

export function tamanhoDoArquivo(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${formatarNumero(bytes / 1024 / 1024, 1)} MB`;
}
