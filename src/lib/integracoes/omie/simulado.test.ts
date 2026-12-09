import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { chamarOmie, ErroDoOmie } from "./cliente";
import { CHAVE_DO_OMIE_SIMULADO, fetchDoOmieSimulado, ligarOmieSimuladoSePedido } from "./simulado";
import { motivoParaNaoSimular, respostaDaMemoria, respostaDoArquivo } from "./simuladoRegras";
import { mapearMovimento, paginaDeMovimentos, type TituloDoOmie } from "./financeiro";
import { ehPaginaVazia } from "./emissao";
import { lerPaginaDeLocais, lerPaginaDeProdutos, lerPaginaDoEstoque } from "./estoque";
import { lerCadastroDoOmie } from "./contrapartesDoCadastro";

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
      // Os de a receber sem conta corrente e com a conta que não emite boleto (08/12/2026, FUN-1263).
      ["555107", null],
      ["555108", null],
      // O recebido de um contrato de serviço (08/12/2026, FUN-1262).
      ["555109", "7002"],
    ]);
    // A fase das linhas de conta corrente responde vazia.
    const cc = await chamarOmie(CRED, "financas/mf", "ListarMovimentos", { nPagina: 1, cTpLancamento: "CC" }, { fetch: f });
    expect(paginaDeMovimentos(cc).itens).toEqual([]);
  });

  it("listagem sem arquivo vem vazia; erro no arquivo vira ErroDoOmie", async () => {
    const f = fetchDoOmieSimulado(PASTA);
    expect(await chamarOmie(CRED, "produtos/pedido", "ListarPedidos", {}, { fetch: f })).toMatchObject({ total_de_registros: 0 });
    const r = respostaDoArquivo({ faultstring: "ERROR: Não existem registros para a página [1]!" }, {});
    expect(r?.status).toBe(500);
    // Com casos e sem "padrao", o pedido que não bate segue para a memória (08/12/2026).
    expect(respostaDoArquivo({ casos: [{ quando: { observacao: "erro" }, resposta: { faultstring: "x" } }] }, { observacao: "outra" })).toBeNull();
  });

  it("o cadastro de clientes do arquivo traz os dados fiscais da ficha (MEL-1295)", async () => {
    const f = fetchDoOmieSimulado(PASTA);
    const corpo = (await chamarOmie(CRED, "geral/clientes", "ListarClientes", { pagina: 1, registros_por_pagina: 100 }, { fetch: f })) as { clientes_cadastro: unknown[] };
    const lidos = lerCadastroDoOmie(corpo.clientes_cadastro);
    expect(lidos.map((c) => [c.codigo, c.fiscal ?? null, c.ieForaDoFormato ?? false])).toEqual([
      ["9001", { stateRegistration: "110042490114", icmsTaxpayer: "1", simplesNacional: "S" }, false],
      ["9002", { stateRegistration: null, icmsTaxpayer: "2", simplesNacional: null }, false],
      ["9003", { stateRegistration: "9012345678", icmsTaxpayer: "9", simplesNacional: null }, false],
      ["9004", null, true],
      ["9005", null, false],
      ["9006", null, false],
    ]);
  });
});

describe("as contas no Omie de bolso (fase 2, módulo 4)", () => {
  it("o que se grava aparece na leitura: a conta incluída, a baixa e o desfazer", async () => {
    const f = fetchDoOmieSimulado(PASTA);
    const titulos = async () => paginaDeMovimentos(await chamarOmie(CRED, "financas/mf", "ListarMovimentos", { nPagina: 1 }, { fetch: f })).itens.map(mapearMovimento) as TituloDoOmie[];
    expect(await titulos()).toHaveLength(9);
    const incluida = (await chamarOmie(CRED, "financas/contapagar", "IncluirContaPagar", {
      codigo_lancamento_integracao: "C41TESTE0000000000001",
      codigo_cliente_fornecedor: 9001,
      data_vencimento: "30/12/2026",
      valor_documento: 250,
      codigo_categoria: "2.01.01",
      codigo_projeto: 7002,
    }, { fetch: f })) as { codigo_lancamento_omie: number };
    const nova = (await titulos()).find((t) => t.omieTitleId === String(incluida.codigo_lancamento_omie))!;
    expect(nova).toMatchObject({ kind: "PAGAR", situacao: "ABERTO", valor: 250, projetoCodigo: "7002" });

    const baixa = (await chamarOmie(CRED, "financas/contapagar", "LancarPagamento", { codigo_lancamento: 555101, codigo_baixa_integracao: "C41BAIXA000000000001", codigo_conta_corrente: 4455001, valor: 1200, data: "08/12/2026" }, { fetch: f })) as { codigo_baixa: number; liquidado: string };
    expect(baixa.liquidado).toBe("S");
    expect((await titulos()).find((t) => t.omieTitleId === "555101")).toMatchObject({ situacao: "PAGO", pagoCentavos: 120000 });
    // A mesma baixa de novo: "já cadastrada para o código de integração", como o Omie.
    const repetida = await chamarOmie(CRED, "financas/contapagar", "LancarPagamento", { codigo_lancamento: 555101, codigo_baixa_integracao: "C41BAIXA000000000001", codigo_conta_corrente: 4455001, valor: 1, data: "08/12/2026" }, { fetch: f }).catch((e: unknown) => e);
    expect((repetida as Error).message).toMatch(/já cadastrada para o código de integração/);

    await chamarOmie(CRED, "financas/contapagar", "CancelarPagamento", { codigo_baixa: baixa.codigo_baixa }, { fetch: f });
    expect((await titulos()).find((t) => t.omieTitleId === "555101")).toMatchObject({ situacao: "ABERTO", pagoCentavos: 0 });
  });

  it("o erro de exemplo do arquivo: observação \"erro\" na baixa", async () => {
    const f = fetchDoOmieSimulado(PASTA);
    const erro = await chamarOmie(CRED, "financas/contapagar", "LancarPagamento", { codigo_lancamento: 555103, codigo_conta_corrente: 4455001, valor: 10, data: "08/12/2026", observacao: "erro" }, { fetch: f }).catch((e: unknown) => e);
    expect((erro as Error).message).toMatch(/conta corrente informada está inativa/);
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

describe("os boletos e o PIX no Omie de bolso (08/12/2026, FUN-1263)", () => {
  it("o boleto do arquivo aparece na leitura; gerar exige a conta que emite boleto; o gerado aparece no movimento e no Consultar", async () => {
    const f = fetchDoOmieSimulado(PASTA);
    const movimentos = async () => paginaDeMovimentos(await chamarOmie(CRED, "financas/mf", "ListarMovimentos", { nPagina: 1 }, { fetch: f })).itens as { detalhes: Record<string, unknown> }[];
    const doTitulo = async (id: number) => (await movimentos()).find((m) => m.detalhes.nCodTitulo === id)!.detalhes;
    expect((await doTitulo(555106)).cNumBoleto).toBe("00000106");
    expect((await doTitulo(555105)).cNumBoleto).toBe("");
    const semConta = await chamarOmie(CRED, "financas/contareceberboleto", "GerarBoleto", { nCodTitulo: 555107 }, { fetch: f }).catch((e: unknown) => e);
    expect((semConta as Error).message).toMatch(/não tem conta corrente/);
    // A conta que não emite boleto: é o GerarBoleto que recusa (o Connect não consulta a conta antes, medição de 09/12).
    const semCobranca = await chamarOmie(CRED, "financas/contareceberboleto", "GerarBoleto", { nCodTitulo: 555108 }, { fetch: f }).catch((e: unknown) => e);
    expect((semCobranca as Error).message).toMatch(/não está configurada para emitir boletos/);
    const gerado = (await chamarOmie(CRED, "financas/contareceberboleto", "GerarBoleto", { nCodTitulo: 555105 }, { fetch: f })) as { cNumBoleto: string; cCodStatus: string };
    expect(gerado.cCodStatus).toBe("0");
    expect((await doTitulo(555105)).cNumBoleto).toBe(gerado.cNumBoleto);
    expect(await chamarOmie(CRED, "financas/contareceber", "ConsultarContaReceber", { codigo_lancamento_omie: 555105 }, { fetch: f })).toMatchObject({ boleto: { cGerado: "S", cNumBoleto: gerado.cNumBoleto } });
    await chamarOmie(CRED, "financas/contareceberboleto", "CancelarBoleto", { nCodTitulo: 555105 }, { fetch: f });
    expect((await doTitulo(555105)).cNumBoleto).toBe("");
  });
});

describe("os contratos de serviço no Omie de bolso (08/12/2026, FUN-1262)", () => {
  it("lê os contratos do arquivo, grava, muda a situação e fatura — e a conta a receber do faturamento vem ligada ao contrato", async () => {
    const f = fetchDoOmieSimulado(PASTA);
    const lista = (await chamarOmie(CRED, "servicos/contrato", "ListarContratos", { pagina: 1 }, { fetch: f })) as { contratoCadastro: { cabecalho: { nCodCtr: number; cCodSit: string } }[] };
    expect(lista.contratoCadastro.map((c) => [c.cabecalho.nCodCtr, c.cabecalho.cCodSit])).toEqual([
      [610001, "10"],
      [610002, "00"],
      [610003, "90"],
      [610004, "99"],
    ]);
    expect(await chamarOmie(CRED, "servicos/contratotpfat", "ListarTipoFatContrato", { pagina: 1 }, { fetch: f })).toMatchObject({ cadastros: [{ cCodigo: "01", cDescricao: "Mensal" }, {}, {}, {}, {}] });

    const param = { cabecalho: { cCodIntCtr: "C41CONTRATO000000001", nCodCli: 9003, cNumCtr: "NOVO", nDiaFat: 1, cTipoFat: "01" }, infAdic: { cCodCateg: "1.01.01" }, itensContrato: [{ itemCabecalho: { codServico: 630001, quant: 2, valorUnit: 100 } }] };
    const incluido = (await chamarOmie(CRED, "servicos/contrato", "IncluirContrato", param, { fetch: f })) as { nCodCtr: number; cCodStatus: string };
    expect(incluido.cCodStatus).toBe("0");
    const repetido = await chamarOmie(CRED, "servicos/contrato", "IncluirContrato", param, { fetch: f }).catch((e: unknown) => e);
    expect((repetido as Error).message).toMatch(/já cadastrado para o código de integração/);
    expect(await chamarOmie(CRED, "servicos/contrato", "ConsultarContrato", { contratoChave: { cCodIntCtr: "C41CONTRATO000000001" } }, { fetch: f })).toMatchObject({
      cabecalho: { nCodCtr: incluido.nCodCtr, cCodSit: "00", nValTotMes: 200 },
    });

    await chamarOmie(CRED, "servicos/contratofat", "AtivarContrato", { nCodCtr: incluido.nCodCtr }, { fetch: f });
    const faturado = (await chamarOmie(CRED, "servicos/contratofat", "FaturarContrato", { nCodCtr: incluido.nCodCtr }, { fetch: f })) as { nCodOS: number };
    expect(faturado.nCodOS).toBeGreaterThan(0);
    const titulos = paginaDeMovimentos(await chamarOmie(CRED, "financas/mf", "ListarMovimentos", { nPagina: 1 }, { fetch: f })).itens.map(mapearMovimento) as TituloDoOmie[];
    expect(titulos.find((t) => t.contratoCodigo === String(incluido.nCodCtr))).toMatchObject({ kind: "RECEBER", valor: 200, contratoNumero: "NOVO" });
    // O título de exemplo do arquivo também vem ligado ao contrato 610001.
    expect(titulos.find((t) => t.omieTitleId === "555109")).toMatchObject({ contratoCodigo: "610001", contratoNumero: "CT-SIM-001" });
    // Faturar de novo no mesmo mês é recusado.
    const outra = await chamarOmie(CRED, "servicos/contratofat", "FaturarContrato", { nCodCtr: incluido.nCodCtr }, { fetch: f }).catch((e: unknown) => e);
    expect((outra as Error).message).toMatch(/não está disponível para faturamento/);
    // Erro de exemplo: número "ERRO".
    const erro = await chamarOmie(CRED, "servicos/contrato", "AlterarContrato", { cabecalho: { nCodCtr: 610001, cNumCtr: "ERRO" } }, { fetch: f }).catch((e: unknown) => e);
    expect((erro as Error).message).toMatch(/número do contrato \[ERRO\] é inválido/);
  });
});

describe("o estoque de exemplo (09/12/2026, MEL-1291, relatório Produtos e estoque)", () => {
  it("dois locais, a posição de cada um e o cadastro com a família", async () => {
    const f = fetchDoOmieSimulado(PASTA);
    const locais = lerPaginaDeLocais(await chamarOmie(CRED, "estoque/local", "ListarLocaisEstoque", { nPagina: 1 }, { fetch: f }));
    expect(locais.locais.map((l) => l.id)).toEqual(["4400001", "4400002"]);
    const deposito = lerPaginaDoEstoque(await chamarOmie(CRED, "estoque/consulta", "ListarPosEstoque", { nPagina: 1, codigo_local_estoque: 4400001 }, { fetch: f }));
    expect(deposito.itens).toHaveLength(5);
    expect(deposito.dataDaPosicao).toBe("2026-12-09");
    const loja = lerPaginaDoEstoque(await chamarOmie(CRED, "estoque/consulta", "ListarPosEstoque", { nPagina: 1, codigo_local_estoque: 4400002 }, { fetch: f }));
    expect(loja.itens.map((i) => i.local)).toEqual(["4400002", "4400002"]);
    // Local sem produto: a página vazia do Omie.
    const outro = await chamarOmie(CRED, "estoque/consulta", "ListarPosEstoque", { nPagina: 1, codigo_local_estoque: 1 }, { fetch: f }).catch((e: unknown) => e);
    expect(ehPaginaVazia(outro)).toBe(true);
    const produtos = lerPaginaDeProdutos(await chamarOmie(CRED, "geral/produtos", "ListarProdutos", { pagina: 1 }, { fetch: f }));
    expect(produtos.produtos.find((p) => p.codigo === "CH-3MM")?.familia).toBe("Matéria-prima - aço");
  });
});
