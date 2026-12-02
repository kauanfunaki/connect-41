import { describe, expect, it } from "vitest";
import { conclusaoAoMudar, enderecoDasEntregas, filtrosDaLista, intervaloDeConclusao, lerFiltros, lerPeriodoDeConclusao, periodoDeConclusaoEntre, rotuloDoPr } from "./regras";

// A data de conclusão do item e o filtro "Concluído em" da lista (02/12/2026,
// melhoria-956): a aba Entregas saiu e o período virou filtro.

// 02/12/2026, 12h em São Paulo.
const agora = new Date("2026-12-02T15:00:00Z");

describe("conclusaoAoMudar", () => {
  it("entra em Concluído: grava agora; sai: limpa; o resto não mexe", () => {
    expect(conclusaoAoMudar("VALIDATION", "DONE", agora)).toBe(agora);
    expect(conclusaoAoMudar(null, "DONE", agora)).toBe(agora);
    expect(conclusaoAoMudar("DONE", "DONE", agora)).toBeUndefined();
    expect(conclusaoAoMudar("DONE", "IN_PROGRESS", agora)).toBeNull();
    expect(conclusaoAoMudar("DONE", "CANCELED", agora)).toBeNull();
    expect(conclusaoAoMudar("PENDING", "IN_PROGRESS", agora)).toBeUndefined();
    expect(conclusaoAoMudar(null, "PENDING", agora)).toBeUndefined();
  });
});

describe("o filtro Concluído em", () => {
  it("aceita os períodos prontos e um intervalo de dias válido", () => {
    for (const p of ["mes", "mes-anterior", "trimestre", "anterior", "90", "ano"]) expect(lerPeriodoDeConclusao(p)).toBe(p);
    expect(lerPeriodoDeConclusao("2026-11-01_2026-11-30")).toBe("2026-11-01_2026-11-30");
    expect(lerPeriodoDeConclusao(periodoDeConclusaoEntre("2026-12-02", "2026-12-02"))).toBe("2026-12-02_2026-12-02");
  });

  it("recusa o que não é período: vale sem filtro", () => {
    for (const v of [undefined, "", "semana", "2026-11-30_2026-11-01", "2026-02-30_2026-03-01", "2026-11-01", "2026-11-01_2026-11-30_x", "2026-11-01_"]) {
      expect(lerPeriodoDeConclusao(v)).toBeUndefined();
    }
    expect(lerFiltros({ concluido: "qualquer" }).completed).toBeUndefined();
    expect(lerFiltros({ concluido: "trimestre" }).completed).toBe("trimestre");
  });

  it.each([
    ["mes", "2026-12-01", "2026-12-31", "Este mês"],
    ["mes-anterior", "2026-11-01", "2026-11-30", "Mês passado"],
    ["trimestre", "2026-10-01", "2026-12-31", "Este trimestre"],
    ["anterior", "2026-07-01", "2026-09-30", "Trimestre passado"],
    ["90", "2026-09-04", "2026-12-02", "Últimos 90 dias"],
    ["ano", "2026-01-01", "2026-12-31", "Este ano"],
    ["2026-11-01_2026-11-30", "2026-11-01", "2026-11-30", "01/11/2026 a 30/11/2026"],
    ["2026-11-10_2026-11-10", "2026-11-10", "2026-11-10", "10/11/2026"],
  ])("%s vai de %s a %s", (valor, primeiro, ultimo, rotulo) => {
    const i = intervaloDeConclusao(valor, agora)!;
    expect([i.primeiroDia, i.ultimoDia, i.rotulo]).toEqual([primeiro, ultimo, rotulo]);
    // Da meia-noite de São Paulo do primeiro dia à do dia seguinte ao último.
    expect(i.inicio.toISOString()).toBe(`${primeiro}T03:00:00.000Z`);
    expect(new Date(i.fim.getTime() - 24 * 3600 * 1000).toISOString()).toBe(`${ultimo}T03:00:00.000Z`);
  });

  it("o trimestre passado de janeiro é o último do ano anterior", () => {
    const i = intervaloDeConclusao("anterior", new Date("2027-01-15T15:00:00Z"))!;
    expect([i.primeiroDia, i.ultimoDia]).toEqual(["2026-10-01", "2026-12-31"]);
  });

  it("o endereço antigo da aba Entregas abre a lista no mesmo recorte", () => {
    expect(enderecoDasEntregas(undefined)).toBe("/controle-interno?concluido=trimestre&responsavel=todos");
    expect(enderecoDasEntregas("anterior")).toBe("/controle-interno?concluido=anterior&responsavel=todos");
    expect(enderecoDasEntregas("90")).toBe("/controle-interno?concluido=90&responsavel=todos");
    expect(enderecoDasEntregas("outra")).toBe("/controle-interno?concluido=trimestre&responsavel=todos");
    // E o recorte é o de todos os responsáveis, como era a aba.
    expect(filtrosDaLista({ concluido: "trimestre", responsavel: "todos" })).toMatchObject({ completed: "trimestre", assignee: undefined });
  });
});

describe("filtrosDaLista", () => {
  it("sem responsável vale Comigo; \"todos\" tira o filtro", () => {
    expect(filtrosDaLista({}).assignee).toBe("me");
    expect(filtrosDaLista({ responsavel: "todos" }).assignee).toBeUndefined();
    expect(filtrosDaLista({ responsavel: "u2" }).assignee).toBe("u2");
  });
});

describe("rotuloDoPr", () => {
  it("o número do PR do GitHub; outro endereço vira PR", () => {
    expect(rotuloDoPr("https://github.com/org/repo/pull/123")).toBe("#123");
    expect(rotuloDoPr("https://github.com/org/repo/pull/45/files")).toBe("#45");
    expect(rotuloDoPr("https://gitlab.example.test/merge_requests/9")).toBe("PR");
  });
});
