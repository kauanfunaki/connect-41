import { describe, expect, it } from "vitest";
import { somarDias } from "@/lib/datas/calendario";
import { domingoDePascoa, feriadosNacionais } from "@/lib/datas/feriadosNacionais";
import {
  aniversarioPorExtenso,
  IDS_DAS_OCASIOES,
  lerAniversario,
  mesDiaDoNascimento,
  OCASIOES_PESSOAIS,
  ocasiaoDoDia,
  ORDEM_DAS_REGRAS,
  type IdDaOcasiao,
} from "./ocasioes";

// O calendário das ocasiões (07/12/2026, MEL-1188 / FUN-1066).

const NACIONAIS = new Map<string, string>();
for (let a = 2025; a <= 2061; a++) for (const f of feriadosNacionais(a)) NACIONAIS.set(f.data, f.nome);

const id = (d: string, pessoa = {}) => ocasiaoDoDia(d, NACIONAIS, pessoa).id;
const frase = (d: string, pessoa = {}) => ocasiaoDoDia(d, NACIONAIS, pessoa).frase;

/** Quantos dias cada ocasião ganha no ano, com os feriados nacionais. */
function cobertura(ano: number): Partial<Record<IdDaOcasiao, number>> {
  const c: Partial<Record<IdDaOcasiao, number>> = {};
  for (let d = `${ano}-01-01`; d <= `${ano}-12-31`; d = somarDias(d, 1)) {
    const o = id(d);
    c[o] = (c[o] ?? 0) + 1;
  }
  return c;
}

describe("a lista e a prioridade", () => {
  it("a ordem das regras é a ordem da lista, com as estações por último", () => {
    expect(ORDEM_DAS_REGRAS).toEqual(IDS_DAS_OCASIOES);
    expect(IDS_DAS_OCASIOES.slice(-4)).toEqual(["verao", "outono", "inverno", "primavera"]);
    expect(new Set(IDS_DAS_OCASIOES).size).toBe(IDS_DAS_OCASIOES.length);
  });

  it("nenhuma ocasião some por perder sempre para outra (2026 a 2060)", () => {
    for (let ano = 2026; ano <= 2060; ano++) {
      const c = cobertura(ano);
      for (const o of IDS_DAS_OCASIOES) {
        if (OCASIOES_PESSOAIS.includes(o)) continue;
        expect(c[o] ?? 0, `${o} em ${ano}`).toBeGreaterThan(0);
      }
    }
  });

  it("as estações continuam com a maior parte do ano", () => {
    for (const ano of [2027, 2028]) {
      const c = cobertura(ano);
      const estacoes = (c.verao ?? 0) + (c.outono ?? 0) + (c.inverno ?? 0) + (c.primavera ?? 0);
      expect(estacoes).toBeGreaterThan(0.6 * 365);
    }
  });

  it("as datas novas têm janela curta: no máximo 5 dias úteis seguidos", () => {
    const longas = new Set<IdDaOcasiao>(["ano-novo", "festa-junina", "fechamento", "verao", "outono", "inverno", "primavera"]);
    for (const ano of [2027, 2028, 2029, 2030]) {
      let anterior = "";
      let uteis = 0;
      for (let d = `${ano}-01-01`; d <= `${ano}-12-31`; d = somarDias(d, 1)) {
        const o = id(d);
        const util = ![0, 6].includes(new Date(`${d}T12:00:00Z`).getUTCDay()) && !NACIONAIS.has(d);
        uteis = o === anterior ? uteis + (util ? 1 : 0) : util ? 1 : 0;
        anterior = o;
        if (!longas.has(o as IdDaOcasiao)) expect(uteis, `${o} em ${d}`).toBeLessThanOrEqual(5);
      }
    }
  });
});

describe("Ano-novo até 05/01", () => {
  it("de 26/12 a 05/01, com a frase de antes e de depois da virada", () => {
    expect(id("2026-12-26")).toBe("ano-novo");
    expect(frase("2026-12-31")).toBe("Boas festas e um bom começo de ano.");
    expect(frase("2027-01-01")).toBe("Feliz ano novo! Um bom começo de ano para você.");
    expect(id("2027-01-05")).toBe("ano-novo");
    expect(id("2027-01-06")).toBe("verao");
  });
});

describe("Páscoa móvel: da Sexta-feira Santa à segunda depois", () => {
  it.each([
    [2026, "2026-04-05"],
    [2027, "2027-03-28"],
    [2028, "2028-04-16"],
    [2029, "2029-04-01"],
    [2030, "2030-04-21"],
  ])("%i: Páscoa em %s", (ano, pascoa) => {
    expect(domingoDePascoa(ano)).toBe(pascoa);
    expect(id(somarDias(pascoa, -3))).toBe("vespera"); // a quinta: amanhã é a Sexta-feira Santa
    expect(frase(somarDias(pascoa, -3))).toBe("Amanhã é feriado: Sexta-feira Santa.");
    for (const n of [-2, -1, 0, 1]) expect(id(somarDias(pascoa, n))).toBe("pascoa");
    expect(id(somarDias(pascoa, 2))).not.toBe("pascoa");
    expect(frase(somarDias(pascoa, -2))).toBe("Bom feriado de Páscoa!");
    expect(frase(somarDias(pascoa, 1))).toBe("Feliz Páscoa! Que sobre chocolate para a semana.");
  });

  it("Páscoa no próprio Dia do Contador (2038): a data de um dia fica com a quinta, e avisa o feriado", () => {
    expect(domingoDePascoa(2038)).toBe("2038-04-25");
    expect(frase("2038-04-22")).toBe("No domingo é o Dia do Contador. Parabéns a quem faz os números fecharem. Amanhã é feriado: Sexta-feira Santa.");
    expect(id("2038-04-23")).toBe("pascoa");
    expect(id("2038-04-25")).toBe("dia-do-contador");
    expect(id("2038-04-26")).toBe("pascoa");
  });

  it("Carnaval também anda com a Páscoa", () => {
    expect(id("2026-02-14")).toBe("carnaval");
    expect(id("2026-02-18")).toBe("carnaval");
    expect(id("2026-02-19")).toBe("verao");
  });
});

describe("datas fixas de um dia", () => {
  it.each([
    ["2027-03-08", "dia-da-mulher", "Hoje é o Dia Internacional da Mulher! Um abraço a todas as mulheres do escritório."],
    ["2026-04-25", "dia-do-contador", "Hoje é o Dia do Contador! Parabéns a quem faz os números fecharem."],
    ["2027-07-20", "dia-do-amigo", "Hoje é o Dia do Amigo! Um café com os colegas cai bem."],
    ["2027-09-15", "dia-do-cliente", "Hoje é o Dia do Cliente! Um bom dia para agradecer a quem confia no escritório."],
    ["2027-09-21", "dia-da-arvore", "Hoje é o Dia da Árvore! A primavera está chegando."],
    ["2027-10-01", "dia-do-cafe", "Hoje é o Dia Internacional do Café! O combustível oficial do fechamento."],
    ["2026-06-05", "meio-ambiente", "Hoje é o Dia do Meio Ambiente! Que tal imprimir só o que precisa?"],
    ["2028-08-22", "folclore", "Hoje é o Dia do Folclore! Se a pasta sumiu, foi o Saci."],
  ])("%s é %s", (d, o, f) => {
    expect(ocasiaoDoDia(d, NACIONAIS)).toMatchObject({ id: o, frase: f });
  });

  it("no fim de semana, a data também vale no último dia útil antes, com a frase no futuro", () => {
    // 25/04/2027 é domingo: o Dia do Contador aparece na sexta, 23/04.
    expect(ocasiaoDoDia("2027-04-23", NACIONAIS)).toMatchObject({ id: "dia-do-contador", frase: "No domingo é o Dia do Contador. Parabéns a quem faz os números fecharem." });
    expect(id("2027-04-24")).toBe("outono");
    expect(id("2027-04-25")).toBe("dia-do-contador");
    // 22/08/2027 (domingo) e 05/06/2027 (sábado).
    expect(id("2027-08-20")).toBe("folclore");
    expect(frase("2027-06-04")).toBe("Amanhã é o Dia do Meio Ambiente. Que tal imprimir só o que precisa?");
  });

  it("no feriado, também no dia útil antes, dizendo que é feriado (Dia das Crianças)", () => {
    expect(frase("2027-10-11")).toBe("Amanhã é o Dia das Crianças, e feriado. Um abraço às crianças da família do escritório.");
    expect(id("2027-10-12")).toBe("dia-das-criancas");
    // 12/10/2026 é segunda: a sexta antes já é dele.
    expect(frase("2026-10-09")).toBe("Na segunda é o Dia das Crianças, e feriado. Um abraço às crianças da família do escritório.");
    // Feriado cadastrado pelo escritório também antecipa.
    const comMunicipal = new Map([...NACIONAIS, ["2027-09-15", "[demo] Padroeira"]]);
    expect(ocasiaoDoDia("2027-09-14", comMunicipal)).toMatchObject({ id: "dia-do-cliente", frase: "Amanhã é o Dia do Cliente, e feriado. Um bom dia para agradecer a quem confia no escritório." });
  });

  it("data de um dia ganha do Carnaval e avisa o feriado de amanhã (08/03/2038 é a segunda de Carnaval)", () => {
    expect(ocasiaoDoDia("2038-03-08", NACIONAIS)).toMatchObject({
      id: "dia-da-mulher",
      frase: "Hoje é o Dia Internacional da Mulher! Um abraço a todas as mulheres do escritório. Amanhã é feriado: Carnaval (ponto facultativo).",
    });
    expect(id("2038-03-09")).toBe("carnaval");
  });
});

describe("semanas e retas de prazo", () => {
  it("Dia das Mães: de segunda ao segundo domingo de maio", () => {
    expect(id("2027-05-02")).toBe("outono");
    expect(frase("2027-05-03")).toBe("No domingo é Dia das Mães. Um abraço a todas as mães do escritório.");
    expect(frase("2027-05-08")).toBe("Amanhã é Dia das Mães. Um abraço a todas as mães do escritório.");
    expect(frase("2027-05-09")).toBe("Feliz Dia das Mães! Um abraço a todas as mães do escritório.");
    expect(id("2027-05-10")).toBe("outono");
    expect(id("2028-05-14")).toBe("dia-das-maes");
    expect(id("2028-05-08")).toBe("dia-das-maes");
  });

  it("Dia dos Pais: de segunda ao segundo domingo de agosto", () => {
    expect(id("2027-08-02")).toBe("dia-dos-pais");
    expect(id("2027-08-08")).toBe("dia-dos-pais");
    expect(id("2027-08-09")).toBe("inverno");
    expect(id("2028-08-13")).toBe("dia-dos-pais");
  });

  it("Black Friday: a sexta depois da quarta quinta-feira de novembro", () => {
    expect(id("2026-11-27")).toBe("black-friday");
    expect(id("2027-11-26")).toBe("black-friday");
    expect(id("2028-11-24")).toBe("black-friday");
    expect(id("2028-11-23")).not.toBe("black-friday");
  });

  it("Imposto de Renda: os 5 dias úteis até o último dia útil de maio, pulando o Corpus Christi", () => {
    // 2027: prazo segunda, 31/05; Corpus Christi em 27/05.
    expect(id("2027-05-21")).toBe("outono");
    expect(frase("2027-05-24")).toBe("Reta final do Imposto de Renda: o prazo é segunda, 31/05.");
    expect(id("2027-05-27")).toBe("imposto-de-renda");
    expect(frase("2027-05-31")).toBe("Último dia para entregar a declaração do Imposto de Renda.");
    // Na véspera do Corpus Christi, a reta ganha e a frase avisa o feriado.
    expect(frase("2027-05-26")).toBe("Reta final do Imposto de Renda: o prazo é segunda, 31/05. Amanhã é feriado: Corpus Christi (ponto facultativo).");
    // 2026: 31/05 é domingo, o prazo é sexta, 29/05.
    expect(frase("2026-05-25")).toBe("Reta final do Imposto de Renda: o prazo é sexta, 29/05.");
    expect(id("2026-05-31")).toBe("outono");
  });

  it("13º salário: 3 dias úteis até 30/11 e até 20/12, e a Black Friday ganha no dia dela", () => {
    expect(id("2027-11-26")).toBe("black-friday");
    expect(frase("2027-11-29")).toBe("A 1ª parcela do 13º salário vence terça, 30/11.");
    expect(frase("2027-11-30")).toBe("Hoje é o prazo da 1ª parcela do 13º salário.");
    // 20/12/2026 é domingo: antecipa para sexta, 18/12, e ganha do Fechamento do ano.
    expect(frase("2026-12-16")).toBe("A 2ª parcela do 13º salário vence sexta, 18/12.");
    expect(id("2026-12-15")).toBe("fechamento");
    expect(id("2026-12-19")).toBe("fechamento");
  });
});

describe("ocasiões pessoais", () => {
  it("só existem com a data da pessoa", () => {
    expect(id("2027-07-30")).toBe("inverno");
    expect(ocasiaoDoDia("2027-07-30", NACIONAIS, { aniversario: "07-30" })).toMatchObject({ id: "aniversario", rotulo: "Seu aniversário", frase: "Feliz aniversário! Que o seu dia seja leve." });
  });

  it("o aniversário ganha de tudo, até do Natal", () => {
    expect(id("2027-12-25", { aniversario: "12-25" })).toBe("aniversario");
    // 25/12 é feriado: o dia útil antes (24/12) avisa, no lugar do Natal.
    expect(frase("2027-12-24", { aniversario: "12-25" })).toBe("Amanhã é o seu aniversário, e feriado. Parabéns adiantado!");
    expect(id("2027-12-24")).toBe("natal");
  });

  it("aniversário no fim de semana aparece também na sexta; 29/02 vira 28/02 fora do bissexto", () => {
    expect(frase("2027-02-26", { aniversario: "02-29" })).toBe("No domingo é o seu aniversário. Parabéns adiantado!");
    expect(id("2027-02-28", { aniversario: "02-29" })).toBe("aniversario");
    expect(id("2028-02-29", { aniversario: "02-29" })).toBe("aniversario");
    // Em 2028, 29/02 é a terça de Carnaval (ponto facultativo): a segunda avisa.
    expect(frase("2028-02-28", { aniversario: "02-29" })).toBe("Amanhã é o seu aniversário, e feriado. Parabéns adiantado!");
    expect(id("2032-02-27", { aniversario: "02-29" })).toBe("aniversario"); // 29/02/2032 é domingo
    expect(id("2032-02-26", { aniversario: "02-29" })).not.toBe("aniversario");
  });

  it("aniversário em 01/01 é lembrado no último dia útil do ano anterior", () => {
    expect(frase("2027-12-31", { aniversario: "01-01" })).toBe("Amanhã é o seu aniversário, e feriado. Parabéns adiantado!");
  });

  it("aniversário de casa conta os anos e só a partir do primeiro", () => {
    expect(frase("2027-08-16", { admissao: "2019-08-16" })).toBe("Hoje você completa 8 anos de casa. Obrigado por fazer parte!");
    expect(frase("2027-04-20", { admissao: "2026-04-21" })).toBe("Amanhã você completa 1 ano de casa, num feriado. Obrigado por fazer parte!");
    expect(id("2027-08-16", { admissao: "2027-08-16" })).toBe("inverno");
  });

  it("o aniversário da pessoa ganha do de casa, e o de casa avisa o feriado de amanhã", () => {
    expect(id("2027-08-16", { aniversario: "08-16", admissao: "2019-08-16" })).toBe("aniversario");
    expect(frase("2027-04-20", { admissao: "2020-04-20" })).toBe("Hoje você completa 7 anos de casa. Obrigado por fazer parte! Amanhã é feriado: Tiradentes.");
  });

  it("data mal formada não vira ocasião", () => {
    expect(id("2027-07-30", { aniversario: "7-30" })).toBe("inverno");
    expect(id("2027-08-16", { admissao: "16/08/2019" })).toBe("inverno");
  });
});

describe("o aniversário em Sua conta", () => {
  it("lê dia e mês, aceitando 29/02 e recusando o dia que não existe", () => {
    expect(lerAniversario("29", "2")).toBe("02-29");
    expect(lerAniversario("7", "12")).toBe("12-07");
    expect(lerAniversario("31", "4")).toBeNull();
    expect(lerAniversario("0", "1")).toBeNull();
    expect(lerAniversario("", "")).toBeNull();
    expect(lerAniversario(null, "3")).toBeNull();
  });

  it("por extenso e a partir da data de nascimento da ficha", () => {
    expect(aniversarioPorExtenso("03-12")).toBe("12 de março");
    expect(mesDiaDoNascimento(new Date("1990-03-12T00:00:00Z"))).toBe("03-12");
    expect(mesDiaDoNascimento("1990-03-12")).toBe("03-12");
    expect(mesDiaDoNascimento(null)).toBeNull();
  });
});
