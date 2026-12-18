import * as React from "react";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// O funil da coluna saiu em 07/12/2026 (Notion 07/12, ponto 29, MEL-1206): a
// coluna só diz que é filtrável, e o campo dela vai para o painel do Filtros
// (`FiltrosDaTela`). O cabeçalho fica só com o rótulo.

vi.mock("next/navigation", () => ({
  usePathname: () => "/lista",
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: () => {} }),
}));

beforeAll(() => vi.stubGlobal("React", React));
afterAll(() => vi.unstubAllGlobals());

const { FiltroDaColuna, TabelaFiltravel } = await import("./FiltroDeColunas");
const { valoresDaColuna, passa } = await import("./recorteDasColunas");

// Os filhos vão como argumento do createElement (a regra do lint), e o tipo
// do componente pede `children` nas props — daí o tipo sem eles.
const Tabela = TabelaFiltravel as unknown as React.FC<Omit<React.ComponentProps<typeof TabelaFiltravel>, "children">>;

describe("o cabeçalho da coluna filtrável", () => {
  it("só o rótulo, sem funil, dentro da tabela que filtra", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        Tabela,
        { linhas: [{ id: "1", valores: { situacao: "Paga" } }] },
        React.createElement("th", null, React.createElement(FiltroDaColuna, { rotulo: "Situação", chave: "situacao" }))
      )
    );
    expect(html).toBe("<th>Situação</th>");
    expect(html).not.toContain("Filtrar a coluna");
  });

  it("fora da tabela que filtra, também só o rótulo", () => {
    const solto = renderToStaticMarkup(React.createElement(FiltroDaColuna, { rotulo: "Situação", chave: "situacao" }));
    expect(solto).toBe("Situação");
  });
});

describe("as opções do campo da coluna no painel", () => {
  const LINHAS = [
    { id: "1", valores: { situacao: "Paga", empresa: "B" } },
    { id: "2", valores: { situacao: "Paga", empresa: "A" } },
    { id: "3", valores: { situacao: "Vencida", empresa: "A" } },
    { id: "4", valores: { situacao: "", empresa: "A" } },
  ];

  it("cada valor com quantas linhas tem, em ordem, o vazio incluído", () => {
    expect(valoresDaColuna(LINHAS, {}, { chave: "situacao", rotulo: "Situação" })).toEqual([
      { valor: "", rotulo: "(vazio)", n: 1 },
      { valor: "Paga", rotulo: "Paga", n: 2 },
      { valor: "Vencida", rotulo: "Vencida", n: 1 },
    ]);
  });

  it("em cascata: o campo conta só as linhas que passam pelos outros", () => {
    expect(valoresDaColuna(LINHAS, { empresa: "B" }, { chave: "situacao", rotulo: "Situação" })).toEqual([{ valor: "Paga", rotulo: "Paga", n: 1 }]);
    // O próprio campo não se corta: a lista dele continua inteira.
    expect(valoresDaColuna(LINHAS, { situacao: "Paga" }, { chave: "situacao", rotulo: "Situação" })).toHaveLength(3);
  });

  it("data e competência em ordem do mais recente, no formato da tela", () => {
    const linhas = [
      { id: "1", valores: { dia: "2026-10-01" } },
      { id: "2", valores: { dia: "2026-12-05" } },
    ];
    expect(valoresDaColuna(linhas, {}, { chave: "dia", rotulo: "Dia", tipo: "data" }).map((v) => v.rotulo)).toEqual(["05/12/2026", "01/10/2026"]);
  });

  it("uma linha passa quando casa com todos os campos escolhidos", () => {
    expect(passa(LINHAS[1]!, { situacao: "Paga", empresa: "A" })).toBe(true);
    expect(passa(LINHAS[0]!, { situacao: "Paga", empresa: "A" })).toBe(false);
  });
});

// A divisória entre as colunas do cabeçalho (pedido do Kauan, 14/10/2026): com
// o funil na borda direita, ele parecia ser do rótulo da coluna seguinte. Sem
// navegador, confere-se o CSS: o token nos dois temas e a regra do fio.
describe("a divisória entre as colunas do cabeçalho", () => {
  // Sem o \r do Windows, para casar a lista de seletores, que ocupa duas linhas.
  const css = readFileSync(path.join(process.cwd(), "src", "app", "globals.css"), "utf8").replace(/\r\n/g, "\n");
  const TOKEN = "--c41-table-header-divider";
  const SELETOR = [
    // A coluna de ações sem título (só o "Ações" do leitor de tela) fica sem o fio (03/11/2026).
    ".c41-tabela > table > thead > tr > th:not(:empty) + th:not(:has(> .sr-only:only-child)),",
    ".c41-cabecalho-dividido > tr > th:not(:empty) + th:not(:has(> .sr-only:only-child)) {",
  ].join("\n");
  const inicio = css.indexOf(SELETOR);
  const corpo = inicio < 0 ? "" : css.slice(inicio + SELETOR.length, css.indexOf("}", inicio));

  const valorNoBloco = (abertura: string) => {
    const i = css.indexOf(`${abertura} {`);
    if (i < 0) return null;
    const linha = css
      .slice(i, css.indexOf("}", i))
      .split("\n")
      .map((l) => l.trim())
      .find((l) => l.startsWith(`${TOKEN}:`));
    return linha ? linha.slice(TOKEN.length + 1).replace(/;$/, "").trim() : null;
  };

  it("o token tem valor no claro, no escuro escolhido e no escuro do sistema", () => {
    const claro = valorNoBloco(":root");
    const escuro = valorNoBloco(':root[data-theme="dark"]');
    expect(claro).toBeTruthy();
    expect(escuro).toBeTruthy();
    expect(escuro).not.toBe(claro);
    expect(valorNoBloco(':root:not([data-theme="light"]):not([data-theme="dark"])')).toBe(escuro);
  });

  it("vale na tabela padrão e na que pede pela classe, só depois de um cabeçalho com conteúdo", () => {
    expect(inicio).toBeGreaterThan(-1);
  });

  it("1px, metade da altura, na borda esquerda e centralizado, na cor do token", () => {
    expect(corpo).toContain(`background-image: linear-gradient(var(${TOKEN}), var(${TOKEN}))`);
    expect(corpo).toContain("background-repeat: no-repeat");
    expect(corpo).toContain("background-size: 1px 50%");
    expect(corpo).toContain("background-position: left center");
  });

  it("não mexe na posição da célula: o cabeçalho preso na rolagem segue preso", () => {
    expect(corpo).not.toMatch(/(^|[^-])position\s*:/);
  });

  it("fora de @layer, como o resto da tabela padrão", () => {
    expect(profundidadeAntes(css, SELETOR)).toBe(0);
  });

  it("a lista de tarefas, que fica fora da `.c41-tabela`, pede o fio pela classe", () => {
    const arquivo = path.join("src", "components", "kanban", "TaskListView.tsx");
    const fonte = readFileSync(path.join(process.cwd(), arquivo), "utf8");
    expect(fonte, arquivo).toMatch(/<thead className="[^"]*\bc41-cabecalho-dividido\b/);
  });

  it("Empresas, desde o lote 4 (18/12/2026), tem o fio pelo casco: a tabela está no `TabelaNoDesktop padrao`", () => {
    const arquivo = path.join("src", "components", "empresas", "EmpresasTable.tsx");
    const fonte = readFileSync(path.join(process.cwd(), arquivo), "utf8");
    expect(fonte, arquivo).toMatch(/<TabelaNoDesktop\b[^>]*\bpadrao\b/);
  });
});

// Nenhuma tabela volta a desenhar um funil no cabeçalho (07/12/2026, MEL-1206):
// filtro de tabela é o painel do Filtros. A coluna filtrável usa o
// `FiltroDaColuna`, que só registra o campo.
describe("toda tabela do app sem funil na coluna", () => {
  const SRC = path.join(process.cwd(), "src");
  const fontes = listarTsx(SRC)
    .filter((f) => path.basename(f) !== "FiltroDeColunas.tsx")
    .map((arquivo) => ({ arquivo: path.relative(process.cwd(), arquivo), fonte: semComentarios(readFileSync(arquivo, "utf8")) }));

  it("a varredura acha as colunas filtráveis do app", () => {
    const colunas = fontes.flatMap(({ fonte }) => [...fonte.matchAll(/<FiltroDaColuna\b/g)]);
    expect(colunas.length).toBeGreaterThan(100);
  });

  it("o funil que filtrava no servidor saiu: o campo vai no `FiltrosDaTela`", () => {
    const velhos = fontes.filter(({ fonte }) => /<(FiltroDaColunaNaUrl|FiltrosDasColunasNaUrl)\b/.test(fonte)).map((f) => f.arquivo);
    expect(velhos).toEqual([]);
  });

  it("nenhum <th> desenha o funil à mão", () => {
    const amao: string[] = [];
    for (const { arquivo, fonte } of fontes) {
      for (const m of fonte.matchAll(/<th[\s>][\s\S]*?<\/th>/g)) {
        if (/<(ListFilter|Filter|FilterIcon|Funnel|FunnelIcon)\b/.test(m[0])) {
          amao.push(`${arquivo}:${fonte.slice(0, m.index).split("\n").length}`);
        }
      }
    }
    expect(amao).toEqual([]);
  });
});

function listarTsx(pasta: string): string[] {
  return readdirSync(pasta, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(pasta, e.name);
    if (e.isDirectory()) return e.name === "generated" ? [] : listarTsx(p);
    return e.name.endsWith(".tsx") ? [p] : [];
  });
}


function semComentarios(fonte: string): string {
  const branco = (c: string) => c.replace(/[^\r\n]/g, " ");
  return fonte.replace(/\{\/\*[\s\S]*?\*\/\}/g, branco).replace(/\/\*[\s\S]*?\*\//g, branco);
}


function profundidadeAntes(css: string, trecho: string): number {
  const antes = css.slice(0, css.indexOf(trecho)).replace(/\/\*[\s\S]*?\*\//g, "");
  return (antes.match(/\{/g) ?? []).length - (antes.match(/\}/g) ?? []).length;
}

