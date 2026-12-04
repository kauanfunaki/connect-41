// A matriz tela × setor da aba "Telas por setor" de Configurações › Permissões
// (02/12/2026, Ajustes Gerais 6C-2, FUN-962). Só leitura: quem muda é
// Configurações › Setores e módulos — mudar aqui seria uma segunda porta para a
// mesma regra.
//
// Cada célula diz como a tela chega ao setor:
//   - `dono`: o setor que opera o módulo (`TenantModule.sectorCode` ou o catálogo);
//   - `compartilhada`: um dos setores a mais ("Também em…", `TenantModuleSector`);
//   - `geral`: a tela mora no menu Geral e não está escondida para o setor
//     (`SectorMenuView`, pela mesma conta do menu — `telasOcultasDoGeralDoSetor`);
//   - `nenhum`: o setor não tem a tela no menu.
//
// Puro, sem banco: a página lê os módulos e as telas escondidas e entrega aqui.

import { MODULOS_DO_MENU_GERAL } from "@/lib/module-catalog";
import { telaDoGeralDoModulo, telasOcultasDoGeralDoSetor, type TelaDoGeral } from "@/lib/menuGeral";

export type ComoATelaChega = "dono" | "compartilhada" | "geral" | "nenhum";

export const ROTULO_DE_COMO_CHEGA: Record<ComoATelaChega, string> = {
  dono: "Dono",
  compartilhada: "Compartilhada",
  geral: "No menu Geral",
  nenhum: "—",
};

/**
 * As telas do Geral que só aparecem para o setor do módulo — os Cálculos do
 * DP: o administrador as vê no Geral, mas o menu as mostra só a quem vê o
 * setor dono (ver `setores/page.tsx`). Fornecedores e sacados também estava
 * aqui até 04/12/2026, quando voltou ao menu do BPO como Cadastros financeiros.
 */
const GERAL_SO_DO_SETOR: ReadonlySet<string> = new Set(["dp2_calculos"]);

export type ModuloParaMatriz = {
  code: string;
  label: string;
  enabled: boolean;
  /** O dono. */
  sectorCode: string;
  /** O dono primeiro, depois os que também usam. */
  sectorCodes: readonly string[];
};

export type LinhaDaTelaPorSetor = {
  code: string;
  label: string;
  celulas: Record<string, ComoATelaChega>;
};

export function comoATelaChega(
  modulo: ModuloParaMatriz,
  setor: string,
  ocultasPorSetor: Readonly<Record<string, readonly TelaDoGeral[]>>,
  visiveisPorSetor: Readonly<Record<string, readonly TelaDoGeral[]>>,
): ComoATelaChega {
  if (modulo.sectorCode === setor) return "dono";
  if (modulo.sectorCodes.includes(setor)) return "compartilhada";
  if (!MODULOS_DO_MENU_GERAL.has(modulo.code) || GERAL_SO_DO_SETOR.has(modulo.code)) return "nenhum";
  const tela = telaDoGeralDoModulo(modulo.code);
  if (tela && telasOcultasDoGeralDoSetor(setor, ocultasPorSetor, visiveisPorSetor).includes(tela)) return "nenhum";
  return "geral";
}

/** As telas ligadas no escritório, em ordem alfabética, com uma célula por setor. */
export function telasPorSetor(
  modulos: readonly ModuloParaMatriz[],
  setores: readonly string[],
  ocultasPorSetor: Readonly<Record<string, readonly TelaDoGeral[]>> = {},
  visiveisPorSetor: Readonly<Record<string, readonly TelaDoGeral[]>> = {},
): LinhaDaTelaPorSetor[] {
  return modulos
    .filter((m) => m.enabled)
    .map((m) => ({
      code: m.code,
      label: m.label,
      celulas: Object.fromEntries(setores.map((s) => [s, comoATelaChega(m, s, ocultasPorSetor, visiveisPorSetor)])),
    }))
    .sort((a, b) => a.label.localeCompare(b.label, "pt-BR"));
}
