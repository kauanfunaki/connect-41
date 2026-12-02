import { describe, expect, it } from "vitest";
import {
  bloqueadasDoAcesso,
  excecoesPorTela,
  resumoDasTelasDaEmpresa,
  telaLiberadaParaAEmpresa,
  telasDaEmpresa,
  type ExcecaoDeTela,
} from "./telasPorEmpresa";
import { TELAS_DO_PORTAL } from "./telas";

// As telas do portal por empresa (02/12/2026, FUN-968): a exceção da empresa
// vence a regra do escritório; o acesso com várias empresas vê a tela que
// estiver liberada para alguma delas; a filial vista pela matriz segue a
// exceção da matriz quando não tem a dela.

const DRE = "/portal/dre";
const FLUXO = "/portal/fluxo-de-caixa";
const nada = new Set<string>();
const excecao = (companyId: string, href: string, liberada: boolean): ExcecaoDeTela => ({ companyId, href, liberada });

describe("a tela para uma empresa", () => {
  it("sem exceção, a regra do escritório", () => {
    expect(telaLiberadaParaAEmpresa(DRE, { id: "a" }, nada, [])).toBe(true);
    expect(telaLiberadaParaAEmpresa(DRE, { id: "a" }, new Set([DRE]), [])).toBe(false);
  });

  it("liberada só para ela, mesmo bloqueada no escritório", () => {
    expect(telaLiberadaParaAEmpresa(DRE, { id: "a" }, new Set([DRE]), [excecao("a", DRE, true)])).toBe(true);
    expect(telaLiberadaParaAEmpresa(DRE, { id: "b" }, new Set([DRE]), [excecao("a", DRE, true)])).toBe(false);
  });

  it("bloqueada só para ela, mesmo liberada no escritório", () => {
    expect(telaLiberadaParaAEmpresa(DRE, { id: "a" }, nada, [excecao("a", DRE, false)])).toBe(false);
    expect(telaLiberadaParaAEmpresa(DRE, { id: "b" }, nada, [excecao("a", DRE, false)])).toBe(true);
  });

  it("a filial vista pela matriz segue a exceção da matriz; a dela vence", () => {
    const daMatriz = [excecao("matriz", DRE, false)];
    expect(telaLiberadaParaAEmpresa(DRE, { id: "filial", matrizId: "matriz" }, nada, daMatriz)).toBe(false);
    expect(telaLiberadaParaAEmpresa(DRE, { id: "filial", matrizId: "matriz" }, nada, [...daMatriz, excecao("filial", DRE, true)])).toBe(true);
    // Ligada direto (sem a matriz na pergunta), a filial não herda.
    expect(telaLiberadaParaAEmpresa(DRE, { id: "filial" }, nada, daMatriz)).toBe(true);
  });

  it("o Início e as telas fora do catálogo nunca se bloqueiam", () => {
    expect(telaLiberadaParaAEmpresa("/portal", { id: "a" }, new Set(["/portal"]), [excecao("a", "/portal", false)])).toBe(true);
  });
});

describe("o acesso com várias empresas", () => {
  it("sem empresa nenhuma, a regra do escritório", () => {
    expect([...bloqueadasDoAcesso(new Set([DRE]), [excecao("a", DRE, true)], [])]).toEqual([DRE]);
  });

  it("com uma empresa, exatamente a regra dela", () => {
    expect([...bloqueadasDoAcesso(new Set([DRE]), [excecao("a", DRE, true), excecao("a", FLUXO, false)], [{ id: "a" }])]).toEqual([FLUXO]);
  });

  it("a tela aparece se estiver liberada para alguma empresa do acesso", () => {
    const bloqueadas = bloqueadasDoAcesso(new Set([DRE]), [excecao("a", DRE, true)], [{ id: "a" }, { id: "b" }]);
    expect(bloqueadas.has(DRE)).toBe(false);
  });

  it("e some só quando está bloqueada para todas", () => {
    const excecoes = [excecao("a", FLUXO, false), excecao("b", FLUXO, false)];
    expect(bloqueadasDoAcesso(nada, excecoes, [{ id: "a" }, { id: "b" }]).has(FLUXO)).toBe(true);
    expect(bloqueadasDoAcesso(nada, excecoes, [{ id: "a" }, { id: "b" }, { id: "c" }]).has(FLUXO)).toBe(false);
  });
});

describe("a lista da ficha", () => {
  const todas = new Set(TELAS_DO_PORTAL.map((t) => t.href));

  it("uma linha por tela que se bloqueia e existe pelos módulos, com a escolha da empresa", () => {
    const telas = telasDaEmpresa("a", new Set([DRE]), [excecao("a", DRE, true), excecao("a", FLUXO, false), excecao("b", FLUXO, true)], todas);
    expect(telas.some((t) => t.href === "/portal")).toBe(false);
    expect(telas.find((t) => t.href === DRE)).toMatchObject({ escolha: "liberada", liberadaNoEscritorio: false, liberada: true });
    expect(telas.find((t) => t.href === FLUXO)).toMatchObject({ escolha: "bloqueada", liberadaNoEscritorio: true, liberada: false });
    expect(telas.find((t) => t.href === "/portal/pendencias")).toMatchObject({ escolha: "escritorio", liberada: true });
    expect(resumoDasTelasDaEmpresa(telas)).toBe("2 exceções");
  });

  it("só as telas dos módulos ligados", () => {
    expect(telasDaEmpresa("a", nada, [], new Set([DRE])).map((t) => t.href)).toEqual([DRE]);
  });

  it("sem exceção, o resumo diz que segue o escritório", () => {
    expect(resumoDasTelasDaEmpresa(telasDaEmpresa("a", nada, [], todas))).toBe("Como o escritório");
    expect(resumoDasTelasDaEmpresa(telasDaEmpresa("a", nada, [excecao("a", DRE, false)], todas))).toBe("1 exceção");
  });
});

describe("o selo da lista do escritório", () => {
  it("conta as empresas com exceção em cada tela", () => {
    const mapa = excecoesPorTela([excecao("a", DRE, true), excecao("b", DRE, true), excecao("c", DRE, false), excecao("a", "/portal", false)]);
    expect(mapa.get(DRE)).toEqual({ liberada: 2, bloqueada: 1 });
    expect(mapa.has("/portal")).toBe(false);
  });
});
