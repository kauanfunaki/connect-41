import { AsyncLocalStorage } from "node:async_hooks";

// A chamada da API com a chave do escritório em curso (08/12/2026, fase 2 da API,
// FUN-1217, decisão B do FUN-1151): "a escrita vai para a audit_logs como as
// telas gravam, com a chave e o requestId no registro". A escrita passa pelos
// mesmos comandos das telas (abrir o chamado, guardar o arquivo), que gravam a
// Auditoria lá dentro; em vez de passar a chave por todos eles, o `logAudit` lê
// daqui a chave e o requestId da chamada e os põe nos detalhes da linha.
//
// Sem banco e sem Next: só o armazenamento da chamada.

export type ChamadaEmCurso = { chaveId: string; chaveNome: string; requestId: string };

const armazenamento = new AsyncLocalStorage<ChamadaEmCurso>();

/** Roda `fn` com a chamada em curso: o que ela gravar na Auditoria leva a chave e o requestId. */
export function comChamadaEmCurso<T>(chamada: ChamadaEmCurso, fn: () => Promise<T>): Promise<T> {
  return armazenamento.run(chamada, fn);
}

/** A chamada da API em curso, ou `null` fora dela (a tela, o agendador). */
export function chamadaEmCurso(): ChamadaEmCurso | null {
  return armazenamento.getStore() ?? null;
}

/** Os detalhes que a linha da Auditoria ganha: o nome e o id da chave, e o requestId. */
export function detalhesDaChamada(c: ChamadaEmCurso): { chaveApi: string; chaveApiId: string; requestId: string } {
  return { chaveApi: c.chaveNome, chaveApiId: c.chaveId, requestId: c.requestId };
}
