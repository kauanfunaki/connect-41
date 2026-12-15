// O leiaute do eSocial que o DP 2 gera (12/11/2026, fase 3a).
//
// ⚠️ Versão S-1.3. Quando a Receita publicar versão nova, muda aqui (e confira
// os eventos contra os XSD da versão). O ambiente fica em produção restrita
// (testes) até a assinatura e o envio existirem: nada daqui vale como entrega
// oficial.
//
// Puro, sem banco.

export const VERSAO_DO_LEIAUTE = "v_S_01_03_00";

/**
 * 1 = produção; 2 = produção restrita (o ambiente de testes do governo). Os
 * geradores saem com 2; ao guardar na fila vale o ambiente da empresa
 * (servidor.ts → guardar, ambiente.ts; FUN-1353).
 */
export const AMBIENTE = "2";

/** procEmi 1 = aplicativo do empregador; verProc = o programa que gerou. */
export const PROCESSO_DE_EMISSAO = "1";
export const VERSAO_DO_PROCESSO = "Connect-DP2-1.0";

/** O identificador da tabela de rubricas do escritório no eSocial (até 8 caracteres). */
export const TABELA_DE_RUBRICAS = "DP2";

/** O código da lotação tributária única que o DP 2 usa por empresa (S-1020). */
export const LOTACAO_PADRAO = "LOT001";

/**
 * A lotação de cada tomador da cessão de mão de obra ou do trabalho temporário
 * (30/11/2026, funcionalidade-772): "TOM" + o CNPJ do tomador (tipo 04 da
 * Tabela 10). Quem está alocado no mês vai no S-1200 com ela.
 */
export function lotacaoDoTomador(cnpj: string): string {
  return `TOM${cnpj.replace(/\D/g, "")}`;
}

export type TipoDeEvento = "S-1000" | "S-1005" | "S-1010" | "S-1020" | "S-1200" | "S-1210" | "S-1280" | "S-1298" | "S-1299" | "S-2200" | "S-2206" | "S-2210" | "S-2220" | "S-2230" | "S-2240" | "S-2298" | "S-2299" | "S-2300" | "S-2306" | "S-2399" | "S-3000"
  // Processos, registro preliminar e cessão (01/12/2026, funcionalidade-756).
  | "S-1070"
  | "S-2190"
  | "S-2231"
  | "S-2500"
  | "S-2501";

export const NOME_DO_EVENTO: Record<TipoDeEvento, string> = {
  "S-1000": "Informações do empregador",
  "S-1005": "Estabelecimento",
  "S-1010": "Rubrica",
  "S-1020": "Lotação tributária",
  "S-1200": "Remuneração do trabalhador",
  "S-1210": "Pagamentos",
  "S-1280": "Informações complementares (desoneração e Simples com anexo IV)",
  "S-1299": "Fechamento dos periódicos",
  "S-2200": "Admissão",
  "S-2206": "Alteração contratual",
  "S-2210": "Comunicação de acidente (CAT)",
  "S-2220": "Monitoramento da saúde (ASO)",
  "S-2230": "Afastamento",
  "S-2240": "Condições ambientais",
  "S-2298": "Reintegração",
  "S-2299": "Desligamento",
  "S-2300": "Início sem vínculo (sócio, autônomo, estagiário)",
  "S-2306": "Alteração sem vínculo (sócio, autônomo, estagiário)",
  "S-2399": "Término sem vínculo",
  "S-1298": "Reabertura dos periódicos",
  "S-3000": "Exclusão de evento",
  "S-1070": "Processo administrativo ou judicial",
  "S-2190": "Registro preliminar do trabalhador",
  "S-2231": "Cessão ou exercício em outro órgão",
  "S-2500": "Processo trabalhista",
  "S-2501": "Tributos do processo trabalhista",
};

/** O nome do evento no XML e no namespace. */
export const TAG_DO_EVENTO: Record<TipoDeEvento, string> = {
  "S-1000": "evtInfoEmpregador",
  "S-1005": "evtTabEstab",
  "S-1010": "evtTabRubrica",
  "S-1020": "evtTabLotacao",
  "S-1200": "evtRemun",
  "S-1210": "evtPgtos",
  "S-1280": "evtInfoComplPer",
  "S-1299": "evtFechaEvPer",
  "S-2200": "evtAdmissao",
  "S-2206": "evtAltContratual",
  "S-2210": "evtCAT",
  "S-2220": "evtMonit",
  "S-2230": "evtAfastTemp",
  "S-2240": "evtExpRisco",
  "S-2298": "evtReintegr",
  "S-2299": "evtDeslig",
  "S-2300": "evtTSVInicio",
  "S-2306": "evtTSVAltContr",
  "S-2399": "evtTSVTermino",
  "S-1298": "evtReabreEvPer",
  "S-3000": "evtExclusao",
  "S-1070": "evtTabProcesso",
  "S-2190": "evtAdmPrelim",
  "S-2231": "evtCessao",
  "S-2500": "evtProcTrab",
  "S-2501": "evtContProc",
};

/** Grupo do lote: 1 = tabelas, 2 = não periódicos, 3 = periódicos. */
export const GRUPO_DO_EVENTO: Record<TipoDeEvento, "1" | "2" | "3"> = {
  "S-1000": "1",
  "S-1005": "1",
  "S-1010": "1",
  "S-1020": "1",
  "S-1200": "3",
  "S-1210": "3",
  "S-1280": "3",
  "S-1299": "3",
  "S-2200": "2",
  "S-2206": "2",
  "S-2210": "2",
  "S-2220": "2",
  "S-2230": "2",
  "S-2240": "2",
  "S-2298": "2",
  "S-2299": "2",
  "S-2300": "2",
  "S-2306": "2",
  "S-2399": "2",
  "S-1298": "3",
  "S-3000": "2",
  "S-1070": "1",
  "S-2190": "2",
  "S-2231": "2",
  "S-2500": "2",
  "S-2501": "2",
};

export function namespaceDoEvento(tipo: TipoDeEvento): string {
  return `http://www.esocial.gov.br/schema/evt/${TAG_DO_EVENTO[tipo]}/${VERSAO_DO_LEIAUTE}`;
}

export const NAMESPACE_DO_LOTE = "http://www.esocial.gov.br/schema/lote/eventos/envio/v1_1_1";

/** Máximo de eventos por lote (Manual de Orientação do Desenvolvedor). */
export const EVENTOS_POR_LOTE = 50;
