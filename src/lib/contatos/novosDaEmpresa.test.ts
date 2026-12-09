import { describe, expect, it } from "vitest";
import { CONTATOS_POR_CADASTRO, lerContatosDaEmpresa } from "./formulario";
import { OUTRO_CARGO } from "./cargos";
import {
  acrescentarContato,
  contatoComAlgo,
  contatoNovoVazio,
  contatosNovosParaEnvio,
  contatosPreenchidos,
  resumoDoContatoNovo,
  type ContatoNovo,
} from "./novosDaEmpresa";

// Dados de exemplo, sem pessoa nem empresa de verdade (MEL-1284).

const preenchido = (chave: number, parte: Partial<ContatoNovo> = {}): ContatoNovo => ({
  ...contatoNovoVazio(chave),
  name: `Contato ${chave}`,
  ...parte,
});

describe("lista de contatos do cadastro da empresa", () => {
  it("começa vazia e o primeiro entra pelo mesmo caminho que os seguintes", () => {
    const um = acrescentarContato([]);
    expect(um).toEqual([contatoNovoVazio(0)]);
    const dois = acrescentarContato(um);
    expect(dois.map((c) => c.chave)).toEqual([0, 1]);
    expect(dois[1]).toEqual(contatoNovoVazio(1));
  });

  it("a chave nova segue a maior, mesmo depois de tirar um do meio", () => {
    const tres = acrescentarContato(acrescentarContato(acrescentarContato([])));
    const semOMeio = tres.filter((c) => c.chave !== 1);
    expect(acrescentarContato(semOMeio).map((c) => c.chave)).toEqual([0, 2, 3]);
  });

  it("não passa do teto", () => {
    let lista: ContatoNovo[] = [];
    for (let i = 0; i < CONTATOS_POR_CADASTRO + 3; i++) lista = acrescentarContato(lista);
    expect(lista).toHaveLength(CONTATOS_POR_CADASTRO);
  });

  it("o nome só é pedido no bloco com algo preenchido", () => {
    expect(contatoComAlgo(contatoNovoVazio(0))).toBe(false);
    expect(contatoComAlgo({ ...contatoNovoVazio(0), email: "um@exemplo.test" })).toBe(true);
    expect(contatoComAlgo({ ...contatoNovoVazio(0), phone: "4133332222" })).toBe(true);
    expect(contatoComAlgo({ ...contatoNovoVazio(0), roles: ["financeiro"] })).toBe(true);
    expect(contatoComAlgo({ ...contatoNovoVazio(0), cargo: { escolha: "Gerente", outro: "" } })).toBe(true);
    expect(contatoComAlgo({ ...contatoNovoVazio(0), name: "  " })).toBe(false);
  });

  it("o envio é o JSON que a action lê, e o bloco em branco não cria contato", () => {
    const lista = [
      preenchido(0, { email: "um@exemplo.test", roles: ["financeiro"], cargo: { escolha: OUTRO_CARGO, outro: " Sócio-gerente " } }),
      contatoNovoVazio(1),
      preenchido(2),
    ];
    const lido = lerContatosDaEmpresa(contatosNovosParaEnvio(lista));
    expect(lido).toEqual({
      contatos: [
        { name: "Contato 0", email: "um@exemplo.test", phone: null, roles: "financeiro", jobTitle: "Sócio-gerente" },
        { name: "Contato 2", email: null, phone: null, roles: "", jobTitle: null },
      ],
    });
  });

  it("lista vazia envia nada e a empresa salva sem contato", () => {
    expect(contatosNovosParaEnvio([])).toBe("[]");
    expect(lerContatosDaEmpresa(contatosNovosParaEnvio([]))).toEqual({ contatos: [] });
  });

  it("bloco com algo e sem nome volta o erro com a posição na lista", () => {
    const lista = [preenchido(0), { ...contatoNovoVazio(5), email: "dois@exemplo.test" }];
    expect(lerContatosDaEmpresa(contatosNovosParaEnvio(lista))).toEqual({ erro: "Informe o nome do contato 2." });
  });

  it("revisão: só os com nome, e a linha com papéis, cargo, e-mail e telefone", () => {
    const lista = [preenchido(0, { roles: ["financeiro", "recebe_guias"], cargo: { escolha: "Gerente", outro: "" }, email: " um@exemplo.test ", phone: "(41) 3333-2222" }), contatoNovoVazio(1)];
    const revisao = contatosPreenchidos(lista);
    expect(revisao).toHaveLength(1);
    expect(resumoDoContatoNovo(revisao[0])).toBe("Financeiro, Recebe guias · Gerente · um@exemplo.test · (41) 3333-2222");
    expect(resumoDoContatoNovo(preenchido(3))).toBe("");
  });
});
