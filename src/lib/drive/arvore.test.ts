import { describe, expect, it } from "vitest";
import {
  achatarArvore,
  alcanceDaSelecao,
  lerExpansao,
  ondeEstaCadaItem,
  pastasCarregadas,
  pastasParaCarregar,
  podeReceberArrastados,
  type EstadoDaPasta,
  type RaizDaArvore,
} from "./arvore";
import type { ArquivoNaTela, FilhosNaTela, PastaNaTela } from "./tela";

// A setinha ▸ da lista dos Arquivos (18/12/2026, MEL-1477, E1), sem tela e sem banco.

const pasta = (id: string, arquivos = 1, pastas = 0): PastaNaTela => ({
  id,
  nome: id,
  setores: [],
  daCasa: false,
  enviados: false,
  compartilhada: false,
  conteudo: { arquivos, pastas },
  modificadoEm: null,
});
const arquivo = (id: string): ArquivoNaTela => ({
  id,
  nome: `${id}.pdf`,
  tamanho: 1,
  mime: "application/pdf",
  previa: true,
  modificadoEm: "2026-12-18T12:00:00Z",
  enviadoEm: "2026-12-18T12:00:00Z",
  enviadoPor: null,
  peloCliente: false,
  acessosDoCliente: 0,
  ultimoAcessoDoCliente: null,
  venceEm: null,
});
const filhos = (pastaId: string, subpastas: PastaNaTela[], arquivos: ArquivoNaTela[], total = arquivos.length, extra: Partial<FilhosNaTela> = {}): EstadoDaPasta => ({
  filhos: { pastaId, subpastas, arquivos, desde: 0, total, podeMexer: true, clienteVe: false, ...extra },
  carregando: false,
  erro: null,
});

const raiz: RaizDaArvore = { pastaId: "fiscal", subpastas: [pasta("2026", 3, 1), pasta("2025"), pasta("vazia", 0, 0)], arquivos: [arquivo("solto")], podeMexer: true, clienteVe: false };

describe("achatarArvore", () => {
  it("sem nada aberto, é a lista de sempre, tudo no nível 1, pastas antes dos arquivos", () => {
    const linhas = achatarArvore(raiz, new Set(), new Map());
    expect(linhas.map((l) => [l.tipo, l.nivel])).toEqual([["pasta", 1], ["pasta", 1], ["pasta", 1], ["arquivo", 1]]);
    expect(linhas.map((l) => (l.tipo === "pasta" ? l.expansivel : null))).toEqual([true, true, false, null]);
  });

  it("a pasta aberta mostra o de dentro logo embaixo, um nível abaixo, as pastas antes", () => {
    const estados = new Map([
      ["2026", filhos("2026", [pasta("12", 2)], [arquivo("a")], 1, { podeMexer: false, clienteVe: true })],
      ["12", filhos("12", [], [arquivo("b"), arquivo("c")])],
    ]);
    const linhas = achatarArvore(raiz, new Set(["2026", "12"]), estados);
    expect(linhas.map((l) => [l.tipo === "pasta" ? l.pasta.id : l.tipo === "arquivo" ? l.arquivo.id : l.tipo, l.nivel, l.paiId])).toEqual([
      ["2026", 1, "fiscal"],
      ["12", 2, "2026"],
      ["b", 3, "12"],
      ["c", 3, "12"],
      ["a", 2, "2026"],
      ["2025", 1, "fiscal"],
      ["vazia", 1, "fiscal"],
      ["solto", 1, "fiscal"],
    ]);
    // Quem mexe e se o cliente vê vêm da pasta de cada nível.
    const a = linhas.find((l) => l.tipo === "arquivo" && l.arquivo.id === "a")!;
    expect([a.podeMexer, a.clienteVe]).toEqual([false, true]);
  });

  it("abrindo, mostra “Carregando…”; com erro, o erro; com mais de 50, o “Mostrar mais”", () => {
    const comMais = new Map([["2026", filhos("2026", [], [arquivo("a")], 48)]]);
    expect(achatarArvore(raiz, new Set(["2026"]), new Map()).map((l) => l.tipo)).toEqual(["pasta", "carregando", "pasta", "pasta", "arquivo"]);
    expect(achatarArvore(raiz, new Set(["2026"]), new Map([["2026", { filhos: null, carregando: false, erro: "Pasta não encontrada." }]]))[1]).toMatchObject({ tipo: "erro", nivel: 2 });
    expect(achatarArvore(raiz, new Set(["2026"]), comMais)[2]).toMatchObject({ tipo: "mais", faltam: 47, total: 48, nivel: 2, paiId: "2026" });
  });

  it("a pasta vazia não abre, e a que aparece duas vezes abre uma só (sem laço)", () => {
    expect(achatarArvore(raiz, new Set(["vazia"]), new Map()).some((l) => l.tipo === "carregando")).toBe(false);
    const laco = new Map([["2026", filhos("2026", [pasta("2026", 1, 1)], [])]]);
    expect(achatarArvore(raiz, new Set(["2026"]), laco).filter((l) => l.tipo === "pasta" && l.aberta)).toHaveLength(1);
  });
});

describe("o que carregar", () => {
  it("pede só a aberta à vista que ainda não chegou; a lembrada fora do caminho não", () => {
    expect(pastasParaCarregar(raiz, new Set(["2026", "outra-pasta"]), new Map())).toEqual(["2026"]);
    const estados = new Map([["2026", filhos("2026", [pasta("12")], [])]]);
    expect(pastasParaCarregar(raiz, new Set(["2026", "12"]), estados)).toEqual(["12"]);
    expect(pastasParaCarregar(raiz, new Set(["2026"]), new Map([["2026", { filhos: null, carregando: true, erro: null }]]))).toEqual([]);
  });

  it("o que já carregou se pede de novo quando a lista muda, mesmo fechado", () => {
    const estados = new Map([
      ["2026", filhos("2026", [pasta("12")], [])],
      ["12", filhos("12", [], [])],
      ["longe", filhos("longe", [], [])],
    ]);
    expect(pastasCarregadas(raiz, estados)).toEqual(["2026", "12"]);
  });
});

describe("a seleção entre pastas", () => {
  const estados = new Map([["2026", filhos("2026", [pasta("12")], [arquivo("a")])]]);

  it("conhece o que está dentro de pasta carregada, aberta ou não", () => {
    const onde = ondeEstaCadaItem(raiz, estados);
    expect(onde.get("a:a")).toBe("2026");
    expect(onde.get("p:12")).toBe("2026");
    expect(onde.get("a:solto")).toBe("fiscal");
  });

  it("diz de quantas pastas vem a seleção, só quando é mais de uma", () => {
    const onde = ondeEstaCadaItem(raiz, estados);
    expect(alcanceDaSelecao(["a:a", "a:solto"], onde)).toBe("em 2 pastas");
    expect(alcanceDaSelecao(["a:solto", "p:2026"], onde)).toBeNull();
  });
});

// Arrastar uma linha para uma pasta (MEL-1477, G1).
describe("podeReceberArrastados", () => {
  const onde = new Map<string, string | null>([
    ["p:2026", "fiscal"],
    ["p:12", "2026"],
    ["a:a", "12"],
    ["p:2025", "fiscal"],
    ["a:b", "fiscal"],
  ]);
  it("recebe numa pasta de fora do que se arrasta", () => {
    expect(podeReceberArrastados("2025", new Set(["a:a", "p:12"]), onde)).toBe(true);
  });
  it("não põe a pasta nela mesma nem dentro de uma de dentro", () => {
    expect(podeReceberArrastados("2026", new Set(["p:2026"]), onde)).toBe(false);
    expect(podeReceberArrastados("12", new Set(["p:2026", "a:b"]), onde)).toBe(false);
  });
  it("não move para onde tudo já está, nem sem nada", () => {
    expect(podeReceberArrastados("12", new Set(["a:a"]), onde)).toBe(false);
    expect(podeReceberArrastados("12", new Set(), onde)).toBe(false);
  });
});

describe("a sessão do navegador", () => {
  it("lê só ids de texto, sem repetir, e ignora o que não é lista", () => {
    expect(lerExpansao(JSON.stringify(["a", "b", "a", 3, ""]))).toEqual(["a", "b"]);
    expect(lerExpansao("{")).toEqual([]);
    expect(lerExpansao(JSON.stringify({ a: 1 }))).toEqual([]);
    expect(lerExpansao(null)).toEqual([]);
  });
});
