import { describe, expect, it } from "vitest";
import { lerProjetos, paginaDeProjetos, planoDoEspelhoDeCadastros, projetoDoTitulo } from "./cadastrosDoOmie";
import { mapearMovimento, type TituloDoOmie } from "./financeiro";

// O projeto de cada título (08/12/2026, MEL-1150 fase 1, módulo 2): do
// `cCodProjeto` do `ListarMovimentos` ao projeto do Connect pelo `omieCode`.
// Payload de exemplo montado aqui, sem dado de cliente.
describe("projetoDoTitulo", () => {
  const espelho = new Map([
    ["7001", "proj-obra-a"],
    ["7002", "proj-contrato-b"],
  ]);
  const titulo = (detalhes: Record<string, unknown>) =>
    mapearMovimento({
      detalhes: {
        nCodTitulo: 900001,
        dDtEmissao: "01/12/2026",
        dDtVenc: "10/12/2026",
        cNatureza: "P",
        cStatus: "AVENCER",
        nValorTitulo: 250,
        cCodCateg: "2.01.01",
        ...detalhes,
      },
      resumo: { cLiquidado: "N" },
    }) as TituloDoOmie;

  it("título com projeto ligado: o projeto do Connect de mesmo código do Omie", () => {
    expect(projetoDoTitulo(titulo({ cCodProjeto: 7002 }).projetoCodigo, espelho)).toEqual({ projetoId: "proj-contrato-b" });
  });

  it("título sem projeto (campo zero, vazio ou ausente): nada a mudar", () => {
    expect(projetoDoTitulo(titulo({ cCodProjeto: 0 }).projetoCodigo, espelho)).toBeNull();
    expect(projetoDoTitulo(titulo({ cCodProjeto: "" }).projetoCodigo, espelho)).toBeNull();
    expect(projetoDoTitulo(titulo({}).projetoCodigo, espelho)).toBeNull();
  });

  it("projeto que o Connect ainda não tem: sem par, e o da conta fica", () => {
    expect(projetoDoTitulo(titulo({ cCodProjeto: 7999 }).projetoCodigo, espelho)).toEqual({ semPar: true });
    expect(projetoDoTitulo("7001", new Map())).toEqual({ semPar: true });
  });
});

// Os departamentos e os projetos do Omie no Connect (06/12/2026, MEL-1150).
// Respostas montadas aqui: os testes não chamam o Omie.
describe("lerProjetos", () => {
  it("lê a lista de geral/projetos, sem os itens sem código ou nome", () => {
    const corpo = {
      pagina: 1,
      total_de_paginas: 2,
      cadastro: [
        { codigo: 101, codInt: "", nome: "Reforma da loja", inativo: "N" },
        { codigo: 102, nome: "Obra antiga", inativo: "S" },
        { codigo: 0, nome: "" },
      ],
    };
    const pagina = paginaDeProjetos(corpo);
    expect(pagina.totalDePaginas).toBe(2);
    expect(lerProjetos(pagina.itens)).toEqual([
      { codigo: "101", nome: "Reforma da loja", inativo: false },
      { codigo: "102", nome: "Obra antiga", inativo: true },
    ]);
  });
});

describe("planoDoEspelhoDeCadastros", () => {
  const centro = (id: string, name: string, extra: { code?: string | null; omieCode?: string | null; active?: boolean } = {}) => ({
    id,
    name,
    code: extra.code ?? null,
    omieCode: extra.omieCode ?? null,
    active: extra.active ?? true,
  });

  it("casa pelo código do Omie, depois pelo código ou estrutura, depois pelo nome; o resto cria", () => {
    const plano = planoDoEspelhoDeCadastros(
      [
        { codigo: "1", nome: "Administrativo", inativo: false },
        { codigo: "2", nome: "Comercial", estrutura: "001.002", inativo: false },
        { codigo: "3", nome: "Produção", inativo: false },
        { codigo: "4", nome: "Logística", inativo: true },
      ],
      [centro("a", "Adm", { omieCode: "1" }), centro("b", "Vendas", { code: "001.002" }), centro("c", "PRODUCAO")]
    );
    // "a" já tem o código e está ativo: nada a fazer.
    expect(plano.ligar).toEqual([
      { id: "b", omieCode: "2", active: true },
      { id: "c", omieCode: "3", active: true },
    ]);
    expect(plano.criar).toEqual([{ name: "Logística", code: null, omieCode: "4", active: false }]);
  });

  it("a situação segue a do Omie", () => {
    const plano = planoDoEspelhoDeCadastros([{ codigo: "9", nome: "Antigo", inativo: true }], [centro("x", "Antigo", { omieCode: "9", active: true })]);
    expect(plano.ligar).toEqual([{ id: "x", omieCode: "9", active: false }]);
  });

  it("um registro do Connect é par de um item só, e o ligado a outro código não é tomado", () => {
    const plano = planoDoEspelhoDeCadastros(
      [
        { codigo: "1", nome: "Financeiro", inativo: false },
        { codigo: "2", nome: "Financeiro", inativo: false },
      ],
      [centro("a", "Financeiro")]
    );
    expect(plano.ligar).toEqual([{ id: "a", omieCode: "1", active: true }]);
    // O nome já existe: o segundo fica de fora em vez de bater no único do banco.
    expect(plano.criar).toEqual([]);
    const outro = planoDoEspelhoDeCadastros([{ codigo: "5", nome: "Financeiro", inativo: false }], [centro("a", "Financeiro", { omieCode: "1" })]);
    expect(outro).toEqual({ ligar: [], criar: [] });
  });
});
