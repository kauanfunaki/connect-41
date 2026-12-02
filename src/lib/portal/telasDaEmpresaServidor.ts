// A leitura do bloco "Telas do portal" da ficha da empresa (02/12/2026,
// FUN-968): a regra do escritório, as exceções desta empresa e as telas que
// existem pelos módulos. Nunca lança — o bloco só mostra o aviso.

import { getEnabledModuleCodes } from "@/lib/modules";
import { lerExcecoesDeTelas, lerTelasBloqueadas, type SituacaoDasTelasBloqueadas } from "./telasBloqueadas";
import { telasVisiveis } from "./telas";
import { telasDaEmpresa, type TelaDaEmpresa } from "./telasPorEmpresa";

export type TelasDoPortalNaFicha = { telas: TelaDaEmpresa[]; situacao: SituacaoDasTelasBloqueadas };

export async function telasDoPortalNaFicha(tenantId: string, companyId: string): Promise<TelasDoPortalNaFicha> {
  const [modulos, doEscritorio, excecoes] = await Promise.all([
    getEnabledModuleCodes(tenantId).catch((err) => {
      console.error("[portal] módulos para as telas da empresa", err);
      return new Set<string>();
    }),
    lerTelasBloqueadas(tenantId),
    lerExcecoesDeTelas(tenantId, [companyId]),
  ]);
  const pelosModulos = new Set(telasVisiveis(modulos).map((t) => t.href));
  // A pior das duas leituras: sem a tabela nova, a ficha avisa e não grava.
  const situacao: SituacaoDasTelasBloqueadas =
    excecoes.situacao !== "ok" ? excecoes.situacao : doEscritorio.situacao;
  return { telas: telasDaEmpresa(companyId, doEscritorio.bloqueadas, excecoes.excecoes, pelosModulos), situacao };
}
