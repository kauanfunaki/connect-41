// Os campos do TRCT (17/12/2026, FUN-1277).
//
// O modelo: a Portaria MTE 1.621/2010 (com a redação da 1.057/2012) aprovou o
// TRCT de campos numerados. A Portaria MTP 671/2021, art. 400, LX e LXXVI,
// revogou as duas e não pôs outro modelo no lugar. O que a lei pede hoje é o
// instrumento de rescisão com a natureza e o valor de cada parcela (CLT
// art. 477, § 2º). O Connect segue a numeração do modelo de 2012, que é a que
// empregado, sindicato e banco já conhecem.
//
// Cada linha do cálculo da rescisão sai em um ou mais campos: o saldo separa
// salário, insalubridade e periculosidade; o 13º e as férias proporcionais
// separam a parte do aviso indenizado (campos 70 e 71).
//
// Puro, sem banco.

import { r2 } from "@/lib/rescisao/constantes";
import type { MotivoCanonico } from "@/lib/rescisao/motivos";

/** Uma parcela no TRCT: o número do campo ("50", "66.1"), a rubrica e o valor. */
export type ParcelaDoTrct = { campo: string; rubrica: string; valor: number };

export type LinhaParaOTrct = { chave: string; nome: string; tipo: "PROVENTO" | "DESCONTO" | "INFORMATIVA"; valor: number; trct?: readonly ParcelaDoTrct[] };

/** O campo de cada verba quando a rescisão foi gravada antes de o cálculo separar as parcelas. */
const CAMPO_DA_VERBA: Record<string, { campo: string; rubrica: string }> = {
  saldo_salario: { campo: "50", rubrica: "Saldo de salário" },
  decimo_terceiro: { campo: "63", rubrica: "13º salário proporcional" },
  ferias_proporcionais: { campo: "65", rubrica: "Férias proporcionais" },
  ferias_vencidas: { campo: "66.1", rubrica: "Férias vencidas" },
  terco_constitucional: { campo: "68", rubrica: "Terço constitucional de férias" },
  aviso_previo: { campo: "69", rubrica: "Aviso prévio indenizado" },
  decimo_adiantado: { campo: "102", rubrica: "Adiantamento de 13º salário" },
  aviso_desconto: { campo: "103", rubrica: "Aviso prévio indenizado (desconto)" },
  consignado: { campo: "105", rubrica: "Empréstimo em consignação" },
  inss_mes: { campo: "112.1", rubrica: "Previdência Social" },
  inss_decimo: { campo: "112.2", rubrica: "Previdência Social - 13º salário" },
  irrf_mes: { campo: "114.1", rubrica: "IRRF" },
  irrf_decimo: { campo: "114.2", rubrica: "IRRF sobre 13º salário" },
};

const ordem = (campo: string) => {
  const [a, b] = campo.split(".").map(Number);
  return a * 1000 + (b || 0);
};

export type QuadroDoTrct = { verbas: ParcelaDoTrct[]; deducoes: ParcelaDoTrct[]; bruto: number; totalDasDeducoes: number; liquido: number };

/** As verbas e as deduções do termo, em ordem de campo. As informativas (FGTS e multa) não entram no líquido. */
export function quadroDoTrct(linhas: readonly LinhaParaOTrct[]): QuadroDoTrct {
  const verbas: ParcelaDoTrct[] = [];
  const deducoes: ParcelaDoTrct[] = [];
  let outras = 0;
  let outrosDescontos = 0;
  let consignados = 0;
  for (const l of linhas) {
    if (l.tipo === "INFORMATIVA" || l.valor <= 0) continue;
    const destino = l.tipo === "PROVENTO" ? verbas : deducoes;
    if (l.trct && l.trct.length) {
      destino.push(...l.trct.filter((p) => p.valor > 0));
      continue;
    }
    const chave = l.chave === "aviso_previo" && l.tipo === "DESCONTO" ? "aviso_desconto" : l.chave;
    const campo = CAMPO_DA_VERBA[chave];
    if (chave === "consignado") {
      consignados++;
      destino.push({ campo: consignados === 1 ? "105" : `105.${consignados}`, rubrica: l.nome, valor: l.valor });
    } else if (campo) destino.push({ ...campo, valor: l.valor });
    else if (l.tipo === "PROVENTO") destino.push({ campo: `95.${++outras + 1}`, rubrica: l.nome, valor: l.valor });
    else destino.push({ campo: `115.${++outrosDescontos}`, rubrica: l.nome, valor: l.valor });
  }
  const porCampo = (a: ParcelaDoTrct, b: ParcelaDoTrct) => ordem(a.campo) - ordem(b.campo);
  verbas.sort(porCampo);
  deducoes.sort(porCampo);
  const bruto = r2(verbas.reduce((s, p) => s + p.valor, 0));
  const totalDasDeducoes = r2(deducoes.reduce((s, p) => s + p.valor, 0));
  return { verbas, deducoes, bruto, totalDasDeducoes, liquido: r2(bruto - totalDasDeducoes) };
}

/**
 * Divide um valor pelos avos: a parte até o desligamento e a do aviso
 * indenizado. A segunda é o resto, para a soma fechar com o cálculo.
 */
export function dividirPelosAvos(total: number, avosSemAviso: number, avosComAviso: number): { semAviso: number; doAviso: number } {
  if (avosComAviso <= 0 || avosSemAviso >= avosComAviso) return { semAviso: total, doAviso: 0 };
  const semAviso = r2((total * avosSemAviso) / avosComAviso);
  return { semAviso, doAviso: r2(total - semAviso) };
}

/**
 * A causa e o código do afastamento (campos 22 e 27), na tabela da Portaria
 * 1.057/2012. O acordo do art. 484-A é de 2017 e não está nela: sai sem código.
 */
export const CAUSA_DO_AFASTAMENTO: Record<MotivoCanonico, { codigo: string | null; causa: string }> = {
  DISPENSA_SEM_JUSTA_CAUSA: { codigo: "SJ2", causa: "Despedida sem justa causa, pelo empregador" },
  DISPENSA_JUSTA_CAUSA: { codigo: "JC2", causa: "Despedida por justa causa, pelo empregador" },
  PEDIDO_DEMISSAO: { codigo: "SJ1", causa: "Rescisão contratual a pedido do empregado" },
  TERMINO_PRAZO_DETERMINADO: { codigo: "PD0", causa: "Extinção normal do contrato de trabalho por prazo determinado" },
  TERMINO_EXPERIENCIA: { codigo: "PD0", causa: "Extinção normal do contrato de trabalho por prazo determinado" },
  RESCISAO_INDIRETA: { codigo: "RI2", causa: "Rescisão indireta" },
  ACORDO_MUTUO: { codigo: null, causa: "Extinção por acordo entre empregado e empregador (CLT art. 484-A)" },
};

/** A categoria do trabalhador (campo 30), na tabela do modelo de 2012, pela categoria do eSocial. */
export function categoriaNoTrct(categoria: string | null, aprendiz: boolean): { codigo: string; nome: string } {
  if (aprendiz || categoria === "103") return { codigo: "07", nome: "Menor aprendiz" };
  if (categoria === "104") return { codigo: "06", nome: "Empregado doméstico" };
  return { codigo: "01", nome: "Empregado" };
}
