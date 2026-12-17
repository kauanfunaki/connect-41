// Quem lê cada artigo da ajuda (16/12/2026, BUG-1401) — uma regra só, usada pelo
// "?" do topo, pela central, pela página do artigo e pela Ceci.
//
// Até aqui a ajuda pedia que a pessoa fosse do setor **dono** do módulo, e o menu
// tem exceções: Arquivos, Solicitações, Atendimento, Chamados, Academia e as
// telas do Apoio são de todos. Quem era de outro setor abria a tela e, no "?",
// caía em "Não deu para abrir esta página". Administrador e Diretoria veem todos
// os setores, e por isso o erro não aparecia nos testes com a conta deles.
//
// Puro: o que depende do banco vem de `acessoServidor.ts` ou do layout.

import type { UserRole } from "@/generated/prisma/enums";
import { canViewSector, eDiretoria, isFullWrite } from "@/lib/auth/papeis";
import { MODULE_ROUTES, MODULOS_DO_MENU_GERAL, MODULOS_FORA_DO_MENU } from "@/lib/module-catalog";
import { artigoDaChave, artigoDoCaminho, moduloDoArtigo, PARES_DE_CAMINHO } from "./artigos";
import type { ParDeCaminho } from "./caminho";
import type { ArtigoDeAjuda } from "./tipos";

type Quem = { role: UserRole; sectors: string[] };
type Estado = { code: string; enabled: boolean; sectorCodes: readonly string[] };

/**
 * Os módulos que a pessoa abre, com as mesmas exceções do menu: o que mora no
 * Geral é de todos os setores (menos as senhas, que a Diretoria não abre, e os
 * Chamados, que têm a regra deles), e o resto é de quem enxerga o setor.
 */
export function modulosQueAPessoaAbre(p: {
  quem: Quem;
  estados: readonly Estado[];
  /** `temAcessoAoModulo` dos Chamados. */
  chamados: boolean;
  /** As telas em bloqueio e as novas (`telasEscondidasDaPessoa`). */
  escondidas?: ReadonlySet<string>;
}): Set<string> {
  const abre = new Set<string>();
  for (const m of p.estados) {
    if (!m.enabled || p.escondidas?.has(m.code)) continue;
    const pode =
      m.code === "helpdesk"
        ? p.chamados
        : m.code === "bpo_senhas"
          ? !eDiretoria(p.quem)
          : MODULOS_DO_MENU_GERAL.has(m.code) || canViewSector({ ...p.quem, subscriptionReadOnly: false }, m.sectorCodes);
    if (pode) abre.add(m.code);
  }
  return abre;
}

/** Os outros módulos que abrem tela deste artigo: os que o artigo diz e os da rota que ele explica. */
const OUTROS_MODULOS: ReadonlyMap<string, ReadonlySet<string>> = (() => {
  const m = new Map<string, Set<string>>();
  const por = (chave: string, modulo: string) => m.set(chave, (m.get(chave) ?? new Set()).add(modulo));
  for (const [modulo, rota] of Object.entries(MODULE_ROUTES)) {
    const artigo = artigoDoCaminho(rota);
    if (artigo) por(artigo.chave, modulo);
  }
  for (const { chave } of PARES_DE_CAMINHO) for (const modulo of artigoDaChave(chave)?.outrosModulos ?? []) por(chave, modulo);
  return m;
})();

/**
 * A pessoa lê o artigo? O das telas gerais, sempre; o de módulo, quem abre o
 * módulo — ou outro que leva a uma tela dele: "Enviar documentos" abre também
 * por Documentos e importações, com o módulo Documentos fiscais desligado.
 */
export function podeLerOArtigo(artigo: ArtigoDeAjuda, abre: ReadonlySet<string>): boolean {
  const modulo = moduloDoArtigo(artigo);
  if (!modulo || abre.has(modulo)) return true;
  return [...(OUTROS_MODULOS.get(artigo.chave) ?? [])].some((m) => abre.has(m));
}

/** O mesmo, pela chave — o formato que `buscarNaAjuda` e `buscarArtigos` pedem. */
export function leitorDeArtigos(abre: ReadonlySet<string>): (modulo: string | null, chave: string) => boolean {
  return (_modulo, chave) => {
    const artigo = artigoDaChave(chave);
    return artigo !== null && podeLerOArtigo(artigo, abre);
  };
}

/**
 * Os pares do "?" para esta pessoa. O artigo que ela não lê fica com a chave
 * vazia, e o "?" abre a central: sem o par, a tela cairia no artigo de um
 * caminho mais curto, que fala de outra.
 */
export function paresDoInterrogacao(abre: ReadonlySet<string>): ParDeCaminho[] {
  return PARES_DE_CAMINHO.map((p) => (podeLerOArtigo(artigoDaChave(p.chave)!, abre) ? p : { ...p, chave: "" }));
}

/**
 * Os módulos que a central e a Ceci listam no setor: os que a pessoa abre, sem
 * os que saíram do menu ("Conversas", "Tabelas oficiais"…) e sem os do Geral,
 * que já estão em `TELAS_GERAIS`.
 */
export function modulosDosSetores<T extends { code: string }>(estados: readonly T[], abre: ReadonlySet<string>): T[] {
  return estados.filter((m) => abre.has(m.code) && !MODULOS_FORA_DO_MENU.has(m.code) && !MODULOS_DO_MENU_GERAL.has(m.code));
}

/** Quem abre Configurações: o administrador e quem coordena um setor (a engrenagem do topo). */
export function abreConfiguracoes(quem: Quem): boolean {
  return isFullWrite(quem.role) || (quem.role === "SECTOR_ADMIN" && quem.sectors.length > 0);
}

/** As telas gerais desta pessoa: a de módulo, com o módulo; Configurações, para quem configura. */
export function telasGeraisDaPessoa<T extends { modulo?: string; soQuemConfigura?: boolean }>(telas: readonly T[], p: { abre: ReadonlySet<string>; configura: boolean }): T[] {
  return telas.filter((t) => (!t.modulo || p.abre.has(t.modulo)) && (!t.soQuemConfigura || p.configura));
}
