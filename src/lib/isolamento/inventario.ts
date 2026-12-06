// O inventário da bateria de isolamento entre escritórios (TES-1028, 04/12/2026).
//
// Lê o código, sem rodar nada: toda rota (`route.ts`), toda Server Action
// (função exportada de arquivo "use server") e toda página com segmento
// dinâmico (`[id]`). Para cada uma, junta o que a bateria precisa para chamá-la
// com o id de outro escritório: os parâmetros, os nomes de campo lidos de
// FormData/searchParams (`.get("x")`) e os identificadores com cara de id
// (`companyId`, `ids`…).
//
// O `inventario.json` ao lado é a lista conferida: entrada nova no código que não
// está lá faz o `inventario.test.ts` falhar — a bateria não envelhece calada.
// Só módulos de Node aqui: o teste do inventário roda no CI comum, sem banco.

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

export type TipoDeEntrada = "rota" | "action" | "pagina";

export interface Parametro {
  nome: string;
  /** O tipo como está escrito no código, ou "" quando não há. */
  tipo: string;
}

export interface EntradaDoInventario {
  /** Chave estável: `<arquivo relativo à raiz>#<export>`, com barras normais. */
  chave: string;
  tipo: TipoDeEntrada;
  arquivo: string;
  /** Nome exportado (GET/POST… nas rotas, "default" nas páginas). */
  exportado: string;
  /** Segmentos dinâmicos do caminho, na ordem: `[id]` → "id", `[...slug]` → "slug". */
  segmentos: string[];
  parametros: Parametro[];
  /** Campos lidos por `.get("x")`, `.getAll("x")` ou `.has("x")` — FormData e searchParams. */
  campos: string[];
  /** Identificadores com cara de id mencionados no corpo: `id`, `companyId`, `ids`… */
  ids: string[];
}

const METODOS = new Set(["GET", "POST", "PUT", "PATCH", "DELETE"]);
const PARECE_ID = /^(id|ids|[a-z][A-Za-z0-9]*(Id|Ids))$/;
/** Nomes comuns do objeto que guarda o corpo lido do pedido. */
const CORPO = /^(corpo|body|dados|entrada|payload|input|json|pedido)$/;

function listarArquivos(pasta: string, saida: string[] = []): string[] {
  for (const item of readdirSync(pasta, { withFileTypes: true })) {
    const caminho = path.join(pasta, item.name);
    if (item.isDirectory()) {
      if (item.name === "node_modules" || item.name === "generated") continue;
      listarArquivos(caminho, saida);
    } else if (/\.(ts|tsx)$/.test(item.name) && !/\.(test|spec|fixture)\.tsx?$/.test(item.name) && !item.name.endsWith(".d.ts")) {
      saida.push(caminho);
    }
  }
  return saida;
}

function ehUseServer(fonte: ts.SourceFile): boolean {
  const primeira = fonte.statements[0];
  return !!primeira && ts.isExpressionStatement(primeira) && ts.isStringLiteral(primeira.expression) && primeira.expression.text === "use server";
}

function segmentosDoCaminho(relativo: string): string[] {
  return [...relativo.matchAll(/\[(?:\.\.\.)?([^\]]+)\]/g)].map((m) => m[1]);
}

function temExport(no: ts.Node): boolean {
  return !!(ts.canHaveModifiers(no) && ts.getModifiers(no)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword));
}
function temDefault(no: ts.Node): boolean {
  return !!(ts.canHaveModifiers(no) && ts.getModifiers(no)?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword));
}

type Funcao = ts.FunctionLikeDeclaration;

/** As funções exportadas do arquivo, pelo nome com que saem. */
function exportadas(fonte: ts.SourceFile): Map<string, Funcao | null> {
  const locais = new Map<string, Funcao>();
  const saida = new Map<string, Funcao | null>();
  for (const st of fonte.statements) {
    if (ts.isFunctionDeclaration(st) && st.name) {
      locais.set(st.name.text, st);
      if (temExport(st)) saida.set(temDefault(st) ? "default" : st.name.text, st);
    } else if (ts.isFunctionDeclaration(st) && temExport(st) && temDefault(st)) {
      saida.set("default", st);
    } else if (ts.isVariableStatement(st)) {
      for (const d of st.declarationList.declarations) {
        if (!ts.isIdentifier(d.name)) continue;
        let init = d.initializer;
        while (init && (ts.isAsExpression(init) || ts.isParenthesizedExpression(init) || ts.isSatisfiesExpression(init))) init = init.expression;
        // `export const x = algumaFabrica(async (...) => ...)` — o que importa é a função de dentro.
        if (init && ts.isCallExpression(init)) init = init.arguments.find((a) => ts.isArrowFunction(a) || ts.isFunctionExpression(a)) ?? init;
        const fn = init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) ? init : null;
        if (fn) locais.set(d.name.text, fn);
        if (temExport(st)) saida.set(d.name.text, fn);
      }
    } else if (ts.isExportAssignment(st)) {
      const e = st.expression;
      if (ts.isIdentifier(e)) saida.set("default", locais.get(e.text) ?? null);
      else if (ts.isArrowFunction(e) || ts.isFunctionExpression(e)) saida.set("default", e);
    } else if (ts.isExportDeclaration(st) && !st.isTypeOnly && st.exportClause && ts.isNamedExports(st.exportClause) && !st.moduleSpecifier) {
      for (const el of st.exportClause.elements) {
        if (el.isTypeOnly) continue;
        saida.set(el.name.text, locais.get((el.propertyName ?? el.name).text) ?? null);
      }
    } else if (ts.isExportDeclaration(st) && !st.isTypeOnly && st.exportClause && ts.isNamedExports(st.exportClause) && st.moduleSpecifier) {
      // Reexportação de outro arquivo (`export { GET } from "../x/route"`): a função mora lá.
      for (const el of st.exportClause.elements) if (!el.isTypeOnly) saida.set(el.name.text, null);
    }
  }
  return saida;
}

function sinaisDoCorpo(no: ts.Node | undefined, fonte: ts.SourceFile): { campos: string[]; ids: string[] } {
  const campos = new Set<string>();
  const ids = new Set<string>();
  const visitar = (n: ts.Node) => {
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && ["get", "getAll", "has"].includes(n.expression.name.text)) {
      const a = n.arguments[0];
      if (a && (ts.isStringLiteral(a) || ts.isNoSubstitutionTemplateLiteral(a)) && /^[\w.\-[\]]{1,60}$/.test(a.text)) campos.add(a.text);
    }
    // Campo lido do corpo da requisição ou da entrada da action: `corpo.empresa`,
    // `const { empresa } = corpo` (TES-1117: o Contábil Core lê a empresa assim).
    if (ts.isPropertyAccessExpression(n) && ts.isIdentifier(n.expression) && CORPO.test(n.expression.text) && /^\w{1,60}$/.test(n.name.text)) campos.add(n.name.text);
    if (ts.isVariableDeclaration(n) && n.initializer && ts.isIdentifier(n.initializer) && CORPO.test(n.initializer.text) && ts.isObjectBindingPattern(n.name)) {
      for (const el of n.name.elements) {
        const nome = el.propertyName && ts.isIdentifier(el.propertyName) ? el.propertyName.text : ts.isIdentifier(el.name) ? el.name.text : null;
        if (nome) campos.add(nome);
      }
    }
    if (ts.isIdentifier(n) && PARECE_ID.test(n.text)) ids.add(n.text);
    if ((ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) && PARECE_ID.test(n.text)) ids.add(n.text);
    ts.forEachChild(n, visitar);
  };
  if (no) visitar(no);
  void fonte;
  return { campos: [...campos].sort(), ids: [...ids].sort() };
}

function parametrosDe(fn: Funcao | null, fonte: ts.SourceFile): Parametro[] {
  if (!fn) return [];
  return fn.parameters.map((p, i) => ({
    nome: ts.isIdentifier(p.name) ? p.name.text : ts.isObjectBindingPattern(p.name) ? `{${p.name.elements.map((e) => (ts.isIdentifier(e.name) ? e.name.text : "?")).join(",")}}` : `arg${i}`,
    tipo: p.type ? p.type.getText(fonte).replace(/\s+/g, " ").slice(0, 300) : "",
  }));
}

/** O inventário inteiro, em ordem de chave. `raiz` é a pasta do projeto. */
export function montarInventario(raiz: string): EntradaDoInventario[] {
  const entradas: EntradaDoInventario[] = [];
  const arquivos = listarArquivos(path.join(raiz, "src"));
  for (const absoluto of arquivos) {
    const relativo = path.relative(raiz, absoluto).split(path.sep).join("/");
    const nome = path.basename(relativo);
    const ehRota = relativo.startsWith("src/app/") && nome === "route.ts";
    const ehPagina = relativo.startsWith("src/app/") && nome === "page.tsx" && relativo.includes("[");
    const texto = readFileSync(absoluto, "utf8");
    // Barato antes do parse: só arquivo que pode entrar.
    if (!ehRota && !ehPagina && !/^\s*["']use server["']/.test(texto)) continue;
    const fonte = ts.createSourceFile(relativo, texto, ts.ScriptTarget.Latest, true, nome.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    const tipo: TipoDeEntrada | null = ehRota ? "rota" : ehPagina ? "pagina" : ehUseServer(fonte) ? "action" : null;
    if (!tipo) continue;
    const segmentos = segmentosDoCaminho(relativo);
    const todasDoArquivo = sinaisDoCorpo(fonte, fonte);
    for (const [exportado, fn] of exportadas(fonte)) {
      if (tipo === "rota" && !METODOS.has(exportado)) continue;
      if (tipo === "pagina" && exportado !== "default") continue;
      // Na action, os sinais vêm do corpo dela; quando ela só repassa para um
      // ajudante do mesmo arquivo, os do arquivo inteiro cobrem o caminho.
      const proprios = sinaisDoCorpo(fn ?? undefined, fonte);
      const sinais = tipo === "action" ? { campos: uniao(proprios.campos, todasDoArquivo.campos), ids: uniao(proprios.ids, todasDoArquivo.ids) } : todasDoArquivo;
      entradas.push({
        chave: `${relativo}#${exportado}`,
        tipo,
        arquivo: relativo,
        exportado,
        segmentos,
        parametros: parametrosDe(fn, fonte),
        campos: sinais.campos,
        ids: sinais.ids,
      });
    }
  }
  return entradas.sort((a, b) => (a.chave < b.chave ? -1 : a.chave > b.chave ? 1 : 0));
}

function uniao(a: string[], b: string[]): string[] {
  return [...new Set([...a, ...b])].sort();
}

/** Como cada entrada é coberta na bateria. */
export type Cobertura =
  /** A bateria monta a chamada sozinha, pelos sinais do inventário. */
  | "generico"
  /** Há caso escrito à mão em `casos.ts` (além do genérico). */
  | "explicito"
  /** Fora da bateria, com o motivo (ex.: rota pública sem id, webhook com assinatura). */
  | `isento: ${string}`
  /**
   * Lida à mão e coberta pelo genérico, mas o id do outro escritório não chega ao
   * banco por um motivo conhecido (ex.: a empresa é conferida na lista da sessão,
   * em memória). Continua na bateria; sai da lista do alcance (TES-1117).
   */
  | `revisado: ${string}`;

export type InventarioConferido = Record<string, Cobertura>;
