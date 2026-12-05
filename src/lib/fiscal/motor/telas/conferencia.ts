// Conferência fiscal no modo motor (API-CONNECT §11.4, 23/10/2026). Desde
// 05/12/2026 (MIG-1084) é a Prévia de fechamento do BPO, uma leitura por aba.
//
// Tudo é da raiz e por competência `AAAA-MM` (o ano não é aceito). A
// competência padrão é a primeira de `/conferencia/competencias`, quando a URL
// não pediu outra. Todas as rotas são leves; as listas paginam por cursor de
// deslocamento, opaco para o Connect.

import "server-only";
import { doMotor, type Leitura } from "../leitura";
import { SITUACOES_DO_CONFRONTO, type PaginaDoConfronto, type PaginaDosDocumentosDaConferencia, type PrestadoresNfse, type PreviaFinanceira } from "@/lib/sped/telasDoMotor";
import type { ContextoDoMotor } from "../estabelecimentos";
import { param } from "../url";
import { cursorDaUrl, falha, MODULO, opcaoDaUrl, podeLer, SEM_PERMISSAO, type Params, type TelaDeLeitura } from "./comum";
import { FILTRO_DA_DECISAO, soSemDecisao } from "@/lib/financeiro/previaDeFechamento";

export async function competenciasDaConferencia(tela: TelaDeLeitura): Promise<Leitura<string[]>> {
  if (!podeLer(tela, MODULO.conferencia)) return falha(SEM_PERMISSAO, "sem_permissao", 403);
  if (!tela.contexto) return falha("Nenhuma raiz de CNPJ liberada.");
  const raiz = tela.contexto.raiz;
  return doMotor(async () => (await tela.motor.cliente.competenciasDaConferencia(raiz)).competencias);
}

/**
 * O recorte da tela com a competência padrão do motor: sem `competencia` na
 * URL, a primeira da lista; com ela, a pedida (validada em `contextoDaUrl`).
 */
export function contextoDaConferencia(contexto: ContextoDoMotor, params: Params, competencias: string[] | null): ContextoDoMotor {
  if (param(params, "competencia") || !competencias?.length) return contexto;
  const primeira = competencias.find((c) => /^\d{4}-(0[1-9]|1[0-2])$/.test(c));
  return primeira ? { ...contexto, competencia: primeira } : contexto;
}

/** A prévia da competência (§11.4.2): débito, crédito, a pagar e o contrato a emitir para zerar. */
export async function carregarPrevia(tela: TelaDeLeitura): Promise<Leitura<PreviaFinanceira> | null> {
  const { contexto, motor } = tela;
  if (!contexto || !podeLer(tela, MODULO.conferencia)) return null;
  return doMotor(() => motor.cliente.previaDaConferencia(contexto.raiz, contexto.competencia));
}

/** Os prestadores de NFS-e tomada por regime (§11.4.3), só na aba Prévia. */
export async function carregarPrestadores(tela: TelaDeLeitura): Promise<Leitura<PrestadoresNfse> | null> {
  const { contexto, motor } = tela;
  if (!contexto || !podeLer(tela, MODULO.conferencia)) return null;
  return doMotor(() => motor.cliente.prestadores(contexto.raiz, contexto.competencia));
}

export type PagamentosDaTela = { confronto: Leitura<PaginaDoConfronto>; situacao: string; cursor: string | null };

/**
 * Os pagamentos da planilha do BPO contra as notas (§11.4.4), a aba
 * "Pagamentos sem nota": `situacao`, padrão "sem nota"; `todas` = vazio.
 */
export async function carregarPagamentos(tela: TelaDeLeitura, params: Params): Promise<PagamentosDaTela | null> {
  const { contexto, motor } = tela;
  if (!contexto || !podeLer(tela, MODULO.conferencia)) return null;
  const situacaoUrl = param(params, "situacao");
  const situacao = situacaoUrl === "todas" ? "" : opcaoDaUrl(params, "situacao", SITUACOES_DO_CONFRONTO) ?? "sem_nota";
  const cursor = cursorDaUrl(params, "c_conf");
  const confronto = await doMotor(() => motor.cliente.confronto(contexto.raiz, { competencia: contexto.competencia, situacao, limite: 50, cursor }));
  return { confronto, situacao: situacao || "todas", cursor };
}

export type DocumentosDoOmieDaTela = { documentos: Leitura<PaginaDosDocumentosDaConferencia>; situacao: string; soSemDecisao: boolean; cursor: string | null };

/**
 * A conferência do relatório do Omie (§11.4.5), a aba "Conferência do Omie":
 * `situacao_doc` e a decisão — "Só sem decisão" é o padrão (desenho B,
 * 04/12/2026); `decisao=todas` mostra as decididas também.
 */
export async function carregarDocumentosDoOmie(tela: TelaDeLeitura, params: Params): Promise<DocumentosDoOmieDaTela | null> {
  const { contexto, motor } = tela;
  if (!contexto || !podeLer(tela, MODULO.conferencia)) return null;
  const docUrl = param(params, "situacao_doc");
  const situacao = docUrl && /^[a-z_]{1,40}$/.test(docUrl) ? docUrl : "";
  const pendentes = soSemDecisao(param(params, FILTRO_DA_DECISAO));
  const cursor = cursorDaUrl(params, "c_doc");
  const documentos = await doMotor(() => motor.cliente.documentosDaConferencia(contexto.raiz, { competencia: contexto.competencia, situacao: situacao || undefined, pendentes, limite: 50, cursor }));
  return { documentos, situacao, soSemDecisao: pendentes, cursor };
}
