import { describe, expect, it } from "vitest";
import {
  MAXIMO_DE_FERIAS_COLETIVAS,
  detalheDoDia,
  diasDoIntervalo,
  diasMarcados,
  diasSemExpediente,
  feriadosOficiais,
  lerTipoDoDia,
  validarDiaDoCadastro,
  type DiaDoCadastro,
} from "./diasSemExpediente";
import { dataBR } from "./calendario";

// 2026: terça 21/04 é Tiradentes; segunda 20/04 a ponte. Sexta 20/11, Consciência Negra.
const NACIONAIS = new Map([
  ["2026-04-21", "Tiradentes"],
  ["2026-11-20", "Dia Nacional de Zumbi e da Consciência Negra"],
]);

const dia = (d: Partial<DiaDoCadastro> & Pick<DiaDoCadastro, "data" | "tipo">): DiaDoCadastro => ({ nome: "x", fim: null, feriadoTrabalhado: null, ...d });

describe("os dois calendários", () => {
  const cadastro: DiaDoCadastro[] = [
    dia({ data: "2026-01-25", tipo: "FERIADO", nome: "Aniversário da cidade" }),
    dia({ data: "2026-04-20", tipo: "SEM_EXPEDIENTE", nome: "Ponte" }),
    dia({ data: "2026-11-19", tipo: "TROCA", nome: "Troca de feriado", feriadoTrabalhado: "2026-11-20" }),
    dia({ data: "2026-12-24", tipo: "FERIAS_COLETIVAS", nome: "Férias coletivas", fim: "2026-12-31" }),
  ];

  it("os oficiais são os nacionais e os feriados cadastrados, só", () => {
    expect([...feriadosOficiais(cadastro, NACIONAIS).keys()].sort()).toEqual(["2026-01-25", "2026-04-21", "2026-11-20"]);
  });

  it("os dias sem expediente somam ponte, folga da troca e férias coletivas, e tiram o feriado trabalhado", () => {
    const sem = diasSemExpediente(cadastro, NACIONAIS);
    expect(sem.get("2026-04-20")).toBe("Ponte");
    expect(sem.get("2026-04-21")).toBe("Tiradentes");
    expect(sem.get("2026-11-19")).toBe("Troca de feriado");
    expect(sem.has("2026-11-20")).toBe(false);
    expect(diasDoIntervalo("2026-12-24", "2026-12-31").every((d) => sem.get(d) === "Férias coletivas")).toBe(true);
    expect(sem.get("2026-01-25")).toBe("Aniversário da cidade");
  });

  it("o nome do feriado vence o do dia do escritório na mesma data", () => {
    const com = diasSemExpediente([dia({ data: "2026-04-20", tipo: "FERIAS_COLETIVAS", nome: "Férias coletivas", fim: "2026-04-22" })], NACIONAIS);
    expect(com.get("2026-04-21")).toBe("Tiradentes");
    expect(com.get("2026-04-22")).toBe("Férias coletivas");
  });

  it("o calendário do campo de data marca tudo, até o feriado trabalhado", () => {
    const marcados = diasMarcados(cadastro, NACIONAIS);
    expect(marcados.has("2026-11-20")).toBe(true);
    expect(marcados.has("2026-11-19")).toBe(true);
  });

  it("sem cadastro, os dois calendários são os nacionais (o de sempre)", () => {
    expect(diasSemExpediente([], NACIONAIS)).toEqual(NACIONAIS);
    expect(feriadosOficiais([], NACIONAIS)).toEqual(NACIONAIS);
  });
});

describe("validarDiaDoCadastro", () => {
  const oficial = (d: string) => NACIONAIS.get(d) ?? null;

  it("o tipo desconhecido é feriado (a linha antiga)", () => {
    expect(lerTipoDoDia(undefined)).toBe("FERIADO");
    expect(lerTipoDoDia("OUTRO")).toBe("FERIADO");
    expect(lerTipoDoDia("TROCA")).toBe("TROCA");
  });

  it("feriado: não repete o nacional", () => {
    expect(validarDiaDoCadastro({ tipo: "FERIADO", data: "2026-04-21", nome: "X" }, oficial)).toEqual({ erro: "Esse dia já é feriado (Tiradentes)." });
    expect(validarDiaDoCadastro({ tipo: "FERIADO", data: "2026-01-25", nome: "Cidade" }, oficial)).toMatchObject({ dia: { tipo: "FERIADO", data: "2026-01-25" } });
  });

  it("sem expediente: só em dia que seria de trabalho", () => {
    expect(validarDiaDoCadastro({ tipo: "SEM_EXPEDIENTE", data: "2026-04-18", nome: "Ponte" }, oficial)).toEqual({ erro: "Esse dia já é fim de semana." });
    expect(validarDiaDoCadastro({ tipo: "SEM_EXPEDIENTE", data: "2026-04-21", nome: "Ponte" }, oficial)).toMatchObject({ erro: expect.stringContaining("feriado") });
    expect(validarDiaDoCadastro({ tipo: "SEM_EXPEDIENTE", data: "2026-04-20", nome: "Ponte" }, oficial)).toMatchObject({ dia: { tipo: "SEM_EXPEDIENTE" } });
  });

  it("troca: a data trabalhada precisa ser feriado", () => {
    expect(validarDiaDoCadastro({ tipo: "TROCA", data: "2026-04-20", nome: "Troca" }, oficial)).toMatchObject({ erro: expect.stringContaining("feriado em que") });
    expect(validarDiaDoCadastro({ tipo: "TROCA", data: "2026-04-20", nome: "Troca", feriadoTrabalhado: "2026-04-22" }, oficial)).toEqual({ erro: "A data trabalhada precisa ser um feriado." });
    expect(validarDiaDoCadastro({ tipo: "TROCA", data: "2026-04-20", nome: "Troca", feriadoTrabalhado: "2026-04-21" }, oficial)).toEqual({
      dia: { tipo: "TROCA", data: "2026-04-20", nome: "Troca", fim: null, feriadoTrabalhado: "2026-04-21" },
    });
  });

  it("férias coletivas: o intervalo em ordem e com teto", () => {
    expect(validarDiaDoCadastro({ tipo: "FERIAS_COLETIVAS", data: "2026-12-24", nome: "Férias" }, oficial)).toMatchObject({ erro: expect.stringContaining("último dia") });
    expect(validarDiaDoCadastro({ tipo: "FERIAS_COLETIVAS", data: "2026-12-24", fim: "2026-12-20", nome: "Férias" }, oficial)).toEqual({ erro: "O último dia vem antes do primeiro." });
    const longe = validarDiaDoCadastro({ tipo: "FERIAS_COLETIVAS", data: "2026-12-01", fim: "2027-01-15", nome: "Férias" }, oficial);
    expect(longe).toMatchObject({ erro: expect.stringContaining(String(MAXIMO_DE_FERIAS_COLETIVAS)) });
    expect(validarDiaDoCadastro({ tipo: "FERIAS_COLETIVAS", data: "2026-12-24", fim: "2027-01-02", nome: "Férias" }, oficial)).toMatchObject({ dia: { fim: "2027-01-02" } });
  });

  it("nome e data são obrigatórios", () => {
    expect(validarDiaDoCadastro({ tipo: "FERIADO", data: "", nome: "X" }, oficial)).toEqual({ erro: "Informe a data." });
    expect(validarDiaDoCadastro({ tipo: "FERIADO", data: "2026-01-25", nome: "  " }, oficial)).toEqual({ erro: "Informe o nome." });
  });
});

describe("detalheDoDia", () => {
  it("o que a lista diz embaixo do nome", () => {
    expect(detalheDoDia({ tipo: "FERIAS_COLETIVAS", fim: "2026-12-31", feriadoTrabalhado: null }, dataBR)).toBe("Até 31/12/2026");
    expect(detalheDoDia({ tipo: "TROCA", fim: null, feriadoTrabalhado: "2026-04-21" }, dataBR)).toContain("21/04/2026");
    expect(detalheDoDia({ tipo: "SEM_EXPEDIENTE", fim: null, feriadoTrabalhado: null }, dataBR)).toBeNull();
  });
});
