// Se a chamada levou o id do outro escritório até o banco (TES-1117, 05/12/2026).
//
// A bateria de isolamento só prova alguma coisa quando o id do B chega a uma
// consulta: se a entrada parou antes (validação, permissão, nome de campo que o
// genérico não acertou), ela "passa" sem ter sido testada. Aqui o cliente do
// Prisma da bateria anota, a cada operação, se os argumentos mencionam um dos ids
// do B que foram pedidos; no fim, o relatório lista as entradas que receberam id
// do B e nunca o levaram ao banco — as que pedem caso explícito ou isenção.

import type { PrismaClient } from "@/generated/prisma/client";

let vigiados: string[] = [];
let alcancou = false;

/** Começa uma chamada: os ids do outro escritório que foram pedidos nela. */
export function vigiar(ids: Iterable<string>): void {
  vigiados = [...ids];
  alcancou = false;
}

/** A chamada levou algum dos ids vigiados a uma operação do banco. */
export function alcancouOBanco(): boolean {
  return alcancou;
}

/** Os argumentos de uma operação mencionam algum dos ids (em qualquer profundidade). */
export function mencionaAlgum(args: unknown, ids: readonly string[]): boolean {
  if (!ids.length || args === undefined) return false;
  let texto: string;
  try {
    texto = JSON.stringify(args, (_, v) => (typeof v === "bigint" ? v.toString() : v)) ?? "";
  } catch {
    texto = String(args);
  }
  return ids.some((id) => texto.includes(id));
}

/** O cliente do Prisma que anota o alcance; o resto se comporta igual. */
export function vigiarPrisma(cliente: PrismaClient): PrismaClient {
  return cliente.$extends({
    query: {
      $allOperations({ args, query }) {
        if (!alcancou && mencionaAlgum(args, vigiados)) alcancou = true;
        return query(args);
      },
    },
  }) as unknown as PrismaClient;
}

export interface Cobertura {
  /** Alguma chamada da entrada levou id do outro escritório no pedido. */
  comIdDoOutro: boolean;
  /** Alguma delas levou esse id até o banco. */
  alcancou: boolean;
}

/** As entradas que receberam id do outro e nunca o levaram ao banco, em ordem. */
export function semAlcance(cobertura: ReadonlyMap<string, Cobertura>): string[] {
  return [...cobertura].filter(([, c]) => c.comIdDoOutro && !c.alcancou).map(([k]) => k).sort();
}
