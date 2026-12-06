import { describe, expect, it } from "vitest";
import { filtrosDoRecorte, recorteDaEmpresaPedida } from "./indicadoresRHRecorte";

describe("recorteDaEmpresaPedida", () => {
  const lista = ["emp-a", "emp-b"];

  it("sem empresa na URL, conta todas", () => {
    expect(recorteDaEmpresaPedida(undefined, lista)).toEqual({ empresaId: null, recorte: null });
    expect(recorteDaEmpresaPedida("  ", lista)).toEqual({ empresaId: null, recorte: null });
  });

  it("empresa da lista vira o recorte", () => {
    expect(recorteDaEmpresaPedida("emp-b", lista)).toEqual({ empresaId: "emp-b", recorte: { in: ["emp-b"] } });
    expect(recorteDaEmpresaPedida(["emp-a", "emp-b"], lista)).toEqual({ empresaId: "emp-a", recorte: { in: ["emp-a"] } });
  });

  it("empresa fora da lista (outro escritório, digitada à mão) cai em todas", () => {
    expect(recorteDaEmpresaPedida("emp-de-outro-escritorio", lista)).toEqual({ empresaId: null, recorte: null });
  });
});

describe("filtrosDoRecorte", () => {
  it("sem recorte, nenhum pedaço muda a consulta", () => {
    const f = filtrosDoRecorte(null);
    expect(f).toEqual({ pessoa: {}, daPessoa: {}, vaga: {}, candidatura: {} });
  });

  it("com recorte, cada consulta chega à empresa pelo caminho dela", () => {
    const f = filtrosDoRecorte({ in: ["emp-a"] });
    expect(f.pessoa).toEqual({ currentCompanyId: { in: ["emp-a"] } });
    expect(f.daPessoa).toEqual({ person: { currentCompanyId: { in: ["emp-a"] } } });
    expect(f.vaga).toEqual({ companyId: { in: ["emp-a"] } });
    expect(f.candidatura).toEqual({ vaga: { companyId: { in: ["emp-a"] } } });
  });
});
