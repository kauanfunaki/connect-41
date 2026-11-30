// Gabarito das leituras do Razão de fornecedores por IA chamadas sozinhas (scripts/contabil-core/gabarito_concilpro.py):
// o texto do bloco (`parsear_bloco_fornecedor_ia`), as páginas em lotes (`parsear_bloco_fornecedor_ia_visao`, inclusive
// o teste do lote que falha da suíte do original) e a classificação dos incertos (`classificar_lancamentos_incertos`),
// com a IA simulada: as mesmas chamadas (o texto, as páginas, `max_tokens` e o prazo) e o mesmo resultado.

import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/ai", () => ({ gerarTexto: vi.fn(), isAiConfigured: vi.fn() }));

import { codificado } from "../cartoes/gabarito/ler";
import { lancamentoDe, lancamentoPy, registros, type Json, type Registro } from "./gabarito/ler";
import { conferirChamadas, iaSimulada } from "./gabarito/iaSimulada";
import {
  classificarLancamentosIncertos,
  FRASES_DO_ORCAMENTO,
  IA_DESLIGADA,
  IA_SEM_PROVEDOR,
  OrcamentoDoRazao,
  parsearBlocoFornecedorIa,
  parsearBlocoFornecedorIaVisao,
  semCerca,
} from "./ia";
import { jsonPython } from "../notas/visual";
import type { RespostaDaIa } from "./leitor";

const quem = { tenantId: "escritorio-teste", documentosFinanceirosLiberados: true };

/** A resposta do porte como o original a devolvia: o dict, ou `None` (inclusive sem a chave da OpenAI). */
const comoPy = (r: RespostaDaIa): Json => (r && "dados" in r ? (codificado(r.dados) as Json) : null);

async function comErro<T>(f: () => Promise<T>): Promise<{ ok: T } | { tipo: string; mensagem: string }> {
  try {
    return { ok: await f() };
  } catch (e) {
    return { tipo: (e as Error).name, mensagem: (e as Error).message };
  }
}

const esperado = (r: Registro) => (r.error ? r.error : { ok: r.result });

describe("o texto do bloco à IA (gabarito)", () => {
  it.each(registros("ia.parsear_bloco_fornecedor_ia").map((r) => [r.nome!, r] as const))("%s", async (_n, r) => {
    const { ia, feitas } = iaSimulada(r.config!.chave, r.config!.respostas);
    const obtido = await comErro(async () => comoPy(await parsearBlocoFornecedorIa(r.args[0] as string, quem, ia)));
    expect(obtido).toEqual(esperado(r));
    conferirChamadas(feitas, r.chamadas_ia!);
  });

  it("sem provedor, a frase diz onde configurar; com a chave do escritório desligada, onde ligar", async () => {
    const { ia, feitas } = iaSimulada(false, []);
    const bloco = "x".repeat(40);
    expect(await parsearBlocoFornecedorIa(bloco, quem, ia)).toEqual({ indisponivel: IA_SEM_PROVEDOR });
    expect(await parsearBlocoFornecedorIa(bloco, { ...quem, documentosFinanceirosLiberados: false }, ia)).toEqual({ indisponivel: IA_DESLIGADA });
    expect(feitas).toEqual([]);
  });
});

describe("as páginas à IA de imagem, em lotes de 3 (gabarito)", () => {
  it.each(registros("ia.parsear_bloco_fornecedor_ia_visao").map((r) => [r.nome!, r] as const))("%s", async (_n, r) => {
    const { ia, feitas } = iaSimulada(r.config!.chave, r.config!.respostas);
    const paginas = Array.from({ length: r.args[0] as number }, (_, k) => ({ numero: k + 1, pdf: new Uint8Array([k]) }));
    const obtido = await comErro(async () => comoPy(await parsearBlocoFornecedorIaVisao(paginas, r.args[1] as string, quem, ia)));
    expect(obtido).toEqual(esperado(r));
    conferirChamadas(feitas, r.chamadas_ia!);
  });

  it("o lote que falha da suíte do original interrompe tudo", () => {
    const r = registros("ia.parsear_bloco_fornecedor_ia_visao").find((x) => x.nome === "visao-suite-lote-2-de-3-chave")!;
    expect(r.error).toEqual({ tipo: "VisionBatchError", mensagem: "Falha no batch Vision 2 de 3" });
  });
});

describe("a classificação dos incertos (gabarito)", () => {
  it.each(registros("ia.classificar_lancamentos_incertos").map((r) => [r.nome!, r] as const))("%s", async (_n, r) => {
    const { ia, feitas } = iaSimulada(r.config!.chave, r.config!.respostas);
    const lancamentos = (r.args[0] as Json[]).map(lancamentoDe);
    await classificarLancamentosIncertos(lancamentos, quem, ia);
    expect(lancamentos.map(lancamentoPy)).toEqual(r.result);
    conferirChamadas(feitas, r.chamadas_ia!);
  });
});

// ─── Decisões do Angelo (30/11/2026) ────────────────────────────────────────

/** As respostas da IA falsa com a cerca de markdown em volta (a que já não serve continua não servindo). */
const cercadas = (r: Registro) => r.config!.respostas.map((x) => ({ ...x, content: "```json\n" + x.content + "\n```" }));
const comChave = (fn: string) => registros(fn).filter((r) => r.config!.chave);

describe("decisão 1: a resposta cercada por crases de markdown dá a mesma leitura", () => {
  it.each(comChave("ia.parsear_bloco_fornecedor_ia").map((r) => [r.nome!, r] as const))("texto: %s", async (_n, r) => {
    const { ia, feitas } = iaSimulada(true, cercadas(r));
    const obtido = await comErro(async () => comoPy(await parsearBlocoFornecedorIa(r.args[0] as string, quem, ia)));
    expect(obtido).toEqual(esperado(r));
    conferirChamadas(feitas, r.chamadas_ia!);
  });

  it.each(comChave("ia.parsear_bloco_fornecedor_ia_visao").map((r) => [r.nome!, r] as const))("imagem: %s", async (_n, r) => {
    const { ia, feitas } = iaSimulada(true, cercadas(r));
    const paginas = Array.from({ length: r.args[0] as number }, (_, k) => ({ numero: k + 1, pdf: new Uint8Array([k]) }));
    const obtido = await comErro(async () => comoPy(await parsearBlocoFornecedorIaVisao(paginas, r.args[1] as string, quem, ia)));
    expect(obtido).toEqual(esperado(r));
    conferirChamadas(feitas, r.chamadas_ia!);
  });

  it.each(comChave("ia.classificar_lancamentos_incertos").map((r) => [r.nome!, r] as const))("classificação: %s", async (_n, r) => {
    const { ia, feitas } = iaSimulada(true, cercadas(r));
    const lancamentos = (r.args[0] as Json[]).map(lancamentoDe);
    await classificarLancamentosIncertos(lancamentos, quem, ia);
    expect(lancamentos.map(lancamentoPy)).toEqual(r.result);
    conferirChamadas(feitas, r.chamadas_ia!);
  });

  it("sem a decisão, a resposta cercada não seria lida (o `json.loads` do original recusa a cerca)", async () => {
    const r = registros("ia.parsear_bloco_fornecedor_ia").find((x) => x.nome === "texto-ok-chave")!;
    expect(() => jsonPython(cercadas(r)[0].content)).toThrow();
    expect(jsonPython(semCerca(cercadas(r)[0].content))).toBeInstanceOf(Map);
  });
});

describe("decisão 4: as chamadas dentro do orçamento do arquivo", () => {
  it("sem chamadas restantes, a leitura lança OrcamentoEsgotado antes de chamar", async () => {
    const r = registros("ia.parsear_bloco_fornecedor_ia").find((x) => x.nome === "texto-ok-chave")!;
    const { ia, feitas } = iaSimulada(true, r.config!.respostas);
    const orcamento = new OrcamentoDoRazao({ maxChamadas: 0, agora: () => 0 });
    await expect(parsearBlocoFornecedorIa(r.args[0] as string, quem, ia, orcamento)).rejects.toMatchObject({ name: "OrcamentoEsgotado", message: FRASES_DO_ORCAMENTO.chamadas });
    expect(orcamento.esgotado).toBe(FRASES_DO_ORCAMENTO.chamadas);
    expect(feitas).toEqual([]);
  });

  it("a imagem e a classificação gastam do mesmo orçamento, com o prazo limitado ao que resta", async () => {
    const v = registros("ia.parsear_bloco_fornecedor_ia_visao").find((x) => x.nome === "visao-tres-lotes-chave")!;
    const { ia, feitas } = iaSimulada(true, v.config!.respostas);
    let agora = 0;
    const orcamento = new OrcamentoDoRazao({ maxChamadas: 2, agora: () => agora });
    agora = 200_000;
    const paginas = Array.from({ length: v.args[0] as number }, (_, k) => ({ numero: k + 1, pdf: new Uint8Array([k]) }));
    await expect(parsearBlocoFornecedorIaVisao(paginas, v.args[1] as string, quem, ia, orcamento)).rejects.toMatchObject({ name: "OrcamentoEsgotado" });
    expect(feitas.map((f) => f.timeoutMs)).toEqual([100_000, 100_000]);
  });
});
