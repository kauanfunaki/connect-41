// As frases da auditoria por tema (01/12/2026). Funcionalidade nova põe as
// frases dela num arquivo desta pasta (um por tema) e uma linha aqui, na ordem
// alfabética do nome do arquivo: com vários PRs abertos, todos inseriam no
// mesmo ponto do acoes.ts, e cada merge dava conflito. O acoes.test.ts confere
// estes códigos junto com os do catálogo.

import type { DescricaoDaAcao } from "../acoes";
import { ACOES_DE_ACESSO } from "./acesso";
import { ACOES_DA_API_DO_CONNECT } from "./apiDoConnect";
import { ACOES_DE_ARQUIVOS } from "./arquivos";
import { ACOES_DP_JORNADA } from "./dp-jornada";
import { ACOES_DP_DESENVOLVIMENTO } from "./dp-desenvolvimento";
import { ACOES_DO_BACKUP } from "./backup";
import { ACOES_DP2_EVENTOS_DE_PROCESSOS } from "./dp2-eventosDeProcessos";
import { ACOES_DP2_BASES_DE_CALCULO } from "./dp2-basesDeCalculo";
import { ACOES_DP2_CONFIGURACAO } from "./dp2-configuracao";
import { ACOES_DP2_CONSIGNADO } from "./dp2-consignado";
import { ACOES_DP2_DEPENDENTES } from "./dp2-dependentes";
import { ACOES_DP2_NATUREZAS_DAS_RUBRICAS } from "./dp2-naturezasDasRubricas";
import { ACOES_DP2_RUBRICAS } from "./dp2-rubricas";
import { ACOES_DP2_DOENCA_EM_ACIDENTE } from "./dp2-doencaEmAcidente";
import { ACOES_DP2_ENVIO_ESOCIAL } from "./dp2-envioEsocial";
import { ACOES_DP2_IMPORTACAO_POR_PLANILHA } from "./dp2-importacaoPorPlanilha";

export const ACOES_POR_TEMA: Readonly<Record<string, DescricaoDaAcao>> = {
  ...ACOES_DE_ACESSO,
  ...ACOES_DA_API_DO_CONNECT,
  ...ACOES_DE_ARQUIVOS,
  ...ACOES_DP_JORNADA,
  ...ACOES_DP_DESENVOLVIMENTO,
  ...ACOES_DO_BACKUP,
  ...ACOES_DP2_EVENTOS_DE_PROCESSOS,
  ...ACOES_DP2_BASES_DE_CALCULO,
  ...ACOES_DP2_CONFIGURACAO,
  ...ACOES_DP2_CONSIGNADO,
  ...ACOES_DP2_DEPENDENTES,
  ...ACOES_DP2_NATUREZAS_DAS_RUBRICAS,
  ...ACOES_DP2_RUBRICAS,
  ...ACOES_DP2_DOENCA_EM_ACIDENTE,
  ...ACOES_DP2_ENVIO_ESOCIAL,
  ...ACOES_DP2_IMPORTACAO_POR_PLANILHA,
};
