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
};

export const ROTAS_DA_API_NO_LOG = Object.keys(DA_ROTA);

export function areaDaRota(rota: string): ChaveDaAreaDaAuditoria {
  return DA_ROTA[rota]?.area ?? "configuracoes";
}

/** As rotas de uma área — o filtro "Área" da tela também recorta as chamadas da API. */
export function rotasDaArea(area: ChaveDaAreaDaAuditoria): string[] {
  return ROTAS_DA_API_NO_LOG.filter((r) => DA_ROTA[r].area === area);
}

const NUMERO = new Intl.NumberFormat("pt-BR");

export function linhaDaChamadaDaApi(c: ChamadaDaApiNoLog): LinhaDoLog {
  const ok = c.status < 400;
  const alvo = DA_ROTA[c.route]?.frase ?? c.route;
  const verbo = c.route === "/api/v1/eu" ? "conferiu" : c.route.endsWith("/xml") || c.route.endsWith("/conteudo") ? "baixou" : "leu";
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
