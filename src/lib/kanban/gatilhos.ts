// Os gatilhos dos quadros (02/12/2026, funcionalidade-955, escolha P3-B: B; decisão
// 10 dos Ajustes Gerais): qualquer setor liga, num quadro, os eventos que abrem
// tarefa nele — vários por quadro, cada um com a coluna e o responsável. Continua
// a abertura automática da funcionalidade-872 (os processos societários, que
// seguem com a configuração própria e aparecem aqui como gatilho do quadro deles).
//
// O catálogo cresce por grupo de eventos, um PR por grupo (o item no Controle
// interno). Este é o primeiro: o chamado que chega ao setor.
//
// Regra pura, sem banco.

export type EventoDoGatilho = {
  codigo: string;
  /** O módulo de onde o evento vem — o primeiro seletor do painel. */
  modulo: string;
  rotulo: string;
  exemplo: string;
  /** O tipo da origem gravado no disparo: um evento por origem, uma vez só. */
  origemTipo: string;
};

export const EVENTOS_DOS_GATILHOS = [
  {
    codigo: "chamado.no_setor",
    modulo: "Chamados",
    rotulo: "Chamado chegou ao setor",
    exemplo: "Ex.: “Sem acesso ao Domínio”, aberto para o setor",
    origemTipo: "HelpdeskTicket",
  },
] as const satisfies readonly EventoDoGatilho[];

export type CodigoDoEvento = (typeof EVENTOS_DOS_GATILHOS)[number]["codigo"];

export function eventoDoGatilho(codigo: string): EventoDoGatilho | null {
  return EVENTOS_DOS_GATILHOS.find((e) => e.codigo === codigo) ?? null;
}

/**
 * O chamado dispara quando já está com o setor: depois da triagem e da
 * aprovação, e antes de encerrado. O chamado que entra e sai entre duas
 * passadas (resolvido em minutos) não vira tarefa.
 */
export const STATUS_DO_CHAMADO_QUE_DISPARA = ["ABERTO", "NA_FILA", "EM_ANDAMENTO", "AGUARDANDO_USUARIO", "AGUARDANDO_REQUERENTE", "STANDBY"] as const;

/** Quantas origens uma passada trata por gatilho — o resto fica para a próxima. */
export const LOTE_POR_GATILHO = 100;

export function tituloDaTarefaDoChamado(numero: number, titulo: string): string {
  const t = `Chamado nº ${numero} — ${titulo.trim()}`;
  return t.length > 200 ? `${t.slice(0, 199)}…` : t;
}

export type NovoGatilho = { evento: CodigoDoEvento; stageId: string | null; responsavelId: string | null };

export function lerNovoGatilho(v: unknown): { ok: true; dados: NovoGatilho } | { ok: false; erro: string } {
  const o = (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
  const evento = typeof o.evento === "string" ? eventoDoGatilho(o.evento) : null;
  if (!evento) return { ok: false, erro: "Escolha o evento que abre a tarefa." };
  const texto = (x: unknown) => (typeof x === "string" && x.trim() ? x.trim() : null);
  return { ok: true, dados: { evento: evento.codigo as CodigoDoEvento, stageId: texto(o.stageId), responsavelId: texto(o.responsavelId) } };
}

/** A linha de baixo do gatilho: "Coluna A fazer · Ana Souza". */
export function resumoDoGatilho(coluna: string | null, responsavel: string | null): string {
  return `Coluna ${coluna ?? "da entrada"} · ${responsavel ?? "sem responsável"}`;
}

/** O selo do quadro na lista da esquerda. */
export function seloDosGatilhos(quantos: number): string {
  if (quantos === 0) return "Sem gatilho";
  return quantos === 1 ? "1 gatilho" : `${quantos} gatilhos`;
}
