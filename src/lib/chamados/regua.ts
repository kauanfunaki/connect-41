// A régua do chamado (02/12/2026, funcionalidade-980, 3ª parte do modelo ITIL;
// dor (c) do estudo dos chamados × GLPI): o chamado que espera quem pediu não
// fica parado para sempre, e o resolvido fecha sozinho.
//
// - Esperando quem pediu (Aguardando usuário/requerente): lembrete no 2º e no
//   4º dia útil, e no 5º o chamado é resolvido "por falta de retorno", com o
//   texto modelo. Quem pediu ainda reabre respondendo dentro da janela.
// - Resolvido: por 3 dias úteis, a resposta de quem pediu reabre direto; depois
//   o chamado fica Fechado, e Fechado não reabre (abre-se outro).
//
// Os dias são do escritório (fins de semana e feriados fora) e se ajustam na
// aba Prazos da configuração dos chamados. Regra pura, sem banco.

import { z } from "zod";
import { somarDiasUteis } from "@/lib/solicitacoes/regras";

export type Regua = { diasParaFechar: number; primeiroLembrete: number; segundoLembrete: number; encerrarNoDia: number };

export const REGUA_PADRAO: Regua = { diasParaFechar: 3, primeiroLembrete: 2, segundoLembrete: 4, encerrarNoDia: 5 };

const dias = z.coerce.number().int().min(1).max(30);
export const reguaSchema = z
  .object({ diasParaFechar: dias, primeiroLembrete: dias, segundoLembrete: dias, encerrarNoDia: dias })
  .refine((r) => r.primeiroLembrete < r.segundoLembrete && r.segundoLembrete < r.encerrarNoDia, {
    message: "Os lembretes vêm antes do encerramento, o primeiro antes do segundo.",
  });

/** A régua gravada, ou a padrão. */
export function lerRegua(linha: Partial<Regua> | null | undefined): Regua {
  const r = reguaSchema.safeParse({ ...REGUA_PADRAO, ...(linha ?? {}) });
  return r.success ? r.data : REGUA_PADRAO;
}

export type PassoDaRegua = "lembrete1" | "lembrete2" | "encerrar";

/**
 * O passo da régua hoje, para o chamado que espera quem pediu desde
 * `desdeKey` ("AAAA-MM-DD" em Brasília). O mais adiantado que já venceu.
 */
export function passoDaRegua(desdeKey: string, hojeKey: string, regua: Regua, feriados: ReadonlySet<string>): PassoDaRegua | null {
  if (somarDiasUteis(desdeKey, regua.encerrarNoDia, feriados) <= hojeKey) return "encerrar";
  if (somarDiasUteis(desdeKey, regua.segundoLembrete, feriados) <= hojeKey) return "lembrete2";
  if (somarDiasUteis(desdeKey, regua.primeiroLembrete, feriados) <= hojeKey) return "lembrete1";
  return null;
}

/** O dia em que o chamado será encerrado, para o lembrete dizer. */
export function diaDoEncerramento(desdeKey: string, regua: Regua, feriados: ReadonlySet<string>): string {
  return somarDiasUteis(desdeKey, regua.encerrarNoDia, feriados);
}

/** O Resolvido em `resolvidoKey` já passou da janela em que a resposta reabre? */
export function janelaFechou(resolvidoKey: string, hojeKey: string, regua: Regua, feriados: ReadonlySet<string>): boolean {
  return somarDiasUteis(resolvidoKey, regua.diasParaFechar, feriados) <= hojeKey;
}

export function textoDoEncerramento(regua: Regua): string {
  return `Encerrado por falta de retorno de quem pediu, depois de dois lembretes. Se ainda precisar, responda no chamado em até ${regua.diasParaFechar} ${regua.diasParaFechar === 1 ? "dia útil" : "dias úteis"} para reabrir.`;
}

/** "DD/MM" de uma chave "AAAA-MM-DD". */
export function diaCurto(chave: string): string {
  const [, m, d] = chave.split("-");
  return `${d}/${m}`;
}
