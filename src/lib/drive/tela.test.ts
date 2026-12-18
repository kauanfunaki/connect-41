import { describe, expect, it } from "vitest";
import { avisoDosDeCima, dataRelativa, enderecoDaPasta, estadoDeQuemVe, fraseDosAbertos, paginaPedida, paginaValida, separarAtalhos, tipoCurto, totalDePaginas, type AtalhoDaPasta } from "./tela";

// O botão "Quem vê" da pasta (04/12/2026, MEL-1065): o estado e a linha dos abertos.
describe("quem vê a pasta", () => {
  it("o estado que o botão diz", () => {
    expect(estadoDeQuemVe({ compartilhada: false, compartilhadaPor: null, enviados: false })).toBe("equipe");
    expect(estadoDeQuemVe({ compartilhada: true, compartilhadaPor: null, enviados: false })).toBe("portal");
    // "Enviados pelo cliente" fica sempre no portal.
    expect(estadoDeQuemVe({ compartilhada: false, compartilhadaPor: null, enviados: true })).toBe("portal");
    expect(estadoDeQuemVe({ compartilhada: false, compartilhadaPor: "Fiscal", enviados: false })).toBe("herdada");
    // A própria pasta no portal vence a de cima.
    expect(estadoDeQuemVe({ compartilhada: true, compartilhadaPor: "Fiscal", enviados: false })).toBe("portal");
  });

  it("a linha dos abertos só quando o cliente vê e há arquivo", () => {
    expect(fraseDosAbertos(null, 8)).toBeNull();
    expect(fraseDosAbertos(0, 0)).toBeNull();
    expect(fraseDosAbertos(2, 8)).toBe("O cliente abriu 2 dos 8 arquivos.");
    expect(fraseDosAbertos(0, 8)).toBe("O cliente ainda não abriu nenhum dos 8 arquivos.");
    expect(fraseDosAbertos(1, 1)).toBe("O cliente abriu o arquivo desta pasta.");
    expect(fraseDosAbertos(0, 1)).toBe("O cliente ainda não abriu o arquivo desta pasta.");
  });
});

// O aviso do "Compartilhar" (16/12/2026, MEL-1394).
describe("setor que não vê a pasta de cima", () => {
  const s = (code: string) => ({ code, label: code.toUpperCase() });
  const deCima = [{ nome: "Pessoal", setores: [s("dp"), s("bpo")] }];

  it("sem pasta restrita acima, ou com todos nela, não avisa", () => {
    expect(avisoDosDeCima([s("fiscal")], [])).toBeNull();
    expect(avisoDosDeCima([s("dp"), s("bpo")], deCima)).toBeNull();
    expect(avisoDosDeCima([], deCima)).toBeNull();
  });

  it("diz quem não chega e em qual pasta", () => {
    expect(avisoDosDeCima([s("dp"), s("fiscal")], deCima)).toBe(
      "FISCAL não vê “Pessoal”, acima desta, e por isso não chega aqui. Compartilhe “Pessoal” também."
    );
    expect(avisoDosDeCima([s("contabil"), s("fiscal")], deCima)).toMatch(/^CONTABIL e FISCAL não veem “Pessoal”.*não chegam/);
  });
});

describe("paginaPedida", () => {
  it("lê o ?pagina= da URL; lixo, zero e negativo são a primeira", () => {
    expect(paginaPedida("3")).toBe(3);
    expect(paginaPedida(undefined)).toBe(1);
    expect(paginaPedida("abc")).toBe(1);
    expect(paginaPedida("0")).toBe(1);
    expect(paginaPedida("-2")).toBe(1);
    expect(paginaPedida("2.7")).toBe(2);
    expect(paginaPedida("Infinity")).toBe(1);
  });
});

describe("paginaValida", () => {
  it("mantém a página pedida quando ela existe", () => {
    expect(paginaValida(2, 250, 100)).toBe(2);
    expect(paginaValida(3, 250, 100)).toBe(3);
  });

  it("página além do fim cai na última — o último arquivo da última página foi para a lixeira", () => {
    expect(paginaValida(3, 200, 100)).toBe(2);
    expect(paginaValida(99, 250, 100)).toBe(3);
  });

  it("pasta sem arquivos é a página 1", () => {
    expect(paginaValida(4, 0, 100)).toBe(1);
  });

  it("página inválida vira a primeira", () => {
    expect(paginaValida(0, 250, 100)).toBe(1);
    expect(paginaValida(Number.NaN, 250, 100)).toBe(1);
  });
});

describe("totalDePaginas", () => {
  it("arredonda para cima e nunca dá zero", () => {
    expect(totalDePaginas({ pagina: 1, total: 101, porPagina: 100 })).toBe(2);
    expect(totalDePaginas({ pagina: 1, total: 100, porPagina: 100 })).toBe(1);
    expect(totalDePaginas({ pagina: 1, total: 0, porPagina: 50 })).toBe(1);
  });
});

describe("enderecoDaPasta com página", () => {
  it("leva a pasta e a página; sem página, abre na primeira", () => {
    expect(enderecoDaPasta("/arquivos/internas", "p1", { pagina: "2" })).toBe("/arquivos/internas?pagina=2&pasta=p1");
    expect(enderecoDaPasta("/arquivos/internas", "p1")).toBe("/arquivos/internas?pasta=p1");
  });
});

// A data relativa e o tipo curto das listas (18/12/2026, MEL-1476, A1 e F1).
describe("dataRelativa", () => {
  // 12:42 UTC é 09:42 em Brasília.
  it("hoje, ontem, no ano e antes dele, no horário de Brasília", () => {
    expect(dataRelativa("2026-12-18T12:42:00Z", "2026-12-18")).toEqual({ texto: "Hoje, 09:42", deHoje: true });
    expect(dataRelativa("2026-12-17T19:02:00Z", "2026-12-18")).toEqual({ texto: "Ontem, 16:02", deHoje: false });
    expect(dataRelativa("2026-12-12T14:30:00Z", "2026-12-18").texto).toBe("12/12, 11:30");
    expect(dataRelativa("2025-03-05T14:30:00Z", "2026-12-18").texto).toBe("05/03/2025");
  });
  it("01h UTC ainda é o dia anterior em Brasília; a virada do ano conta como ontem", () => {
    expect(dataRelativa("2026-12-19T01:00:00Z", "2026-12-18").texto).toBe("Hoje, 22:00");
    expect(dataRelativa("2025-12-31T15:00:00Z", "2026-01-01").texto).toBe("Ontem, 12:00");
  });
});

describe("tipoCurto", () => {
  it("o nome curto do tipo, ou a extensão em maiúsculas", () => {
    expect(tipoCurto("Apuração.pdf")).toBe("PDF");
    expect(tipoCurto("nota.XML")).toBe("XML");
    expect(tipoCurto("conferência.xlsx")).toBe("Planilha");
    expect(tipoCurto("foto.jpeg")).toBe("Imagem");
    expect(tipoCurto("declaracao.rec")).toBe("REC");
    expect(tipoCurto("sem-extensao")).toBe("Arquivo");
  });
});

describe("separarAtalhos (D3)", () => {
  const atalho = (nome: string, daCasa = true, enviados = false): AtalhoDaPasta => ({ id: nome, nome, daCasa, enviados, novos: 0 });
  it("à vista, as do modelo e Enviados pelo cliente; as da equipe vão para o Mais", () => {
    const r = separarAtalhos([atalho("Fiscal"), atalho("DP"), atalho("Projetos 2019", false), atalho("Enviados pelo cliente", true, true)]);
    expect(r.aVista.map((a) => a.nome)).toEqual(["Fiscal", "DP", "Enviados pelo cliente"]);
    expect(r.mais.map((a) => a.nome)).toEqual(["Projetos 2019"]);
  });
  it("com o modelo grande, Enviados fica à vista e o excesso do modelo vai para o Mais", () => {
    const modelo = ["A", "B", "C", "D", "E", "F", "G"].map((n) => atalho(n));
    const r = separarAtalhos([...modelo, atalho("Enviados pelo cliente", true, true)], 6);
    expect(r.aVista.map((a) => a.nome)).toEqual(["A", "B", "C", "D", "E", "Enviados pelo cliente"]);
    expect(r.mais.map((a) => a.nome)).toEqual(["F", "G"]);
  });
});
