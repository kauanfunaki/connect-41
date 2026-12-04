// As regras do setor (04/12/2026, MEL-1063, escolha A do ponto 23 do "Ajustes
// Gerais (2)"): as trocas de tela do menu Geral por setor — "no lugar de" —,
// que até aqui estavam escritas no código. Na Tech, o Quadro de tarefas do
// Geral abria o Controle interno (`MODULO_NO_LUGAR_DOS_QUADROS`, 05/11/2026);
// no Recrutamento, o Atendimento do escritório e o WhatsApp do Recrutamento
// apareciam os dois no menu. Pedido do Kauan: o administrador vê, muda e cria
// essas regras em Setores e módulos, para o Connect servir a outra empresa.
//
// As de hoje entram como "Padrão do Connect" até alguém mudar. A escolha do
// setor fica em `Sector.screenSwaps` (JSON); sem linha, valem os padrões.
//
// Como o menu Geral por setor, é lugar no menu, não permissão: a tela trocada
// continua abrindo pelo endereço para quem tem acesso.
//
// Puro, sem banco: o layout, a tela de Setores e módulos e os testes usam a
// mesma conta.

import { MODULO_NO_LUGAR_DOS_QUADROS } from "@/lib/module-catalog";

/** As telas do Geral que podem abrir outra no lugar: as que são um item só. */
export const TELAS_QUE_TROCAM = ["espacos", "atendimento"] as const;
export type TelaQueTroca = (typeof TELAS_QUE_TROCAM)[number];

export const ROTULO_DA_TELA_QUE_TROCA: Readonly<Record<TelaQueTroca, string>> = {
  espacos: "Quadro de tarefas",
  atendimento: "Atendimento",
};

/**
 * As trocas que o Connect já fazia, agora à vista: na Tech, o Quadro de tarefas
 * é o Controle interno (05/11/2026); no Recrutamento, o Atendimento é o
 * WhatsApp do número dele (pedido do Kauan, 04/12/2026 — um atendimento só).
 */
export const TROCAS_PADRAO: Readonly<Record<string, Partial<Record<TelaQueTroca, string>>>> = {
  tech: { espacos: MODULO_NO_LUGAR_DOS_QUADROS },
  recrutamento: { atendimento: "recrutamento_whatsapp" },
};

/** O que o setor gravou: o módulo no lugar da tela, ou `null` para tirar a troca padrão. */
export type TrocasGravadas = Partial<Record<TelaQueTroca, string | null>>;

/** Uma troca valendo no setor. `padrao`: é a do Connect, ninguém mudou. */
export type TrocaDoSetor = { tela: TelaQueTroca; modulo: string; padrao: boolean };

const CODIGO_DE_MODULO = /^[a-z0-9_]{1,60}$/;

export function ehTelaQueTroca(valor: unknown): valor is TelaQueTroca {
  return typeof valor === "string" && (TELAS_QUE_TROCAM as readonly string[]).includes(valor);
}

/** Lê a coluna. JSON quebrado ou chave estranha caem fora: na dúvida, valem os padrões. */
export function lerTrocas(bruto: string | null | undefined): TrocasGravadas {
  if (!bruto) return {};
  let lido: unknown;
  try {
    lido = JSON.parse(bruto);
  } catch {
    return {};
  }
  if (!lido || typeof lido !== "object" || Array.isArray(lido)) return {};
  const trocas: TrocasGravadas = {};
  for (const [tela, modulo] of Object.entries(lido as Record<string, unknown>)) {
    if (!ehTelaQueTroca(tela)) continue;
    if (modulo === null) trocas[tela] = null;
    else if (typeof modulo === "string" && CODIGO_DE_MODULO.test(modulo)) trocas[tela] = modulo;
  }
  return trocas;
}

/** Para gravar: `null` quando não sobra escolha (o setor volta aos padrões). */
export function gravarTrocas(trocas: TrocasGravadas): string | null {
  const limpas = lerTrocas(JSON.stringify(trocas));
  return Object.keys(limpas).length ? JSON.stringify(limpas) : null;
}

/**
 * As trocas que valem no setor, na ordem do menu. `moduloValido` diz se o
 * módulo pode abrir ali — ligado e do setor; troca para módulo desligado não
 * vale (a tela de sempre volta).
 */
export function trocasDoSetor(setor: string, gravadas: TrocasGravadas, moduloValido: (codigo: string) => boolean = () => true): TrocaDoSetor[] {
  const padrao = TROCAS_PADRAO[setor] ?? {};
  const lista: TrocaDoSetor[] = [];
  for (const tela of TELAS_QUE_TROCAM) {
    const escolhida = Object.prototype.hasOwnProperty.call(gravadas, tela);
    const modulo = escolhida ? gravadas[tela] : padrao[tela];
    if (modulo && moduloValido(modulo)) lista.push({ tela, modulo, padrao: !escolhida });
  }
  return lista;
}

/**
 * As trocas depois de pôr `modulo` no lugar de `tela` (ou tirar a troca, com
 * `null`). Escolher o mesmo do padrão apaga a escolha: volta a ser "Padrão do
 * Connect".
 */
export function definirTroca(gravadas: TrocasGravadas, setor: string, tela: TelaQueTroca, modulo: string | null): TrocasGravadas {
  const novo: TrocasGravadas = { ...gravadas };
  const padrao = TROCAS_PADRAO[setor]?.[tela] ?? null;
  if (modulo === padrao) delete novo[tela];
  else novo[tela] = modulo;
  return novo;
}
