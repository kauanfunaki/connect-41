import { describe, expect, it } from "vitest";
import {
  agruparPorDia, chaveDaConquista, chaveDaMeta, chaveDoRecorde, ehRecorde, ehTipoDoFeed, fraseDoAcontecimento, numeroDoRecorde, oQueNoAviso, rotuloDoDia,
  textoDoRecorde,
} from "./feed";

describe("o Feed por dia", () => {
  const hoje = "2026-12-02";

  it("Hoje, Ontem e a data por extenso (com o ano, quando não é o de hoje)", () => {
    expect(rotuloDoDia("2026-12-02", hoje)).toBe("Hoje");
    expect(rotuloDoDia("2026-12-01", hoje)).toBe("Ontem");
    expect(rotuloDoDia("2026-11-29", hoje)).toBe("Domingo, 29 de novembro");
    expect(rotuloDoDia("2025-12-31", hoje)).toBe("Quarta, 31 de dezembro de 2025");
  });

  it("Ontem atravessa a virada do mês e do ano", () => {
    expect(rotuloDoDia("2026-12-31", "2027-01-01")).toBe("Ontem");
  });

  it("agrupa por dia, do mais recente para o mais antigo, e mantém a ordem dentro do dia", () => {
    const itens = [
      { id: "a", dia: "2026-12-02" },
      { id: "b", dia: "2026-12-01" },
      { id: "c", dia: "2026-12-02" },
      { id: "d", dia: "2026-11-20" },
      { id: "e", dia: "2026-12-01" },
    ];
    expect(agruparPorDia(itens, hoje).map((d) => [d.rotulo, d.itens.map((i) => i.id)])).toEqual([
      ["Hoje", ["a", "c"]],
      ["Ontem", ["b", "e"]],
      ["Sexta, 20 de novembro", ["d"]],
    ]);
  });

  it("sem itens, sem dias", () => {
    expect(agruparPorDia([], hoje)).toEqual([]);
  });
});

describe("recorde pessoal", () => {
  it("passa o melhor de antes; o primeiro do nível e o zero não são recorde", () => {
    expect(ehRecorde(58, 62)).toBe(true);
    expect(ehRecorde(62, 62)).toBe(false);
    expect(ehRecorde(null, 62)).toBe(false);
    expect(ehRecorde(0, 0)).toBe(false);
  });

  it("PPM na digitação e nos números, acertos na lógica e nos atalhos", () => {
    expect(numeroDoRecorde("digitacao", { ppm: 62, acertos: null })).toBe(62);
    expect(numeroDoRecorde("atalhos", { ppm: null, acertos: 31 })).toBe(31);
  });

  it("o texto da linha", () => {
    expect(textoDoRecorde("digitacao", "medio", 62, 58)).toBe("62 PPM em Digitação, nível Médio (antes 58)");
    expect(textoDoRecorde("logica", "dificil", 9, 8)).toBe("9 acertos em Lógica, nível Difícil (antes 8)");
  });
});

describe("chaves e frases", () => {
  it("uma chave por pessoa para cada acontecimento", () => {
    expect(chaveDaConquista("velocista")).toBe("conquista:velocista");
    expect(chaveDaMeta("h1")).toBe("meta:h1");
    expect(chaveDoRecorde("digitacao", "medio", 62)).toBe("recorde:digitacao:medio:62");
  });

  it("a frase da linha e o aviso do sino", () => {
    const conquista = { tipo: "conquista" as const, codigo: "velocista", valor: "Velocista" };
    expect(fraseDoAcontecimento(conquista)).toEqual({ acao: "ganhou a conquista", destaque: "Velocista" });
    expect(oQueNoAviso(conquista)).toBe("a conquista Velocista");
    const meta = { tipo: "meta" as const, codigo: "digitacao", valor: "60 PPM em Digitação" };
    expect(oQueNoAviso(meta)).toBe("a meta 60 PPM em Digitação");
    expect(fraseDoAcontecimento({ tipo: "conquista", codigo: "saiu-do-catalogo", valor: "Antiga" }).destaque).toBe("Antiga");
  });

  it("só os três tipos do Feed (a marca das conquistas semeadas não é um)", () => {
    expect(ehTipoDoFeed("recorde")).toBe(true);
    expect(ehTipoDoFeed("marca")).toBe(false);
  });
});
