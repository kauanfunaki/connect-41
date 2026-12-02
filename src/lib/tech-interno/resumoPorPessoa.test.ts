import { describe, expect, it } from "vitest";
import type { ItemEntregue } from "./entregas";
import type { ItemAberto } from "./produtividade";
import { cartoesDeEntrega, cartoesDoFluxo, fluxoAgora, lerPessoaDoResumo, lerTelaDoResumo, numerosDeEntrega, pessoasDoResumo } from "./resumoPorPessoa";

// O Resumo do Controle interno por pessoa (02/12/2026, melhoria-956).

const DIA = 24 * 60 * 60 * 1000;
const agora = new Date("2026-12-02T15:00:00Z");

function entregue(id: string, assigneeId: string | null, extra: Partial<ItemEntregue> = {}): ItemEntregue {
  return {
    id, title: id, size: "M", pontos: 3, validado: true, assigneeId, assigneeName: assigneeId ?? "Sem responsável",
    concluidoEm: new Date("2026-12-01T12:00:00Z"), inicioEm: null, cicloDias: 2, voltasDaValidacao: 0,
    originItemId: null, originTitle: null, retrabalho: 0, endereco: `/controle-interno/${id}`, originEndereco: null, ...extra,
  };
}
const ciclo = (userIds: string[], noPrazo = true, cycleNumber = 1) => ({
  userIds, resolvedAt: new Date("2026-12-01T12:00:00Z"), resolutionDueAt: new Date(noPrazo ? "2026-12-02T12:00:00Z" : "2026-11-30T12:00:00Z"), cycleNumber,
});

describe("lerPessoaDoResumo", () => {
  it("vazio e \"todas\" são o time; \"me\" é quem pede", () => {
    expect(lerPessoaDoResumo(undefined, "u1")).toBeNull();
    expect(lerPessoaDoResumo("", "u1")).toBeNull();
    expect(lerPessoaDoResumo("todas", "u1")).toBeNull();
    expect(lerPessoaDoResumo("me", "u1")).toBe("u1");
    expect(lerPessoaDoResumo(" u2 ", "u1")).toBe("u2");
    expect(lerPessoaDoResumo(["u2"], "u1")).toBeNull();
    expect(lerPessoaDoResumo("x".repeat(192), "u1")).toBeNull();
  });
});

describe("lerTelaDoResumo", () => {
  it("cai na semana de hoje e em todas quando o endereço não vale", () => {
    expect(lerTelaDoResumo({}, "2026-12-02", "u1")).toEqual({ periodo: "semana", dataIso: "2026-12-02", pessoa: null });
    expect(lerTelaDoResumo({ periodo: "mes", data: "2026-02-30", pessoa: "me" }, "2026-12-02", "u1")).toEqual({ periodo: "mes", dataIso: "2026-12-02", pessoa: "u1" });
    expect(lerTelaDoResumo({ periodo: "x", data: "2026-11-10", pessoa: "u3" }, "2026-12-02", "u1")).toEqual({ periodo: "semana", dataIso: "2026-11-10", pessoa: "u3" });
  });
});

describe("numerosDeEntrega", () => {
  const entregues = [
    entregue("a", "ana", { size: "G", pontos: 8, cicloDias: 1, voltasDaValidacao: 1, retrabalho: 1 }),
    entregue("b", "ana", { size: null, pontos: 0, cicloDias: 3 }),
    entregue("c", "bruno", { cicloDias: 5, voltasDaValidacao: 2 }),
    entregue("d", "bruno", { validado: false, pontos: 0, cicloDias: null }),
  ];
  const time = new Set(["ana", "bruno"]);
  const ciclos = [ciclo(["ana"]), ciclo(["ana", "bruno"], false, 2), ciclo(["outra-area"])];

  it("o time: soma tudo e conta só os chamados com alguém do Tech", () => {
    expect(numerosDeEntrega(entregues, ciclos, null, time)).toEqual({
      pontos: 11, entregas: 4, validadas: 3, semTamanho: 1, cicloMedianoDias: 3, cicloDoTimeDias: null,
      voltasDaValidacao: 3, retrabalho: 1, chamados: 2, chamadosNoPrazo: 1, chamadosReabertos: 1,
    });
  });

  it("uma pessoa: só as entregas e os chamados dela, com o ciclo do time ao lado", () => {
    expect(numerosDeEntrega(entregues, ciclos, "ana", time)).toEqual({
      pontos: 8, entregas: 2, validadas: 2, semTamanho: 1, cicloMedianoDias: 2, cicloDoTimeDias: 3,
      voltasDaValidacao: 1, retrabalho: 1, chamados: 2, chamadosNoPrazo: 1, chamadosReabertos: 1,
    });
  });

  it("sem nada no período, zeros e ciclo vazio", () => {
    expect(numerosDeEntrega([], [], "ana", time)).toMatchObject({ pontos: 0, entregas: 0, cicloMedianoDias: null, chamados: 0 });
  });
});

describe("pessoasDoResumo", () => {
  const linha = (userId: string | null, entregas: number) => ({
    userId, nome: userId ?? "Sem responsável", entregas, validadas: 0, pontos: 0, semTamanho: 0, cicloMedianoDias: null,
    voltasDaValidacao: 0, retrabalho: 0, chamados: 1, chamadosNoPrazo: 1, chamadosReabertos: 0,
  });
  it("fica quem entregou e quem é do Tech; quem só atendeu chamado de outro setor sai", () => {
    const r = pessoasDoResumo([linha("ana", 2), linha("bruno", 0), linha("dp", 0), linha(null, 1)], new Set(["ana", "bruno"]));
    expect(r.map((p) => p.userId)).toEqual(["ana", "bruno", null]);
  });
});

describe("fluxoAgora", () => {
  const aberto = (id: string, status: ItemAberto["status"], assigneeId: string | null, extra: Partial<ItemAberto> = {}): ItemAberto => ({
    id, title: id, status, size: "M", assigneeId, assigneeName: assigneeId, createdAt: new Date(agora.getTime() - 20 * DIA),
    ultimaMexidaEm: new Date(agora.getTime() - DIA), endereco: `/controle-interno/${id}`, ...extra,
  });
  const abertos = [
    aberto("p1", "PENDING", "ana", { size: null }),
    aberto("a1", "IN_PROGRESS", "ana", { ultimaMexidaEm: new Date(agora.getTime() - 9 * DIA) }),
    aberto("a2", "IN_PROGRESS", "bruno", { size: null }),
    aberto("v1", "VALIDATION", "bruno"),
  ];
  const mudancas = [{ itemId: "v1", createdAt: new Date(agora.getTime() - 4 * DIA), changes: [{ field: "Situação", before: "Em andamento", after: "Em validação" }] }];

  it("o time: quantos em cada situação, parados, validação mais antiga e sem tamanho", () => {
    const f = fluxoAgora(abertos, mudancas, agora, null);
    expect(f).toMatchObject({ pendentes: 1, emAndamento: 2, emValidacao: 1, parados: 1, validacaoMaisAntigaDias: 4, semTamanho: 2, semTamanhoComecados: 1 });
    expect(Object.fromEntries(f.emAndamentoPorPessoa)).toEqual({ ana: 1, bruno: 1 });
  });

  it("uma pessoa: só os itens dela", () => {
    expect(fluxoAgora(abertos, mudancas, agora, "ana")).toMatchObject({ pendentes: 1, emAndamento: 1, emValidacao: 0, parados: 1, validacaoMaisAntigaDias: null, semTamanho: 1, semTamanhoComecados: 0 });
  });
});

describe("os cartões em texto", () => {
  const n = { pontos: 61, entregas: 23, validadas: 19, semTamanho: 0, cicloMedianoDias: 3.5, cicloDoTimeDias: 3, voltasDaValidacao: 4, retrabalho: 2, chamados: 34, chamadosNoPrazo: 31, chamadosReabertos: 1 };

  it("do time: retrabalho com as voltas embaixo", () => {
    expect(cartoesDeEntrega(n, false).map((c) => [c.rotulo, c.valor, c.detalhe])).toEqual([
      ["Pontos entregues", "61", "23 concluídos · 19 validados"],
      ["Ciclo (mediana)", "3,5 dias", "do Em andamento ao Concluído"],
      ["Retrabalho", "2 itens", "4 voltas da validação"],
      ["Chamados no prazo", "31 de 34", "1 reaberto"],
    ]);
  });

  it("de uma pessoa: o ciclo do time ao lado e as voltas no lugar do retrabalho", () => {
    const [, ciclo, voltas] = cartoesDeEntrega({ ...n, retrabalho: 1 }, true);
    expect([ciclo.detalhe, voltas.rotulo, voltas.valor, voltas.detalhe]).toEqual(["time: 3 dias", "Voltas da validação", "4", "1 item de retrabalho"]);
  });

  it("sem chamado, sem número inventado", () => {
    expect(cartoesDeEntrega({ ...n, chamados: 0, chamadosNoPrazo: 0, chamadosReabertos: 0 }, false)[3]).toMatchObject({ valor: "—", detalhe: "nenhum chamado resolvido" });
  });

  it("o fluxo marca atenção no parado e no sem tamanho já começado", () => {
    const f = { pendentes: 14, emAndamento: 7, emValidacao: 3, parados: 2, validacaoMaisAntigaDias: 4, semTamanho: 2, semTamanhoComecados: 0, emAndamentoPorPessoa: new Map() };
    expect(cartoesDoFluxo(f).map((c) => [c.rotulo, c.valor, c.detalhe, c.alerta, c.situacao])).toEqual([
      ["Em andamento", "7", "2 parados há mais de 5 dias", true, "IN_PROGRESS"],
      ["Em validação", "3", "mais antigo: 4 dias", false, "VALIDATION"],
      ["Pendentes", "14", "na fila", false, "PENDING"],
      ["Sem tamanho", "2", "em aberto, sem P, M ou G", false, undefined],
    ]);
  });
});
