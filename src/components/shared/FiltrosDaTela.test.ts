import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { CampoDeFiltro } from "./FiltrosDaTela";

// O painel do Filtros (relato do Kauan no Controle interno, 09/11/2026, com
// print): o painel inteiro rolava junto com a lista de opções e a rolagem dele
// cortava a busca no topo; a lista tinha teto de 210px e deixava branco embaixo
// dela, com opções escondidas; e, na barra, as etiquetas vinham antes do botão.

// O painel só existe aberto, e quem abre é o clique no botão. Aqui o botão é
// trocado por um que já desenha o painel, e diz o que o FiltrosDaTela pediu.
vi.mock("@/components/ui/FilterButton", async () => {
  const R = await import("react");
  return {
    FilterButton: ({
      activeCount,
      semRolagem,
      children,
    }: {
      activeCount?: number;
      semRolagem?: boolean;
      children: React.ReactNode | ((p: { close: () => void }) => React.ReactNode);
    }) =>
      R.createElement(
        "div",
        { "data-botao-filtros": String(activeCount ?? 0), "data-sem-rolagem": String(Boolean(semRolagem)) },
        typeof children === "function" ? children({ close: () => {} }) : children
      ),
  };
});

let busca = new URLSearchParams();
vi.mock("next/navigation", () => ({
  usePathname: () => "/controle-interno",
  useSearchParams: () => busca,
  useRouter: () => ({ push: () => {} }),
}));

beforeAll(() => vi.stubGlobal("React", React));
afterAll(() => vi.unstubAllGlobals());

const SISTEMAS = ["Sem sistema", "Novo sistema", "Agente SPED", "Domínio XLS para TXT", "n8n", "Connect", "Portal", "Site", "APK"];

const CAMPOS: CampoDeFiltro[] = [
  { chave: "situacao", rotulo: "Situação", vazioLabel: "Em aberto", opcoes: [{ value: "VALIDACAO", label: "Em validação" }] },
  { chave: "tipo", rotulo: "Tipo", opcoes: [{ value: "BUG", label: "Bug" }] },
  { chave: "prioridade", rotulo: "Prioridade", opcoes: [{ value: "1", label: "Média" }] },
  { chave: "sistema", rotulo: "Sistema", opcoes: SISTEMAS.map((label, i) => ({ value: `s${i}`, label })) },
  { chave: "responsavel", rotulo: "Responsável", opcoes: [{ value: "me", label: "Comigo" }] },
  { chave: "atrasados", rotulo: "Prazo", vazioLabel: "Todos", opcoes: [{ value: "1", label: "Atrasados" }] },
];

async function desenhar(campos: CampoDeFiltro[], url: string, naBarra = true) {
  busca = new URLSearchParams(url);
  const { FiltrosDaTela } = await import("./FiltrosDaTela");
  return renderToStaticMarkup(React.createElement(FiltrosDaTela, { campos, naBarra }));
}

/** As classes de cada elemento que rola. */
function rolagens(html: string): string[][] {
  return [...html.matchAll(/class="([^"]*overflow-y-auto[^"]*)"/g)].map((m) => m[1]!.split(" "));
}

describe("FiltrosDaTela — o painel não rola, só a lista de opções", () => {
  it("pede ao botão um painel sem rolagem própria", async () => {
    const html = await desenhar(CAMPOS, "situacao=VALIDACAO&responsavel=me");
    expect(html).toContain('data-sem-rolagem="true"');
  });

  it("a lista ocupa a coluna inteira, sem teto de altura, e é a única coisa que rola", async () => {
    // O primeiro campo é o aberto; com o Sistema à frente a lista passa de 7 e ganha busca.
    const html = await desenhar([CAMPOS[3]!, ...CAMPOS.filter((c) => c.chave !== "sistema")], "situacao=VALIDACAO");
    const [lista, ...outras] = rolagens(html);
    expect(outras).toHaveLength(0);
    expect(lista).toEqual(expect.arrayContaining(["flex-1", "min-h-0", "overscroll-contain"]));
    expect(lista!.some((c) => c.startsWith("max-h-"))).toBe(false);
    // A coluna das opções fica fora da conta da altura: quem dá a altura é a dos campos.
    expect(html).toMatch(/class="[^"]*absolute inset-0[^"]*"/);
    // A busca fica fora da área que rola, acima dela.
    const posBusca = html.indexOf('aria-label="Buscar sistema"');
    const posLista = html.indexOf('role="listbox"');
    expect(posBusca).toBeGreaterThan(-1);
    expect(posBusca).toBeLessThan(posLista);
    for (const s of SISTEMAS) expect(html).toContain(s);
  });

  it("com um campo só a lista mantém o teto próprio (não há coluna ao lado para dar a altura)", async () => {
    const html = await desenhar([CAMPOS[3]!], "");
    const [lista, ...outras] = rolagens(html);
    expect(outras).toHaveLength(0);
    expect(lista).toContain("max-h-[210px]");
    expect(html).not.toMatch(/class="[^"]*absolute inset-0[^"]*"/);
  });
});

describe("FiltrosDaTela — o botão vem antes das etiquetas", () => {
  for (const naBarra of [true, false]) {
    it(naBarra ? "na barra do casco" : "fora da barra", async () => {
      const html = await desenhar(CAMPOS, "situacao=VALIDACAO&responsavel=me", naBarra);
      const posBotao = html.indexOf('data-botao-filtros="2"');
      const posSituacao = html.indexOf('aria-label="Tirar o filtro de situação"');
      const posResponsavel = html.indexOf('aria-label="Tirar o filtro de responsável"');
      expect(posBotao).toBeGreaterThan(-1);
      expect(posSituacao).toBeGreaterThan(posBotao);
      expect(posResponsavel).toBeGreaterThan(posSituacao);
    });
  }
});

// 04/12/2026, MEL-1050 (alternativa C da barra dos Itens): a barra tem tamanho
// máximo — as primeiras etiquetas à vista, o resto num "+N" — e pode recolher
// as etiquetas quando o botão ao lado já as mostra.
describe("FiltrosDaTela — etiquetas com teto e recolhidas", () => {
  const URL_TRES = "situacao=VALIDACAO&sistema=s5&responsavel=me";
  async function desenharCom(props: Record<string, unknown>, url: string) {
    busca = new URLSearchParams(url);
    const { FiltrosDaTela } = await import("./FiltrosDaTela");
    return renderToStaticMarkup(React.createElement(FiltrosDaTela, { campos: CAMPOS, naBarra: true, ...props }));
  }

  it("sem teto, todas à vista e sem o +N", async () => {
    const html = await desenharCom({}, URL_TRES);
    expect(html).toContain('aria-label="Tirar o filtro de responsável"');
    expect(html).not.toMatch(/>\+\d</);
  });

  it("com teto de duas, a terceira vai para o +1, que diz qual é", async () => {
    const html = await desenharCom({ maximoDeEtiquetas: 2 }, URL_TRES);
    expect(html).toContain('aria-label="Tirar o filtro de situação"');
    expect(html).toContain('aria-label="Tirar o filtro de sistema"');
    expect(html).not.toContain('aria-label="Tirar o filtro de responsável"');
    expect(html).toContain('aria-label="Mais 1 filtro: Responsável"');
    expect(html).toContain(">+1<");
  });

  it("recolhidas, nenhuma etiqueta nem +N; o botão ao lado recebe o recorte", async () => {
    const recortes: { etiquetas: { chave: string; filtrado: boolean }[]; query: string }[] = [];
    const html = await desenharCom({
      maximoDeEtiquetas: 2,
      recolherEtiquetas: (q: string) => q.includes("sistema=s5"),
      aoLado: (r: (typeof recortes)[number]) => { recortes.push(r); return React.createElement("span", { "data-ao-lado": r.etiquetas.length }); },
    }, URL_TRES);
    expect(html).not.toContain("Tirar o filtro de");
    expect(html).not.toMatch(/>\+\d</);
    expect(html).toContain('data-ao-lado="3"');
    expect(recortes[0]!.query).toBe(URL_TRES);
    expect(recortes[0]!.etiquetas.map((e) => e.chave)).toEqual(["situacao", "sistema", "responsavel"]);
  });
});

// 07/12/2026, Notion 07/12 ponto 29 (MEL-1206): a situação da lista em abas no
// topo do painel, com a contagem de cada uma, no lugar do "N inativas ocultas ·
// Mostrar todas"; e a contagem de cada opção à direita do rótulo.
describe("FiltrosDaTela — as abas de situação no topo do painel", () => {
  const SITUACAO = {
    chave: "status",
    abas: [
      { value: "", label: "Ativas", n: 312 },
      { value: "inativas", label: "Inativas", n: 12 },
      { value: "todos", label: "Todas", n: 324 },
    ],
  };
  async function desenharCom(url: string, campos: CampoDeFiltro[] = []) {
    busca = new URLSearchParams(url);
    const { FiltrosDaTela } = await import("./FiltrosDaTela");
    return renderToStaticMarkup(React.createElement(FiltrosDaTela, { campos, situacao: SITUACAO, naBarra: true }));
  }

  it("as três abas com a contagem, antes dos campos; sem parâmetro, Ativas e nenhum filtro ligado", async () => {
    const html = await desenharCom("", [{ chave: "regime", rotulo: "Regime", opcoes: [{ value: "SN", label: "Simples Nacional", n: 201 }] }]);
    expect(html).toContain('aria-label="Situação"');
    for (const t of ["Ativas", "Inativas", "Todas", "312", "12", "324"]) expect(html).toContain(t);
    expect(html.indexOf("Ativas")).toBeLessThan(html.indexOf("Regime"));
    expect(html).toMatch(/aria-pressed="true"[^>]*>Ativas/);
    expect(html).toContain('data-botao-filtros="0"');
    expect(html).not.toContain("Tirar o filtro de situação");
    // A contagem da opção, à direita do rótulo.
    expect(html).toMatch(/Simples Nacional<\/span><span[^>]*><span[^>]*>201<\/span>/);
  });

  it("outra aba liga o filtro: conta no botão e ganha a etiqueta com o ×", async () => {
    const html = await desenharCom("status=inativas");
    expect(html).toMatch(/aria-pressed="true"[^>]*>Inativas/);
    expect(html).toContain('data-botao-filtros="1"');
    expect(html).toContain('aria-label="Tirar o filtro de situação"');
  });
});

// 18/12/2026, MEL-1473, lote 4 (era o MEL-1116): os sete FilterButton que
// sobravam tinham filtro em estado da tela e campo digitado. O FiltrosDaTela
// ganhou o modo `local` e o `tipo: "texto" | "data"`.
describe("FiltrosDaTela — modo local e campo digitado", () => {
  const LOCAIS: CampoDeFiltro[] = [
    { chave: "nivel", rotulo: "Nível", opcoes: [{ value: "1", label: "Fácil" }, { value: "2", label: "Difícil" }] },
    { chave: "emitente", rotulo: "Emitente", tipo: "texto", placeholder: "Nome ou CNPJ", opcoes: [] },
    { chave: "de", rotulo: "De", tipo: "data", opcoes: [] },
  ];
  async function desenharLocal(valores: Record<string, string>, campos = LOCAIS) {
    busca = new URLSearchParams("nivel=1&emitente=da-url");
    const { FiltrosDaTela } = await import("./FiltrosDaTela");
    return renderToStaticMarkup(React.createElement(FiltrosDaTela, { campos, naBarra: true, local: { valores, aoMudar: () => {} } }));
  }

  it("lê o valor do estado da tela, não da URL", async () => {
    const vazio = await desenharLocal({});
    expect(vazio).toContain('data-botao-filtros="0"');
    expect(vazio).not.toContain("Tirar o filtro de");

    const html = await desenharLocal({ nivel: "2", emitente: "Papelaria" });
    expect(html).toContain('data-botao-filtros="2"');
    expect(html).toContain('aria-label="Tirar o filtro de nível"');
    expect(html).toContain("Difícil");
    expect(html).toContain('aria-label="Tirar o filtro de emitente"');
    expect(html).toContain("Papelaria");
    expect(html).not.toContain("da-url");
  });

  it("a data digitada sai na etiqueta em dd/mm/aaaa", async () => {
    const html = await desenharLocal({ de: "2026-12-01" });
    expect(html).toContain('aria-label="Tirar o filtro de de"');
    expect(html).toContain("01/12/2026");
  });

  it("o campo digitado aberto mostra a caixa de texto no lugar da lista de opções", async () => {
    const html = await desenharLocal({ emitente: "Papelaria" }, [LOCAIS[1]!, LOCAIS[0]!]);
    expect(html).toContain('aria-label="Emitente"');
    expect(html).toContain('placeholder="Nome ou CNPJ"');
    expect(html).toContain('value="Papelaria"');
    expect(html).not.toContain('role="listbox"');
    // No modo local filtra a cada tecla: sem o "Enter para aplicar".
    expect(html).not.toContain("Enter para aplicar");
  });

  it("na URL, o campo digitado aplica com Enter", async () => {
    busca = new URLSearchParams("emitente=Papelaria");
    const { FiltrosDaTela } = await import("./FiltrosDaTela");
    const html = renderToStaticMarkup(React.createElement(FiltrosDaTela, { campos: [LOCAIS[1]!], naBarra: true }));
    expect(html).toContain('value="Papelaria"');
    expect(html).toContain("Enter para aplicar");
    expect(html).toContain('aria-label="Tirar o filtro de emitente"');
  });
});

describe("rotuloDoDigitado", () => {
  it("formata a data e deixa o texto como veio", async () => {
    const { rotuloDoDigitado } = await import("./FiltrosDaTela");
    expect(rotuloDoDigitado("data", "2026-03-09")).toBe("09/03/2026");
    expect(rotuloDoDigitado("texto", "2026-03-09")).toBe("2026-03-09");
    expect(rotuloDoDigitado("data", "")).toBe("");
  });
});
