import { describe, expect, it } from "vitest";
import {
  ausenciaDeHoje,
  eventosDaSemana,
  linhaDoEvento,
  linhasDaCarga,
  linhasDaEquipeHoje,
  mesDiaDoNascimento,
  proximoAniversario,
  type AusenciaRegistrada,
} from "./equipe";

// Os blocos de pessoas da galeria do Meu dia (Notion 07/12, ponto 5 · A, MEL-1185).

const ferias = (inicio: string, fim: string): AusenciaRegistrada => ({ tipo: "ferias", periodo: { inicio, fim } });
const folga = (dia: string): AusenciaRegistrada => ({ tipo: "folga", periodo: { inicio: dia, fim: dia } });

describe("a ausência de hoje", () => {
  it("é a que cobre o dia; com duas, a que vai mais longe", () => {
    expect(ausenciaDeHoje([ferias("2026-12-01", "2026-12-20")], "2026-12-08")).toEqual({ tipo: "ferias", ate: "2026-12-20" });
    expect(ausenciaDeHoje([folga("2026-12-08"), ferias("2026-12-05", "2026-12-12")], "2026-12-08")).toEqual({ tipo: "ferias", ate: "2026-12-12" });
  });

  it("antes de começar ou depois de voltar, nenhuma", () => {
    expect(ausenciaDeHoje([ferias("2026-12-09", "2026-12-20"), ferias("2026-11-01", "2026-12-07")], "2026-12-08")).toBeNull();
  });
});

describe("Minha equipe hoje", () => {
  const pessoas = [
    { id: "a", nome: "Ana" },
    { id: "b", nome: "Bruno" },
    { id: "c", nome: "Carla" },
  ];

  it("só quem está fora ou tem atraso; o atraso primeiro, e o mais atrasado antes", () => {
    const linhas = linhasDaEquipeHoje(
      pessoas,
      new Map([["a", { tipo: "ferias" as const, ate: "2026-12-12" }]]),
      new Map([
        ["b", 1],
        ["c", 3],
      ]),
      "2026-12-08",
    );
    expect(linhas.map((l) => l.titulo)).toEqual(["Carla", "Bruno", "Ana"]);
    expect(linhas[0]).toMatchObject({ detalhe: "3 atividades atrasadas", selo: { texto: "Com atraso", tom: "perigo" }, acao: "Ver" });
    expect(linhas[0]!.href).toBe("/tarefas?visao=time&pessoa=c&situacao=atrasados");
    // Quem só está fora: a frase, sem selo e sem ação.
    expect(linhas[2]).toMatchObject({ detalhe: "De férias até 12/12" });
    expect(linhas[2]!.selo).toBeUndefined();
    expect(linhas[2]!.href).toBeUndefined();
  });

  it("a ausência que acaba hoje diz \"hoje\"; fora e com atraso, as duas coisas", () => {
    const [linha] = linhasDaEquipeHoje([{ id: "a", nome: "Ana" }], new Map([["a", { tipo: "folga" as const, ate: "2026-12-08" }]]), new Map([["a", 1]]), "2026-12-08");
    expect(linha!.detalhe).toBe("De folga hoje · 1 atividade atrasada");
  });

  it("todo mundo por aqui e em dia: vazio", () => {
    expect(linhasDaEquipeHoje(pessoas, new Map(), new Map([["a", 0]]), "2026-12-08")).toEqual([]);
  });
});

describe("Carga por pessoa", () => {
  const linha = (chave: string, n: Partial<Record<"atrasados" | "parados" | "vencendo" | "andamento" | "fila", number>>) => {
    const todos = { atrasados: 0, parados: 0, vencendo: 0, andamento: 0, fila: 0, ...n };
    return { chave, n: todos, abertos: Object.values(todos).reduce((s, v) => s + v, 0), feitosNaSemana: 0 };
  };

  it("o total em aberto à direita, o que pede atenção no detalhe e a célula mais urgente no link", () => {
    const [a, b] = linhasDaCarga([linha("a", { atrasados: 2, andamento: 3 }), linha("b", { fila: 4 })], (id) => (id === "a" ? "Ana" : "Bruno"));
    expect(a).toMatchObject({ titulo: "Ana", valor: "5 em aberto", detalhe: "2 atrasadas · 3 em andamento", selo: { texto: "Com atraso" } });
    expect(a!.href).toBe("/tarefas?visao=time&pessoa=a&situacao=atrasados");
    expect(b).toMatchObject({ titulo: "Bruno", valor: "4 em aberto", detalhe: "Nada pedindo atenção" });
    expect(b!.href).toBe("/tarefas?visao=time&pessoa=b&situacao=fila");
  });

  it("quem não tem nada em aberto não entra", () => {
    expect(linhasDaCarga([linha("a", {})], () => "Ana")).toEqual([]);
  });
});

describe("Aniversários e ausências", () => {
  it("o aniversário nos próximos 7 dias, virando o ano", () => {
    expect(proximoAniversario("12-10", "2026-12-08")).toBe("2026-12-10");
    expect(proximoAniversario("01-02", "2026-12-28")).toBe("2027-01-02");
    expect(proximoAniversario("12-20", "2026-12-08")).toBeNull();
    // 29/02 faz aniversário em 28/02 nos anos que não são bissextos.
    expect(proximoAniversario("02-29", "2027-02-25")).toBe("2027-02-28");
    expect(mesDiaDoNascimento(new Date("1990-12-10T00:00:00Z"))).toBe("12-10");
  });

  it("um evento por pessoa e tipo, na ordem do dia; quem já estava fora aparece hoje", () => {
    const eventos = eventosDaSemana(
      [
        { id: "a", nome: "Ana", nascimento: "12-11", ausencias: [] },
        { id: "b", nome: "Bruno", nascimento: null, ausencias: [ferias("2026-12-01", "2026-12-15")] },
        { id: "c", nome: "Carla", nascimento: null, ausencias: [folga("2026-12-09"), folga("2026-12-10")] },
        { id: "d", nome: "Davi", nascimento: "05-01", ausencias: [ferias("2026-12-20", "2026-12-30")] },
      ],
      "2026-12-08",
    );
    expect(eventos.map((e) => `${e.dia} ${e.nome} ${e.tipo}`)).toEqual(["2026-12-08 Bruno ferias", "2026-12-09 Carla folga", "2026-12-11 Ana aniversario"]);
  });

  it("a linha: o que é e até quando, com o dia à direita; sem botão", () => {
    const linha = linhaDoEvento({ id: "b:ferias", nome: "Bruno", dia: "2026-12-08", tipo: "ferias", ate: "2026-12-15" }, () => "Hoje");
    expect(linha).toMatchObject({ titulo: "Bruno", detalhe: "Férias até 15/12", valor: "Hoje" });
    expect(linha.href).toBeUndefined();
    expect(linhaDoEvento({ id: "a:aniversario", nome: "Ana", dia: "2026-12-11", tipo: "aniversario" }, () => "Sex, 11/12").selo).toEqual({ texto: "Aniversário", tom: "marca" });
  });
});
