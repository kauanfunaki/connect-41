import { describe, expect, it } from "vitest";
import {
  descansoDaJornada,
  descreverJornada,
  diaDaSemana,
  jornadaDoFormulario,
  jornadaDosPrazos,
  jornadaPersonalizada,
  lerJornada,
  textoDaJornada,
  trabalhaNoDia,
} from "./jornada";

// A jornada da empresa (02/12/2026, FUN-968): os dias em que ela trabalha, no
// formato do Atendimento ("1,2,3,4", 0 = domingo). Nulo é segunda a sexta.

const form = (campos: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) f.set(k, v);
  return f;
};

describe("ler e gravar", () => {
  it("sem configuração (ou com lixo gravado), segunda a sexta", () => {
    expect(lerJornada(null)).toEqual([1, 2, 3, 4, 5]);
    expect(lerJornada("")).toEqual([1, 2, 3, 4, 5]);
    expect(lerJornada("x,9,-1")).toEqual([1, 2, 3, 4, 5]);
  });

  it("lê qualquer combinação, sem repetição e em ordem", () => {
    expect(lerJornada("4,1, 2,3,2")).toEqual([1, 2, 3, 4]);
    expect(lerJornada("5,6")).toEqual([5, 6]);
  });

  it("segunda a sexta grava nulo — padrão tem um jeito só de estar no banco", () => {
    expect(textoDaJornada([5, 4, 3, 2, 1])).toBeNull();
    expect(textoDaJornada([])).toBeNull();
    expect(textoDaJornada([4, 1, 2, 3])).toBe("1,2,3,4");
    expect(textoDaJornada([6, 1, 2, 3, 4, 5])).toBe("1,2,3,4,5,6");
  });

  it("só a jornada diferente de seg–sex muda alguma conta", () => {
    expect(jornadaPersonalizada(null)).toBeNull();
    expect(jornadaPersonalizada("1,2,3,4,5")).toBeNull();
    expect([...(jornadaPersonalizada("1,2,3,4") ?? [])]).toEqual([1, 2, 3, 4]);
  });
});

describe("o formulário", () => {
  it("sem o campo, não mexe na jornada", () => {
    expect(jornadaDoFormulario(form({ name: "Empresa" }))).toEqual({});
  });

  it("com o campo: o texto a gravar, nulo para seg–sex", () => {
    expect(jornadaDoFormulario(form({ diasDeTrabalho: "1,2,3,4" }))).toEqual({ diasDeTrabalho: "1,2,3,4" });
    expect(jornadaDoFormulario(form({ diasDeTrabalho: "1,2,3,4,5" }))).toEqual({ diasDeTrabalho: null });
  });

  it("sem dia nenhum é erro", () => {
    expect(jornadaDoFormulario(form({ diasDeTrabalho: "" })).erro).toBe("Escolha pelo menos um dia de trabalho.");
  });
});

describe("os dias úteis dos prazos internos", () => {
  it("o dia da semana do ISO, sem fuso", () => {
    expect(diaDaSemana("2026-12-04")).toBe(5); // sexta
    expect(diaDaSemana("2026-12-06")).toBe(0); // domingo
  });

  it("sem jornada, todo dia passa (a conta de dia útil de sempre decide)", () => {
    expect(trabalhaNoDia("2026-12-04", null)).toBe(true);
  });

  it("a empresa de segunda a quinta não trabalha na sexta", () => {
    const j = jornadaDosPrazos("1,2,3,4");
    expect(trabalhaNoDia("2026-12-04", j)).toBe(false);
    expect(trabalhaNoDia("2026-12-03", j)).toBe(true);
  });

  it("a jornada só tira dias: quem trabalha de segunda a sábado tem os prazos de sempre", () => {
    expect(jornadaDosPrazos("1,2,3,4,5,6")).toBeNull();
    expect(jornadaDosPrazos(null)).toBeNull();
  });

  it("quem só trabalha no fim de semana não tira nada — senão não sobraria dia útil", () => {
    expect(jornadaDosPrazos("0,6")).toBeNull();
  });
});

describe("o descanso do DSR", () => {
  it("sem configuração, nenhum dia a mais", () => {
    expect(descansoDaJornada(null)).toEqual([]);
    expect(descansoDaJornada("1,2,3,4,5")).toEqual([]);
  });

  it("os dias de segunda a sexta sem trabalho; o sábado fica com o parâmetro do DP", () => {
    expect(descansoDaJornada("1,2,3,4")).toEqual([5]);
    expect(descansoDaJornada("2,3,4,5,6")).toEqual([1]);
    expect(descansoDaJornada("1,2,3,4,5,6")).toEqual([]);
  });
});

describe("a jornada em poucas palavras", () => {
  it("seguidos viram intervalo", () => {
    expect(descreverJornada(null)).toBe("Segunda a sexta");
    expect(descreverJornada("1,2,3,4")).toBe("Segunda a quinta");
    expect(descreverJornada("2,3,4,5,6")).toBe("Terça a sábado");
  });

  it("soltos viram lista", () => {
    expect(descreverJornada("1,3,5")).toBe("Segunda, quarta e sexta");
    expect(descreverJornada("5,6")).toBe("Sexta e sábado");
    expect(descreverJornada("6")).toBe("Sábado");
    expect(descreverJornada("0,1,2,3,4,5,6")).toBe("Todos os dias");
  });
});
