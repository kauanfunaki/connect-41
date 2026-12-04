import { describe, expect, it } from "vitest";
import { MODULE_CATALOG } from "@/lib/module-catalog";
import { lerOrdemDoMenu, montarMenuDoSetor, ordemEhPadrao, telasDoBloco, telasVisiveis } from "./menuDoSetor";
import { ABAS_NO_MENU, abasNoMenu, alternarOculta, itensDoGeralNoOlho, moverNaLista, moverNoMenu, ordemDosBlocos } from "./organizarMenu";
import { ABAS_DA_GESTAO } from "@/components/gestao/AbasDaGestao";

// Organizar no próprio menu (09/11/2026): arrastar mexe numa lista só, e o
// olho tira a tela do menu (com as filhas dela) sem tirá-la do lugar.

const soc = MODULE_CATALOG.filter((m) => m.sectorCode === "societario").map((m) => ({ code: m.code, label: m.label, href: `/${m.code}` }));
const codigos = (blocos: ReturnType<typeof montarMenuDoSetor>) => blocos.flatMap(telasDoBloco).map((t) => t.code);

describe("mover numa lista", () => {
  it("antes de um item mais abaixo, mais acima, e no fim", () => {
    expect(moverNaLista(["a", "b", "c", "d"], 0, 3)).toEqual(["b", "c", "a", "d"]);
    expect(moverNaLista(["a", "b", "c", "d"], 3, 1)).toEqual(["a", "d", "b", "c"]);
    expect(moverNaLista(["a", "b", "c", "d"], 1, 4)).toEqual(["a", "c", "d", "b"]);
  });

  it("soltar no próprio lugar, ou fora da lista, não muda nada", () => {
    expect(moverNaLista(["a", "b", "c"], 1, 1)).toEqual(["a", "b", "c"]);
    expect(moverNaLista(["a", "b", "c"], 1, 2)).toEqual(["a", "b", "c"]);
    expect(moverNaLista(["a", "b", "c"], 0, -1)).toEqual(["a", "b", "c"]);
    expect(moverNaLista(["a", "b", "c"], 2, 99)).toEqual(["a", "b", "c"]);
  });
});

describe("mover no menu", () => {
  const blocos = montarMenuDoSetor(soc);

  it("os blocos trocam de lugar e a ordem gravada reproduz o menu", () => {
    const movidos = moverNoMenu(blocos, { tipo: "blocos" }, blocos.length - 1, 0);
    expect(movidos[0]!.grupo).toBe(blocos.at(-1)!.grupo);
    const ordem = ordemDosBlocos(movidos);
    expect(montarMenuDoSetor(soc, ordem).map((b) => b.grupo)).toEqual(movidos.map((b) => b.grupo));
    expect(codigos(montarMenuDoSetor(soc, ordem))).toEqual(codigos(movidos));
  });

  it("uma tela anda só dentro do grupo dela", () => {
    const grupo = blocos.find((b) => b.tipo === "grupo" && b.entradas.length > 1);
    if (!grupo || grupo.tipo !== "grupo") throw new Error("o Societário precisa de um grupo com duas telas");
    const ultima = grupo.entradas.at(-1)!.tela.code;
    const movidos = moverNoMenu(blocos, { tipo: "grupo", grupo: grupo.grupo }, grupo.entradas.length - 1, 0);
    const novo = movidos.find((b) => b.grupo === grupo.grupo)!;
    expect(novo.tipo === "grupo" && novo.entradas[0]!.tela.code).toBe(ultima);
    expect(movidos.map((b) => b.grupo)).toEqual(blocos.map((b) => b.grupo));
    expect(codigos(montarMenuDoSetor(soc, ordemDosBlocos(movidos)))).toEqual(codigos(movidos));
  });

  it("as telas escondidas vão na ordem gravada, e nada escondido não grava o campo", () => {
    expect(ordemDosBlocos(blocos, { ocultas: ["societario_robo"] }).ocultas).toEqual(["societario_robo"]);
    expect(ordemDosBlocos(blocos)).not.toHaveProperty("ocultas");
  });
});

describe("esconder do menu", () => {
  it("o olho alterna", () => {
    expect(alternarOculta([], "x")).toEqual(["x"]);
    expect(alternarOculta(["x", "y"], "x")).toEqual(["y"]);
  });

  // Desde 09/11/2026 o Societário não tem Tela 2 (Painel e Órgãos viraram telas
  // do grupo Operação): a mãe e as filhas são as do BPO, a DRE e as dela.
  it("a tela escondida e as filhas dela saem do menu; as outras ficam", () => {
    const bpo = MODULE_CATALOG.filter((m) => m.sectorCode === "bpo").map((m) => ({ code: m.code, label: m.label, href: `/${m.code}` }));
    const filha = MODULE_CATALOG.find((m) => m.sectorCode === "bpo" && m.telaMae);
    if (!filha?.telaMae) throw new Error("o BPO precisa de uma Tela 2");
    const visiveis = telasVisiveis(bpo, { grupos: [], telas: [], ocultas: [filha.telaMae] }).map((t) => t.code);
    expect(visiveis).not.toContain(filha.telaMae);
    expect(visiveis).not.toContain(filha.code);
    expect(visiveis.length).toBeGreaterThan(0);
    expect(telasVisiveis(soc, null)).toEqual(soc);
  });

  it("lê as escondidas gravadas, e só esconder já não é a ordem padrão", () => {
    expect(lerOrdemDoMenu('{"grupos":[],"telas":[],"ocultas":["a","a",1]}')).toEqual({ grupos: [], telas: [], ocultas: ["a"] });
    expect(ordemEhPadrao({ grupos: [], telas: [], ocultas: ["a"] })).toBe(false);
    expect(ordemEhPadrao({ grupos: [], telas: [] })).toBe(true);
  });
});

describe("o Geral e o que fica dentro de cada menu (09/11/2026)", () => {
  it("lê e grava só listas de texto, por menu", () => {
    expect(lerOrdemDoMenu('{"grupos":[],"telas":[],"geral":["agenda"],"dentro":{"tech_ops_center":["sub:Apps","sub:Robôs",3],"vazio":[],"ruim":"x"}}')).toEqual({
      grupos: [],
      telas: [],
      geral: ["agenda"],
      dentro: { tech_ops_center: ["sub:Apps", "sub:Robôs"] },
    });
    expect(ordemEhPadrao({ grupos: [], telas: [], dentro: { apoio: ["manuais"] } })).toBe(false);
    expect(ordemEhPadrao({ grupos: [], telas: [], geral: ["agenda"] })).toBe(false);
  });

  it("a ordem gravada leva o Geral e os menus com alguma ordem", () => {
    const ordem = ordemDosBlocos(montarMenuDoSetor(soc), { geral: ["agenda", "cadastros", "quadros"], dentro: { apoio: ["manuais", "senhas"], vazio: [] } });
    expect(ordem.geral).toEqual(["agenda", "cadastros", "quadros"]);
    expect(ordem.dentro).toEqual({ apoio: ["manuais", "senhas"] });
  });

  it("o olho no Geral e dentro dos menus vai para a ordem gravada, e a leitura volta igual", () => {
    const ordem = ordemDosBlocos(montarMenuDoSetor(soc), { ocultasGeral: ["agenda"], ocultasDentro: { tech_ops_center: ["sub:Sites"], vazio: [] } });
    expect(ordem.ocultasGeral).toEqual(["agenda"]);
    expect(ordem.ocultasDentro).toEqual({ tech_ops_center: ["sub:Sites"] });
    expect(lerOrdemDoMenu(JSON.stringify(ordem))).toEqual(ordem);
    expect(ordemEhPadrao({ grupos: [], telas: [], ocultasGeral: ["agenda"] })).toBe(false);
    expect(ordemEhPadrao({ grupos: [], telas: [], ocultasDentro: { apoio: ["senhas"] } })).toBe(false);
  });

  it("mover no Geral ou dentro de um menu não mexe nos blocos do setor", () => {
    const blocos = montarMenuDoSetor(soc);
    expect(moverNoMenu(blocos, { tipo: "geral" }, 0, 2)).toEqual(blocos);
    expect(moverNoMenu(blocos, { tipo: "dentro", mae: "apoio", chaves: ["a", "b"] }, 0, 2)).toEqual(blocos);
  });
});

// 25/11/2026 (melhoria-842): o Quadro de tarefas saiu do Apoio. A ordem gravada
// antes disso é lida no jeito novo, sem script de banco.
describe("ordem gravada com o Quadro de tarefas dentro do Apoio", () => {
  const ler = (o: object) => lerOrdemDoMenu(JSON.stringify({ grupos: [], telas: [], ...o }));

  it("o item entra no Geral logo depois de Cadastros, e o Apoio fica onde o setor o pôs", () => {
    const lida = ler({ geral: ["apoio", "cadastros", "transferencias", "agenda"], dentro: { apoio: ["senhas", "quadros", "manuais"] } });
    expect(lida.geral).toEqual(["apoio", "cadastros", "quadros", "transferencias", "agenda"]);
    expect(lida.dentro).toEqual({ apoio: ["senhas", "manuais"] });
  });

  it("sem Cadastros na ordem, entra onde estava o Apoio", () => {
    expect(ler({ geral: ["transferencias", "apoio", "agenda"] }).geral).toEqual(["transferencias", "quadros", "apoio", "agenda"]);
  });

  it("escondido pelo olho dentro do Apoio continua escondido, agora no Geral", () => {
    const lida = ler({ ocultasGeral: ["agenda"], ocultasDentro: { apoio: ["quadros"], tech_ops_center: ["sub:Sites"] } });
    expect(lida.ocultasGeral).toEqual(["agenda", "quadros"]);
    expect(lida.ocultasDentro).toEqual({ tech_ops_center: ["sub:Sites"] });
  });

  it("a ordem que já conhece o item, ou sem ordem do Geral, não muda", () => {
    const nova = { grupos: [], telas: [], geral: ["cadastros", "agenda", "quadros", "apoio"], ocultasGeral: ["quadros"] };
    expect(lerOrdemDoMenu(JSON.stringify(nova))).toEqual(nova);
    expect(ler({ ocultas: ["x"] })).toEqual({ grupos: [], telas: [], ocultas: ["x"] });
    // Só a posição no Apoio: sai, e a ordem volta a ser a padrão.
    expect(ordemEhPadrao(ler({ dentro: { apoio: ["quadros"] } }))).toBe(true);
  });
});

// O olho em Admin › Setores (02/12/2026, melhoria-944): as listas que ele mostra
// são as do menu, com as mesmas chaves que o menu lê.
describe("o olho do Ordem no menu", () => {
  it("as abas da Gestão no menu são as de ABAS_DA_GESTAO depois do Painel", () => {
    expect(ABAS_NO_MENU.gestao_painel).toEqual(ABAS_DA_GESTAO.slice(1).map((a) => a.rotulo));
    expect(abasNoMenu("tech_ops_center").map((a) => a.chave)).toEqual(["sub:Robôs", "sub:Apps", "sub:Sites"]);
    expect(abasNoMenu("societario_processos")).toEqual([]);
  });

  it("o Geral traz só o que pode aparecer, e os grupos com as telas de dentro", () => {
    const ligados = new Set(["portal_solicitacoes", "arquivos", "bpo_manual"]);
    const itens = itensDoGeralNoOlho({ ligado: (c) => ligados.has(c), quadros: "Quadro de tarefas", chamadosNoGeral: false, fornecedores: false });
    expect(itens.map((i) => i.chave)).toEqual(["cadastros", "quadros", "transferencias", "clientes", "agenda", "apoio"]);
    expect(itens.find((i) => i.chave === "clientes")?.filhos?.map((f) => f.chave)).toEqual(["solicitacoes", "arquivos"]);
    expect(itens.find((i) => i.chave === "apoio")?.filhos?.map((f) => f.chave)).toEqual(["manuais"]);
    expect(itens.find((i) => i.chave === "cadastros")?.filhos?.map((f) => f.chave)).toEqual(["empresas", "pessoas"]);
  });

  it("sem nenhuma tela de dentro ligada, o grupo não aparece", () => {
    const itens = itensDoGeralNoOlho({ ligado: () => false, quadros: "Controle interno", chamadosNoGeral: true, fornecedores: true });
    expect(itens.map((i) => i.chave)).toEqual(["cadastros", "quadros", "transferencias", "chamados", "agenda"]);
    expect(itens.find((i) => i.chave === "quadros")?.label).toBe("Controle interno");
    // Fornecedores e sacados saiu dos Cadastros do Geral em 04/12/2026 (MEL-1065):
    // é Cadastros financeiros, no menu do BPO; o `fornecedores` não muda mais nada.
    expect(itens.find((i) => i.chave === "cadastros")?.filhos?.map((f) => f.chave)).toEqual(["empresas", "pessoas"]);
  });
});
