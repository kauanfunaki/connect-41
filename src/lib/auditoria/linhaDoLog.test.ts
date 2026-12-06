import { describe, expect, it } from "vitest";
import { agentesQueBatemComABusca, csvDoLog, fraseSemAtor, linhaDaChamadaDeIa, linhaDaExportacao, type ChamadaDeIa, type LinhaDoLog } from "./linhaDoLog";

const CHAMADA: ChamadaDeIa = {
  id: "r1",
  agentCode: "triagem_chamados",
  trigger: "USUARIO",
  userId: "u1",
  provider: "ANTHROPIC",
  model: "claude-haiku-5-5",
  startedAt: new Date("2026-12-05T14:00:00Z"),
  finishedAt: new Date("2026-12-05T14:00:03Z"),
  ok: false,
  error: "teto do mês atingido",
  inputTokens: 1200,
  outputTokens: 300,
  costCents: 4,
  entityType: null,
  entityId: null,
};

describe("a frase sem quem agiu", () => {
  it("tira o nome e a nota de excluído, e o espaço do começo", () => {
    expect(
      fraseSemAtor([
        { tipo: "forte", texto: "Ana" },
        { tipo: "mudo", texto: " (excluído)" },
        { tipo: "texto", texto: " baixou o documento" },
        { tipo: "texto", texto: " " },
        { tipo: "forte", texto: "contrato.pdf" },
      ])
    ).toEqual([
      { tipo: "texto", texto: "baixou o documento" },
      { tipo: "texto", texto: " " },
      { tipo: "forte", texto: "contrato.pdf" },
    ]);
  });
});

describe("a chamada de IA no log", () => {
  it("com pessoa: 'usou o agente', tipo IA, resultado, modelo, custo e erro", () => {
    const l = linhaDaChamadaDeIa(CHAMADA, { nome: "Kauan", foto: null });
    expect(l.id).toBe("ia:r1");
    expect(l.pessoa).toEqual({ nome: "Kauan", foto: null, nota: null });
    expect(l.frase.map((p) => p.texto).join("")).toBe("usou o agente Triagem de chamados");
    expect(l.tipo.chave).toBe("ia");
    expect(l.resultado).toBe(false);
    expect(l.fatos.map((f) => f.rotulo)).toEqual(["modelo", "custo", "erro"]);
    expect(l.registro.find((r) => r.chave === "duração")?.valor).toBe("3 s");
  });

  it("sem pessoa: o agente aparece como rotina", () => {
    const l = linhaDaChamadaDeIa({ ...CHAMADA, userId: null, trigger: "CRON", ok: true, error: null }, null);
    expect(l.pessoa).toEqual({ nome: "Triagem de chamados", foto: null, nota: "rotina" });
    expect(l.frase.map((p) => p.texto).join("")).toBe("rodou na rotina agendada");
  });

  it("a busca acha a chamada pelo nome do agente", () => {
    expect(agentesQueBatemComABusca("triagem")).toContain("triagem_chamados");
    expect(agentesQueBatemComABusca("x")).toEqual([]);
  });
});

describe("a exportação", () => {
  const linha: LinhaDoLog = {
    ...linhaDaChamadaDeIa(CHAMADA, { nome: "=HYPERLINK(\"x\")", foto: null }),
    ip: "177.92.14.20",
    navegadorCompleto: "Mozilla/5.0",
  };

  it("uma linha por evento, no texto da tela", () => {
    const l = linhaDaExportacao(linha);
    expect(l[1]).toBe("Recusada");
    expect(l[3]).toBe("usou o agente Triagem de chamados");
    expect(l[4]).toBe("IA");
    expect(l[6]).toBe("177.92.14.20");
  });

  it("o CSV neutraliza o que começa como fórmula", () => {
    const csv = csvDoLog([linha]);
    expect(csv.startsWith("﻿\"Quando\";\"Resultado\"")).toBe(true);
    expect(csv).toContain(`"'=HYPERLINK(""x"")"`);
  });
});
