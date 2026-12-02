// As faixas de código por tipo do plano de contas (01/12/2026), o `FaixasTipoConfig` e o
// `_valida_faixas_sem_sobreposicao` do original (`schemas/plano_contas.py` e
// `domain/plano_contas/service.py`). A importação do plano usa as faixas quando a planilha não traz a
// coluna "Tipo" (`classificarPorFaixa`, em `loteDoPlano.ts`); um código fora de toda faixa vira erro.
//
// Salvar substitui o conjunto inteiro (não é edição faixa a faixa), como lá.

import { TIPOS_VALIDOS, codigoParaTupla, type FaixaDoPlano } from "./loteDoPlano";

const CODIGO = /^\d+(\.\d+)*$/;
const ALIASES_TIPO: Record<string, string> = { pl: "patrimonio_liquido" };
export const MAXIMO_DE_FAIXAS = 200;

export type ResultadoDasFaixas = { ok: true; faixas: FaixaDoPlano[] } | { ok: false; erro: string };

function cmp(a: readonly bigint[], b: readonly bigint[]): number {
  for (let i = 0; i < Math.min(a.length, b.length); i++) if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1;
  return a.length - b.length;
}

function texto(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}

/** Confere e normaliza as faixas que a tela manda. Devolve a primeira recusa, com a mensagem do original. */
export function validarFaixas(entrada: unknown): ResultadoDasFaixas {
  if (!Array.isArray(entrada)) return { ok: false, erro: "Envie a lista de faixas." };
  if (entrada.length > MAXIMO_DE_FAIXAS) return { ok: false, erro: `No máximo ${MAXIMO_DE_FAIXAS} faixas.` };
  const faixas: (FaixaDoPlano & { de: bigint[]; ate: bigint[] })[] = [];
  for (const bruto of entrada) {
    const f = bruto && typeof bruto === "object" ? (bruto as Record<string, unknown>) : {};
    const tipoBruto = texto(f.tipo).toLowerCase();
    const tipo = ALIASES_TIPO[tipoBruto] ?? tipoBruto;
    if (!(TIPOS_VALIDOS as readonly string[]).includes(tipo)) return { ok: false, erro: `Tipo inválido: "${texto(f.tipo)}".` };
    const codigoDe = texto(f.codigoDe);
    const codigoAte = texto(f.codigoAte);
    if (!codigoDe || !codigoAte) return { ok: false, erro: "Preencha o início e o fim de todas as faixas." };
    if (codigoDe.length > 30 || codigoAte.length > 30) return { ok: false, erro: "O código da faixa tem no máximo 30 caracteres." };
    if (!CODIGO.test(codigoDe) || !CODIGO.test(codigoAte)) {
      return { ok: false, erro: "Código inválido. Use dígitos separados por ponto. Ex: 1, 1.1, 4.2.01" };
    }
    const de = codigoParaTupla(codigoDe)!;
    const ate = codigoParaTupla(codigoAte)!;
    if (cmp(de, ate) > 0) return { ok: false, erro: `Faixa inválida para '${tipo}': o início (${codigoDe}) é maior que o fim (${codigoAte}).` };
    faixas.push({ tipo, codigoDe, codigoAte, de, ate });
  }
  for (let i = 0; i < faixas.length; i++) {
    for (let j = i + 1; j < faixas.length; j++) {
      const a = faixas[i];
      const b = faixas[j];
      if (a.tipo === b.tipo) continue; // sobrepor dentro do mesmo tipo não cria ambiguidade
      if (cmp(a.de, b.ate) <= 0 && cmp(b.de, a.ate) <= 0) {
        return {
          ok: false,
          erro: `Faixa "${a.codigoDe} a ${a.codigoAte}" (${a.tipo}) sobrepõe a faixa "${b.codigoDe} a ${b.codigoAte}" (${b.tipo}). Ajuste os limites antes de salvar.`,
        };
      }
    }
  }
  return { ok: true, faixas: faixas.map(({ tipo, codigoDe, codigoAte }) => ({ tipo, codigoDe, codigoAte })) };
}

/** A ordem da exclusão em lote: filhas antes das mães (mais pontos primeiro), como o `remover_lote`. */
export function ordemDeExclusao<T extends { codigo: string }>(contas: readonly T[]): T[] {
  const nivel = (c: string) => c.split(".").length - 1;
  return [...contas].sort((a, b) => nivel(b.codigo) - nivel(a.codigo) || (a.codigo < b.codigo ? 1 : a.codigo > b.codigo ? -1 : 0));
}
