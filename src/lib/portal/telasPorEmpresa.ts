// As telas do portal liberadas ou bloqueadas só para uma empresa (02/12/2026,
// FUN-968). Puro, sem banco: a leitura está em `telasBloqueadas.ts` e a tela
// da ficha da empresa monta a lista daqui.
//
// A regra geral continua a do escritório (Administração › Portal do cliente ›
// Telas liberadas, `PortalTelaBloqueada`). Por cima dela, uma empresa pode ter
// a exceção dela (`PortalTelaDaEmpresa`): a tela liberada para ela mesmo
// bloqueada no escritório — o cliente que testa antes —, ou bloqueada para ela
// mesmo liberada no escritório. Sem exceção, vale o escritório.
//
// O acesso com várias empresas (decisão desta entrega): a tela aparece se
// estiver liberada para **alguma** empresa do acesso. Não depende da empresa
// escolhida no topo, por três motivos: o menu é desenhado uma vez por entrada
// (o layout não roda de novo a cada navegação, e a troca de empresa não
// recarrega o menu); o bloqueio é de prontidão da tela, e não de permissão —
// o acesso já enxerga os dados de todas as empresas dele —; e uma tela que
// some e volta conforme a empresa escolhida confunde mais do que ajuda. Com
// uma empresa só, é exatamente a regra dela.
//
// A filial que o acesso vê pela matriz ("incluir filiais") segue a exceção da
// matriz quando não tem a dela — como a Ceci ligada na matriz. Assim, bloquear
// ou liberar uma tela para um grupo é uma escolha só, na ficha da matriz.

import { TELAS_DO_PORTAL, telaBloqueavel } from "./telas";

export type ExcecaoDeTela = { companyId: string; href: string; liberada: boolean };

/** A empresa da pergunta e, quando o acesso a vê pela matriz, a matriz. */
export type EmpresaDaPergunta = { id: string; matrizId?: string | null };

/** O estado de uma tela para uma empresa: a exceção dela, senão a da matriz, senão a regra do escritório. */
export function telaLiberadaParaAEmpresa(
  href: string,
  empresa: EmpresaDaPergunta,
  doEscritorio: ReadonlySet<string>,
  excecoes: readonly ExcecaoDeTela[]
): boolean {
  if (!telaBloqueavel(href)) return true;
  const daEmpresa = excecoes.find((e) => e.companyId === empresa.id && e.href === href);
  const daMatriz = empresa.matrizId ? excecoes.find((e) => e.companyId === empresa.matrizId && e.href === href) : undefined;
  const excecao = daEmpresa ?? daMatriz;
  return excecao ? excecao.liberada : !doEscritorio.has(href);
}

/**
 * As telas bloqueadas para um acesso com estas empresas: bloqueada só se estiver
 * bloqueada para todas. Sem empresa nenhuma, a regra do escritório.
 */
export function bloqueadasDoAcesso(
  doEscritorio: ReadonlySet<string>,
  excecoes: readonly ExcecaoDeTela[],
  empresas: readonly EmpresaDaPergunta[]
): Set<string> {
  if (empresas.length === 0) return new Set(doEscritorio);
  const bloqueadas = new Set<string>();
  for (const t of TELAS_DO_PORTAL) {
    if (!telaBloqueavel(t.href)) continue;
    if (empresas.every((e) => !telaLiberadaParaAEmpresa(t.href, e, doEscritorio, excecoes))) bloqueadas.add(t.href);
  }
  return bloqueadas;
}

/** O que a ficha grava para uma tela: seguir o escritório (apaga a exceção), liberar ou bloquear. */
export type EscolhaDaTela = "escritorio" | "liberada" | "bloqueada";

export type TelaDaEmpresa = {
  href: string;
  rotulo: string;
  /** O que o escritório diz da tela, para a opção "Como o escritório". */
  liberadaNoEscritorio: boolean;
  escolha: EscolhaDaTela;
  /** O que vale para a empresa, com a exceção. */
  liberada: boolean;
};

/**
 * A lista da ficha: as telas que se bloqueiam, na ordem do menu do portal, só
 * as que existem para o escritório pelos módulos (`visiveisPelosModulos`). A
 * ficha mostra a escolha da própria empresa; "Como o escritório" é a regra
 * geral.
 */
export function telasDaEmpresa(
  companyId: string,
  doEscritorio: ReadonlySet<string>,
  excecoes: readonly ExcecaoDeTela[],
  visiveisPelosModulos: ReadonlySet<string>
): TelaDaEmpresa[] {
  return TELAS_DO_PORTAL.filter((t) => telaBloqueavel(t.href) && visiveisPelosModulos.has(t.href)).map((t) => {
    const excecao = excecoes.find((e) => e.companyId === companyId && e.href === t.href);
    return {
      href: t.href,
      rotulo: t.rotulo,
      liberadaNoEscritorio: !doEscritorio.has(t.href),
      escolha: excecao ? (excecao.liberada ? "liberada" : "bloqueada") : "escritorio",
      liberada: telaLiberadaParaAEmpresa(t.href, { id: companyId }, doEscritorio, excecoes),
    };
  });
}

/** O resumo na linha do bloco da ficha: "Como o escritório" ou "2 exceções". */
export function resumoDasTelasDaEmpresa(telas: readonly TelaDaEmpresa[]): string {
  const excecoes = telas.filter((t) => t.escolha !== "escritorio").length;
  if (excecoes === 0) return "Como o escritório";
  return excecoes === 1 ? "1 exceção" : `${excecoes} exceções`;
}

/** Quantas empresas têm exceção em cada tela — o selo da lista do escritório. */
export function excecoesPorTela(excecoes: readonly ExcecaoDeTela[]): Map<string, { liberada: number; bloqueada: number }> {
  const mapa = new Map<string, { liberada: number; bloqueada: number }>();
  for (const e of excecoes) {
    if (!telaBloqueavel(e.href)) continue;
    const atual = mapa.get(e.href) ?? { liberada: 0, bloqueada: 0 };
    if (e.liberada) atual.liberada++;
    else atual.bloqueada++;
    mapa.set(e.href, atual);
  }
  return mapa;
}
