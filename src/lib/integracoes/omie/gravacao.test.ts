import { describe, expect, it } from "vitest";
import { ErroDoOmie } from "./cliente";
import {
  codigoDoRegistro,
  codigoValido,
  ehJaCadastradoNoOmie,
  ehRedundanteNoOmie,
  ehSemRespostaDoOmie,
  montarPrevia,
  mudancasEntre,
  respostaRecusada,
  resumoDaResposta,
  traduzirFalhaDoOmie,
} from "./gravacao";

// A base para gravar no Omie, as regras puras (08/12/2026, MEL-1150 fase 1, módulo 1).
const ROTULOS = { vencimento: "Vencimento", valor: "Valor", categoria: "Categoria", projeto: "Projeto" };

describe("prévia da gravação", () => {
  it("alteração: só os campos que mudam, na ordem dos rótulos", () => {
    const m = mudancasEntre(
      { vencimento: "10/12/2026", valor: "R$ 100,00", categoria: "Aluguel", projeto: null },
      { vencimento: "15/12/2026", valor: "R$ 100,00", categoria: "Aluguel", projeto: "Obra A", tecnico: "x" },
      ROTULOS
    );
    expect(m).toEqual([
      { campo: "vencimento", rotulo: "Vencimento", antes: "10/12/2026", depois: "15/12/2026" },
      { campo: "projeto", rotulo: "Projeto", antes: null, depois: "Obra A" },
    ]);
  });

  it("inclusão: os campos preenchidos, sem 'antes'", () => {
    const m = mudancasEntre(null, { vencimento: "10/12/2026", valor: "R$ 100,00", categoria: " ", projeto: null }, ROTULOS);
    expect(m.map((x) => [x.campo, x.antes, x.depois])).toEqual([
      ["vencimento", null, "10/12/2026"],
      ["valor", null, "R$ 100,00"],
    ]);
  });

  it("alteração sem mudança é vazia (a tela não oferece confirmar); baixa nunca é vazia", () => {
    const base = { acao: "conta_pagar.alterar", titulo: "Alterar no Omie", registro: "Fornecedor · R$ 100,00", rotulos: ROTULOS, codigoDeIntegracao: "C41AAAAAAAAAAAAAAAAA" };
    const mesmo = { vencimento: "10/12/2026" };
    expect(montarPrevia({ ...base, tipo: "alterar", antes: mesmo, depois: mesmo }).vazia).toBe(true);
    expect(montarPrevia({ ...base, tipo: "baixar", antes: mesmo, depois: mesmo }).vazia).toBe(false);
    expect(montarPrevia({ ...base, tipo: "alterar", antes: mesmo, depois: { vencimento: "11/12/2026" }, avisos: ["Outra empresa usa a mesma conta."] })).toMatchObject({
      vazia: false,
      avisos: ["Outra empresa usa a mesma conta."],
      codigoDeIntegracao: "C41AAAAAAAAAAAAAAAAA",
    });
  });
});

describe("código de integração", () => {
  it("o do registro do Connect é sempre o mesmo para o mesmo id, e válido", () => {
    const id = "3f2a9c1e-7b4d-4e8a-9c2f-1a2b3c4d5e6f";
    expect(codigoDoRegistro(id)).toBe("C413F2A9C1E7B4D4E8A9");
    expect(codigoDoRegistro(id)).toBe(codigoDoRegistro(id));
    expect(codigoValido(codigoDoRegistro(id))).toBe(true);
    expect(() => codigoDoRegistro("curto")).toThrow();
  });

  it("recusa o que não veio do Connect", () => {
    for (const c of ["", "C41abc", "C41AAAAAAAAAAAAAAAA-", "X41AAAAAAAAAAAAAAAAA", null, 41]) expect(codigoValido(c)).toBe(false);
  });
});

describe("o erro do Omie, para a tela", () => {
  const omie = (m: string, http = 500) => new ErroDoOmie(m, "SOAP-ENV:Client-1", http);

  it("recusa: a mensagem do Omie sem o 'ERROR:'", () => {
    expect(traduzirFalhaDoOmie(omie("ERROR: Data de vencimento inválida!"))).toEqual({
      tipo: "recusa",
      mensagem: "O Omie recusou a gravação: Data de vencimento inválida!",
      doOmie: "Data de vencimento inválida!",
    });
  });

  it("registro que sumiu do Omie", () => {
    expect(traduzirFalhaDoOmie(omie("ERROR: Lançamento não cadastrado!")).tipo).toBe("nao_encontrado");
  });

  it("sem resposta: rede, tempo esgotado, HTTP sem a mensagem do Omie", () => {
    expect(traduzirFalhaDoOmie(new Error("fetch failed")).tipo).toBe("sem_resposta");
    expect(traduzirFalhaDoOmie(new ErroDoOmie("O Omie respondeu HTTP 502.", null, 502)).tipo).toBe("sem_resposta");
    expect(ehSemRespostaDoOmie(omie("ERROR: Campo obrigatório"))).toBe(false);
  });

  it("pausa pedida pelo Omie passa como veio", () => {
    const pausa = new ErroDoOmie("O Omie pediu uma pausa nas chamadas de IncluirContaPagar desta conta.", "PAUSA", 0);
    expect(traduzirFalhaDoOmie(pausa)).toMatchObject({ tipo: "pausa", mensagem: pausa.message });
    expect(ehSemRespostaDoOmie(pausa)).toBe(false);
  });

  it("repetição: já cadastrado para o código de integração, ou o mesmo pedido ainda em processamento", () => {
    expect(ehJaCadastradoNoOmie(omie("ERROR: Conta a pagar já cadastrada para o código de integração [C41X] !"))).toBe(true);
    expect(ehJaCadastradoNoOmie(omie("Ordem de Serviço já cadastrada para o Código de Integração [abc]"))).toBe(true);
    expect(ehJaCadastradoNoOmie(omie("ERROR: Cliente não cadastrado"))).toBe(false);
    expect(ehRedundanteNoOmie(omie("ERROR: Esta requisição já foi processada ou está sendo processada e você pode tentar novamente às 10:01:02."))).toBe(true);
  });
});

describe("a resposta do Omie", () => {
  it("o status e os códigos, nos dois jeitos de escrever do Omie", () => {
    expect(resumoDaResposta({ codigo_lancamento_omie: 7000, codigo_lancamento_integracao: "C41X", codigo_status: "0", descricao_status: "Cadastrado!" })).toEqual({
      codigoStatus: "0",
      descricaoStatus: "Cadastrado!",
      codigos: { codigo_lancamento_omie: "7000", codigo_lancamento_integracao: "C41X" },
    });
    expect(resumoDaResposta({ cCodIntOS: "C41Y", nCodOS: 55, cNumOS: "000123", cCodStatus: "0", cDescStatus: "OS cadastrada", lista: [1] })).toEqual({
      codigoStatus: "0",
      descricaoStatus: "OS cadastrada",
      codigos: { cCodIntOS: "C41Y", nCodOS: "55", cNumOS: "000123" },
    });
    expect(resumoDaResposta(null)).toEqual({ codigoStatus: null, descricaoStatus: null, codigos: {} });
  });

  it("status diferente de zero é recusa, mesmo sem erro HTTP", () => {
    expect(respostaRecusada(resumoDaResposta({ codigo_status: "3", descricao_status: "Recusado" }))).toBe(true);
    expect(respostaRecusada(resumoDaResposta({ codigo_status: "0" }))).toBe(false);
    expect(respostaRecusada(resumoDaResposta({}))).toBe(false);
  });
});
