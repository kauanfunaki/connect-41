import path from "node:path";
import { describe, expect, it } from "vitest";
import { fetchDoOmieSimulado } from "./simulado";
import { conferirEstruturaDaOS } from "./simuladoDasOS";
import { opcoesVazias, validarOpcoes } from "./opcoesDaNfse";
import { parametrosDoIncluirOS, validarPedido } from "./emissao";

// O Omie de bolso das ordens de serviço (MEL-1292): a Nova NFS-e no localhost
// sem conta do Omie, e a estrutura do IncluirOS conferida contra a
// documentação — o corpo que o Connect monta com todos os campos passa.

const PASTA = path.resolve(__dirname, "..", "..", "..", "..", "scripts", "omie-simulado");

async function chamar(f: typeof fetch, modulo: string, call: string, param: Record<string, unknown>) {
  const r = await f(`https://app.omie.com.br/api/v1/${modulo}/`, { method: "POST", body: JSON.stringify({ call, param: [param] }) });
  return { status: r.status, corpo: (await r.json()) as Record<string, unknown> };
}

function pedidoCompleto() {
  const opcoes = opcoesVazias();
  opcoes.retencoesInformadas = true;
  opcoes.retencoes.IRRF = { retem: true, aliquota: "1,5" };
  opcoes.condicaoPagamento = "A30";
  opcoes.contaCorrente = "4455001";
  opcoes.numeroPedido = "PED-9";
  opcoes.cidadeIncidencia = "CURITIBA (PR)";
  opcoes.projeto = "7001";
  opcoes.departamentos = [
    { codigo: "301", percentual: "60" },
    { codigo: "302", percentual: "40" },
  ];
  opcoes.reformaInformada = true;
  opcoes.reforma = { ...opcoes.reforma, nbs: "101011100", cst: "000", classTrib: "000001", indOperacao: "100301", aliqIbsUf: "0,1", aliqCbs: "0,9", reducaoCbs: "60" };
  opcoes.tributosInformados = true;
  opcoes.tributos = { federal: "9,5", estadual: "", municipal: "3,95" };
  opcoes.emailInformado = true;
  opcoes.emailPara = "financeiro@exemplo.invalid";
  const v = validarPedido(
    {
      tomadorCodigo: "9003",
      servicoCodigo: "630001",
      valorCentavos: 150000,
      descontoCentavos: 10000,
      competencia: "2026-12",
      descricao: "Serviço de exemplo",
      categoria: "1.01.01",
      codigoServicoMunicipal: "",
      codigoLC116: "14.01",
      opcoes,
    },
    "2026-12"
  );
  if (!v.ok) throw new Error(v.erro);
  return v.pedido;
}

describe("a estrutura do IncluirOS (documentação de 09/12/2026)", () => {
  it("o corpo que o Connect monta, com todos os campos do MEL-999 e do MEL-1292, passa", () => {
    const param = parametrosDoIncluirOS({ emissaoId: "e-1", pedido: pedidoCompleto(), hoje: "09/12/2026", parcelasDaCondicao: 1 });
    expect(conferirEstruturaDaOS(param)).toBeNull();
  });

  it("tag fora do tipo complexo e campo só de consulta são recusados, como o Omie faz", () => {
    expect(conferirEstruturaDaOS({ Cabecalho: { cCodIntOS: "x", cTipoDesconto: "V" } })).toBe("ERROR: Tag [cTipoDesconto] não faz parte da estrutura do tipo complexo [Cabecalho]!");
    expect(conferirEstruturaDaOS({ ServicosPrestados: [{ nCodServico: 1, cTipoDesconto: "V" }] })).toContain("Tag [cTipoDesconto]");
    expect(conferirEstruturaDaOS({ ServicosPrestados: [{ impostos: { nValorCbs: 1 } }] })).toContain("apenas para consulta");
    expect(conferirEstruturaDaOS({ Departamentos: [{ cCodDep: "301" }] })).toContain("Tag [cCodDep]");
    expect(conferirEstruturaDaOS({ ServicosPrestados: [{ cNbs: "1234567890" }] })).toContain("passa de 9 caracteres");
  });

  it("validarOpcoes nunca deixa sair campo de consulta do IBS/CBS", () => {
    const o = opcoesVazias();
    o.reformaInformada = true;
    o.reforma.aliqIbsMun = "1";
    const v = validarOpcoes(o);
    expect(v.ok && v.opcoes?.reforma).toMatchObject({ aliqIbsMun: 1 });
  });
});

describe("as ordens de serviço no Omie de bolso", () => {
  it("lê a última OS do tomador, inclui, fatura, responde a situação com a NFS-e e cancela", async () => {
    const f = fetchDoOmieSimulado(PASTA);
    const lista = await chamar(f, "servicos/os", "ListarOS", { pagina: 1, registros_por_pagina: 20, filtrar_por_cliente: 9003 });
    expect(lista.status).toBe(200);
    expect((lista.corpo.osCadastro as unknown[]).length).toBe(1);
    const vazia = await chamar(f, "servicos/os", "ListarOS", { pagina: 1, registros_por_pagina: 20, filtrar_por_cliente: 9004 });
    expect(String(vazia.corpo.faultstring)).toMatch(/Não existem registros para a página/);

    const param = parametrosDoIncluirOS({ emissaoId: "emissao-sim-1", pedido: pedidoCompleto(), hoje: "09/12/2026" });
    const incluida = await chamar(f, "servicos/os", "IncluirOS", param);
    expect(incluida).toMatchObject({ status: 200, corpo: { cCodIntOS: "emissao-sim-1", cCodStatus: "0" } });
    const nCodOS = incluida.corpo.nCodOS as number;
    const repetida = await chamar(f, "servicos/os", "IncluirOS", param);
    expect(String(repetida.corpo.faultstring)).toMatch(/já cadastrada para o código de integração/);

    const consultada = await chamar(f, "servicos/os", "ConsultarOS", { nCodOS });
    expect(consultada.corpo.Departamentos).toEqual([
      { cCodDepto: "301", nPerc: 60, nValorFixo: "N" },
      { cCodDepto: "302", nPerc: 40, nValorFixo: "N" },
    ]);

    expect((await chamar(f, "servicos/osp", "FaturarOS", { nCodOS })).status).toBe(200);
    const status = await chamar(f, "servicos/os", "StatusOS", { cCodIntOS: "emissao-sim-1" });
    expect(status.corpo).toMatchObject({ cFaturada: "S", cAmbiente: "H" });
    expect((status.corpo.ListaRpsNfse as Record<string, unknown>[])[0]).toMatchObject({ cStatusRps: "004" });

    expect((await chamar(f, "servicos/osp", "CancelarOS", { nCodOS, cCancelarNfse: "S" })).status).toBe(200);
    const cancelada = await chamar(f, "servicos/os", "StatusOS", { nCodOS });
    expect(cancelada.corpo).toMatchObject({ cCancelada: "S" });
  });

  it("com OMIE_SIMULADO_CNPJ, a conta simulada diz ter o CNPJ da empresa local (para a conferência do emissor)", async () => {
    const sem = await chamar(fetchDoOmieSimulado(PASTA), "geral/empresas", "ListarEmpresas", { pagina: 1 });
    const com = await chamar(fetchDoOmieSimulado(PASTA, undefined, undefined, undefined, undefined, "11.222.333/0001-81"), "geral/empresas", "ListarEmpresas", { pagina: 1 });
    expect((sem.corpo.empresas_cadastro as Record<string, unknown>[])[0].cnpj).toBe("12.345.678/0001-90");
    expect((com.corpo.empresas_cadastro as Record<string, unknown>[])[0].cnpj).toBe("11222333000181");
  });

  it("os erros de exemplo: nº do pedido ERRO e desconto do tamanho do valor", async () => {
    const f = fetchDoOmieSimulado(PASTA);
    const base = parametrosDoIncluirOS({ emissaoId: "emissao-sim-2", pedido: pedidoCompleto(), hoje: "09/12/2026" });
    const comErro = { ...base, InformacoesAdicionais: { ...(base.InformacoesAdicionais as object), cNumPedido: "ERRO" } };
    expect(String((await chamar(f, "servicos/os", "IncluirOS", comErro)).corpo.faultstring)).toMatch(/erro de exemplo/);
    const itens = base.ServicosPrestados as Record<string, unknown>[];
    const descontoDemais = { ...base, ServicosPrestados: [{ ...itens[0], nValorDesconto: 1500 }] };
    expect(String((await chamar(f, "servicos/os", "IncluirOS", descontoDemais)).corpo.faultstring)).toMatch(/desconto/);
  });
});
