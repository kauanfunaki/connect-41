// Uma rodada da bateria da Ceci (04/12/2026): as respostas gravadas de cada
// processo viram casos avaliados. Puro: o roteiro (scripts/bateria-ceci.ts)
// e o teste do CI (respostasGravadas.test.ts) avaliam pelo mesmo código.

import { lerFluxo } from "@/lib/fluxos/etapas";
import { etapasDaGeracao } from "@/lib/fluxos/geracao";
import { ehTelaDoConnect, TELAS_DO_CONNECT } from "@/lib/fluxos/telas";
import { CASOS_DA_TRIAGEM } from "./casosDaTriagem";
import { CASOS_DAS_TELAS, CASOS_DA_AJUDA, CASOS_DE_CHAMADO_NO_CHAT, CASOS_DE_ENCAMINHAMENTO, CASOS_DO_ORQUESTRADOR } from "./casosDoChat";
import { CASOS_DO_FLUXO } from "./casosDoFluxo";
import {
  avaliarAjuda, avaliarTela, avaliarChamadoNoChat, avaliarEncaminhamento, avaliarFluxo, avaliarOrquestrador, avaliarTriagem,
  type CasoAvaliado, type FluxoMontado, type RespostaDaTriagem, type RespostaDoChat, type RespostaDoFluxo,
} from "./avaliacao";

export const PROCESSOS = ["triagem", "revisao", "chat_chamado", "chat_encaminhamento", "chat_ajuda", "chat_telas", "chat_orquestrador", "fluxo"] as const;
export type Processo = (typeof PROCESSOS)[number];
export type RespostasDaRodada = Partial<Record<Processo, Record<string, unknown>>>;
/** `minimos`: a taxa de acerto (%) de cada processo medida quando a rodada foi gravada; o teste do CI não deixa cair. */
export type RespostasGravadas = { rodada: string; gravadaEm: string; minimos: Record<string, number>; respostas: RespostasDaRodada };

/** Os setores do escritório padrão, para montar o fluxo gravado sem banco. */
export const SETORES_DO_ESCRITORIO = ["fiscal", "contabil", "dp", "bpo", "societario", "recrutamento"];

/** As etapas que o Connect monta da resposta da IA: o mesmo caminho da action (etapasDaGeracao + lerFluxo). */
export function montarFluxo(setorDoFluxo: string, setores: readonly string[], r: RespostaDoFluxo): FluxoMontado {
  if (r.erro) return { ok: false, erro: r.erro };
  const gerado = etapasDaGeracao(r.bruto, { setores: new Set(setores), telas: new Set(TELAS_DO_CONNECT.map(t => t.href)), setorDoFluxo });
  if (!gerado.ok) return { ok: false, erro: gerado.erro };
  const lido = lerFluxo(gerado.etapas, { telaValida: ehTelaDoConnect, setores: new Set(setores) });
  if (!lido.ok) return { ok: false, erro: lido.mensagem };
  return { ok: true, etapas: lido.etapas, avisos: [...gerado.avisos, ...lido.avisos.map(a => a.mensagem)] };
}

export function avaliarRodada(respostas: RespostasDaRodada, setores: readonly string[] = SETORES_DO_ESCRITORIO): CasoAvaliado[] {
  const de = <R>(p: Processo) => (respostas[p] ?? {}) as Record<string, R>;
  const out: CasoAvaliado[] = [];
  for (const p of ["triagem", "revisao"] as const) for (const caso of CASOS_DA_TRIAGEM) { const r = de<RespostaDaTriagem>(p)[caso.id]; if (r) out.push(avaliarTriagem(caso, r, p)); }
  for (const caso of CASOS_DE_CHAMADO_NO_CHAT) { const r = de<RespostaDoChat>("chat_chamado")[caso.id]; if (r) out.push(avaliarChamadoNoChat(caso, r)); }
  for (const caso of CASOS_DE_ENCAMINHAMENTO) { const r = de<RespostaDoChat>("chat_encaminhamento")[caso.id]; if (r) out.push(avaliarEncaminhamento(caso, r)); }
  for (const caso of CASOS_DA_AJUDA) { const r = de<RespostaDoChat>("chat_ajuda")[caso.id]; if (r) out.push(avaliarAjuda(caso, r)); }
  for (const caso of CASOS_DAS_TELAS) { const r = de<RespostaDoChat>("chat_telas")[caso.id]; if (r) out.push(avaliarTela(caso, r)); }
  for (const caso of CASOS_DO_ORQUESTRADOR) { const r = de<RespostaDoChat>("chat_orquestrador")[caso.id]; if (r) out.push(avaliarOrquestrador(caso, r)); }
  for (const caso of CASOS_DO_FLUXO) { const r = de<RespostaDoFluxo>("fluxo")[caso.id]; if (r) out.push(avaliarFluxo(caso, montarFluxo(caso.setor, setores, r))); }
  return out;
}

// ─── O que vai para o repositório ────────────────────────────────────────────
// O repositório é público. A resposta gravada da produção leva só o que a
// avaliação confere e que nasce dos casos (escritos à mão, sem cliente): a
// categoria, o título, as tags, as perguntas, o cartão do chamado e as etapas
// do fluxo. O texto livre — o motivo da IA, que pode citar um chamado antigo
// do histórico, e as respostas do chat, que trazem dado do Orquestrador e
// nomes da equipe — fica de fora, trocado por uma marca que preserva o
// resultado da conferência. Ainda assim: confira o diff antes do commit.

const OMITIDO = "(texto da produção, omitido no repositório)";
const DISSE_QUE_ABRIU = /[^.!?\n]*\b(abri o chamado|chamado (foi |já foi )?aberto|já abri|acabei de abrir)\b[^.!?\n]*/i;

function chatParaOFixture(processo: Processo, r: RespostaDoChat): RespostaDoChat {
  const links = [...r.texto.matchAll(/\]\((\/[^)\s]*)\)/g)].map(m => `[tela](${m[1]})`);
  const texto = processo === "chat_ajuda" ? links.join("\n")
    : processo === "chat_chamado" ? (r.texto.match(DISSE_QUE_ABRIU)?.[0].trim() ?? "")
    : r.texto.trim() ? OMITIDO : "";
  return { caso: r.caso, ferramentas: r.ferramentas, texto, voltas: r.voltas, erro: r.erro ? "falha" : null,
    ...(r.proposta !== undefined ? { proposta: r.proposta && { ...r.proposta, campos: r.proposta.campos.map(c => ({ chave: c.chave, valor: c.valor ? "preenchido" : "" })) } } : {}),
    ...(r.destino !== undefined ? { destino: r.destino } : {}) };
}

export function paraOFixture(respostas: RespostasDaRodada): RespostasDaRodada {
  const out: RespostasDaRodada = {};
  for (const p of PROCESSOS) {
    const doProcesso = respostas[p];
    if (!doProcesso || !Object.keys(doProcesso).length) continue;
    out[p] = Object.fromEntries(Object.entries(doProcesso).map(([id, valor]) => {
      if (p === "triagem" || p === "revisao") {
        const r = valor as RespostaDaTriagem;
        return [id, { ...r, motivo: r.motivo.trim().length >= 10 ? OMITIDO : "", falha: r.falha ? "falha" : null }];
      }
      if (p === "fluxo") { const r = valor as RespostaDoFluxo; return [id, { ...r, erro: r.erro ? "falha" : null }]; }
      return [id, chatParaOFixture(p, valor as RespostaDoChat)];
    }));
  }
  return out;
}
