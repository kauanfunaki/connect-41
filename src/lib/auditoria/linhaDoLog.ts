// A linha da Auditoria em formato de log (06/12/2026, MEL-1112): o mesmo desenho
// para a linha do `AuditLog` e para a chamada de IA do `AgentRun`, que entra no
// log com o tipo "IA" (extra pedido na escolha). A tabela, o painel de detalhe
// e a exportação leem daqui.
//
// Puro, sem banco: os nomes resolvidos chegam prontos.

import { AGENT_CATALOG } from "@/lib/ia/catalogo";
import { formatInstantDateTimeComSegundos, formatInstantTime } from "@/lib/format";
import { AREAS_DA_AUDITORIA } from "./acoes";
import { diaEmSaoPaulo } from "./dias";
import type { PedacoDaFrase } from "./frase";
import type { Fato, LinhaDoRegistro, Mudanca } from "./metadados";
import type { MomentoDoAcesso } from "./acessos";
import { navegadorCurto } from "./origem";
import { COR_DO_TIPO_DE_EVENTO, ROTULO_DO_TIPO_DE_EVENTO, type TipoDeEvento } from "./tiposDeEvento";

export type NotaDaPessoa = "excluído" | "rotina" | "portal" | "chave de API" | null;

export type LinhaDoLog = {
  /** `a:<id>` do AuditLog, `ia:<id>` do AgentRun, `api:<id>` do log de chamadas da API — único entre as tabelas. */
  id: string;
  /** O dia em São Paulo (AAAA-MM-DD), para a faixa do dia na tabela. */
  dia: string;
  hora: string;
  quando: string;
  pessoa: { nome: string; foto: string | null; nota: NotaDaPessoa };
  /** A frase sem quem agiu ("baixou os holerites da competência") — a pessoa tem coluna própria. */
  frase: PedacoDaFrase[];
  tipo: { chave: TipoDeEvento; rotulo: string; cor: string };
  area: { rotulo: string; cor: string };
  /** `true` deu certo, `false` recusada, `null` a ação não tem resultado a dizer. */
  resultado: boolean | null;
  ip: string | null;
  navegador: string | null;
  navegadorCompleto: string | null;
  /** Veio por token (MCP, API), não pela tela. */
  viaToken: boolean;
  mudancas: Mudanca[];
  fatos: Fato[];
  /** O cadastro existe e tem tela. */
  abrir: string | null;
  registro: LinhaDoRegistro[];
  /** Na aba Acessos: entrou, saiu ou foi recusada (`acessos.ts`); sem isso, a frase. */
  acesso?: MomentoDoAcesso | null;
};

/** A frase sem o nome de quem agiu (o primeiro pedaço) e sem a nota "(excluído)" logo depois. */
export function fraseSemAtor(pedacos: readonly PedacoDaFrase[]): PedacoDaFrase[] {
  const resto = pedacos.slice(1);
  if (resto[0]?.tipo === "mudo" && resto[0].texto.trim() === "(excluído)") resto.shift();
  if (resto[0]?.tipo === "texto") resto[0] = { tipo: "texto", texto: resto[0].texto.replace(/^\s+/, "") };
  return resto;
}

export function momentos(instante: Date): Pick<LinhaDoLog, "dia" | "hora" | "quando"> {
  return {
    dia: diaEmSaoPaulo(instante),
    hora: formatInstantTime(instante, { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
    quando: formatInstantDateTimeComSegundos(instante),
  };
}

export function tipoNaLinha(chave: TipoDeEvento): LinhaDoLog["tipo"] {
  return { chave, rotulo: ROTULO_DO_TIPO_DE_EVENTO[chave], cor: COR_DO_TIPO_DE_EVENTO[chave] };
}

export function origemNaLinha(ip: string | null, userAgent: string | null): Pick<LinhaDoLog, "ip" | "navegador" | "navegadorCompleto"> {
  return { ip, navegador: userAgent ? (navegadorCurto(userAgent) ?? userAgent) : null, navegadorCompleto: userAgent };
}

// ── A chamada de IA ────────────────────────────────────────────────────────

const NOME_DO_AGENTE = new Map(AGENT_CATALOG.map((a) => [a.code, a.label]));

export function nomeDoAgente(codigo: string): string {
  return NOME_DO_AGENTE.get(codigo) ?? codigo;
}

/** Os códigos de agente cujo nome bate com a busca — a busca da tela também acha as chamadas de IA. */
export function agentesQueBatemComABusca(busca: string): string[] {
  const q = semAcento(busca.trim());
  if (q.length < 2) return [];
  return AGENT_CATALOG.filter((a) => semAcento(a.label).includes(q) || a.code.includes(q) || "ia".includes(q)).map((a) => a.code);
}

function semAcento(s: string): string {
  return s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

export type ChamadaDeIa = {
  id: string;
  agentCode: string;
  trigger: "USUARIO" | "CRON" | "SISTEMA";
  userId: string | null;
  provider: string;
  model: string;
  startedAt: Date;
  finishedAt: Date | null;
  ok: boolean | null;
  error: string | null;
  inputTokens: number | null;
  outputTokens: number | null;
  costCents: number | null;
  entityType: string | null;
  entityId: string | null;
};

const REAIS = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });
const NUMERO = new Intl.NumberFormat("pt-BR");

export function linhaDaChamadaDeIa(c: ChamadaDeIa, pessoa: { nome: string; foto: string | null } | null): LinhaDoLog {
  const agente = nomeDoAgente(c.agentCode);
  const segundos = c.finishedAt ? Math.max(0, Math.round((c.finishedAt.getTime() - c.startedAt.getTime()) / 1000)) : null;
  const tokens = (c.inputTokens ?? 0) + (c.outputTokens ?? 0);
  const fatos: Fato[] = [{ rotulo: "modelo", valor: c.model }];
  if (c.costCents !== null) fatos.push({ rotulo: "custo", valor: REAIS.format(c.costCents / 100) });
  if (c.error) fatos.push({ rotulo: "erro", valor: c.error });
  const registro: LinhaDoRegistro[] = [
    { chave: "agente", valor: `${agente} (${c.agentCode})` },
    { chave: "disparo", valor: c.trigger === "USUARIO" ? "pela pessoa" : c.trigger === "CRON" ? "rotina agendada" : "efeito de outra coisa no app" },
    { chave: "provedor", valor: c.provider },
    { chave: "modelo", valor: c.model },
    ...(tokens ? [{ chave: "tokens", valor: `${NUMERO.format(c.inputTokens ?? 0)} de entrada, ${NUMERO.format(c.outputTokens ?? 0)} de saída` }] : []),
    ...(c.costCents !== null ? [{ chave: "custo", valor: REAIS.format(c.costCents / 100) }] : []),
    ...(segundos !== null ? [{ chave: "duração", valor: `${NUMERO.format(segundos)} s` }] : [{ chave: "duração", valor: "não terminou" }]),
    ...(c.entityType && c.entityId ? [{ chave: "sobre", valor: `${c.entityType} ${c.entityId}` }] : []),
    ...(c.error ? [{ chave: "erro", valor: c.error }] : []),
  ];
  return {
    id: `ia:${c.id}`,
    ...momentos(c.startedAt),
    pessoa: pessoa ? { ...pessoa, nota: null } : { nome: agente, foto: null, nota: "rotina" },
    frase: pessoa
      ? [{ tipo: "texto", texto: "usou o agente " }, { tipo: "forte", texto: agente }]
      : [{ tipo: "texto", texto: c.trigger === "CRON" ? "rodou na rotina agendada" : "rodou sozinho" }],
    tipo: tipoNaLinha("ia"),
    area: AREAS_DA_AUDITORIA.ia,
    resultado: c.ok,
    ip: null,
    navegador: null,
    navegadorCompleto: null,
    viaToken: false,
    mudancas: [],
    fatos,
    abrir: null,
    registro,
  };
}

// ── A exportação ───────────────────────────────────────────────────────────

export const COLUNAS_DA_EXPORTACAO = ["Quando", "Resultado", "Pessoa", "Evento", "Tipo", "Área", "IP", "Navegador", "Por token", "Detalhes"] as const;

function textoDaFrase(pedacos: readonly PedacoDaFrase[]): string {
  return pedacos.map((p) => p.texto).join("");
}

export function rotuloDoResultado(r: boolean | null): string {
  return r === null ? "" : r ? "Deu certo" : "Recusada";
}

/** Uma linha da planilha: o que a tela mostra, em texto. */
export function linhaDaExportacao(l: LinhaDoLog): string[] {
  const pessoa = l.pessoa.nota && l.pessoa.nota !== "portal" ? `${l.pessoa.nome} (${l.pessoa.nota})` : l.pessoa.nome;
  const detalhes = [...l.mudancas.map((m) => `${m.campo}: ${m.de ?? "(vazio)"} → ${m.para ?? "(vazio)"}`), ...l.fatos.map((f) => `${f.rotulo}: ${f.valor}`)].join(" · ");
  return [l.quando, rotuloDoResultado(l.resultado), pessoa, textoDaFrase(l.frase), l.tipo.rotulo, l.area.rotulo, l.ip ?? "", l.navegadorCompleto ?? "", l.viaToken ? "Sim" : "", detalhes];
}

/**
 * O CSV do log: ponto e vírgula, com o BOM para o Excel abrir em UTF-8, e o
 * texto que começa como fórmula (=, +, @, -) neutralizado — o nome de um
 * cadastro ou o navegador vêm de fora.
 */
export function csvDoLog(linhas: readonly LinhaDoLog[]): string {
  const campo = (v: string) => {
    const seguro = /^[=+@\t\r]|^-\D/.test(v) ? `'${v}` : v;
    return `"${seguro.replace(/"/g, '""')}"`;
  };
  return "\uFEFF" + [[...COLUNAS_DA_EXPORTACAO], ...linhas.map(linhaDaExportacao)].map((l) => l.map(campo).join(";")).join("\r\n");
}
