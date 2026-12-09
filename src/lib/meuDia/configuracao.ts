// O que o Meu dia de cada pessoa mostra.
//
// Desde 09/12/2026 (MEL-1282, pedido do Kauan) o Meu dia é só de quem abre:
// ela arruma o dela no "Personalizar" (UserTaskView), sobre o padrão do código
// (`padraoDoSetor`, que desliga "Próximas reuniões" no setor que não usa
// reuniões). Saiu o "Configurar", em que o coordenador e o admin configuravam
// o Meu dia da equipe (28/10/2026) e o padrão do setor com o cadeado
// (10/11/2026 e 02/12/2026, FUN-948): brigava com o "Personalizar". O padrão
// gravado por setor (SectorTaskView) não é mais lido — a tabela fica no banco.
//
// A precedência é pessoa > código, chave a chave: a configuração da pessoa
// decide os blocos que ela conhece; bloco que ela não conhece (lançado depois
// de ela salvar) segue o padrão dos setores dela. Cada bloco só existe para
// quem alcança o setor e o módulo dele (`blocoDisponivel`, 02/12/2026).
//
// O padrão do setor da Agenda continua (`podeConfigurarOSetor`).
//
// Só regra: sem banco.

import type { AuthContext } from "@/lib/auth/context";
import type { UserRole } from "@/generated/prisma/enums";
import { canActOnSector, canViewSector, isFullAccess, isFullWrite } from "@/lib/auth/papeis";
import { recorteDaGestao } from "@/lib/gestao/regras";
import { parseTaskWidgets, TASK_WIDGETS, visibleTaskWidgets, type TaskWidgetDef, type TaskWidgetKey } from "@/lib/taskWidgets";

type Quem = Pick<AuthContext, "role" | "sectors">;

/**
 * O padrão de um setor (o da Agenda): Admin e Super Admin, de qualquer setor;
 * o coordenador (SECTOR_ADMIN), dos setores dele.
 */
export function podeConfigurarOSetor(ctx: Quem, sectorCode: string): boolean {
  if (isFullWrite(ctx.role)) return true;
  return ctx.role === "SECTOR_ADMIN" && ctx.sectors.includes(sectorCode);
}

/** Dos setores dados, os que esta pessoa configura — para o "Padrão do setor" da Agenda. */
export function setoresQueConfigura<T extends { code: string }>(ctx: Quem, setores: readonly T[]): T[] {
  return setores.filter((s) => podeConfigurarOSetor(ctx, s.code));
}

/**
 * Os blocos que a pessoa vê: os dela, se tem configuração própria (com o que
 * ela não conhece vindo do padrão dos setores dela); senão a soma do padrão
 * dos setores dela (`padraoDoSetorCode`). Só os `disponiveis`, quando dados:
 * o que ela não alcança (outro setor, módulo desligado) não aparece nem
 * consulta (02/12/2026).
 */
export function blocosDaPessoa(
  propria: string | null | undefined,
  setores: string[],
  padraoDoSetorCode?: (code: string) => readonly TaskWidgetKey[],
  disponiveis?: readonly TaskWidgetKey[],
): TaskWidgetKey[] {
  const dosSetores = visibleTaskWidgets(setores, {}, padraoDoSetorCode);
  const escolhidos = propria != null ? parseTaskWidgets(propria, dosSetores) : dosSetores;
  return TASK_WIDGETS.filter((w) => escolhidos.includes(w.key) && (!disponiveis || disponiveis.includes(w.key))).map((w) => w.key);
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
 * do admin) alcança todos — e liga pela galeria do "Personalizar", porque o
 * padrão dele vem sem os blocos de setor.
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
