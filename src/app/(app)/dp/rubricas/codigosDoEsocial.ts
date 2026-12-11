// Os códigos do eSocial da rubrica com o nome, para o seletor com busca
// (09/12/2026, MEL-1280, escolhas RUB3 e X6 da página de opções do DP): eram
// campos de texto de 2 a 4 dígitos, e o DP digitava o código de cabeça.
//
// Aqui estão só os códigos mais usados na folha, com o nome conferido. O que
// não está na lista continua valendo: o campo tem o "Digitar outro código", e
// a natureza que uma rubrica do escritório já usa entra na lista com o nome
// dessa rubrica. Puro, sem banco.

import type { Opcao } from "@/components/shared/SearchableSelect";

/** Tabela 3 — natureza da rubrica (as do motor e as mais comuns). */
export const NATUREZAS: Readonly<Record<string, string>> = {
  "1000": "Salário, vencimento, soldo",
  "1002": "Descanso semanal remunerado e feriados",
  "1003": "Horas extraordinárias",
  "1016": "Férias",
  "1017": "Terço constitucional de férias",
  "1202": "Adicional de insalubridade",
  "1203": "Adicional de periculosidade",
  "1205": "Adicional noturno",
  "1409": "Salário-família",
  "5001": "13º salário",
  "9201": "Contribuição previdenciária",
  "9203": "Imposto de renda retido na fonte",
  "9207": "Faltas",
  "9213": "Pensão alimentícia",
  "9216": "Desconto de vale-transporte",
};

/** Tabela 21 — incidência para a Previdência (codIncCP). */
export const INCIDENCIAS_CP: Readonly<Record<string, string>> = {
  "00": "Não é base de cálculo",
  "01": "Não é base de cálculo por acordo internacional",
  "11": "Base de cálculo: mensal",
  "12": "Base de cálculo: 13º salário",
  "13": "Exclusiva do empregador: mensal",
  "14": "Exclusiva do empregador: 13º salário",
  "15": "Exclusiva do segurado: mensal",
  "16": "Exclusiva do segurado: 13º salário",
  "21": "Salário-maternidade mensal, pago pelo empregador",
  "22": "Salário-maternidade 13º, pago pelo empregador",
  "25": "Salário-maternidade mensal, pago pelo INSS",
  "26": "Salário-maternidade 13º, pago pelo INSS",
  "31": "Contribuição descontada do segurado: mensal",
  "32": "Contribuição descontada do segurado: 13º salário",
  "51": "Salário-família",
};

/** Tabela 22 — incidência para o IRRF (codIncIRRF). O 00 saiu da tabela: sem IRRF é 09. */
export const INCIDENCIAS_IRRF: Readonly<Record<string, string>> = {
  "09": "Não é base de cálculo nem rendimento",
  "11": "Rendimento tributável: mensal",
  "12": "Rendimento tributável: 13º salário",
  "13": "Rendimento tributável: férias",
  "14": "Rendimento tributável: PLR",
  "31": "Retenção do IRRF: mensal",
  "32": "Retenção do IRRF: 13º salário",
  "33": "Retenção do IRRF: férias",
  "34": "Retenção do IRRF: PLR",
  "41": "Dedução: previdência oficial, mensal",
  "42": "Dedução: previdência oficial, 13º salário",
  "43": "Dedução: previdência oficial, férias",
  "46": "Dedução: previdência privada, mensal",
  "47": "Dedução: previdência privada, 13º salário",
  "48": "Dedução: previdência privada, férias",
  "51": "Dedução: pensão alimentícia, mensal",
  "52": "Dedução: pensão alimentícia, 13º salário",
  "53": "Dedução: pensão alimentícia, férias",
};

/** Tabela 23 — incidência para o FGTS (codIncFGTS). */
export const INCIDENCIAS_FGTS: Readonly<Record<string, string>> = {
  "00": "Não é base de cálculo do FGTS",
  "11": "Base de cálculo do FGTS: mensal",
  "12": "Base de cálculo do FGTS: 13º salário",
  "21": "Base de cálculo do FGTS: aviso prévio indenizado",
  "31": "eConsignado (natureza 9253)",
};

/**
 * As opções do seletor: os códigos da tabela e os que as rubricas já usam (com
 * o nome da rubrica, quando a tabela daqui não tem o nome). Ordem do código.
 */
export function opcoesDoCodigo(tabela: Readonly<Record<string, string>>, usados: ReadonlyMap<string, string[]> = new Map()): Opcao[] {
  const codigos = new Set([...Object.keys(tabela), ...usados.keys()]);
  return [...codigos]
    .filter((c) => c.trim() !== "")
    .sort()
    .map((c) => {
      const nome = tabela[c];
      const nas = usados.get(c) ?? [];
      return {
        value: c,
        label: nome ? `${c} · ${nome}` : `${c} · na rubrica ${nas.slice(0, 2).join(", ")}${nas.length > 2 ? "…" : ""}`,
        busca: c,
      };
    });
}

/** "11 · Base de cálculo: mensal", ou só o código fora da lista. */
export function nomeDoCodigo(tabela: Readonly<Record<string, string>>, codigo: string): string {
  return tabela[codigo] ? `${codigo} · ${tabela[codigo]}` : codigo;
}
