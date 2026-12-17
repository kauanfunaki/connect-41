import { readdirSync, readFileSync } from "fs";
import path from "path";

// A varredura do teste-guarda do design system (04/12/2026, Controle interno
// MEL-1033). Lê o `src` como texto, sem compilar, e acha o que as regras de
// `docs/DESIGN-SYSTEM.md` proíbem. Quem decide o que falha é o
// `guardaDoDesignSystem.test.ts`; aqui só se acha e se conta.

export const SRC = path.resolve(__dirname, "../..");

export type Regra =
  | "texto-fixo"
  | "medida-fixa"
  | "cor-fixa"
  | "texto-fora-do-papel"
  | "cor-fora-do-token"
  | "botao-a-mao"
  | "tabela-fora-do-casco"
  | "h1-a-mao"
  | "filtro-a-mao"
  | "prioridade-fora-do-componente"
  | "cartao-a-mao"
  | "linha-na-largura-toda"
  | "coluna-sem-cabecalho"
  | "rodape-a-mao";

export type Achado = { regra: Regra; arquivo: string; linha: number; trecho: string };

/** O que cada regra cobra e onde está escrita. Vai na mensagem do teste. */
export const REGRAS: Record<Regra, string> = {
  "texto-fixo":
    "Tamanho de texto cravado (`text-[13px]`). Use o papel: `text-ui`, `text-label`, `text-body`… (docs/PLANO-CORRECAO-DESIGN.md, Etapa 1).",
  "medida-fixa":
    "Valor fixo do Tailwind (`p-[7px]`, `w-[312px]`, `rounded-[5px]`, `shadow-[…]`). Use a escala (`p-2`, `w-72`, `rounded-md`, `shadow-xs`) ou o token por `var(--…)`.",
  "cor-fixa":
    "Cor cravada (hex, rgb, hsl) fora do `globals.css`. Use o token `--color-*` (`text-fg-muted`, `bg-surface`, `text-danger`…).",
  "texto-fora-do-papel":
    "Tamanho do Tailwind (`text-sm`, `text-xs`, `text-lg`…) fora da escala do Connect. Use o papel `text-*` do `globals.css`.",
  "cor-fora-do-token":
    "Cor da paleta do Tailwind (`text-gray-500`, `bg-blue-600`, `text-white`, `bg-black/40`). Use o token: `text-on-brand`, `text-fg`, `bg-surface`… — o fundo do diálogo já vem no `Modal`.",
  "botao-a-mao":
    "`<button>` montado à mão: use `Button` ou `IconButton` (src/components/ui). Os campos (`<input>`, `<select>`, `<textarea>`) o ESLint já barra, com as exceções escritas no eslint.config.mjs.",
  "tabela-fora-do-casco":
    "`<table>` fora do casco da lista. Use `CascoDaTabela` com `TabelaPadrao`/`TabelaNoDesktop padrao`, ou a classe `.c41-tabela` (docs/PLANO-CORRECAO-DESIGN.md, regras de 30/09).",
  "h1-a-mao":
    "`<h1>` montado à mão: o título da tela e da ficha é o `PageHeader` (src/components/ui), com `meta`, `voltar` e `imagem` (docs/DESIGN-SYSTEM-CABECALHO.md, 04/12/2026).",
  "filtro-a-mao":
    "`<FilterButton>` com painel próprio: o recorte da lista é o `FiltrosDaTela` (src/components/shared), com as etiquetas do filtro ligado (docs/DESIGN-SYSTEM-FILTROS-DA-LISTA.md, 04/12/2026).",
  "prioridade-fora-do-componente":
    "Prioridade desenhada à mão: um mapa de cor/tom por prioridade (`PRIORITY_COLOR`, `TOM_DA_PRIORIDADE`…) ou um `<Selo>` com \"Prioridade …\". Use `ui/Prioridade` (bandeira e texto) e a escala de `lib/prioridade.ts`; no formulário, `SelectDePrioridade` (docs/DESIGN-SYSTEM-PRIORIDADE.md).",
  "cartao-a-mao":
    "Cartão montado à mão (`<div>`/`<section>` com `border`, `rounded-lg` e `bg-surface`). Use o `Card` — a seção da tela com título é o `SecaoDaTela`, a lista com título é a `ListaComTitulo` (docs/DESIGN-SYSTEM-RECEITAS.md, 10/12/2026).",
  "linha-na-largura-toda":
    "`colSpan` de 3 ou mais colunas (ou do total delas) numa tabela do casco: a célula na largura toda desmonta as colunas das outras linhas. A situação ou o motivo vão numa coluna própria, com `TextoDaCelula`; a lista vazia é o `EmptyState` no lugar da tabela, dentro do `CascoDaTabela` (docs/DESIGN-SYSTEM-TABELAS.md, docs/DESIGN-SYSTEM-RECEITAS.md).",
  "coluna-sem-cabecalho":
    "`<th>` vazio: a coluna dos botões da linha é o `CabecalhoDeAcoes` (src/components/shared/ListaResponsiva), que tem o nome para o leitor de tela (docs/DESIGN-SYSTEM-TABELAS.md).",
  "rodape-a-mao":
    "Rodapé de janela montado à mão (`<div className=\"flex justify-end …\">` com Cancelar ou Fechar). Use o `FormFooter` no formulário e o `RodapeDaJanela` no resto (docs/DESIGN-SYSTEM-FORMULARIOS.md, 17/12/2026).",
};

/**
 * Exceções permanentes, com motivo: o que a regra não cobra, de propósito.
 * Diferente da lista congelada (o legado de 04/12, que só diminui), esta é a
 * fronteira da regra. Entrar aqui pede o motivo e a revisão do Kauan no PR.
 */
export const PERMITIDOS: { regra: Regra | "todas"; arquivos: RegExp; motivo: string }[] = [
  { regra: "todas", arquivos: /^app\/globals\.css$/, motivo: "É onde moram os tokens." },
  { regra: "todas", arquivos: /^generated\//, motivo: "Código gerado pelo Prisma." },
  { regra: "todas", arquivos: /^components\/designSystem\//, motivo: "O próprio teste-guarda, que cita os exemplos." },
  {
    regra: "botao-a-mao",
    arquivos: /^components\/(ui|shared)\//,
    motivo: "São os componentes: o `Button` é feito de `<button>`.",
  },
  {
    regra: "tabela-fora-do-casco",
    arquivos: /^components\/(ui|shared)\//,
    motivo: "São os componentes do casco.",
  },
  {
    regra: "cor-fixa",
    arquivos: /^lib\//,
    motivo:
      "Cor como dado (setor, etiqueta, paleta escolhida, série de gráfico — 'são dado, não estilo', PLANO-CORRECAO-DESIGN) e documentos gerados (PDF, e-mail, imagem de compartilhamento), que não leem o tema.",
  },
  {
    regra: "cor-fixa",
    arquivos: /^app\/(manifest\.ts|\(portal\)\/portal\/manifest\.webmanifest\/route\.ts)$/,
    motivo: "O manifesto do PWA pede `theme_color` em hex.",
  },
  {
    regra: "h1-a-mao",
    arquivos: /^components\/(ui|shared)\//,
    motivo: "São os componentes: o `PageHeader` é feito de `<h1>`.",
  },
  {
    regra: "h1-a-mao",
    arquivos: /^(app\/(sobre|pedido)\/|components\/(site|carreiras|publico|entrada)\/)/,
    motivo:
      "Páginas públicas, fora do casco do app (site, carreiras, pedido do cliente, entrada, telas de aviso públicas, Sobre): têm o cabeçalho da página pública, não o `PageHeader`.",
  },
  {
    regra: "filtro-a-mao",
    arquivos: /^components\/(ui|shared)\//,
    motivo: "São os componentes: o `FiltrosDaTela` é feito do `FilterButton`.",
  },
  {
    regra: "cartao-a-mao",
    arquivos: /^components\/(ui|shared)\//,
    motivo: "São os componentes: o `Card`, a `ListaComTitulo` e o casco desenham o cartão.",
  },
  {
    regra: "linha-na-largura-toda",
    arquivos: /^components\/(ui|shared)\//,
    motivo: "São os componentes do casco.",
  },
  {
    regra: "coluna-sem-cabecalho",
    arquivos: /^components\/(ui|shared)\//,
    motivo: "São os componentes: o `CabecalhoDeAcoes` é feito de `<th>`.",
  },
  {
    regra: "rodape-a-mao",
    arquivos: /^components\/(ui|shared)\//,
    motivo: "São os componentes do rodapé.",
  },
];

export function permitido(regra: Regra, arquivo: string): boolean {
  return PERMITIDOS.some((p) => (p.regra === "todas" || p.regra === regra) && p.arquivos.test(arquivo));
}

/** Troca comentário por espaço, mantendo as quebras de linha (o número da linha não muda). */
function semComentarios(texto: string): string {
  const branco = (m: string) => m.replace(/[^\n]/g, " ");
  return texto
    .replace(/\/\*[\s\S]*?\*\//g, branco)
    .replace(/(^|[^:"'`\\])\/\/[^\n]*/g, (m, antes: string) => antes + branco(m.slice(antes.length)));
}

/** O rodapé só existe em quem monta janela; a barra de botões da página não conta. */
const RE_JANELA = /<(?:Modal|SlideOver)\b/;
const RE_RODAPE = /(<div className="[^"]*\bjustify-end\b[^"]*">)\s*<Button\b(?:(?!<\/div>)[\s\S]){0,300}?>\s*(?:Cancelar|Fechar)\b/g;

const VARIANTE = "(?:[a-z0-9-]+:|\\[[^\\]\\s]+\\]:)*";
const CORES_DO_TAILWIND =
  "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const PROPRIEDADES_DE_COR =
  "text|bg|border|border-[trblxy]|ring|ring-offset|outline|fill|stroke|from|via|to|divide|placeholder|accent|caret|decoration|shadow";

const RE_ARBITRARIO = new RegExp(`(?<![\\w-])${VARIANTE}(-?[a-z][a-z0-9-]*)-\\[([^\\]\\s"'\`]+)\\](?!:)`, "g");
const RE_COR_FIXA = /(?<=["'`\s(:,=])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])|\b(?:rgba?|hsla?)\(/g;
const RE_TAMANHO_DO_TAILWIND = new RegExp(`(?<![\\w-])${VARIANTE}text-(?:xs|sm|base|lg|xl|[2-9]xl)(?![\\w-])`, "g");
const RE_PALETA = new RegExp(
  `(?<![\\w-])${VARIANTE}(?:${PROPRIEDADES_DE_COR})-(?:(?:${CORES_DO_TAILWIND})-\\d{2,3}|black|white)(?![\\w-])`,
  "g",
);
const RE_BOTAO = /<button(?![\w-])([^>]*)/g;
const RE_TABELA = /<table(?![\w-])/g;
const CASCO = /CascoDaTabela|TabelaPadrao|TabelaNoDesktop|c41-tabela/;
const RE_H1 = /<h1(?![\w-])/g;
/** O botão do painel, não o `FilterButtonSection` (o rótulo em caixa alta, que outros painéis usam). */
const RE_FILTER_BUTTON = /<FilterButton(?![\w-])/g;
// A prioridade fora do `ui/Prioridade` (04/12/2026, MEL-1067). Pega o que dá
// para pegar pelo texto: a definição de um mapa de cor ou de tom com o nome da
// prioridade (`const HANDOFF_PRIORITY_TOM =`, `PRIORITY_COLOR`,
// `TOM_DA_PRIORIDADE`, `PRIORIDADE_COR`…) e o Selo escrito "Prioridade …".
// Conta a definição, não cada uso: quem importa o mapa sai junto quando ele
// sai. Não pega a cor posta por um `if` solto — essa fica para a revisão.
const RE_MAPA_DA_PRIORIDADE =
  /\b(?:const|let|var)\s+(?:(?:[A-Z]+_)*PRIORI(?:TY|DADE)_(?:TOM|TONE|COR|COLOR|CORES|COLORS|VARIANTE|VARIANT)|(?:TOM|TONE|COR|COLOR|VARIANTE)_DA_PRIORIDADE)\b/g;
const RE_SELO_DA_PRIORIDADE = /<Selo\b[^>]*>\s*Prioridade\b/g;

// A montagem (10/12/2026, MEL-1322). As regras acima conferem o vocabulário
// (cor, tamanho, botão e `<table>` à mão); estas conferem a montagem que a
// tela do Backup passou com o `TabelaPadrao` importado: a célula na largura
// toda, a coluna sem cabeçalho e o cartão desenhado à mão no lugar do `Card`.
//
// O cartão: a abertura de um `<div>`/`<section>` cujo `className` (texto entre
// aspas ou template sem nada antes) junta as três marcas do `Card` — a borda
// (`border`, a classe sozinha), o raio grande (`rounded-lg`, `-xl`, `-2xl`) e o
// fundo da superfície (`bg-surface`, não o `bg-surface-2` dos blocos de apoio).
// Raio `md`, fundo de apoio e borda de um lado só ficam de fora de propósito:
// são caixas de código, chips e blocos dentro do cartão (calibragem no
// levantamento de 10/12, docs/DESIGN-SYSTEM.md, seção 5).
const RE_ABERTURA_DE_CAIXA = /<(?:div|section)(?![\w-])[^>]*?\bclassName=(?:"([^"]*)"|\{\s*`([^`]*)`|\{\s*"([^"]*)")/g;
const MARCAS_DO_CARTAO = [/(?<![\w-])border(?![\w-])/, /(?<![\w-])rounded-(?:lg|xl|2xl)(?![\w-])/, /(?<![\w-])bg-surface(?![\w-])/];
/** `colSpan={3}` ou mais, `colSpan="4"` e `colSpan={colunas.length}` (expressão: o total de colunas). */
const RE_COLSPAN = /\bcolSpan=(?:\{\s*([^}]+?)\s*\}|"(\d+)")/g;
const TABELA_DO_CASCO = /\b(?:CascoDaTabela|TabelaPadrao|TabelaNoDesktop)\b/;
/** `<th></th>`, `<th />` e `<th className="w-10"></th>`: a coluna sem nome. */
const RE_TH_VAZIO = /<th(?![\w-])(?:\s[^>]*?)?(?:\/>|>\s*<\/th>)/g;

function linhaNaLarguraToda(valor: string): boolean {
  const n = Number(valor);
  return Number.isFinite(n) ? n >= 3 : true;
}

/** Valor arbitrário que não é token (`var(--…)`) nem só fração de grade (`1fr_auto`). */
function valorFixo(valor: string): boolean {
  if (/^(?:length:|color:|number:)?var\(--[\w-]+\)$/.test(valor)) return false;
  return /\d/.test(valor.replace(/\d+fr(?![a-z])/g, ""));
}

export function varrerTexto(arquivo: string, bruto: string): Achado[] {
  const texto = semComentarios(bruto);
  const achados: Achado[] = [];
  const inicioDasLinhas = [0];
  for (let i = 0; i < texto.length; i++) if (texto[i] === "\n") inicioDasLinhas.push(i + 1);
  const linhaDe = (pos: number) => {
    let lo = 0;
    let hi = inicioDasLinhas.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (inicioDasLinhas[mid] <= pos) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };
  const achar = (regra: Regra, pos: number, trecho: string) => {
    if (!permitido(regra, arquivo)) achados.push({ regra, arquivo, linha: linhaDe(pos), trecho: trecho.slice(0, 60) });
  };

  for (const m of texto.matchAll(RE_ARBITRARIO)) {
    const [trecho, propriedade, valor] = m;
    if (/^(?:color:)?(?:#|rgba?\(|hsla?\()/.test(valor)) achar("cor-fixa", m.index, trecho);
    else if (!valorFixo(valor)) continue;
    else if (propriedade === "text") achar("texto-fixo", m.index, trecho);
    else achar("medida-fixa", m.index, trecho);
  }
  for (const m of texto.matchAll(RE_COR_FIXA)) achar("cor-fixa", m.index, m[0]);
  for (const m of texto.matchAll(RE_TAMANHO_DO_TAILWIND)) achar("texto-fora-do-papel", m.index, m[0]);
  for (const m of texto.matchAll(RE_PALETA)) achar("cor-fora-do-token", m.index, m[0]);
  if (/\.tsx?$/.test(arquivo)) {
    for (const m of texto.matchAll(RE_MAPA_DA_PRIORIDADE)) achar("prioridade-fora-do-componente", m.index, m[0]);
    for (const m of texto.matchAll(RE_SELO_DA_PRIORIDADE)) achar("prioridade-fora-do-componente", m.index, m[0]);
  }

  if (arquivo.endsWith(".tsx")) {
    for (const m of texto.matchAll(RE_BOTAO)) achar("botao-a-mao", m.index, `<button${m[1]}`);
    if (!CASCO.test(texto)) for (const m of texto.matchAll(RE_TABELA)) achar("tabela-fora-do-casco", m.index, "<table>");
    for (const m of texto.matchAll(RE_H1)) achar("h1-a-mao", m.index, "<h1>");
    for (const m of texto.matchAll(RE_FILTER_BUTTON)) achar("filtro-a-mao", m.index, "<FilterButton>");
    for (const m of texto.matchAll(RE_ABERTURA_DE_CAIXA)) {
      const classes = m[1] ?? m[2] ?? m[3] ?? "";
      if (MARCAS_DO_CARTAO.every((re) => re.test(classes))) achar("cartao-a-mao", m.index, `${/^<\w+/.exec(m[0])?.[0]} "${classes.trim()}"`);
    }
    if (TABELA_DO_CASCO.test(texto)) {
      for (const m of texto.matchAll(RE_COLSPAN)) if (linhaNaLarguraToda(m[1] ?? m[2])) achar("linha-na-largura-toda", m.index, m[0]);
    }
    for (const m of texto.matchAll(RE_TH_VAZIO)) achar("coluna-sem-cabecalho", m.index, m[0]);
    if (RE_JANELA.test(texto)) for (const m of texto.matchAll(RE_RODAPE)) achar("rodape-a-mao", m.index, m[1]);
  }
  return achados;
}

/** Os arquivos que a varredura lê: .ts, .tsx e .css do `src`, sem os testes. */
export function arquivosDoSrc(pasta = SRC, acc: string[] = []): string[] {
  for (const e of readdirSync(pasta, { withFileTypes: true })) {
    const p = path.join(pasta, e.name);
    if (e.isDirectory()) {
      if (e.name !== "generated" && e.name !== "node_modules") arquivosDoSrc(p, acc);
    } else if (/\.(ts|tsx|css)$/.test(e.name) && !/\.(test|spec)\.tsx?$/.test(e.name) && !e.name.endsWith(".d.ts")) {
      acc.push(p);
    }
  }
  return acc;
}

export function varrerSrc(): Achado[] {
  const achados: Achado[] = [];
  for (const caminho of arquivosDoSrc()) {
    const arquivo = path.relative(SRC, caminho).replace(/\\/g, "/");
    achados.push(...varrerTexto(arquivo, readFileSync(caminho, "utf8")));
  }
  return achados;
}

/** { regra: { arquivo: quantas } } */
export type Contagem = Partial<Record<Regra, Record<string, number>>>;

export function contar(achados: Achado[]): Contagem {
  const c: Contagem = {};
  for (const a of achados) {
    const daRegra = (c[a.regra] ??= {});
    daRegra[a.arquivo] = (daRegra[a.arquivo] ?? 0) + 1;
  }
  return c;
}
