// O que a tela do eSocial chama de cada coisa (09/12/2026, MEL-1280, escolhas
// E1, E2 e E5 da página de opções do DP). Regra pura, sem banco: a página, os
// testes e quem monta link para cá (a ficha da pessoa, o Painel do DP) leem.

import { NOME_DO_EVENTO, type TipoDeEvento } from "@/lib/dp2/esocial/leiaute";

/**
 * O nome curto do evento, para botão, fila e filtro (E5): o nome primeiro e o
 * código depois, "Afastamento · S-2230". Era só o código ("Gerar S-2230").
 */
const NOME_CURTO: Partial<Record<TipoDeEvento, string>> = {
  "S-1000": "Empregador",
  "S-1200": "Remuneração",
  "S-1280": "Informações complementares",
  "S-1299": "Fechamento dos periódicos",
  "S-2210": "CAT",
  "S-2220": "ASO",
  "S-2300": "Início sem vínculo",
  "S-2306": "Alteração sem vínculo",
  "S-2190": "Registro preliminar",
  "S-2231": "Cessão",
  "S-3000": "Exclusão",
  "S-1070": "Processo",
};

export function nomeDoEvento(tipo: string): string {
  const nome = NOME_CURTO[tipo as TipoDeEvento] ?? NOME_DO_EVENTO[tipo as TipoDeEvento];
  return nome ? `${nome} · ${tipo}` : tipo;
}

/** Um não periódico da aba Gerar: abre a janela `?gerar=`. */
export type EventoDoCatalogo = {
  /** O valor de `?gerar=`. */
  chave: string;
  nome: string;
  /** "S-2230", ou "S-2500/S-2501". */
  codigo: string;
  descricao: string;
  /** Pede um colaborador: o `?pessoa=` da ficha chega escolhido. */
  daPessoa: boolean;
};

/** Os não periódicos, na ordem do menu (E2). O S-2200 sai da linha do trabalhador, na aba Gerar. */
/** O evento na lista da aba Gerar, com o endereço da janela e o motivo de estar apagado. */
export type ItemDoGerar = {
  chave: string;
  titulo: string;
  descricao: string;
  href: string;
  /** O motivo de o evento não se gerar agora ("Ninguém desligado com contrato"): o item aparece apagado, com ele. */
  desabilitado?: string;
};

export const EVENTOS_DO_CATALOGO: readonly EventoDoCatalogo[] = [
  { chave: "S-2206", nome: "Alteração contratual", codigo: "S-2206", descricao: "Salário, cargo, horário (S-2306 para sócio, autônomo e estagiário)", daPessoa: true },
  { chave: "S-2230", nome: "Afastamento", codigo: "S-2230", descricao: "Doença, acidente, licença", daPessoa: true },
  { chave: "S-2298", nome: "Reintegração", codigo: "S-2298", descricao: "Volta de quem foi desligado, por decisão judicial ou anistia", daPessoa: true },
  { chave: "S-2399", nome: "Término sem vínculo", codigo: "S-2399", descricao: "Fim do sócio, autônomo ou estagiário", daPessoa: true },
  { chave: "S-2220", nome: "ASO", codigo: "S-2220", descricao: "Exame do trabalho: admissional, periódico, demissional", daPessoa: true },
  { chave: "S-2240", nome: "Condições ambientais", codigo: "S-2240", descricao: "Agentes nocivos do posto de trabalho", daPessoa: true },
  { chave: "S-2210", nome: "CAT", codigo: "S-2210", descricao: "Comunicação de acidente de trabalho", daPessoa: true },
  { chave: "S-1070", nome: "Processo", codigo: "S-1070", descricao: "Processo administrativo ou judicial da empresa", daPessoa: false },
  { chave: "S-2190", nome: "Registro preliminar", codigo: "S-2190", descricao: "A admissão no prazo, antes do cadastro completo", daPessoa: true },
  { chave: "S-2231", nome: "Cessão", codigo: "S-2231", descricao: "Cessão ou exercício em outro órgão", daPessoa: true },
  { chave: "S-2500", nome: "Processo trabalhista", codigo: "S-2500", descricao: "O processo ou o acordo na CCP", daPessoa: true },
  { chave: "S-2501", nome: "Tributos do processo trabalhista", codigo: "S-2501", descricao: "No mês do pagamento da parcela, depois do S-2500", daPessoa: true },
];

export function eventoDoCatalogo(chave: string | undefined): EventoDoCatalogo | null {
  return EVENTOS_DO_CATALOGO.find((e) => e.chave === chave) ?? null;
}

// ─── A fila (E1) ────────────────────────────────────────────────────────────

/** O recorte da fila pela situação (`?situacao=`), nos cartões da faixa. Sem ele, todos. */
export type RecorteDaFila = "prontos" | "pendencia" | "enviados" | "rejeitados";

export const SITUACOES_DO_RECORTE: Record<RecorteDaFila, readonly string[]> = {
  prontos: ["PRONTO"],
  pendencia: ["PENDENCIA"],
  // O que já saiu: esperando retorno, aceito e os que um evento posterior mudou.
  // TESTE: enviado no outro ambiente antes da troca (FUN-1353).
  enviados: ["ENVIADO", "ACEITO", "RETIFICADO", "EXCLUIDO", "REABERTO", "TESTE"],
  rejeitados: ["REJEITADO"],
};

export function recorteDaFila(valor: string | undefined): RecorteDaFila | null {
  return valor && valor in SITUACOES_DO_RECORTE ? (valor as RecorteDaFila) : null;
}

/** As abas da tela (`?aba=`). A fila é o padrão. */
export type AbaDoEsocial = "fila" | "pendencias" | "gerar";

export function abaDoEsocial(valor: string | undefined): AbaDoEsocial {
  return valor === "pendencias" || valor === "gerar" ? valor : "fila";
}

/**
 * O endereço da tela com os parâmetros de agora trocados (`null` tira). A
 * empresa vai junto quando veio. As janelas de um passo só (`enviar`,
 * `converter`) não passam adiante: só entram quando a troca as pede.
 */
export function enderecoDoEsocial(atual: Record<string, string | undefined>, troca: Record<string, string | null>): string {
  const q = new URLSearchParams();
  // A página da fila (18/12/2026, MEL-1480) segue nas janelas e volta à primeira quando o recorte muda.
  const mudaORecorte = ["aba", "situacao", "tipo", "pessoa"].some((k) => k in troca);
  for (const chave of ["empresa", "aba", "situacao", "tipo", "pessoa", "pagina", "gerar", "converter", "enviar"]) {
    const deAgora = chave === "converter" || chave === "enviar" || (chave === "pagina" && mudaORecorte) ? undefined : atual[chave];
    const v = chave in troca ? troca[chave] : deAgora;
    if (v) q.set(chave, v);
  }
  if (q.get("aba") === "fila") q.delete("aba");
  const s = q.toString();
  return s ? `/dp/esocial?${s}` : "/dp/esocial";
}
