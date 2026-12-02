import { describe, expect, it } from "vitest";
import { EVENTOS_DOS_GATILHOS, STATUS_DO_CHAMADO_QUE_DISPARA, eventoDoGatilho, lerNovoGatilho, origemDoVencimento, resumoDoGatilho, seloDosGatilhos, competenciaLegivel, rotuloDoSped, tituloDasContasDoDia, tituloDaTarefaDaPessoa, tituloDaTarefaDaSolicitacao, tituloDaTarefaDeVencimento, tituloDaTarefaDoChamado, trechoDoPedido, vencimentoDispara } from "./gatilhos";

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
  // O 2º grupo (02/12/2026): licença e certidão perto de vencer.
  it("o vencimento abre na antecedência, antes de vencer e só depois de ligado o gatilho", () => {
    // Licença vence em 31/12; a antecedência de 30 dias começa em 01/12.
    expect(vencimentoDispara("2026-12-31", 30, "2026-11-20", "2026-11-30")).toBe(false); // ainda não entrou
    expect(vencimentoDispara("2026-12-31", 30, "2026-11-20", "2026-12-01")).toBe(true);
    expect(vencimentoDispara("2026-12-31", 30, "2026-11-20", "2026-12-10")).toBe(true); // passada atrasada não perde
    expect(vencimentoDispara("2026-12-31", 30, "2026-11-20", "2027-01-01")).toBe(false); // já venceu
    expect(vencimentoDispara("2026-12-31", 30, "2026-12-05", "2026-12-10")).toBe(false); // já estava perto quando ligaram
    expect(vencimentoDispara("2026-12-31", 30, "2026-12-01", "2026-12-01")).toBe(true); // ligado no dia em que entrou
  });

  it("a origem leva a data: renovada, a licença abre outra tarefa no vencimento seguinte", () => {
    expect(origemDoVencimento("lic-1", "2026-12-31")).toBe("lic-1:2026-12-31");
    expect(origemDoVencimento("lic-1", "2027-12-31")).not.toBe(origemDoVencimento("lic-1", "2026-12-31"));
    expect(eventoDoGatilho("licenca.vencendo")?.origemTipo).toBe("License");
    expect(eventoDoGatilho("certidao.vencendo")?.modulo).toBe("Societário");
  });

  it("o nome da tarefa do vencimento diz o documento, a empresa e a data", () => {
    expect(tituloDaTarefaDeVencimento("Alvará de Funcionamento", "Padaria Exemplo", "2026-12-31")).toBe("Renovar Alvará de Funcionamento — Padaria Exemplo (vence 31/12/2026)");
    expect(tituloDaTarefaDeVencimento("x".repeat(300), "y", "2026-12-31")).toHaveLength(200);
  });
  // O 3º grupo (02/12/2026): a solicitação do portal.
  it("a tarefa da solicitação leva número, assunto e empresa; o trecho do pedido é curto e corrido", () => {
    expect(tituloDaTarefaDaSolicitacao(12, " Segunda via ", "Padaria")).toBe("Solicitação nº 12 — Segunda via · Padaria");
    expect(trechoDoPedido("a\n\n  b")).toBe("a b");
    expect(trechoDoPedido("x".repeat(500))).toHaveLength(400);
    expect(eventoDoGatilho("solicitacao.no_setor")?.origemTipo).toBe("ServiceRequest");
  });
  // O 4º grupo (02/12/2026): o DP.
  it("a tarefa do DP leva o que é, a pessoa e a empresa, quando houver", () => {
    expect(tituloDaTarefaDaPessoa("Rescisão", "Ana Souza", "Padaria")).toBe("Rescisão — Ana Souza · Padaria");
    expect(tituloDaTarefaDaPessoa("Férias", "Ana Souza", null)).toBe("Férias — Ana Souza");
    expect(tituloDaTarefaDaPessoa("x".repeat(300), "Ana", null)).toHaveLength(200);
  });
  // O 6º grupo (02/12/2026): o Fiscal.
  it("o SPED e a competência para gente ler", () => {
    expect(rotuloDoSped("icms_ipi")).toBe("EFD ICMS/IPI");
    expect(rotuloDoSped("contribuicoes")).toBe("EFD Contribuições");
    expect(rotuloDoSped(null)).toBe("SPED");
    expect(competenciaLegivel("2026-11")).toBe("11/2026");
  });
  // O 8º grupo (02/12/2026): o BPO.
  it("a tarefa das contas do dia diz quantas, a empresa e o dia", () => {
    expect(tituloDasContasDoDia(1, "Padaria", "2026-12-05")).toBe("Pagar 1 conta — Padaria (vence 05/12/2026)");
    expect(tituloDasContasDoDia(4, "Padaria", "2026-12-05")).toBe("Pagar 4 contas — Padaria (vencem 05/12/2026)");
  });
});
