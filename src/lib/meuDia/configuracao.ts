// Quem configura o Meu dia de quem (28/10/2026, decisão do Kauan). Até aqui só
// o Super Admin configurava, e só por setor. Agora:
//
// - cada pessoa personaliza o próprio Meu dia;
// - o coordenador (SECTOR_ADMIN) configura o Meu dia dos colaboradores dos
//   setores dele — e, desde 10/11/2026 (pedido do Kauan), o PADRÃO dos setores
//   dele também, como a Agenda do setor;
// - Admin e Super Admin configuram o de qualquer pessoa e o padrão de cada
//   setor.
//
// A precedência é pessoa > setor > código, chave a chave: a configuração da
// pessoa decide os blocos que ela conhece; bloco que ela não conhece (lançado
// depois de ela salvar) segue o setor; o setor sem configuração segue o código
// (`padraoDoSetor`, que desliga "Próximas reuniões" no setor que não usa
// reuniões). A da pessoa é uma só — gravada por ela, pelo coordenador ou pelo
// admin, vale a última —, e "Voltar ao padrão do setor" apaga.
//
// 02/12/2026 (FUN-948): o padrão do setor pode FIXAR blocos (o cadeado) — o
// fixo aparece para todo o setor e a pessoa não desliga —, e cada bloco só
// existe para quem alcança o setor e o módulo dele (`blocoDisponivel`).
//
// Só regra: sem banco.

import type { AuthContext } from "@/lib/auth/context";
import type { UserRole } from "@/generated/prisma/enums";
import { canActOnSector, canViewSector, isFullAccess, isFullWrite } from "@/lib/auth/papeis";
import { recorteDaGestao } from "@/lib/gestao/regras";
import { padraoDoSetor, parseTaskWidgets, TASK_WIDGETS, visibleTaskWidgets, type TaskWidgetDef, type TaskWidgetKey } from "@/lib/taskWidgets";

type Quem = Pick<AuthContext, "userId" | "role" | "sectors">;
/** A pessoa cujo Meu dia se configura. */
export type PessoaDoMeuDia = { id: string; role: string; sectors: readonly string[] };

/**
 * O padrão de um setor (o do Meu dia e o da Agenda): Admin e Super Admin, de
 * qualquer setor; o coordenador (SECTOR_ADMIN), dos setores dele.
 */
export function podeConfigurarOSetor(ctx: Pick<Quem, "role" | "sectors">, sectorCode: string): boolean {
  if (isFullWrite(ctx.role)) return true;
  return ctx.role === "SECTOR_ADMIN" && ctx.sectors.includes(sectorCode);
}

/** Dos setores dados, os que esta pessoa configura — para o "Padrão do setor" das telas. */
export function setoresQueConfigura<T extends { code: string }>(ctx: Pick<Quem, "role" | "sectors">, setores: readonly T[]): T[] {
  return setores.filter((s) => podeConfigurarOSetor(ctx, s.code));
}

/** O Meu dia desta pessoa: ela mesma, o admin, ou o coordenador de um setor dela, se ela é colaboradora. */
export function podeConfigurarAPessoa(ctx: Quem, pessoa: PessoaDoMeuDia): boolean {
  if (pessoa.id === ctx.userId) return true;
  if (isFullWrite(ctx.role)) return true;
  if (ctx.role !== "SECTOR_ADMIN" || pessoa.role !== "SECTOR_USER") return false;
  return pessoa.sectors.some((s) => ctx.sectors.includes(s));
}

/** Os blocos do padrão de um setor: o gravado; o que ele não conhece, o do código. */
export function blocosDoSetor(gravado: string | null | undefined, usaReunioes: boolean): TaskWidgetKey[] {
  return parseTaskWidgets(gravado, padraoDoSetor(usaReunioes));
}

/**
 * Os blocos que a pessoa vê: os dela, se tem configuração própria (com o que
 * ela não conhece vindo dos setores); senão a soma dos setores dela.
 * `configPorSetor` traz os setores que gravaram padrão (já lidos com
 * `blocosDoSetor`); para os outros vale `padraoDoSetorCode`.
 */
export function blocosDaPessoa(
  propria: string | null | undefined,
  setores: string[],
  configPorSetor: Record<string, TaskWidgetKey[]>,
  padraoDoSetorCode?: (code: string) => readonly TaskWidgetKey[],
  limites: { fixos?: readonly TaskWidgetKey[]; disponiveis?: readonly TaskWidgetKey[] } = {},
): TaskWidgetKey[] {
  const dosSetores = visibleTaskWidgets(setores, configPorSetor, padraoDoSetorCode);
  const escolhidos = propria != null ? parseTaskWidgets(propria, dosSetores) : dosSetores;
  // O fixo do setor vale mais que a escolha da pessoa; o que ela não alcança
  // (outro setor, módulo desligado) não aparece nem consulta (02/12/2026).
  const fixos = limites.fixos ?? [];
  const disponiveis = limites.disponiveis;
  return TASK_WIDGETS.filter(
    (w) => (escolhidos.includes(w.key) || fixos.includes(w.key)) && (!disponiveis || disponiveis.includes(w.key)),
  ).map((w) => w.key);
}

/** Os fixos que valem para a pessoa: a soma dos fixos dos setores dela (02/12/2026). */
export function fixosDaPessoa(setores: readonly string[], fixosPorSetor: Record<string, readonly TaskWidgetKey[]>): TaskWidgetKey[] {
  const todos = new Set(setores.flatMap((s) => fixosPorSetor[s] ?? []));
  return TASK_WIDGETS.filter((w) => todos.has(w.key)).map((w) => w.key);
}

// ─── Quem alcança cada bloco (02/12/2026) ─────────────────────────────────

/** Os módulos do escritório como as regras leem: ligado e os setores que o operam. */
export type ModulosDoMeuDia = ReadonlyMap<string, { ligado: boolean; setores: readonly string[] }>;

/** De quem é o Meu dia: o papel e os setores (os do recorte, quando há setor ativo). */
export type QuemTemOMeuDia = { role: UserRole; sectors: readonly string[]; subscriptionReadOnly?: boolean };

/**
 * Se o bloco existe para esta pessoa: o módulo dele ligado e alcançado no
 * nível pedido (a mesma régua da tela para onde o bloco leva) e, no bloco de
 * setor, um setor dela entre os do bloco. Quem não é de setor (a visão global
 * do admin) alcança todos — e liga no Configurar, porque o padrão dele vem sem
 * os blocos de setor.
 */
export function blocoDisponivel(def: TaskWidgetDef, quem: QuemTemOMeuDia, modulos: ModulosDoMeuDia): boolean {
  const q = { role: quem.role, sectors: [...quem.sectors], subscriptionReadOnly: quem.subscriptionReadOnly ?? false };
  // Os blocos da equipe (07/12/2026, MEL-1185): só para quem tem o Meu time.
  if (def.daCoordenacao && recorteDaGestao(q) === null) return false;
  let setoresDoBloco = def.setores;
  if (def.modulo) {
    const m = modulos.get(def.modulo.codigo);
    if (!m?.ligado || m.setores.length === 0) return false;
    if (!(def.modulo.nivel === "agir" ? canActOnSector(q, m.setores) : canViewSector(q, m.setores))) return false;
    // O módulo pode ter mudado de setor no escritório: vale o setor dele.
    if (setoresDoBloco) setoresDoBloco = m.setores;
  }
  if (!setoresDoBloco || q.sectors.length === 0) return !setoresDoBloco || isFullAccess(q.role);
  return setoresDoBloco.some((s) => q.sectors.includes(s));
}

/** As chaves que existem para esta pessoa, na ordem do catálogo. */
export function blocosDisponiveis(quem: QuemTemOMeuDia, modulos: ModulosDoMeuDia): TaskWidgetKey[] {
  return TASK_WIDGETS.filter((w) => blocoDisponivel(w, quem, modulos)).map((w) => w.key);
}

/** O padrão de um setor visto como uma pessoa do setor — o que o painel do "Padrão do setor" oferece. */
export function blocosDisponiveisNoSetor(sectorCode: string, modulos: ModulosDoMeuDia): TaskWidgetKey[] {
  return blocosDisponiveis({ role: "SECTOR_USER", sectors: [sectorCode] }, modulos);
}
