// A data em que a tarefa foi concluída (17/12/2026, FUN-1430).
//
// A coluna do tipo DONE é a concluída. Quem grava `stageId` grava junto esta
// data, na mesma escrita: entrar na concluída marca, sair limpa, e trocar uma
// coluna concluída por outra mantém a data que já estava. Antes a conclusão era
// lida do `updatedAt`, que muda a cada comentário ou etiqueta: uma tarefa
// entregue em novembro e editada em dezembro contava como de dezembro.

export function conclusaoPelaColuna(tipoDaColuna: string, antes: Date | null = null, agora = new Date()): { concludedAt: Date | null } {
  return { concludedAt: tipoDaColuna === "DONE" ? antes ?? agora : null };
}

/** Quando terminou. A tarefa concluída sem a data (carga, demonstração) vale pela última edição, como antes. */
export function dataDaConclusao(t: { concludedAt: Date | null; updatedAt: Date }, tipoDaColuna: string): Date | null {
  return tipoDaColuna === "DONE" ? t.concludedAt ?? t.updatedAt : null;
}
