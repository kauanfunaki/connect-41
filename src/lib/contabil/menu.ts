// O menu do Contábil por rotina (18/12/2026, MEL-1466): como o do Fiscal
// (`menuDoFiscal`, MEL-1132), uma entrada por tela, nos grupos do trabalho do
// mês — e não pelo módulo. O Contábil Core é um módulo só com abas (extrato,
// NEO, comprovantes, cartões, conciliação, relatórios…), e o menu comum o
// mostrava como uma linha; aqui cada aba que é trabalho do mês ganha a sua
// entrada:
//
// - "Rotina do mês": importações e extrato, NEO, comprovantes e cartões do Core;
// - "Lançamentos Domínio": os sete passos do /contabil do SPED Generator, cada
//   um uma tela do /sped-contabil, nos nomes e na ordem de lá (18/12/2026,
//   MIG-1085, menu B) — grupo próprio, logo depois da rotina;
// - "Conciliação": a bancária e a de fornecedores (o ConcilPro) do Core;
// - "Relatórios": balancete e DRE do Core e a Revisão do fechamento — e as
//   telas novas do Contábil com o grupo "Relatórios" no catálogo entram aqui
//   sozinhas (é o lugar da "Balancete e razão da Domínio", que vem depois);
// - "Obrigações": o SPED Contribuições, os prazos da Agenda e, para quem gere,
//   os modelos de obrigação (o fechamento do mês e as obrigações do ano). O
//   SPED Contribuições fica aqui, e não solto ao lado dos Lançamentos Domínio
//   (MIG-1085): é a EFD que o escritório entrega, junto dos prazos dela.
//
// O "Contábil Core" fica solto no alto: abre o Painel, e as abas de cadastro
// (Regras, Contrapartes, Registros, Notas, Configurações) seguem pelas abas da
// tela. Cada entrada só aparece com o módulo dela ligado no setor (o Core está
// desligado até a virada: o menu mostra o que houver). Os módulos que o menu
// leva para os grupos saem do menu comum do setor (`absorvidos`), e a ordem
// escolhida no "Organizar menu" vale para o que sobra, como no Fiscal.
//
// Só o setor Contábil ganha este menu: o BPO e quem mais usar o Core por
// compartilhamento seguem com o menu de sempre.
//
// Puro, sem banco: o AppShell (cliente) e a página de setores usam.

import { getModuleDef, type IconeDeModulo } from "@/lib/module-catalog";
import { telaAtivaDoFiscal, type TelaDoFiscal } from "@/lib/fiscal/menu-sped";
import { ETAPAS_DO_CONTABIL, etapaDaSecao, grupoContabil, type EtapaDoContabil } from "./navegacao";

export const SETOR_DO_MENU_DO_CONTABIL = "contabil";
export const CAMINHO_DO_CORE = "/contabil-core";
export const CAMINHO_DO_SPED_CONTABIL = "/sped-contabil";

/** Os módulos que o menu leva para os grupos (os outros do setor seguem no menu comum). */
export const MODULOS_DO_MENU_DO_CONTABIL: ReadonlySet<string> = new Set(["contabil_core", "contabil_sped", "contabil_revisao", "contabil_lancamentos"]);

export type TelaDoContabil = TelaDoFiscal;
export type GrupoDoContabil = { label: string; icone: IconeDeModulo; telas: TelaDoContabil[] };
export type MenuDoContabil = { core: TelaDoContabil | null; grupos: GrupoDoContabil[]; absorvidos: string[] };

type Molde = TelaDoContabil & { modulos: readonly string[]; soQuemGere?: boolean };

const core = (aba: string, extra: Record<string, string> = {}) => `${CAMINHO_DO_CORE}?${new URLSearchParams({ aba, ...extra })}`;
const sped = (aba: string, secao: string) => `${CAMINHO_DO_SPED_CONTABIL}?${new URLSearchParams({ aba, secao })}`;

/** Os Lançamentos Domínio e o SPED Contribuições: as duas portas do /sped-contabil. */
export const HREF_DOS_LANCAMENTOS = sped("lancamentos", "entradas");
export const HREF_DAS_CONTRIBUICOES = sped("contribuicoes", "gerar");

export const GRUPO_LANCAMENTOS_DOMINIO = "Lançamentos Domínio";
export const ICONE_DO_GRUPO_CONTABIL: IconeDeModulo = "FileSpreadsheet";
export const ROTULO_CONTRIBUICOES = "SPED Contribuições";

const ICONE_DO_PASSO: Record<EtapaDoContabil["chave"], IconeDeModulo> = {
  entradas: "ClipboardList",
  pendencias: "MessageSquareWarning",
  depara: "ArrowLeftRight",
  lancamentos: "ReceiptText",
  pagamentos: "Receipt",
  saidas: "TrendingUp",
  lote: "Package",
};

/** O endereço de cada passo: a primeira aba dele. O do passo 1 é o `HREF_DOS_LANCAMENTOS`. */
const hrefDoPasso = (e: EtapaDoContabil) => sped("lancamentos", e.secoes[0][0]);

const CORE: Molde = { label: "Contábil Core", href: CAMINHO_DO_CORE, icone: "BookOpen", modulos: ["contabil_core"] };

export const NOME_DO_GRUPO_DE_RELATORIOS = "Relatórios";

const GRUPOS: { label: string; icone: IconeDeModulo; telas: Molde[] }[] = [
  {
    label: "Rotina do mês",
    icone: "CalendarClock",
    telas: [
      { label: "Importações e extrato", href: core("importacoes"), tambem: [core("extrato")], icone: "Inbox", modulos: ["contabil_core"] },
      { label: "NEO", href: core("neo"), icone: "Target", modulos: ["contabil_core"] },
      { label: "Comprovantes", href: core("comprovantes"), icone: "ReceiptText", modulos: ["contabil_core"] },
      { label: "Cartões", href: core("cartoes"), icone: "Receipt", modulos: ["contabil_core"] },
      // O razão próprio (18/12/2026, FUN-893): os lançamentos manuais do mês. O "Razão e saldos" entra em Relatórios pelo catálogo.
      { label: "Lançamentos contábeis", href: "/contabil/lancamentos", icone: "SquarePen", modulos: ["contabil_lancamentos"], prefixo: true },
    ],
  },
  {
    label: GRUPO_LANCAMENTOS_DOMINIO,
    icone: ICONE_DO_GRUPO_CONTABIL,
    telas: ETAPAS_DO_CONTABIL.map((e) => ({ label: e.rotulo, href: hrefDoPasso(e), icone: ICONE_DO_PASSO[e.chave], modulos: ["contabil_sped"] })),
  },
  {
    label: "Conciliação",
    icone: "CheckCheck",
    telas: [
      { label: "Conciliação bancária", href: core("conciliacao"), icone: "Landmark", modulos: ["contabil_core"] },
      { label: "Fornecedores (ConcilPro)", href: core("conciliacao", { vista: "fornecedores" }), icone: "Users", modulos: ["contabil_core"] },
    ],
  },
  {
    label: NOME_DO_GRUPO_DE_RELATORIOS,
    icone: "ChartPie",
    telas: [
      { label: "Balancete", href: core("relatorios", { vista: "balancete" }), icone: "FileSpreadsheet", modulos: ["contabil_core"] },
      { label: "DRE", href: core("relatorios"), icone: "ChartLine", modulos: ["contabil_core"] },
      { label: "Revisão do fechamento", href: "/revisao-contabil", icone: "CheckCheck", modulos: ["contabil_revisao"], prefixo: true },
    ],
  },
  {
    label: "Obrigações",
    icone: "AlarmClock",
    telas: [
      { label: ROTULO_CONTRIBUICOES, href: HREF_DAS_CONTRIBUICOES, icone: "FileSpreadsheet", modulos: ["contabil_sped"] },
      // Os prazos das obrigações geradas (o fechamento, a ECD, a ECF…), na lista de prazos da Agenda.
      { label: "Prazos das obrigações", href: "/agenda?view=prazos", icone: "CalendarClock", modulos: [] },
      { label: "Modelos de obrigação", href: "/admin/obrigacoes/regime", icone: "ClipboardList", modulos: [], soQuemGere: true },
    ],
  },
];

export type ModuloDoMenu = { code: string; label?: string; href?: string };

/**
 * O menu do Contábil para os módulos ligados no setor. Fora do Contábil, ou sem
 * nenhum módulo do menu ligado, sai vazio e o setor segue com o menu comum.
 * `podeGerirObrigacoes`: quem abre Obrigações por regime (o administrador e o
 * gestor de setor) vê a entrada dos modelos.
 */
export function menuDoContabil(setor: string | null | undefined, modulos: readonly ModuloDoMenu[], { podeGerirObrigacoes = false }: { podeGerirObrigacoes?: boolean } = {}): MenuDoContabil {
  const vazio: MenuDoContabil = { core: null, grupos: [], absorvidos: [] };
  if (setor !== SETOR_DO_MENU_DO_CONTABIL) return vazio;
  const ativos = new Set(modulos.map((m) => m.code));
  if (![...MODULOS_DO_MENU_DO_CONTABIL].some((code) => ativos.has(code))) return vazio;

  const liga = (t: Molde) => (t.modulos.length === 0 || t.modulos.some((code) => ativos.has(code))) && (!t.soQuemGere || podeGerirObrigacoes);
  const semMolde = ({ label, href, icone, prefixo, tambem }: Molde): TelaDoContabil => ({ label, href, icone, ...(prefixo ? { prefixo } : {}), ...(tambem?.length ? { tambem } : {}) });

  // As telas do setor que o catálogo põe em Relatórios (a "Balancete e razão da Domínio", quando vier) entram no grupo.
  const relatoriosDoSetor = modulos.filter((m) => !MODULOS_DO_MENU_DO_CONTABIL.has(m.code) && m.href && getModuleDef(m.code)?.sectorCode === SETOR_DO_MENU_DO_CONTABIL && getModuleDef(m.code)?.group === NOME_DO_GRUPO_DE_RELATORIOS);

  const grupos = GRUPOS.map((g) => {
    const telas = g.telas.filter(liga).map(semMolde);
    if (g.label === NOME_DO_GRUPO_DE_RELATORIOS) {
      for (const m of relatoriosDoSetor) telas.push({ label: m.label ?? getModuleDef(m.code)!.label, href: m.href!, icone: getModuleDef(m.code)!.icon, prefixo: true });
    }
    return { label: g.label, icone: g.icone, telas };
  });
  return {
    core: liga(CORE) ? semMolde(CORE) : null,
    grupos: grupos.filter((g) => g.telas.length > 0),
    absorvidos: [...[...MODULOS_DO_MENU_DO_CONTABIL].filter((code) => ativos.has(code)), ...relatoriosDoSetor.map((m) => m.code)],
  };
}

/**
 * A entrada acesa. No /sped-contabil vale o grupo da tela: Contribuições, ou o
 * passo dos Lançamentos Domínio da seção aberta (MIG-1085); nas outras, o
 * caminho e os parâmetros do endereço (`telaAtivaDoFiscal`). A aba do Core sem
 * entrada própria (Painel, Regras, Contrapartes…) acende o "Contábil Core".
 */
export function telaAtivaDoContabil(menu: MenuDoContabil, pathname: string, params: { get(nome: string): string | null }): string | undefined {
  const telas = menu.grupos.flatMap((g) => g.telas);
  if (pathname === CAMINHO_DO_SPED_CONTABIL) {
    const contribuicoes = grupoContabil({ aba: params.get("aba") ?? undefined, grupo: params.get("grupo") ?? undefined, secao: params.get("secao") ?? params.get("ver") ?? undefined }) === "contribuicoes";
    const alvo = contribuicoes ? HREF_DAS_CONTRIBUICOES : hrefDoPasso(etapaDaSecao(params.get("secao") ?? params.get("ver") ?? ""));
    return telas.some((t) => t.href === alvo) ? alvo : undefined;
  }
  const acesa = telaAtivaDoFiscal(telas, pathname, params);
  if (acesa) return acesa;
  if (menu.core && pathname === CAMINHO_DO_CORE) return menu.core.href;
  return undefined;
}

/** A empresa e o mês escolhidos seguem nas telas do Core e do SPED Contábil, como o item SPED levava. */
export function comRecorteDoContabil(href: string, params: { get(nome: string): string | null }): string {
  const [caminho, busca = ""] = href.split("?");
  if (caminho !== CAMINHO_DO_CORE && caminho !== CAMINHO_DO_SPED_CONTABIL) return href;
  const q = new URLSearchParams(busca);
  for (const campo of ["empresa", "mes"]) {
    const valor = params.get(campo);
    if (valor) q.set(campo, valor);
  }
  return q.size ? `${caminho}?${q}` : caminho;
}

// ─── Os passos fora do menu do Contábil (MIG-1085) ───────────────────────────
//
// Onde o `contabil_sped` aparece no menu comum (outro setor com o módulo
// compartilhado) e na busca (Ctrl K), os passos e o SPED Contribuições saem da
// mesma lista do grupo acima.

export type TelaDoPasso = { chave: string; label: string; href: string; icone: IconeDeModulo; ativa: boolean };

/** O endereço com a empresa e o mês escolhidos. */
function comEmpresaEMes(href: string, params: { get(nome: string): string | null }): string {
  return comRecorteDoContabil(href, params);
}

/** Os sete passos e o SPED Contribuições, com a tela acesa conforme o endereço aberto. */
export function telasDoContabil(pathname: string, params: { get(nome: string): string | null }): { passos: TelaDoPasso[]; contribuicoes: TelaDoPasso } {
  const aqui = pathname === CAMINHO_DO_SPED_CONTABIL;
  const pedido = { aba: params.get("aba") ?? undefined, grupo: params.get("grupo") ?? undefined, secao: params.get("secao") ?? params.get("ver") ?? undefined };
  const naContribuicao = aqui && grupoContabil(pedido) === "contribuicoes";
  const acesa = aqui && !naContribuicao ? etapaDaSecao(pedido.secao ?? "").chave : null;
  return {
    passos: ETAPAS_DO_CONTABIL.map((e) => ({ chave: e.chave, label: e.rotulo, href: comEmpresaEMes(hrefDoPasso(e), params), icone: ICONE_DO_PASSO[e.chave], ativa: acesa === e.chave })),
    contribuicoes: { chave: "contribuicoes", label: ROTULO_CONTRIBUICOES, href: comEmpresaEMes(HREF_DAS_CONTRIBUICOES, params), icone: "FileSpreadsheet", ativa: naContribuicao },
  };
}

/** As telas para a busca (Ctrl K): os passos e o SPED Contribuições, sem empresa nem mês. */
export function telasDoContabilNaBusca(setor: string): { code: string; label: string; href: string; setor: string }[] {
  const { passos, contribuicoes } = telasDoContabil("", { get: () => null });
  return [...passos, contribuicoes].map((t) => ({ code: "contabil_sped", label: t.label, href: t.href, setor }));
}
