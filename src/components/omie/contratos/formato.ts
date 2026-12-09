// Os endereços da tela Contratos de serviço (08/12/2026, FUN-1262). Puro.

import { formatarReaisDeCentavos } from "@/lib/format";
import type { SituacaoDoContrato } from "@/lib/integracoes/omie/contratos";
import type { TomDoSelo } from "@/components/ui/Selo";

export { dataBr, hora } from "../estoque/formato";

export const ENDERECO_DOS_CONTRATOS = "/contratos-de-servico";

/** O que a URL da tela guarda. */
export type ParametrosDosContratos = {
  empresa?: string;
  /** O painel de Filtros. */
  situacao?: string;
  prazo?: string;
  q?: string;
  pagina?: string;
  /** O contrato da gaveta (`nCodCtr`). */
  contrato?: string;
};

const ORDEM: (keyof ParametrosDosContratos)[] = ["empresa", "situacao", "prazo", "q", "pagina", "contrato"];

/** O endereço da tela com os parâmetros de agora, trocando os de `mudar` (`null` tira). */
export function hrefDosContratos(atual: ParametrosDosContratos, mudar: Partial<Record<keyof ParametrosDosContratos, string | null>> = {}): string {
  const q = new URLSearchParams();
  for (const chave of ORDEM) {
    const valor = chave in mudar ? mudar[chave] : atual[chave];
    if (!valor) continue;
    if (chave === "pagina" && valor === "1") continue;
    q.set(chave, valor);
  }
  const t = q.toString();
  return t ? `${ENDERECO_DOS_CONTRATOS}?${t}` : ENDERECO_DOS_CONTRATOS;
}

/** A situação em selo: ativo em verde, em preparação na cor da marca, suspenso em âmbar, cancelado apagado. */
export const SELO_DA_SITUACAO: Readonly<Record<SituacaoDoContrato, TomDoSelo>> = {
  ativo: "sucesso",
  preparacao: "marca",
  suspenso: "atencao",
  cancelado: "neutro",
  outra: "neutro",
};

export const reais = (c: number | null) => formatarReaisDeCentavos(c);

/** "Mensal · dia 5". */
export function frequenciaEDia(frequencia: string, dia: number | null): string {
  return dia ? `${frequencia} · dia ${dia}` : frequencia;
}
