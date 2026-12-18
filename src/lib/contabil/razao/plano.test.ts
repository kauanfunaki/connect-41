import { describe, expect, it } from "vitest";
import {
  aceitaLancamento, aplicarMascara, cargaDoPlano, compararClassificacao, conferirClassificacao, mascaraDasClassificacoes,
  mascaraValida, naturezaPadrao, nivelDaClassificacao, paiDaClassificacao,
} from "./plano";

const M = "9.9.9.99.9999";

describe("máscara do plano único", () => {
  it("aceita grupos de 9 separados por ponto", () => {
    expect(mascaraValida(M)).toBe(true);
    expect(mascaraValida("9.9.99")).toBe(true);
    expect(mascaraValida("9..9")).toBe(false);
    expect(mascaraValida("X.9")).toBe(false);
    expect(mascaraValida("9".repeat(31))).toBe(false);
  });

  it("confere a classificação nível a nível", () => {
    expect(conferirClassificacao("1", M)).toEqual({ ok: true, nivel: 1 });
    expect(conferirClassificacao("1.1.1.01.0001", M)).toEqual({ ok: true, nivel: 5 });
    expect(conferirClassificacao("1.1.1.1", M)).toMatchObject({ ok: false, erro: expect.stringContaining("4º nível") });
    expect(conferirClassificacao("1.1.1.01.0001.1", M)).toMatchObject({ ok: false });
    expect(conferirClassificacao("1.a", M)).toMatchObject({ ok: false });
    expect(conferirClassificacao("", M)).toMatchObject({ ok: false });
  });

  it("põe os pontos nos dígitos digitados", () => {
    expect(aplicarMascara("11101", M)).toBe("1.1.1.01");
    expect(aplicarMascara("111010001", M)).toBe("1.1.1.01.0001");
    expect(aplicarMascara("1.1.2", M)).toBe("1.1.2");
  });

  it("nível, conta de cima e ordem numérica", () => {
    expect(nivelDaClassificacao("1.1.1.01")).toBe(4);
    expect(paiDaClassificacao("1.1.1.01")).toBe("1.1.1");
    expect(paiDaClassificacao("1")).toBeNull();
    expect(["1.10", "1.9", "1", "2"].sort(compararClassificacao)).toEqual(["1", "1.9", "1.10", "2"]);
  });

  it("deduz a máscara pelo maior grupo", () => {
    expect(mascaraDasClassificacoes(["1", "1.1.1.01.0001", "2.1.3.01"])).toBe(M);
    expect(mascaraDasClassificacoes([])).toBe(M);
  });
});

describe("natureza e situação", () => {
  it("natureza pelo grupo, receita credora", () => {
    expect(naturezaPadrao("1.1.1.01.0001", "Caixa")).toBe("D");
    expect(naturezaPadrao("2.1.3.01.0001", "Fornecedor")).toBe("C");
    expect(naturezaPadrao("3.1.1.01.0001", "Receita de serviços")).toBe("C");
    expect(naturezaPadrao("3.2.1.01.0001", "Despesas com pessoal")).toBe("D");
  });

  it("aceita lançamento só analítica e ativa na data", () => {
    expect(aceitaLancamento({ analitica: false, ativa: true }, "2026-12-01")).toBe(false);
    expect(aceitaLancamento({ analitica: true, ativa: true }, "2026-12-01")).toBe(true);
    expect(aceitaLancamento({ analitica: true, ativa: true, situacaoDesde: "2026-12-10" }, "2026-12-01")).toBe(false);
    expect(aceitaLancamento({ analitica: true, ativa: false, situacaoDesde: "2026-12-10" }, "2026-12-01")).toBe(true);
    expect(aceitaLancamento({ analitica: true, ativa: false, situacaoDesde: "2026-12-10" }, "2026-12-10")).toBe(false);
    expect(aceitaLancamento({ analitica: true, ativa: false }, "2026-12-01")).toBe(false);
  });
});

describe("carga do plano da Domínio", () => {
  const lidas = [
    { reduzido: "5", classificacao: "1.1.1.01.0001", nome: "Caixa geral", analitica: true },
    { reduzido: "1", classificacao: "1", nome: "Ativo", analitica: false },
    { reduzido: "9", classificacao: "2.1.3.01.0001", nome: "Fornecedor A", analitica: true },
    { reduzido: "9", classificacao: "2.1.3.01.0002", nome: "Fornecedor B", analitica: true },
    { reduzido: "12", classificacao: "1.1.1.1", nome: "Fora da máscara", analitica: true },
  ];

  it("confere contra a máscara gravada, ordena e marca natureza e nível", () => {
    const carga = cargaDoPlano(lidas, M);
    expect(carga.mascara).toBe(M);
    expect(carga.contas.map((c) => c.classificacao)).toEqual(["1", "1.1.1.01.0001", "2.1.3.01.0001", "2.1.3.01.0002"]);
    expect(carga.contas[0]).toMatchObject({ analitica: false, natureza: "D", nivel: 1, reduzido: "1" });
    expect(carga.contas[2]).toMatchObject({ natureza: "C", reduzido: "9" });
    expect(carga.recusadas).toEqual([{ classificacao: "1.1.1.1", erro: expect.any(String) }]);
  });

  it("reduzido repetido fica só na primeira conta", () => {
    const carga = cargaDoPlano(lidas, M);
    expect(carga.contas[3].reduzido).toBeNull();
    expect(carga.reduzidosRepetidos).toEqual(["9"]);
  });
});
