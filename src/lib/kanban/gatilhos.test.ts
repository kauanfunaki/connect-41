import { describe, expect, it } from "vitest";
import { EVENTOS_DOS_GATILHOS, STATUS_DO_CHAMADO_QUE_DISPARA, eventoDoGatilho, lerNovoGatilho, resumoDoGatilho, seloDosGatilhos, tituloDaTarefaDoChamado } from "./gatilhos";

describe("gatilhos dos quadros", () => {
  it("o catálogo não repete código nem tipo de origem sem querer", () => {
    const codigos = EVENTOS_DOS_GATILHOS.map((e) => e.codigo);
    expect(new Set(codigos).size).toBe(codigos.length);
    expect(eventoDoGatilho("chamado.no_setor")?.origemTipo).toBe("HelpdeskTicket");
    expect(eventoDoGatilho("nada")).toBeNull();
  });

  it("o chamado só dispara com o setor: fora da triagem, da aprovação e do encerramento", () => {
    const status: readonly string[] = STATUS_DO_CHAMADO_QUE_DISPARA;
    for (const fora of ["AGUARDANDO_TRIAGEM", "AGUARDANDO_APROVACAO", "RESOLVIDO", "CANCELADO"]) expect(status).not.toContain(fora);
    expect(status).toContain("ABERTO");
    expect(status).toContain("NA_FILA");
  });

  it("o nome da tarefa do chamado cabe nos 200 caracteres", () => {
    expect(tituloDaTarefaDoChamado(45, " Impressora parou ")).toBe("Chamado nº 45 — Impressora parou");
    const longo = tituloDaTarefaDoChamado(1, "x".repeat(300));
    expect(longo).toHaveLength(200);
    expect(longo.endsWith("…")).toBe(true);
  });

  it("o painel manda o evento, a coluna e o responsável", () => {
    expect(lerNovoGatilho({})).toEqual({ ok: false, erro: "Escolha o evento que abre a tarefa." });
    expect(lerNovoGatilho({ evento: "chamado.no_setor", stageId: " ", responsavelId: "u1" })).toEqual({
      ok: true,
      dados: { evento: "chamado.no_setor", stageId: null, responsavelId: "u1" },
    });
  });

  it("as frases da tela", () => {
    expect(resumoDoGatilho("A fazer", null)).toBe("Coluna A fazer · sem responsável");
    expect(resumoDoGatilho(null, "Ana Souza")).toBe("Coluna da entrada · Ana Souza");
    expect(seloDosGatilhos(0)).toBe("Sem gatilho");
    expect(seloDosGatilhos(1)).toBe("1 gatilho");
    expect(seloDosGatilhos(3)).toBe("3 gatilhos");
  });
});
