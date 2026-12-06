import { getModuleRoute, type IconeDeModulo } from "@/lib/module-catalog";
import { CAMINHO_DO_SPED, ETAPAS_DO_SPED } from "@/lib/fiscal/sped/etapas";
import { ABAS_DE_CONTRIBUICOES, TELAS_DE_CONTRIBUICOES, type TelaDeContribuicoes } from "@/lib/fiscal/sped/contribuicoes";

const ICONES_DE_CONTRIBUICOES: Record<TelaDeContribuicoes["chave"], IconeDeModulo> = { ajustes: "SquarePen", fechamento: "CheckCheck" };

// Agrupar no menu não altera a ativação independente de cada módulo.
export const MODULOS_SPED: ReadonlySet<string> = new Set([
  "fiscal_painel", "fiscal_classificacao", "fiscal_operacao", "fiscal_acervo",
  "fiscal_icms_ipi", "fiscal_contribuicoes", "fiscal_entregas",
  "fiscal_conferencia", "fiscal_configuracoes",
  "fiscal_fechamento",
]);

/**
 * No modo motor (26/10/2026) o menu só leva a telas com fonte: De-Para e
 * Regras não existem na API do motor, e Configurações é o cadastro das
 * empresas no motor.
 */
export function menuSped(modulos: readonly { code: string; href: string }[], { motor = false }: { motor?: boolean } = {}) {
  const ativos = new Set(modulos.map((m) => m.code));
  const telas = [
    { modulo: "fiscal_classificacao", label: "Classificação", href: "/sped-fiscal/motor/classificacao" },
    { modulo: ativos.has("fiscal_icms_ipi") ? "fiscal_icms_ipi" : "fiscal_contribuicoes", label: "Apuração", href: ativos.has("fiscal_icms_ipi") ? "/sped-fiscal/motor/icms-ipi" : "/sped-fiscal/motor/contribuicoes" },
    ...(motor ? [{ modulo: "fiscal_configuracoes", label: "Empresas", href: "/sped-fiscal/motor/configuracoes" }] : [
      { modulo: "fiscal_configuracoes", label: "De-Para CFOP", href: "/sped-fiscal/motor/configuracoes?aba=depara" },
      { modulo: "fiscal_configuracoes", label: "Regras", href: "/sped-fiscal/motor/configuracoes?aba=regras" },
    ]),
    { modulo: "fiscal_icms_ipi", label: "DCIP e DIME", href: "/sped-fiscal/dcip-dime" },
  ].filter((t) => ativos.has(t.modulo));
  // A Conferência fiscal saiu do Fiscal (05/12/2026, MIG-1084): é a Prévia de fechamento do BPO.
  const auxiliar = ["fiscal_acervo"].find((code) => ativos.has(code));
  // O SPED em quatro etapas (29/10/2026): Classificação, Apuração, Fechamento e
  // Gerar SPED numa tela só, com a empresa escolhida como no BPO. É a entrada
  // do item SPED; as telas antigas continuam abrindo pelo endereço.
  const etapas = ETAPAS_DO_SPED.some((e) => ativos.has(e.modulo)) || ativos.has("fiscal_contribuicoes");
  const href = etapas ? CAMINHO_DO_SPED : (telas[0]?.href ?? (auxiliar ? getModuleRoute(auxiliar) : undefined));
  // O painel do item SPED são as quatro etapas (pedido do Victor, 30/10/2026).
  // Painel, SPED gerados e Executar seguem abrindo pelo endereço.
  // Sem nenhuma etapa ligada, ficam as entradas que o escritório tem.
  const laterais: { label: string; href: string; modulo: string; area: AreaDoSped }[] = etapas
    ? ETAPAS_DO_SPED.filter(e => ativos.has(e.modulo) || e.chave === "apuracao" && ativos.has("fiscal_contribuicoes")).map(e => ({ label: e.rotulo, href: `${CAMINHO_DO_SPED}/${e.chave}`, modulo: e.chave === "apuracao" && !ativos.has(e.modulo) ? "fiscal_contribuicoes" : e.modulo, area: e.rotulo }))
    : [
      ...(ativos.has("fiscal_painel") ? [{ label: "Painel", href: "/sped-fiscal/motor", modulo: "fiscal_painel", area: "Painel" as const }] : []),
      ...(href ? [{ label: "Classificação e apuração", href, modulo: "fiscal_classificacao", area: "SPED" as const }] : []),
      ...(ativos.has("fiscal_entregas") ? [{ label: "SPED gerados", href: "/sped-fiscal/motor/entregas", modulo: "fiscal_entregas", area: "SPED gerados" as const }] : []),
    ];
  return { telas, href, laterais };
}

/**
 * O menu do Fiscal no jeito do SPED Generator (04/12/2026, MIG-1056, menu A
 * da página de opções): Progresso solto e os grupos Dados, SPED, Contribuições,
 * Entrega e Operação, com os nomes e a ordem da barra do SPED Generator. O
 * grupo que lá se chama "Fiscal" aqui é "SPED", porque o setor já é o Fiscal.
 * Entram só as telas que o Connect já tem (abordagem A: sem link para o SPED
 * Generator); as outras chegam nas próximas fases. Contábil e Financeiro, que
 * ficam na barra do SPED Generator, são do Contábil e do BPO.
 */
/** `tambem`: outros endereços que acendem a entrada (as abas de uma tela que moram em outra rota). */
export type TelaDoFiscal = { label: string; href: string; icone: IconeDeModulo; prefixo?: boolean; tambem?: readonly string[] };
export type GrupoDoFiscal = { label: string; icone: IconeDeModulo; telas: TelaDoFiscal[] };
export type MenuDoFiscal = { progresso: TelaDoFiscal | null; grupos: GrupoDoFiscal[]; absorvidos: string[] };

// `porModulo`: a entrada abre a primeira aba que a pessoa tem (a tela de Contribuições junta abas de módulos diferentes).
type Molde = TelaDoFiscal & { modulos: readonly string[]; porModulo?: readonly { modulo: string; href: string }[] };
const APURACAO = ["fiscal_icms_ipi", "fiscal_contribuicoes"] as const;
// O Progresso do mês (desenho B, fase 2) mora no endereço do antigo Painel fiscal.
const PROGRESSO: Molde = { label: "Progresso", href: "/sped-fiscal/motor", icone: "ChartColumn", modulos: ["fiscal_painel"] };
const GRUPOS: { label: string; icone: IconeDeModulo; telas: Molde[] }[] = [
  { label: "Dados", icone: "FolderOpen", telas: [
    // Enviar documentos e Importações são uma tela só, com a aba Recusados (fase 2, desenho B).
    { label: "Importações", href: "/sped-fiscal/enviar?aba=importacoes", icone: "Inbox", modulos: ["fiscal_acervo"] },
    // Cobertura e NFS-e ganharam tela própria (fase 3): a Cobertura saiu da aba de Documentos e importações.
    { label: "Cobertura", href: "/sped-fiscal/cobertura", icone: "ChartLine", modulos: ["fiscal_acervo"] },
    { label: "Documentos", href: "/documentos-fiscais", icone: "ReceiptText", modulos: ["fiscal_documentos"], prefixo: true },
    { label: "NFS-e", href: "/sped-fiscal/nfse", icone: "Receipt", modulos: ["fiscal_acervo"] },
    { label: "Contratos e recibos", href: "/sped-fiscal/classificacao?vista=apoio", icone: "FileSignature", modulos: ["fiscal_classificacao"] },
    { label: "Enviar documentos", href: "/sped-fiscal/enviar", icone: "Package", modulos: ["fiscal_acervo"] },
  ] },
  { label: "SPED", icone: "FileSpreadsheet", telas: [
    { label: "Classificação", href: "/sped-fiscal/classificacao", icone: "ClipboardList", modulos: ["fiscal_classificacao"] },
    { label: "Apuração", href: "/sped-fiscal/apuracao", icone: "Calculator", modulos: APURACAO },
    { label: "Livros fiscais", href: "/sped-fiscal/apuracao?vista=livro", icone: "BookOpen", modulos: APURACAO },
    // Uma tela com as abas De-Para CFOP e Regras (fase 4, desenho B): cada item abre a aba dele
    // (`hrefDaAbaDasRegras`; o endereço vai escrito para o menu não carregar o de-para).
    { label: "De-Para CFOP", href: "/sped-fiscal/regras", icone: "ArrowLeftRight", modulos: ["fiscal_configuracoes"] },
    { label: "Regras", href: "/sped-fiscal/regras?aba=regras", icone: "Ruler", modulos: ["fiscal_configuracoes"] },
    // Tela própria desde a fase 3 (desenho C); o endereço antigo leva para cá.
    { label: "DCIP e DIME", href: "/sped-fiscal/dcip-dime", icone: "Landmark", modulos: ["fiscal_icms_ipi"] },
  ] },
  // Contribuições em duas telas (06/12/2026, MEL-1132, seção 4 A): "Ajustes e arquivo" e
  // "Fechamento e demonstrativo", cada uma com duas abas (`TELAS_DE_CONTRIBUICOES`).
  { label: "Contribuições", icone: "Receipt", telas: TELAS_DE_CONTRIBUICOES.map((tela) => {
    const abas = tela.abas.map((chave) => ABAS_DE_CONTRIBUICOES.find((a) => a.chave === chave)!);
    return { label: tela.rotulo, href: abas[0].href, icone: ICONES_DE_CONTRIBUICOES[tela.chave], modulos: abas.map((a) => a.modulo), porModulo: abas.map((a) => ({ modulo: a.modulo, href: a.href })) };
  }) },
  { label: "Entrega", icone: "BadgeCheck", telas: [
    { label: "SPED gerados", href: "/sped-fiscal/motor/entregas", icone: "FileSpreadsheet", modulos: ["fiscal_entregas"] },
    { label: "O que foi entregue", href: "/sped-fiscal/motor/entregas?aba=entregas", icone: "BadgeCheck", modulos: ["fiscal_entregas"] },
  ] },
  { label: "Operação", icone: "Workflow", telas: [
    // Uma tela com abas Fila, Execuções e Erros (desenho B, fase 2 do MIG-1056); a Fila é a padrão.
    { label: "Executar", href: "/sped-fiscal/executar", icone: "Workflow", modulos: ["fiscal_operacao"] },
    { label: "Execuções", href: "/sped-fiscal/executar?aba=execucoes", icone: "Clock", modulos: ["fiscal_operacao"] },
    { label: "Erros", href: "/sped-fiscal/executar?aba=erros", icone: "MessageSquareWarning", modulos: ["fiscal_operacao"] },
    // A empresa é a do Connect (Empresas A): o SPED Generator tinha um cadastro próprio.
    { label: "Empresas", href: "/empresas", icone: "Building2", modulos: [], prefixo: true },
    // Tela própria desde 05/12/2026 (as perguntas ao fiscal, abertas e respondidas), no módulo do Executar.
    { label: "Questões fiscais", href: "/sped-fiscal/questoes", icone: "MessagesSquare", modulos: ["fiscal_operacao"] },
  ] },
];

function semModulos(t: Molde, ativos: ReadonlySet<string>): TelaDoFiscal {
  const abertas = t.porModulo?.filter((p) => ativos.has(p.modulo)).map((p) => p.href) ?? [];
  const href = abertas[0] ?? t.href;
  const tambem = abertas.slice(1);
  return { label: t.label, href, icone: t.icone, ...(t.prefixo ? { prefixo: true } : {}), ...(tambem.length ? { tambem } : {}) };
}

export function menuDoFiscal(modulos: readonly { code: string }[]): MenuDoFiscal {
  const ativos = new Set(modulos.map((m) => m.code));
  // Só o setor com algum módulo do SPED ganha este menu; os outros seguem como estão.
  if (![...MODULOS_SPED].some((code) => ativos.has(code))) return { progresso: null, grupos: [], absorvidos: [] };
  const liga = (t: Molde) => t.modulos.length === 0 || t.modulos.some((code) => ativos.has(code));
  const grupos = GRUPOS.map((g) => ({ label: g.label, icone: g.icone, telas: g.telas.filter(liga).map((t) => semModulos(t, ativos)) })).filter((g) => g.telas.length > 0);
  return {
    progresso: liga(PROGRESSO) ? semModulos(PROGRESSO, ativos) : null,
    grupos,
    // Documentos fiscais passa para dentro de Dados: sai do menu comum do setor.
    absorvidos: ativos.has("fiscal_documentos") ? ["fiscal_documentos"] : [],
  };
}

/**
 * A tela acesa: o mesmo caminho e os mesmos parâmetros do endereço dela. Entre
 * duas do mesmo caminho vence a mais específica (Livros fiscais sobre Apuração);
 * as marcadas com `prefixo` acendem também nas telas de dentro (o documento, a empresa).
 * Os endereços de `tambem` contam como da entrada: devolve o `href` dela.
 */
export function telaAtivaDoFiscal(telas: readonly Pick<TelaDoFiscal, "href" | "prefixo" | "tambem">[], pathname: string, params: { get(nome: string): string | null }): string | undefined {
  let melhor: { href: string; pontos: number } | undefined;
  for (const { href: daEntrada, prefixo, tambem = [] } of telas) {
    for (const href of [daEntrada, ...tambem]) {
      const [caminho, busca = ""] = href.split("?");
      const exato = pathname === caminho;
      if (!exato && !(prefixo && pathname.startsWith(`${caminho}/`))) continue;
      const pedidos = [...new URLSearchParams(busca)];
      if (!pedidos.every(([k, v]) => params.get(k) === v)) continue;
      const pontos = (exato ? 100 : 0) + pedidos.length;
      if (!melhor || pontos > melhor.pontos) melhor = { href: daEntrada, pontos };
    }
  }
  return melhor?.href;
}

// "SPED" marca "Classificação e apuração"; documentos e conferência não têm
// entrada lateral própria e só acendem o item SPED (26/10/2026).
export type AreaDoSped = (typeof ETAPAS_DO_SPED)[number]["rotulo"] | "SPED" | "Painel" | "SPED gerados" | "Executar" | "Outras";

export function areaSpedAtiva(pathname: string): AreaDoSped | undefined {
  const etapa = ETAPAS_DO_SPED.find((e) => pathname.startsWith(`${CAMINHO_DO_SPED}/${e.chave}`));
  if (etapa) return etapa.rotulo;
  if (pathname === "/sped-fiscal/motor") return "Painel";
  if (pathname === "/sped-fiscal/motor/entregas") return "SPED gerados";
  if (pathname === "/sped-fiscal/motor/operacao") return "Executar";
  // A entrada do SPED só por igualdade: desde 05/11/2026 as telas do motor
  // moram embaixo dela (/sped-fiscal/motor), e o prefixo as marcaria todas.
  if (pathname === CAMINHO_DO_SPED || ["/sped-fiscal/motor/classificacao", "/sped-fiscal/motor/icms-ipi", "/sped-fiscal/motor/contribuicoes", "/sped-fiscal/motor/configuracoes"].some((p) => pathname === p || pathname.startsWith(`${p}/`))) return "SPED";
  if (pathname.startsWith("/sped-fiscal/motor/")) return "Outras";
}
