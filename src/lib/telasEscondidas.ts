// Telas escondidas de quem não testa (09/12/2026, FUN-1169) — as regras, sem banco.
//
// Os testes acontecem no escritório 41 Tech, na produção, porque só lá estão as
// integrações reais. Para a equipe não ver nem usar tela pela metade, o que não
// está pronto fica escondido de quem não testa. Quem testa é quem passa pela
// manutenção: a Tech e o Super Admin (`passaPelaManutencao`).
//
// Duas telas ficam escondidas:
//
// - A tela em **Bloqueio** (Telas em manutenção, FUN-657): sai do menu, da
//   busca (Ctrl+K), das telas fixadas e das listas de telas do setor. O
//   endereço direto continua mostrando o aviso de manutenção (o proxy).
// - A **tela nova** (`setorDeDestino` no catálogo) enquanto está só na Tech:
//   como tela da Tech, os outros setores já não a veem; daqui, ela some também
//   para o administrador e a Diretoria de fora da Tech, que enxergam todos os
//   setores. A porta da tela (`abrirTelaDoModulo`) responde "não encontrada".
//
// Puro de propósito: o layout, as listas de telas e a porta da tela usam a
// mesma regra.

import { getModuleDef } from "@/lib/module-catalog";
import { SETOR_QUE_CONSERTA, modoQueVale, passaPelaManutencao, type ModoDaManutencao } from "@/lib/manutencao/regras";

type Quem = { role: string; sectors: readonly string[] };

/**
 * A tela é nova (`setorDeDestino` no catálogo) e, neste escritório, ainda não
 * foi ligada a nenhum setor além da Tech. `setores` são os setores da tela no
 * escritório (o dono e os do "Também em…").
 */
export function aindaSoNaTech(codigo: string, setores: readonly string[]): boolean {
  if (!getModuleDef(codigo)?.setorDeDestino) return false;
  return setores.every((s) => s === SETOR_QUE_CONSERTA);
}

/**
 * Se a pessoa abre a tela nova: abre sempre, menos a tela ainda só na Tech
 * para quem não testa. As outras regras (setor, papel, módulo ligado) são as
 * de sempre e vêm antes — aqui é só o que a tela nova acrescenta.
 */
export function abreTelaNova(quem: Quem, codigo: string, setores: readonly string[]): boolean {
  return !aindaSoNaTech(codigo, setores) || passaPelaManutencao(quem);
}

/**
 * As telas (códigos de módulo) que somem do menu, da busca, das telas fixadas
 * e das listas de telas da pessoa. Para quem testa, nenhuma: a Tech e o Super
 * Admin veem a chave inglesa no item bloqueado e a tela nova no menu da Tech.
 * A tela em teste (modo "teste") não entra: ela abre para todos, com a faixa.
 */
export function telasEscondidasDaPessoa(p: {
  quem: Quem;
  estados: readonly { code: string; sectorCodes: readonly string[] }[];
  manutencoes: readonly { moduleCode: string; modo: ModoDaManutencao; previsao: Date | null }[];
  agora: Date;
}): ReadonlySet<string> {
  const escondidas = new Set<string>();
  if (passaPelaManutencao(p.quem)) return escondidas;
  for (const t of p.manutencoes) if (modoQueVale(t, p.agora) === "bloqueio") escondidas.add(t.moduleCode);
  for (const m of p.estados) if (aindaSoNaTech(m.code, m.sectorCodes)) escondidas.add(m.code);
  return escondidas;
}

/** A lista sem as telas escondidas. */
export function semTelasEscondidas<T extends { code: string }>(telas: readonly T[], escondidas: ReadonlySet<string>): T[] {
  return escondidas.size ? telas.filter((t) => !escondidas.has(t.code)) : [...telas];
}
