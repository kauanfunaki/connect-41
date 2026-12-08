import { describe, expect, it } from "vitest";
import { feriadosNacionais } from "@/lib/datas/feriadosNacionais";
import {
  ABERTURA_NA_TELA_MS,
  COOKIE_DA_ABERTURA,
  datasDaPessoa,
  diasUteisAteOFechamento,
  estacaoDoDia,
  fraseDoFechamento,
  horaDeBrasilia,
  marcaDoDia,
  modoDaAbertura,
  ocasiaoDoDia,
  partesDaAgenda,
  partesDaFolhinha,
  primeiroAcessoDoDia,
  saudacaoDaHora,
  tempoQueRestaDaAbertura,
  valorDoCookie,
} from "./entradaDoDia";

// A abertura como carregamento principal (Notion 07/12, ponto 1 · A, MEL-1188).
describe("qual abertura o Início mostra enquanto carrega", () => {
  it("primeiro acesso do dia: a com a ilustração, tenha acabado de entrar ou não", () => {
    expect(modoDaAbertura(true, false)).toBe("ilustrada");
    expect(modoDaAbertura(true, true)).toBe("ilustrada");
  });

  it("logo depois do login, nos outros acessos: a mesma tela, sem a ilustração", () => {
    expect(modoDaAbertura(false, true)).toBe("simples");
  });

  it("indo ao Início pelo menu ou recarregando: nenhuma (o esqueleto)", () => {
    expect(modoDaAbertura(false, false)).toBeNull();
  });
});

describe("tempo da abertura na tela (BUG-1080)", () => {
  it("sem o instante do esqueleto, fica o tempo inteiro a partir de agora", () => {
    // Vindo do login, o esqueleto não hidrata: antes, a conta partia do zero da
    // navegação e dava 0 (a abertura sumia na hora).
    expect(tempoQueRestaDaAbertura(null, 5_000, false)).toBe(ABERTURA_NA_TELA_MS);
  });

  it("com o esqueleto na tela há 1 s, falta o resto", () => {
    expect(tempoQueRestaDaAbertura(4_000, 5_000, false)).toBe(ABERTURA_NA_TELA_MS - 1_000);
  });

  it("já na tela além do tempo, ou já vista hoje, sai já", () => {
    expect(tempoQueRestaDaAbertura(0, 10_000, false)).toBe(0);
    expect(tempoQueRestaDaAbertura(null, 5_000, true)).toBe(0);
  });

  it("fica uns 2,5 a 3 s", () => {
    expect(ABERTURA_NA_TELA_MS).toBeGreaterThanOrEqual(2_500);
    expect(ABERTURA_NA_TELA_MS).toBeLessThanOrEqual(3_000);
  });
});

const NACIONAIS = new Map([2026, 2027].flatMap((a) => feriadosNacionais(a).map((f) => [f.data, f.nome] as const)));
const DATAS = new Set(NACIONAIS.keys());

describe("primeiro acesso do dia", () => {
  const marca = marcaDoDia("u1", "2026-12-01");

  it("sem cookie, é o primeiro", () => {
    expect(primeiroAcessoDoDia(null, marca)).toBe(true);
    expect(primeiroAcessoDoDia(undefined, marca)).toBe(true);
  });

  it("com a marca de hoje da pessoa, não é", () => {
    expect(primeiroAcessoDoDia("u1.2026-12-01", marca)).toBe(false);
  });

  it("a marca de ontem ou de outra pessoa no mesmo navegador não conta", () => {
    expect(primeiroAcessoDoDia(marcaDoDia("u1", "2026-11-30"), marca)).toBe(true);
    expect(primeiroAcessoDoDia(marcaDoDia("u2", "2026-12-01"), marca)).toBe(true);
  });

  it("lê a marca do document.cookie", () => {
    const cookies = `tema=escuro; ${COOKIE_DA_ABERTURA}=${encodeURIComponent(marca)}; outro=1`;
    expect(valorDoCookie(cookies, COOKIE_DA_ABERTURA)).toBe(marca);
    expect(primeiroAcessoDoDia(valorDoCookie(cookies, COOKIE_DA_ABERTURA), marca)).toBe(false);
    expect(valorDoCookie("tema=escuro", COOKIE_DA_ABERTURA)).toBeNull();
  });
});

describe("dias úteis até o fechamento", () => {
  it("conta depois de hoje, sem fim de semana e sem feriado (o Natal de 2026 é sexta)", () => {
    expect(diasUteisAteOFechamento("2026-12-04", DATAS)).toEqual({ dias: 18, de: "ano", hojeEhUtil: true });
    expect(diasUteisAteOFechamento("2026-12-07", DATAS).dias).toBe(17);
    expect(diasUteisAteOFechamento("2026-12-01", DATAS).dias).toBe(21);
  });

  it("pula o feriado do escritório no meio do mês", () => {
    // 20/11/2026 (sexta) é a Consciência Negra: de 20 a 30, sobram 23–27 e 30.
    expect(diasUteisAteOFechamento("2026-11-19", DATAS)).toEqual({ dias: 6, de: "mês", hojeEhUtil: true });
    expect(diasUteisAteOFechamento("2026-11-19", new Set()).dias).toBe(7);
  });

  it("no último dia útil, zero", () => {
    expect(diasUteisAteOFechamento("2026-11-30", DATAS)).toEqual({ dias: 0, de: "mês", hojeEhUtil: true });
    expect(diasUteisAteOFechamento("2026-10-31", DATAS)).toEqual({ dias: 0, de: "mês", hojeEhUtil: false });
  });

  it("a frase", () => {
    expect(fraseDoFechamento({ dias: 18, de: "ano", hojeEhUtil: true })).toBe("Faltam 18 dias úteis para fechar o ano.");
    expect(fraseDoFechamento({ dias: 1, de: "mês", hojeEhUtil: true })).toBe("Falta 1 dia útil para fechar o mês.");
    expect(fraseDoFechamento({ dias: 0, de: "mês", hojeEhUtil: true })).toBe("Hoje é o último dia útil para fechar o mês.");
    expect(fraseDoFechamento({ dias: 0, de: "mês", hojeEhUtil: false })).toBe("Não há mais dias úteis neste mês.");
  });
});

describe("ocasião do dia", () => {
  it("as estações do hemisfério sul", () => {
    expect(estacaoDoDia("2026-03-19")).toBe("verao");
    expect(estacaoDoDia("2026-03-20")).toBe("outono");
    expect(estacaoDoDia("2026-06-21")).toBe("inverno");
    expect(estacaoDoDia("2026-09-22")).toBe("inverno");
    expect(estacaoDoDia("2026-09-23")).toBe("primavera");
    expect(estacaoDoDia("2026-12-21")).toBe("verao");
  });

  it("dezembro é o fechamento do ano, até a véspera do Natal", () => {
    expect(ocasiaoDoDia("2026-12-01", NACIONAIS)).toMatchObject({ id: "fechamento", rotulo: "Fechamento do ano" });
    expect(ocasiaoDoDia("2026-12-24", NACIONAIS).id).toBe("natal");
    expect(ocasiaoDoDia("2026-12-31", NACIONAIS).id).toBe("ano-novo");
    expect(ocasiaoDoDia("2027-01-02", NACIONAIS).id).toBe("ano-novo");
    // Até 05/01 desde 07/12/2026 (MEL-1188); antes ia a 02/01.
    expect(ocasiaoDoDia("2027-01-04", NACIONAIS).id).toBe("ano-novo");
    expect(ocasiaoDoDia("2027-01-05", NACIONAIS).id).toBe("ano-novo");
    expect(ocasiaoDoDia("2027-01-06", NACIONAIS).id).toBe("verao");
  });

  it("Carnaval do sábado à Quarta-feira de Cinzas (Páscoa de 2027: 28/03)", () => {
    expect(ocasiaoDoDia("2027-02-05", NACIONAIS).id).toBe("verao");
    expect(ocasiaoDoDia("2027-02-06", NACIONAIS).id).toBe("carnaval");
    expect(ocasiaoDoDia("2027-02-08", NACIONAIS).id).toBe("carnaval");
    expect(ocasiaoDoDia("2027-02-10", NACIONAIS).id).toBe("carnaval");
    expect(ocasiaoDoDia("2027-02-11", NACIONAIS).id).toBe("verao");
  });

  it("véspera de feriado, com o nome dele", () => {
    expect(ocasiaoDoDia("2026-04-20", NACIONAIS)).toEqual({ id: "vespera", rotulo: "Feriado amanhã", frase: "Amanhã é feriado: Tiradentes." });
    // Feriado cadastrado pelo escritório também vale.
    const comMunicipal = new Map([...NACIONAIS, ["2026-08-15", "[demo] Padroeira"]]);
    expect(ocasiaoDoDia("2026-08-14", comMunicipal).frase).toBe("Amanhã é feriado: [demo] Padroeira.");
  });

  it("festa junina na segunda quinzena de junho", () => {
    expect(ocasiaoDoDia("2026-06-24", NACIONAIS).id).toBe("festa-junina");
    expect(ocasiaoDoDia("2026-06-10", NACIONAIS).id).toBe("outono");
  });
});

describe("datas da pessoa (ocasiões pessoais)", () => {
  const ficha = { isInternal: true, birthDate: new Date("1990-03-12T00:00:00Z"), admissionDate: new Date("2019-08-05T00:00:00Z"), dismissalDate: null, employmentStatus: "ATIVO" };

  it("o aniversário de Sua conta vale antes do da ficha", () => {
    expect(datasDaPessoa({ birthdayMonthDay: "07-30", linkedPerson: ficha })).toEqual({ aniversario: "07-30", admissao: "2019-08-05" });
    expect(datasDaPessoa({ birthdayMonthDay: null, linkedPerson: ficha }).aniversario).toBe("03-12");
  });

  it("sem conta ligada a uma ficha, só o de Sua conta", () => {
    expect(datasDaPessoa({ birthdayMonthDay: null, linkedPerson: null })).toEqual({ aniversario: null, admissao: null });
    expect(datasDaPessoa({ birthdayMonthDay: "02-29", linkedPerson: null })).toEqual({ aniversario: "02-29", admissao: null });
  });

  it("a admissão só conta com vínculo ativo, sem desligamento, de funcionário do escritório", () => {
    expect(datasDaPessoa({ birthdayMonthDay: null, linkedPerson: { ...ficha, employmentStatus: "EM_FERIAS" } }).admissao).toBe("2019-08-05");
    expect(datasDaPessoa({ birthdayMonthDay: null, linkedPerson: { ...ficha, employmentStatus: "DESLIGADO" } }).admissao).toBeNull();
    expect(datasDaPessoa({ birthdayMonthDay: null, linkedPerson: { ...ficha, employmentStatus: "ADMISSAO_EM_ANDAMENTO" } }).admissao).toBeNull();
    expect(datasDaPessoa({ birthdayMonthDay: null, linkedPerson: { ...ficha, dismissalDate: new Date("2026-01-10T00:00:00Z") } }).admissao).toBeNull();
    expect(datasDaPessoa({ birthdayMonthDay: null, linkedPerson: { ...ficha, isInternal: false } }).admissao).toBeNull();
    expect(datasDaPessoa({ birthdayMonthDay: null, linkedPerson: { ...ficha, admissionDate: null } }).admissao).toBeNull();
  });
});

describe("frase da agenda", () => {
  it("soma por tipo, do maior para o menor, três na frase e o resto em 'mais'", () => {
    const r = partesDaAgenda([
      { tipo: "guia", quantos: 10 },
      { tipo: "guia", quantos: 4 },
      { tipo: "exigencia", quantos: 2 },
      { tipo: "ferias", quantos: 3 },
      { tipo: "tarefa", quantos: 1 },
      { tipo: "vaga", quantos: 1 },
    ]);
    expect(r.partes.map((p) => p.texto)).toEqual(["14 vencimentos de guia", "3 férias começando", "2 prazos de exigência"]);
    expect(r.outros).toBe(2);
  });

  it("no singular e sem nada", () => {
    expect(partesDaAgenda([{ tipo: "exigencia", quantos: 1 }]).partes[0]?.texto).toBe("1 prazo de exigência");
    expect(partesDaAgenda([])).toEqual({ partes: [], outros: 0 });
  });
});

describe("saudação e folhinha", () => {
  it("a hora é a de Brasília", () => {
    expect(horaDeBrasilia(new Date("2026-12-01T15:00:00Z"))).toBe(12);
    expect(horaDeBrasilia(new Date("2026-12-02T02:30:00Z"))).toBe(23);
  });

  it("bom dia, boa tarde, boa noite", () => {
    expect(saudacaoDaHora(4)).toBe("Boa noite");
    expect(saudacaoDaHora(5)).toBe("Bom dia");
    expect(saudacaoDaHora(11)).toBe("Bom dia");
    expect(saudacaoDaHora(12)).toBe("Boa tarde");
    expect(saudacaoDaHora(17)).toBe("Boa tarde");
    expect(saudacaoDaHora(18)).toBe("Boa noite");
  });

  it("o mês abreviado e o dia", () => {
    expect(partesDaFolhinha("2026-12-04")).toEqual({ mes: "dez", dia: 4, porExtenso: "4 de dezembro" });
    expect(partesDaFolhinha("2026-03-01").mes).toBe("mar");
  });
});
