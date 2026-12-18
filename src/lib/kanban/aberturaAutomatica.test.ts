import { describe, expect, it } from "vitest";
import {
  ORIGENS_RECEBIDAS,
  PRIORIDADE_DO_CHAMADO,
  ROTULO_DA_ORIGEM_RECEBIDA,
  desdeQuandoConta,
  destinoDaAbertura,
  ehOrigemRecebida,
  lerFormularioDaAbertura,
  lerFormularioDaOrigemRecebida,
  origemRecebidaLigada,
  resumoDoDestino,
  separarAutomaticos,
  VALOR_DA_LISTA_PADRAO,
} from "./aberturaAutomatica";

const formulario = (campos: Record<string, string>) => ({ get: (nome: string) => campos[nome] ?? null });

describe("onde o processo vira cartão", () => {
  it("sem configuração, ligada na lista padrão", () => {
    expect(destinoDaAbertura(null)).toEqual({ ligada: true, lista: { tipo: "padrao" } });
  });

  it("desligada não abre, seja qual for a lista", () => {
    expect(destinoDaAbertura({ ativo: false, pipelineId: "l1" })).toEqual({ ligada: false });
  });

  it("ligada na lista escolhida, ou na padrão quando a escolhida sumiu", () => {
    expect(destinoDaAbertura({ ativo: true, pipelineId: "l1" })).toEqual({ ligada: true, lista: { tipo: "escolhida", pipelineId: "l1" } });
    expect(destinoDaAbertura({ ativo: true, pipelineId: null })).toEqual({ ligada: true, lista: { tipo: "padrao" } });
  });

  it("o resumo diz o destino em português", () => {
    expect(resumoDoDestino({ ligada: false }, null)).toMatch(/^Desligada/);
    expect(resumoDoDestino({ ligada: true, lista: { tipo: "padrao" } }, null)).toContain("Processos › Processos societários");
    expect(resumoDoDestino({ ligada: true, lista: { tipo: "escolhida", pipelineId: "l1" } }, "Societário › Abertura")).toContain("Societário › Abertura");
  });
});

describe("o formulário da tela", () => {
  it("lê o liga/desliga e a lista", () => {
    expect(lerFormularioDaAbertura(formulario({ ativo: "1", lista: "l1" }))).toEqual({ ok: true, ativo: true, pipelineId: "l1" });
    expect(lerFormularioDaAbertura(formulario({ lista: VALOR_DA_LISTA_PADRAO }))).toEqual({ ok: true, ativo: false, pipelineId: null });
    expect(lerFormularioDaAbertura(formulario({ ativo: "1" }))).toEqual({ ok: true, ativo: true, pipelineId: null });
  });

  it("recusa valor fora do tamanho de um id", () => {
    expect(lerFormularioDaAbertura(formulario({ ativo: "1", lista: "x".repeat(200) })).ok).toBe(false);
  });
});

it("separa o que o sistema criou do que a equipe criou, na ordem", () => {
  const { automaticos, daEquipe } = separarAutomaticos([
    { id: "a", systemKey: null },
    { id: "b", systemKey: "processos" },
    { id: "c", systemKey: null },
  ]);
  expect(automaticos.map((i) => i.id)).toEqual(["b"]);
  expect(daEquipe.map((i) => i.id)).toEqual(["a", "c"]);
});

// Transferência e chamado recebidos viram tarefa (18/12/2026, FUN-1472).
describe("origens recebidas: transferência e chamado", () => {
  const form = (campos: Record<string, string>) => ({ get: (n: string) => campos[n] ?? null });

  it("desligadas por padrão: sem linha, desativada ou sem lista", () => {
    expect(origemRecebidaLigada(null)).toEqual({ ligada: false });
    expect(origemRecebidaLigada({ ativo: false, pipelineId: "p1" })).toEqual({ ligada: false });
    expect(origemRecebidaLigada({ ativo: true, pipelineId: null })).toEqual({ ligada: false });
    expect(origemRecebidaLigada({ ativo: true, pipelineId: "p1" })).toEqual({ ligada: true, pipelineId: "p1" });
  });

  it("ligar pede a lista; desligar sem lista passa", () => {
    expect(lerFormularioDaOrigemRecebida(form({ ativo: "1", lista: "" }))).toEqual({ ok: false, erro: "Escolha a lista onde a tarefa nasce." });
    expect(lerFormularioDaOrigemRecebida(form({ ativo: "1", lista: "p1" }))).toEqual({ ok: true, ativo: true, pipelineId: "p1" });
    expect(lerFormularioDaOrigemRecebida(form({ lista: "" }))).toEqual({ ok: true, ativo: false, pipelineId: null });
  });

  it("as duas origens, com rótulo e descrição", () => {
    expect(ORIGENS_RECEBIDAS).toEqual(["TRANSFERENCIA_RECEBIDA", "CHAMADO_RECEBIDO"]);
    expect(ROTULO_DA_ORIGEM_RECEBIDA.TRANSFERENCIA_RECEBIDA).toBe("Transferência recebida vira tarefa");
    expect(ROTULO_DA_ORIGEM_RECEBIDA.CHAMADO_RECEBIDO).toBe("Chamado recebido vira tarefa");
    expect(ehOrigemRecebida("CHAMADO_RECEBIDO")).toBe(true);
    expect(ehOrigemRecebida("PROCESSO_SOCIETARIO")).toBe(false);
  });

  it("conta só o que chegou depois de salvar, e no máximo 30 dias para trás", () => {
    const agora = new Date("2026-12-18T12:00:00Z");
    expect(desdeQuandoConta(new Date("2026-12-18T10:00:00Z"), agora)).toEqual(new Date("2026-12-18T10:00:00Z"));
    expect(desdeQuandoConta(new Date("2026-01-01T00:00:00Z"), agora)).toEqual(new Date("2026-11-18T12:00:00Z"));
  });

  it("a prioridade do chamado na escala das tarefas", () => {
    expect(PRIORIDADE_DO_CHAMADO).toEqual({ BAIXA: 0, MEDIA: 0, ALTA: 1, URGENTE: 2 });
  });
});
