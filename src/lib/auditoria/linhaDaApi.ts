// A chamada da API com a chave do escritório na Auditoria (07/12/2026, FUN-1161,
// decisão B do FUN-1151): a linha do `api_request_logs` no mesmo desenho do log,
// com o tipo "API". Quem age é a chave — o nome dela na coluna da pessoa, com a
// nota "chave de API" —, e a frase diz o que foi lido. A área sai da rota.
//
// Puro, sem banco.

import { AREAS_DA_AUDITORIA, type ChaveDaAreaDaAuditoria } from "./acoes";
import { momentos, origemNaLinha, tipoNaLinha, type LinhaDoLog } from "./linhaDoLog";
import type { PedacoDaFrase } from "./frase";

export type ChamadaDaApiNoLog = {
  id: string;
  keyName: string;
  method: string;
  route: string;
  status: number;
  errorCode: string | null;
  durationMs: number;
  records: number | null;
  ip: string | null;
  userAgent: string | null;
  requestId: string;
  createdAt: Date;
};

/** O que cada rota lê, para a frase. A rota nova da chave entra aqui. */
const DA_ROTA: Readonly<Record<string, { frase: string; area: ChaveDaAreaDaAuditoria }>> = {
  "/api/v1/eu": { frase: "a credencial", area: "configuracoes" },
  "/api/v1/empresas": { frase: "a lista de empresas", area: "cadastros" },
  "/api/v1/empresas/{id}": { frase: "uma empresa", area: "cadastros" },
  "/api/v1/documentos-fiscais": { frase: "a lista de documentos fiscais", area: "fiscal" },
  "/api/v1/documentos-fiscais/{id}": { frase: "um documento fiscal", area: "fiscal" },
  "/api/v1/documentos-fiscais/{id}/xml": { frase: "o XML de um documento fiscal", area: "fiscal" },
  "/api/v1/arquivos": { frase: "a lista de arquivos", area: "arquivos" },
  "/api/v1/arquivos/{id}/conteudo": { frase: "o conteúdo de um arquivo", area: "arquivos" },
  "/api/v1/chamados": { frase: "a lista de chamados", area: "chamados" },
  "/api/v1/chamados/{id}": { frase: "um chamado", area: "chamados" },
  // A leitura da fase 5 (08/12/2026, FUN-1220).
  "/api/v1/tarefas": { frase: "a lista de tarefas", area: "gestao" },
  "/api/v1/tarefas/{id}": { frase: "uma tarefa", area: "gestao" },
  "/api/v1/pendencias": { frase: "a lista de pendências ao cliente", area: "bpo" },
  "/api/v1/pendencias/{id}": { frase: "uma pendência ao cliente", area: "bpo" },
  "/api/v1/guias": { frase: "a lista de guias", area: "fiscal" },
  "/api/v1/guias/{id}": { frase: "uma guia", area: "fiscal" },
  "/api/v1/dp/colaboradores": { frase: "a lista de colaboradores do DP", area: "dp" },
  "/api/v1/dp/colaboradores/{id}": { frase: "um colaborador do DP", area: "dp" },
};

/**
 * A escrita da fase 2 (08/12/2026, FUN-1217), por método e rota: a mesma rota
 * lê no GET e grava no POST. O verbo vem junto ("abriu", "enviou"). A escrita
 * também vai para a Auditoria de sempre, pelo comando da tela; aqui é a linha
 * da chamada.
 */
const DA_ESCRITA: Readonly<Record<string, { verbo: string; frase: string; area: ChaveDaAreaDaAuditoria }>> = {
  "POST /api/v1/chamados": { verbo: "abriu", frase: "um chamado", area: "chamados" },
  "POST /api/v1/chamados/{id}/comentarios": { verbo: "comentou", frase: "um chamado", area: "chamados" },
  "POST /api/v1/arquivos": { verbo: "enviou", frase: "um arquivo", area: "arquivos" },
  "PATCH /api/v1/tarefas/{id}/situacao": { verbo: "moveu", frase: "uma tarefa de coluna", area: "gestao" },
};

const AREA_DA_ROTA: Readonly<Record<string, ChaveDaAreaDaAuditoria>> = {
  ...Object.fromEntries(Object.entries(DA_ROTA).map(([r, d]) => [r, d.area])),
  ...Object.fromEntries(Object.entries(DA_ESCRITA).map(([m, d]) => [m.slice(m.indexOf(" ") + 1), d.area])),
};

/** As rotas que a linha conhece, sem repetir (a mesma rota pode ler e gravar). */
export const ROTAS_DA_API_NO_LOG = Object.keys(AREA_DA_ROTA);

export function areaDaRota(rota: string): ChaveDaAreaDaAuditoria {
  return AREA_DA_ROTA[rota] ?? "configuracoes";
}

/** As rotas de uma área — o filtro "Área" da tela também recorta as chamadas da API. */
export function rotasDaArea(area: ChaveDaAreaDaAuditoria): string[] {
  return ROTAS_DA_API_NO_LOG.filter((r) => AREA_DA_ROTA[r] === area);
}

/** As chamadas que a linha conhece, como "GET /api/v1/empresas" — o teste confere com o OpenAPI. */
export const CHAMADAS_DA_API_NO_LOG = [...Object.keys(DA_ROTA).map((r) => `GET ${r}`), ...Object.keys(DA_ESCRITA)];

const NUMERO = new Intl.NumberFormat("pt-BR");

export function linhaDaChamadaDaApi(c: ChamadaDaApiNoLog): LinhaDoLog {
  const ok = c.status < 400;
  const escrita = DA_ESCRITA[`${c.method} ${c.route}`];
  const alvo = escrita?.frase ?? DA_ROTA[c.route]?.frase ?? c.route;
  const verbo = escrita ? escrita.verbo : c.route === "/api/v1/eu" ? "conferiu" : c.route.endsWith("/xml") || c.route.endsWith("/conteudo") ? "baixou" : "leu";
  const frase: PedacoDaFrase[] = ok
    ? [{ tipo: "texto", texto: `${verbo} ` }, { tipo: "forte", texto: alvo }, { tipo: "mudo", texto: " pela API" }]
    : [{ tipo: "texto", texto: "teve recusada a chamada de " }, { tipo: "forte", texto: alvo }, { tipo: "mudo", texto: c.errorCode ? ` (${c.errorCode})` : "" }];
  const fatos = [
    ...(c.records !== null ? [{ rotulo: "registros", valor: NUMERO.format(c.records) }] : []),
    { rotulo: "tempo", valor: `${NUMERO.format(c.durationMs)} ms` },
    ...(!ok ? [{ rotulo: "status", valor: `${c.status}${c.errorCode ? ` ${c.errorCode}` : ""}` }] : []),
  ];
  return {
    id: `api:${c.id}`,
    ...momentos(c.createdAt),
    pessoa: { nome: c.keyName, foto: null, nota: "chave de API" },
    frase,
    tipo: tipoNaLinha("api"),
    area: AREAS_DA_AUDITORIA[areaDaRota(c.route)],
    resultado: ok,
    ...origemNaLinha(c.ip, c.userAgent),
    viaToken: true,
    mudancas: [],
    fatos,
    abrir: null,
    registro: [
      { chave: "chave", valor: c.keyName },
      { chave: "chamada", valor: `${c.method} ${c.route}` },
      { chave: "status", valor: `${c.status}${c.errorCode ? ` ${c.errorCode}` : ""}` },
      ...(c.records !== null ? [{ chave: "registros", valor: NUMERO.format(c.records) }] : []),
      { chave: "duração", valor: `${NUMERO.format(c.durationMs)} ms` },
      { chave: "requestId", valor: c.requestId },
      ...(c.ip ? [{ chave: "ip", valor: c.ip }] : []),
    ],
  };
}
