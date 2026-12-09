import { describe, expect, test } from "vitest";
import {
  camposQueMudamOResultado,
  casaComARegra,
  emPeriodoExportado,
  jaEstaComoARegra,
  montarPrevia,
  ordenarPartidas,
  origemDaClassificacao,
  recusaDaRegra,
  type PartidaDoAlvo,
  type RegraCongelada,
} from "./regraRetroativa";
import { normalizarHistoricoContabil } from "./texto";

const regra: RegraCongelada = {
  id: "r1", descricao: "Tarifa bancária", historico: "TARIFA", dc: "D", agenciaId: null, contaId: "c-tarifa",
  contaCodigo: "3.4.2.05", contaDescricao: "Tarifas", manterHistorico: false, tipo: "automatica", ativa: true,
};
const t = { id: "t1", data: "2026-01-05", valor: "15.90", historico: "TARIFA PACOTE SERVICOS", dc: "D" };
const par = (contaId: string, descricao = "Tarifa bancária", historico = "Tarifa bancária"): PartidaDoAlvo[] => [
  { id: "p1", lancamentoId: "l1", contaId, dc: "D", valor: "15.90", descricao: normalizarHistoricoContabil(descricao), historico: normalizarHistoricoContabil(historico), tipoRegra: "automatica", ordemComposicao: null },
  { id: "p2", lancamentoId: "l1", contaId: "c-banco", dc: "C", valor: "15.90", descricao: "x", historico: normalizarHistoricoContabil(historico), tipoRegra: "automatica", ordemComposicao: null },
];

describe("regra aplicada aos lançamentos anteriores (ADR-021)", () => {
  test("só regra automática e ativa", () => {
    expect(recusaDaRegra(regra)).toBeNull();
    expect(recusaDaRegra({ ...regra, ativa: false })).toContain("inativa");
    expect(recusaDaRegra({ ...regra, tipo: "manual" })).toContain("automáticas");
  });

  test("casa pela mesma função do motor", () => {
    expect(casaComARegra(regra, t)).toBe(true);
    expect(casaComARegra(regra, { historico: "PIX RECEBIDO" })).toBe(false);
  });

  test("o lançamento já como a regra fica de fora; conta, histórico ou composição diferentes entram", () => {
    expect(jaEstaComoARegra(regra, t, par("c-tarifa"))).toBe(true);
    expect(jaEstaComoARegra(regra, t, par("c-outra"))).toBe(false);
    expect(jaEstaComoARegra(regra, t, par("c-tarifa", "Tarifa bancária", "outro"))).toBe(false);
    expect(jaEstaComoARegra({ ...regra, manterHistorico: true }, t, par("c-tarifa", "Tarifa bancária", t.historico))).toBe(true);
    const composta = par("c-tarifa").map((p) => ({ ...p, ordemComposicao: 1 }));
    expect(jaEstaComoARegra(regra, t, composta)).toBe(false);
  });

  test("a origem da classificação atual", () => {
    expect(origemDaClassificacao("r1", par("c"), { regraId: "r1", estrategia: "exato" })).toBe("esta_regra");
    expect(origemDaClassificacao("r1", par("c"), { regraId: "r2", estrategia: "exato" })).toBe("outra_regra");
    expect(origemDaClassificacao("r1", par("c"), { regraId: null, estrategia: "contraparte" })).toBe("favorecido_cliente");
    expect(origemDaClassificacao("r1", par("c"), { regraId: null, estrategia: "manual" })).toBe("manual");
    expect(origemDaClassificacao("r1", par("c"), null)).toBe("manual");
    expect(origemDaClassificacao("r1", [...par("c"), ...par("d")], null)).toBe("composicao");
  });

  test("período exportado: aberto nas pontas quando o filtro não tinha limite", () => {
    expect(emPeriodoExportado("2026-01-05", [{ de: "2026-01-01", ate: "2026-01-31" }])).toBe(true);
    expect(emPeriodoExportado("2026-02-05", [{ de: "2026-01-01", ate: "2026-01-31" }])).toBe(false);
    expect(emPeriodoExportado("2026-02-05", [{ de: null, ate: null }])).toBe(true);
    expect(emPeriodoExportado("2026-02-05", [])).toBe(false);
  });

  test("a regra editada depois do pedido muda a chave; o rótulo da conta, não", () => {
    expect(camposQueMudamOResultado({ ...regra, contaDescricao: "outra" })).toBe(camposQueMudamOResultado(regra));
    expect(camposQueMudamOResultado({ ...regra, contaId: "x" })).not.toBe(camposQueMudamOResultado(regra));
    expect(camposQueMudamOResultado({ ...regra, historico: "TARIFAS" })).not.toBe(camposQueMudamOResultado(regra));
  });

  test("a prévia conta por origem e por mês, marca o exportado e soma o valor", () => {
    const alvos = [
      { transacao: t, partidas: par("c-outra"), origem: "outra_regra" as const, exportado: true },
      { transacao: { ...t, id: "t2", data: "2026-02-03", valor: "10.00" }, partidas: par("c-x"), origem: "manual" as const, exportado: false },
    ];
    const previa = montarPrevia(regra, "2026-01-01", "2026-02-28", alvos, 3, new Map([["c-outra", "3.9 Outra"]]));
    expect(previa).toMatchObject({ total: 2, valorTotal: "25.90", semMudanca: 3, emPeriodoExportado: 1, contaNova: "3.4.2.05 Tarifas", itensTruncados: false });
    expect(previa.porOrigem).toMatchObject({ outra_regra: 1, manual: 1, esta_regra: 0 });
    expect(previa.porMes).toEqual([{ mes: "2026-01", quantidade: 1, valor: "15.90" }, { mes: "2026-02", quantidade: 1, valor: "10.00" }]);
    expect(previa.itens[0].contaAtual).toBe("3.9 Outra");
  });

  test("as partidas no antes: a classificação antes do banco, a composição pela ordem", () => {
    const ps = ordenarPartidas([...par("c")].reverse(), "D");
    expect(ps.map((p) => p.dc)).toEqual(["D", "C"]);
  });
});
