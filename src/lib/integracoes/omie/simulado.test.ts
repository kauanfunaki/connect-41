import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { chamarOmie, ErroDoOmie } from "./cliente";
import { CHAVE_DO_OMIE_SIMULADO, fetchDoOmieSimulado, ligarOmieSimuladoSePedido } from "./simulado";
import { motivoParaNaoSimular, respostaDaMemoria, respostaDoArquivo } from "./simuladoRegras";
import { mapearMovimento, paginaDeMovimentos, type TituloDoOmie } from "./financeiro";
import { ehPaginaVazia } from "./emissao";

// O Omie simulado do localhost (08/12/2026, MEL-1150 fase 1): nada sai para o
// Omie de verdade; as respostas vêm de scripts/omie-simulado.
const PASTA = path.join(process.cwd(), "scripts", "omie-simulado");
const CRED = { appKey: "simulado", appSecret: "simulado" };

afterEach(() => {
  delete (globalThis as Record<string, unknown>)[CHAVE_DO_OMIE_SIMULADO];
});

describe("quando o Omie simulado liga", () => {
  const local = "mysql://localhost:3306/connect41";
  it("só com a pasta, fora da produção e com o banco na própria máquina", () => {
    expect(motivoParaNaoSimular({ OMIE_SIMULADO: PASTA, NODE_ENV: "development", DATABASE_URL: local })).toBeNull();
    expect(motivoParaNaoSimular({ OMIE_SIMULADO: PASTA, NODE_ENV: "development", DATABASE_URL: "mysql://127.0.0.1:3330/x" })).toBeNull();
    expect(motivoParaNaoSimular({ NODE_ENV: "development", DATABASE_URL: local })).toMatch(/não definido/);
    expect(motivoParaNaoSimular({ OMIE_SIMULADO: PASTA, NODE_ENV: "production", DATABASE_URL: local })).toMatch(/produção/);
    expect(motivoParaNaoSimular({ OMIE_SIMULADO: PASTA, NODE_ENV: "development", DATABASE_URL: "mysql://banco.exemplo.com:3306/x" })).toMatch(/não é desta máquina/);
  });

  it("com banco de fora, não liga — e a chamada não é simulada", () => {
    ligarOmieSimuladoSePedido({ OMIE_SIMULADO: PASTA, NODE_ENV: "development", DATABASE_URL: "mysql://banco.exemplo.com:3306/x" });
    expect((globalThis as Record<string, unknown>)[CHAVE_DO_OMIE_SIMULADO]).toBeUndefined();
  });
});

describe("as respostas dos arquivos", () => {
  it("chamarOmie responde da pasta quando o simulado está ligado", async () => {
    ligarOmieSimuladoSePedido({ OMIE_SIMULADO: PASTA, NODE_ENV: "development", DATABASE_URL: "mysql://localhost:3306/x" });
    const corpo = await chamarOmie(CRED, "geral/projetos", "ListarProjetos", { pagina: 1 });
    expect(corpo).toMatchObject({ cadastro: [{ codigo: 7001 }, { codigo: 7002 }] });
  });

  it("os títulos de exemplo: com projeto, sem projeto, projeto que o Connect não tem e sem o campo", async () => {
    const f = fetchDoOmieSimulado(PASTA);
    const corpo = await chamarOmie(CRED, "financas/mf", "ListarMovimentos", { nPagina: 1 }, { fetch: f });
    const titulos = paginaDeMovimentos(corpo).itens.map(mapearMovimento) as TituloDoOmie[];
    expect(titulos.map((t) => [t.omieTitleId, t.projetoCodigo])).toEqual([
      ["555101", "7001"],
      ["555102", "7001"],
      ["555103", "7002"],
      ["555104", null],
      ["555105", "7099"],
      ["555106", undefined],
    ]);
    // A fase das linhas de conta corrente responde vazia.
    const cc = await chamarOmie(CRED, "financas/mf", "ListarMovimentos", { nPagina: 1, cTpLancamento: "CC" }, { fetch: f });
    expect(paginaDeMovimentos(cc).itens).toEqual([]);
  });

  it("listagem sem arquivo vem vazia; erro no arquivo vira ErroDoOmie", async () => {
    const f = fetchDoOmieSimulado(PASTA);
    expect(await chamarOmie(CRED, "produtos/pedido", "ListarPedidos", {}, { fetch: f })).toMatchObject({ total_de_registros: 0 });
    const r = respostaDoArquivo({ faultstring: "ERROR: Não existem registros para a página [1]!" }, {});
    expect(r.status).toBe(500);
  });
});

describe("a memória das gravações", () => {
  it("inclui, repete o código (já cadastrado), consulta e altera — como o Omie", () => {
    const memoria = new Map();
    const incluir = respostaDaMemoria(memoria, "financas/contapagar", "IncluirContaPagar", { codigo_lancamento_integracao: "C41ABC", valor_documento: 10 });
    expect(incluir).toMatchObject({ status: 200, corpo: { codigo_lancamento_omie: 900001, codigo_lancamento_integracao: "C41ABC", codigo_status: "0" } });
    const repetida = respostaDaMemoria(memoria, "financas/contapagar", "IncluirContaPagar", { codigo_lancamento_integracao: "C41ABC", valor_documento: 10 });
    expect(repetida.status).toBe(500);
    expect(String((repetida.corpo as { faultstring: string }).faultstring)).toMatch(/já cadastrado para o código de integração/);
    expect(respostaDaMemoria(memoria, "financas/contapagar", "ConsultarContaPagar", { codigo_lancamento_omie: 900001 })).toMatchObject({ status: 200, corpo: { valor_documento: 10 } });
    expect(respostaDaMemoria(memoria, "financas/contapagar", "AlterarContaPagar", { codigo_lancamento_omie: 900001, valor_documento: 12 })).toMatchObject({ status: 200 });
    expect(respostaDaMemoria(memoria, "financas/contapagar", "ConsultarContaPagar", { codigo_lancamento_integracao: "C41ABC" })).toMatchObject({ corpo: { valor_documento: 12 } });
    expect(respostaDaMemoria(memoria, "financas/contapagar", "ConsultarContaPagar", { codigo_lancamento_integracao: "OUTRO" }).status).toBe(500);
  });

  it("método que não é listagem, consulta nem gravação pede o arquivo", async () => {
    const f = fetchDoOmieSimulado(PASTA);
    const erro = await chamarOmie(CRED, "geral/empresas", "MetodoQualquer", {}, { fetch: f }).catch((e: unknown) => e);
    expect(erro).toBeInstanceOf(ErroDoOmie);
    expect(ehPaginaVazia(erro)).toBe(false);
    expect((erro as Error).message).toMatch(/crie o arquivo geral\/empresas\/MetodoQualquer\.json/);
  });
});
