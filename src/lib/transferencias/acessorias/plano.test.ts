import { describe, expect, it } from "vitest";
import { lerSolicitacao } from "./solicitacoes";
import { criarPlanejador, lerMensagem, separar, setorDoDepartamento, textoSimples, type ContextoDoPlano, type UsuarioDaqui } from "./plano";

const mensagem = (mais: Record<string, unknown> = {}) => ({ CmtUsuario: "Ana Exemplo", CmtDH: "02/03/2024 10:00:10", CmtTipo: "Privado", CmtText: "<p>Segue o pedido</p>", CmtAnx: [], ...mais });
const ler = (mais: Record<string, unknown> = {}) =>
  lerSolicitacao({
    SolID: "10", SolTipo: "Interna", SolTipoUsuario: "Interno", SolAssunto: "Baixa de CNPJ", SolPrioridade: "Muito alta",
    SolUsuario: "Ana Exemplo", SolUsuarioEmail: "ana@exemplo.com", SolDHAbertura: "02/03/2024 10:00:00",
    SolUsuarioFinalizador: "Beto Exemplo", SolUsuarioFinalizadorEmail: "beto@exemplo.com", SolDHFinalizacao: "05/03/2024 18:00:00",
    SolOfficeResp: ["Beto Exemplo", "Carla Saiu"], DptoNome: "LEGALIZAÇÃO INTERNA", EmpID: "77", EmpCNPJ: "11.222.333/0001-81",
    SolInteracoes: [[mensagem()]], ...mais,
  })!;
const usuario = (id: string, name: string, setor: string | null): UsuarioDaqui => ({ id, name, email: `${id}@exemplo.com`, originSectorCode: setor, setores: [] });
const planejar = (s = ler(), mais: Partial<ContextoDoPlano> = {}) =>
  criarPlanejador({
    empresas: [{ id: "e1", cnpj: "11222333000181", externalId: null }],
    usuarios: [usuario("ana", "Ana", "contabil"), usuario("beto", "Beto Exemplo", "societario")],
    setores: new Set(["contabil", "societario", "fiscal", "dp", "controladoria"]),
    pessoas: [{ nome: "Ana Exemplo", email: "ana@exemplo.com" }],
    ...mais,
  })(s);
const entrou = (...args: Parameters<typeof planejar>) => {
  const p = planejar(...args);
  if (!p.ok) throw new Error(p.motivo);
  return p.transferencia;
};

describe("o que entra", () => {
  it("leva as datas originais, os setores, as pessoas e a descrição", () => {
    const t = entrou();
    expect(t).toMatchObject({
      originId: "10", companyId: "e1", assunto: "Baixa de CNPJ", descricao: "Segue o pedido", prioridade: "URGENT",
      deSetor: "contabil", paraSetor: "societario", quemPediu: { userId: "ana", nome: null }, responsaveis: ["beto"],
    });
    expect(t.abertaEm.toISOString()).toBe("2024-03-02T13:00:00.000Z");
    expect(t.finalizadaEm.toISOString()).toBe("2024-03-05T21:00:00.000Z");
    expect(t.eventos.map((e) => [e.tipo, e.autor.userId, e.doSetor])).toEqual([["CREATED", "ana", false], ["DONE", "beto", true]]);
    // Quem não tem usuário continua citado no pedido.
    expect(t.detalhes).toContainEqual({ rotulo: "Responsáveis", valor: "Beto Exemplo, Carla Saiu" });
  });

  it("a conversa vem em ordem, com o anexo na data da mensagem", () => {
    const t = entrou(ler({
      SolInteracoes: [[
        mensagem({ CmtUsuario: "Carla Saiu", CmtDH: "04/03/2024 09:00:00", CmtText: "", CmtAnx: [{ Nome: "guia.pdf", Url: "https://exemplo.com/g" }] }),
        mensagem({ CmtDH: "03/03/2024 09:00:00", CmtText: "Alguma novidade?" }),
        mensagem(),
      ]],
    }));
    expect(t.eventos.map((e) => [e.tipo, e.texto])).toEqual([["CREATED", null], ["COMMENT", "Alguma novidade?"], ["ATTACHED", "guia.pdf"], ["DONE", null]]);
    expect(t.eventos[2].autor).toEqual({ userId: null, nome: "Carla Saiu" });
    expect(t.anexos).toEqual([{ nome: "guia.pdf", url: "https://exemplo.com/g", em: new Date("2024-03-04T12:00:00Z"), autorId: null }]);
  });

  it("as mudanças de status viram os eventos do Connect, com o comentário e sem finalizar duas vezes", () => {
    const status = (dh: string, de: string, para: string, texto: string) => mensagem({ CmtUsuario: "Beto Exemplo", CmtDH: dh, CmtText: `Mudou o Status: de '${de}' para '${para}'<br>Comentário: ${texto}` });
    const t = entrou(ler({
      SolInteracoes: [[
        mensagem({ CmtText: "Comentário: Segue o pedido" }),
        status("03/03/2024 09:00:00", "Nova", "Resolvendo", "Vou ver"),
        status("04/03/2024 09:00:00", "Resolvendo", "Finalizada", "Feito"),
        status("04/03/2024 10:00:00", "Finalizada", "Resolvendo", "Faltou a guia"),
        mensagem({ CmtDH: "04/03/2024 11:00:00", CmtText: "Comentário: .", CmtAnx: [{ Nome: "guia.pdf", Url: "https://exemplo.com/g" }] }),
        status("05/03/2024 18:00:01", "Resolvendo", "Finalizada", "."),
      ]],
    }));
    expect(t.descricao).toBe("Segue o pedido");
    expect(t.eventos.map((e) => [e.tipo, e.texto, e.doSetor])).toEqual([
      ["CREATED", null, false], ["STARTED", "Vou ver", true], ["DONE", "Feito", true], ["REOPENED", "Faltou a guia", true], ["ATTACHED", "guia.pdf", false], ["DONE", null, true],
    ]);
  });

  it("a mensagem que veio depois não vira descrição", () => {
    const t = entrou(ler({ SolInteracoes: [[mensagem({ CmtDH: "03/03/2024 09:00:00" })]] }));
    expect(t.descricao).toBeNull();
    expect(t.eventos).toHaveLength(3);
  });

  it("aberta pelo cliente: o nome dele, sem usuário e sem setor do escritório", () => {
    const t = entrou(ler({ SolTipo: "Externa", SolTipoUsuario: "Externo", SolUsuario: "Cliente Exemplo", SolUsuarioEmail: "cliente@fora.com" }));
    expect(t).toMatchObject({ deSetor: "cliente", quemPediu: { userId: null, nome: "Cliente Exemplo" } });
    expect(t.detalhes).toContainEqual({ rotulo: "Tipo", valor: "Externa, aberta pelo cliente" });
  });

  it("sem quem finalizou não inventa o autor", () => {
    expect(entrou(ler({ SolUsuarioFinalizador: "", SolUsuarioFinalizadorEmail: null })).eventos.map((e) => e.tipo)).toEqual(["CREATED"]);
  });

  it("dois usuários com o mesmo nome: não escolhe nenhum", () => {
    const usuarios = [usuario("b1", "Beto Exemplo", "fiscal"), usuario("b2", "Beto Exemplo", "dp")];
    expect(entrou(ler(), { usuarios }).responsaveis).toEqual([]);
  });
});

describe("o que fica de fora, com o motivo", () => {
  it.each([
    ["Empresa não está no Connect", ler({ EmpID: "1", EmpCNPJ: "00.000.000/0001-00" }), {}],
    ["Sem data de abertura ou de finalização", ler({ SolDHFinalizacao: "" }), {}],
    ["Departamento sem setor no Connect", ler({ DptoNome: "MARKETING" }), {}],
    ["Departamento sem setor no Connect", ler({ DptoNome: "BPO" }), {}],
    ["Pulada a pedido", ler(), { pular: new Set(["10"]) }],
  ])("%s", (motivo, s, mais) => expect(planejar(s, mais)).toEqual({ ok: false, motivo }));
});

describe("separar", () => {
  const lista = [ler({ SolID: "3", SolDHAbertura: "05/03/2024 10:00:00" }), ler({ SolID: "1" }), ler({ SolID: "2", EmpID: "1", EmpCNPJ: "" }), ler({ SolID: "1" })];
  const rodar = (jaVieram: Set<string>) => {
    const r = separar(lista, (s) => planejar(s), jaVieram);
    return { jaEstavam: r.jaEstavam.map((s) => s.id), fora: r.fora.map((f) => [f.solicitacao.id, f.motivo]), entram: r.entram.map((e) => e.solicitacao.id) };
  };
  it("da mais antiga para a mais nova, uma vez cada", () => {
    expect(rodar(new Set())).toEqual({ jaEstavam: [], fora: [["2", "Empresa não está no Connect"]], entram: ["1", "3"] });
  });
  it("rodar de novo continua de onde parou, sem duplicar", () => {
    expect(rodar(new Set(["1"]))).toMatchObject({ jaEstavam: ["1"], entram: ["3"] });
    expect(rodar(new Set(["1", "3"])).entram).toEqual([]);
  });
});

it("cada departamento do Acessórias tem o setor, e a troca vence", () => {
  expect(
    ["LEGALIZAÇÃO INTERNA", "FOLHA DE PAGAMENTO", "FISCAL", "SOLICITAÇÕES INTERNAS", "CONTÁBIL", "LEGALIZAÇÃO", "BPO", "FINANCEIRO", "COMERCIAL", "CONTROLADORIA", "SUCESSO DO CLIENTE", "DPTO INTERNO", "SOLICITAÇÕES FISCAIS INTERNAS", "DEMANDAS INTERNAS FOPAG"].map((d) => setorDoDepartamento(d))
  ).toEqual(["societario", "dp", "fiscal", "controladoria", "contabil", "societario", "bpo", "financeiro", "comercial", "controladoria", "controladoria", "controladoria", "fiscal", "dp"]);
  expect(setorDoDepartamento("Sucesso do Cliente", new Map([["sucesso do cliente", "comercial"]]))).toBe("comercial");
  expect(setorDoDepartamento(null)).toBeNull();
});

it.each([
  ["Comentário:\nBom dia\nComentário: do cliente", "COMMENT", "Bom dia\nComentário: do cliente"],
  ["Mudou o Status: de 'Resolvendo' para 'Cliente'\nComentário: Falta o contrato", "COMMENT", "Mudou o status de Resolvendo para Cliente.\nFalta o contrato"],
  ["Mudou o Status: de 'Nova' para 'Finalizada'", "DONE", ""],
  ["Responsável alterado de Ana para Beto", "ASSIGNEES_CHANGED", "Responsável alterado de Ana para Beto"],
  ["Prazo alterado de 01/02/2024 para 03/02/2024", "EDITED", "Prazo alterado de 01/02/2024 para 03/02/2024"],
  ["Comentário: .", "COMMENT", ""],
])("lerMensagem: %j", (mensagem, tipo, texto) => expect(lerMensagem(mensagem)).toEqual({ tipo, texto }));

it("textoSimples tira o HTML e guarda as quebras", () => {
  expect(textoSimples("<p>Ol&aacute; &amp; bom dia</p><p>1 &lt; 2<br/>fim&#33;</p><script>x()</script>")).toBe("Olá & bom dia\n1 < 2\nfim!");
  expect(textoSimples("a < b e c > d")).toBe("a < b e c > d");
});
