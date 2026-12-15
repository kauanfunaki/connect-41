import { describe, expect, it } from "vitest";
import { decidirSaida, terminoDoXml, textoDaSaida, type PessoaDaSaida } from "./saidaSemVinculo";
import { eventoS2399 } from "./semVinculo";
import { comAmbiente } from "./ambiente";
import type { EmpregadorEsocial } from "./eventos";

const empregador = { cnpj: "11222333000181" } as unknown as EmpregadorEsocial;
const s2399 = (termino: string, ambiente: "1" | "2" = "1") =>
  comAmbiente(eventoS2399(empregador, { personId: "p1", nome: "Ana", cpf: "52998224725", matricula: "7", categoria: "901" }, termino, () => "ID1").xml, ambiente);

const pessoa: PessoaDaSaida = { nome: "Ana", companyId: "c1", admissao: "2026-01-10", desligamento: null, categoria: "901" };
const decidir = (troca: Partial<PessoaDaSaida> = {}, xml = s2399("2026-11-20")) => decidirSaida({ xml, companyId: "c1" }, { ...pessoa, ...troca });
const motivo = (d: ReturnType<typeof decidir>) => (d.gravar ? null : d.motivo);

describe("terminoDoXml", () => {
  it("lê a data do S-2399 que o Connect gera", () => {
    expect(terminoDoXml(s2399("2026-11-20"))).toBe("2026-11-20");
  });
  it("não confunde com o término do contrato por prazo, de outro evento", () => {
    expect(terminoDoXml("<duracao><tpContr>2</tpContr><dtTerm>2026-11-20</dtTerm></duracao>")).toBeNull();
  });
});

describe("decidirSaida (BUG-1364)", () => {
  it("aceito em produção, grava a data do evento", () => {
    expect(decidir()).toEqual({ gravar: true, data: "2026-11-20" });
  });
  it("na produção restrita não grava: é teste", () => {
    expect(motivo(decidir({}, s2399("2026-11-20", "2")))).toContain("produção restrita");
  });
  it("não troca a saída que a ficha já tem", () => {
    expect(motivo(decidir({ desligamento: "2026-10-01" }))).toContain("outra saída, em 01/10/2026");
    expect(motivo(decidir({ desligamento: "2026-11-20" }))).toContain("já tem a saída");
  });
  it("quem mudou de empresa, virou empregado ou foi admitido depois fica como está", () => {
    expect(motivo(decidir({ companyId: "c2" }))).toContain("outra empresa");
    expect(motivo(decidir({ categoria: "101" }))).toContain("empregado");
    expect(motivo(decidir({ categoria: null }))).toContain("empregado");
    expect(motivo(decidir({ admissao: "2026-12-01" }))).toContain("antes da admissão");
  });
});

describe("textoDaSaida", () => {
  const base = { personId: "p1", nome: "Ana", motivo: null, fechadas: [] };
  it("diz o que mudou na ficha e cita a folha fechada", () => {
    expect(textoDaSaida({ ...base, efeito: "GRAVADA", data: "2026-11-20", fechadas: ["11/2026"] })).toBe(
      "Saída de Ana em 20/11/2026 gravada na ficha: deixa a folha depois dessa data. A folha fechada de 11/2026 não mudou: reabra se precisar refazer."
    );
    expect(textoDaSaida({ ...base, efeito: "NAO_GRAVADA", data: null, motivo: "a ficha já tem a saída em 20/11/2026" })).toBe("A saída de Ana não foi gravada na ficha: a ficha já tem a saída em 20/11/2026.");
  });
});
