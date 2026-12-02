// As seções do detalhe da tarefa que recolhem (02/12/2026, melhoria-988, a
// partir do CHA-23 do Societário). Decisão do Kauan: seção com conteúdo abre
// aberta, como no Trello, que mostra tudo de uma vez; seção vazia abre fechada,
// com o "+ Adicionar" na linha; e o navegador lembra, por tarefa, o que a
// pessoa recolheu ou abriu. É exceção à regra de 08/10/2026 (recolhível começa
// fechado), por ser o conteúdo principal da tela.
//
// Regra pura: o armazenamento entra por parâmetro, para o teste.

export const SECOES_DA_TAREFA = ["campos", "descricao", "subatividades", "relacionadas", "checklist", "anexos", "horas"] as const;

export type SecaoDaTarefa = (typeof SECOES_DA_TAREFA)[number];

/** O mínimo do `localStorage` que a lembrança usa. */
export type Armazenamento = Pick<Storage, "getItem" | "setItem" | "removeItem">;

const PREFIXO = "connect:tarefa:secao:";
const ORDEM = "connect:tarefa:secoes:ordem";
/** Quantas tarefas o navegador lembra; a mais antiga sai primeiro. */
export const TAREFAS_LEMBRADAS = 300;

function chave(itemId: string, secao: SecaoDaTarefa): string {
  return `${PREFIXO}${itemId}:${secao}`;
}

/** Aberta ao abrir a tarefa: a lembrança vence; sem ela, aberta se tem conteúdo. */
export function abertaAoAbrir(temConteudo: boolean, lembrada: string | null): boolean {
  if (lembrada === "1") return true;
  if (lembrada === "0") return false;
  return temConteudo;
}

/** "1" (aberta), "0" (recolhida) ou nulo (a pessoa não mexeu). */
export function lerSecao(armazenamento: Armazenamento | null, itemId: string, secao: SecaoDaTarefa): string | null {
  if (!armazenamento) return null;
  try {
    const v = armazenamento.getItem(chave(itemId, secao));
    return v === "1" || v === "0" ? v : null;
  } catch {
    return null;
  }
}

function lerOrdem(armazenamento: Armazenamento): string[] {
  try {
    const v = JSON.parse(armazenamento.getItem(ORDEM) ?? "[]");
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/**
 * Grava o aberto/fechado da seção e põe a tarefa na frente da fila; as que
 * passam de `TAREFAS_LEMBRADAS` saem, com todas as seções delas.
 */
export function gravarSecao(armazenamento: Armazenamento | null, itemId: string, secao: SecaoDaTarefa, aberta: boolean): void {
  if (!armazenamento) return;
  try {
    armazenamento.setItem(chave(itemId, secao), aberta ? "1" : "0");
    const ordem = [itemId, ...lerOrdem(armazenamento).filter((id) => id !== itemId)];
    for (const velha of ordem.slice(TAREFAS_LEMBRADAS)) {
      for (const s of SECOES_DA_TAREFA) armazenamento.removeItem(chave(velha, s));
    }
    armazenamento.setItem(ORDEM, JSON.stringify(ordem.slice(0, TAREFAS_LEMBRADAS)));
  } catch {
    // Sem armazenamento (cheio ou bloqueado): vale só nesta visita.
  }
}
