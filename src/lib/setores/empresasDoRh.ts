// As empresas que o setor vê no RH (06/12/2026, MEL-1142, escolha A do ponto 3
// do "Ajustes Connect": "DP é o dono; o setor escolhe as empresas").
//
// Na 41, o DP cuida do RH das empresas clientes e o Recrutamento cuida do RH
// da própria 41. Em vez de copiar as telas do DP para o Recrutamento, as telas
// de RH ficam no DP 2 (o DP que vai ficar) e o Recrutamento as recebe pelo
// "Também em", com esta regra: "Empresas que o setor vê no RH" — Todas,
// Clientes ou Só as do escritório (as marcadas em `Company.isOfficeCompany`, a mesma
// marca da ficha da empresa, MEL-1141). Serve
// igual a outro escritório que use o DP como RH dele.
//
// É a régua de quais empresas a pessoa abre nas telas de empresa do DP 2 (o
// seletor, a faixa, as ações e as saídas), e não de quais telas ela abre: isso
// continua com o módulo e o setor (`abrirTelaDoModulo`).
//
// Puro, sem banco: a tela de Setores e módulos, o DP 2 e os testes usam a
// mesma conta. A leitura fica em `empresasDoRhServidor.ts`.

import type { AuthContext } from "@/lib/auth/context";
import { isFullAccess } from "@/lib/auth/papeis";

export const ESCOLHAS_DO_RH = ["TODAS", "CLIENTES", "ESCRITORIO"] as const;
export type EmpresasDoRh = (typeof ESCOLHAS_DO_RH)[number];

export const ROTULO_DAS_EMPRESAS_DO_RH: Readonly<Record<EmpresasDoRh, string>> = {
  TODAS: "Todas",
  CLIENTES: "Clientes",
  ESCRITORIO: "Só as do escritório",
};

/** A frase do resumo do bloco e da dica de cada escolha. */
export const EXPLICACAO_DAS_EMPRESAS_DO_RH: Readonly<Record<EmpresasDoRh, string>> = {
  TODAS: "vê todas as empresas no RH",
  CLIENTES: "vê as empresas clientes no RH, sem as do escritório",
  ESCRITORIO: "vê só as empresas do escritório no RH",
};

export function ehEscolhaDoRh(valor: unknown): valor is EmpresasDoRh {
  return typeof valor === "string" && (ESCOLHAS_DO_RH as readonly string[]).includes(valor);
}

/** Lê a coluna. Vazio ou valor estranho = "Todas", o de antes da regra. */
export function lerEmpresasDoRh(bruto: string | null | undefined): EmpresasDoRh {
  return ehEscolhaDoRh(bruto) ? bruto : "TODAS";
}

/** Para gravar: "Todas" é o padrão e volta a ser nulo. */
export function gravarEmpresasDoRh(escolha: EmpresasDoRh): string | null {
  return escolha === "TODAS" ? null : escolha;
}

/** Quais empresas a pessoa alcança no RH. As duas marcadas = todas. */
export type AlcanceNoRh = { clientes: boolean; escritorio: boolean };

export const ALCANCE_TOTAL: AlcanceNoRh = { clientes: true, escritorio: true };

export function alcanceTotal(alcance: AlcanceNoRh): boolean {
  return alcance.clientes && alcance.escritorio;
}

/**
 * O alcance da pessoa no RH: a soma das regras dos setores dela que usam as
 * telas de RH (o dono delas e os do "Também em").
 *
 * - Administrador, Super Admin e Diretoria veem todas (como veem todo setor).
 * - Quem é de dois setores soma as duas regras: DP 2 com "Clientes" e
 *   Recrutamento com "Só as do escritório" vê as duas partes. Permissão nunca
 *   encolhe por ter um setor a mais.
 * - Sem nenhum setor das telas de RH, a pessoa nem abre as telas (o gate do
 *   módulo barra antes); aqui fica "todas" para não esconder nada a mais.
 */
export function alcanceNoRh(
  ctx: Pick<AuthContext, "role" | "sectors">,
  setoresDoRh: readonly string[],
  regraDoSetor: (setor: string) => EmpresasDoRh
): AlcanceNoRh {
  if (isFullAccess(ctx.role)) return ALCANCE_TOTAL;
  const meus = setoresDoRh.filter((s) => ctx.sectors.includes(s));
  if (meus.length === 0) return ALCANCE_TOTAL;
  const alcance: AlcanceNoRh = { clientes: false, escritorio: false };
  for (const setor of meus) {
    const regra = regraDoSetor(setor);
    if (regra !== "ESCRITORIO") alcance.clientes = true;
    if (regra !== "CLIENTES") alcance.escritorio = true;
  }
  return alcance;
}

/** Se a empresa entra no alcance. */
export function empresaNoAlcance(alcance: AlcanceNoRh, doEscritorio: boolean): boolean {
  return doEscritorio ? alcance.escritorio : alcance.clientes;
}

/** As empresas da lista que entram no alcance, na ordem dela. */
export function filtrarNoAlcance<E extends { id: string }>(empresas: readonly E[], alcance: AlcanceNoRh, doEscritorio: ReadonlySet<string>): E[] {
  if (alcanceTotal(alcance)) return [...empresas];
  return empresas.filter((e) => empresaNoAlcance(alcance, doEscritorio.has(e.id)));
}

/** A recusa das ações e saídas quando alguma empresa está fora do alcance. */
export const FORA_DO_RH_DO_SETOR = "Esta empresa está fora das empresas que o seu setor vê no RH.";

export function motivoForaDoRh(alcance: AlcanceNoRh, empresas: readonly string[], doEscritorio: ReadonlySet<string>): string | null {
  if (alcanceTotal(alcance)) return null;
  return empresas.every((id) => empresaNoAlcance(alcance, doEscritorio.has(id))) ? null : FORA_DO_RH_DO_SETOR;
}
