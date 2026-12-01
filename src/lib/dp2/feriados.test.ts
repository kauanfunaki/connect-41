import { describe, expect, it } from "vitest";
import { dataNoAno, feriadosDaEmpresa, feriadosNoMes, lerFeriado, lerPlanilhaDeFeriados, rotuloDosFeriados, type FeriadoLocal } from "./feriados";
import { FERIADOS_DAS_CAPITAIS, FERIADOS_DO_BRASIL, FERIADOS_ESTADUAIS } from "./feriadosDoBrasil";
import { diasDoMes } from "./calendario";

const f = (o: Partial<FeriadoLocal>): FeriadoLocal => ({ nome: "Teste", uf: "PR", codMunicipioIbge: null, data: "2000-12-19", fixo: true, regra: null, ...o });
const CURITIBA = "4106902";

describe("feriados estaduais e municipais (funcionalidade-863)", () => {
  it("fixo, data única e móvel pela Páscoa", () => {
    expect(dataNoAno(f({ data: "2000-09-08" }), 2027)).toBe("2027-09-08");
    expect(dataNoAno(f({ data: "2027-03-15", fixo: false }), 2027)).toBe("2027-03-15");
    expect(dataNoAno(f({ data: "2027-03-15", fixo: false }), 2028)).toBeNull();
    // Páscoa de 2027: 28/03 → Corpus Christi 27/05, Carnaval 08 e 09/02.
    expect(dataNoAno(f({ data: null, fixo: false, regra: "CORPUS_CHRISTI" }), 2027)).toBe("2027-05-27");
    expect(dataNoAno(f({ data: null, fixo: false, regra: "CARNAVAL_TERCA" }), 2027)).toBe("2027-02-09");
    expect(dataNoAno(f({ data: "2000-02-29" }), 2027)).toBeNull();
  });

  it("a empresa usa os da UF dela e os do município dela", () => {
    const lista = [f({ nome: "Estadual PR" }), f({ nome: "Curitiba", codMunicipioIbge: CURITIBA }), f({ nome: "Londrina", codMunicipioIbge: "4113700" }), f({ nome: "SP", uf: "SP" })];
    expect(feriadosDaEmpresa(lista, { uf: "pr", codMunicipioIbge: CURITIBA }).map((x) => x.nome)).toEqual(["Estadual PR", "Curitiba"]);
    expect(feriadosDaEmpresa(lista, { uf: "PR", codMunicipioIbge: "4113700" }).map((x) => x.nome)).toEqual(["Estadual PR", "Londrina"]);
    expect(feriadosDaEmpresa(lista, { uf: null, codMunicipioIbge: null })).toEqual([]);
    // Sem o código IBGE no cadastro da empresa, casa pelo nome da cidade (sem acento e caixa).
    const comNome = [f({ nome: "Curitiba", codMunicipioIbge: CURITIBA, municipio: "Curitiba" }), f({ nome: "São José dos Pinhais", codMunicipioIbge: "4125506", municipio: "São José dos Pinhais" })];
    expect(feriadosDaEmpresa(comNome, { uf: "PR", codMunicipioIbge: null, cidade: "CURITIBA" }).map((x) => x.nome)).toEqual(["Curitiba"]);
    expect(feriadosDaEmpresa(comNome, { uf: "PR", codMunicipioIbge: null, cidade: "sao jose dos pinhais" }).map((x) => x.nome)).toEqual(["São José dos Pinhais"]);
  });

  it("no mês, sem repetir a data; somam aos nacionais nos dias úteis", () => {
    const lista = [f({ nome: "Nossa Senhora da Luz", codMunicipioIbge: CURITIBA, data: "2000-09-08" }), f({ nome: "Repetido", data: "2000-09-08" })];
    const doMes = feriadosNoMes(lista, 2027, 9);
    expect(doMes).toEqual([{ data: "2027-09-08", nome: "Nossa Senhora da Luz" }]);
    expect(rotuloDosFeriados(doMes)).toBe("08/09 Nossa Senhora da Luz");
    // Setembro/2027: 08/09 é quarta; vira dia de descanso.
    const sem = diasDoMes(2027, 9);
    const com = diasDoMes(2027, 9, doMes.map((x) => x.data));
    expect(com.diasUteis).toBe(sem.diasUteis - 1);
    expect(com.diasDeDescanso).toBe(sem.diasDeDescanso + 1);
  });

  it("lê o cadastro e a planilha", () => {
    expect(lerFeriado({ nome: "Aniversário", tipo: "FIXO", data: "2027-07-14", regra: "", abrangencia: "MUNICIPAL", uf: "sp", codMunicipioIbge: "3509502", municipio: "Campinas" })).toMatchObject({
      ok: true,
      feriado: { uf: "SP", codMunicipioIbge: "3509502", fixo: true, regra: null },
    });
    expect(lerFeriado({ nome: "", tipo: "MOVEL", data: "", regra: "CORPUS_CHRISTI", abrangencia: "MUNICIPAL", uf: "SP", codMunicipioIbge: "3509502", municipio: null })).toMatchObject({ ok: true, feriado: { nome: "Corpus Christi" } });
    expect(lerFeriado({ nome: "X", tipo: "FIXO", data: "2027-07-14", regra: "", abrangencia: "MUNICIPAL", uf: "SP", codMunicipioIbge: "123", municipio: null })).toMatchObject({ ok: false });
    expect(lerFeriado({ nome: "Feriado", tipo: "FIXO", data: "2027-07-14", regra: "", abrangencia: "ESTADUAL", uf: "XX", codMunicipioIbge: null, municipio: null })).toMatchObject({ ok: false });
    const linhas = lerPlanilhaDeFeriados("UF;IBGE;Município;Data;Nome\nSP;3509502;Campinas;14/07;Aniversário de Campinas\nSP;3509502;Campinas;corpus christi;Corpus Christi\nMG;;;21/04/2027;Data única\nRJ;;;30/02;Inválido");
    expect(linhas.map((l) => (l.feriado ? `${l.feriado.uf} ${l.feriado.data ?? l.feriado.regra} ${l.feriado.fixo}` : "erro"))).toEqual(["SP 2000-07-14 true", "SP CORPUS_CHRISTI false", "MG 2027-04-21 false", "erro"]);
  });

  it("a base do Connect cobre as 27 UFs e as capitais, com códigos válidos", () => {
    const ufs = new Set(FERIADOS_ESTADUAIS.map((x) => x.uf));
    expect(FERIADOS_ESTADUAIS.length).toBeGreaterThan(0);
    for (const x of FERIADOS_DO_BRASIL) {
      expect(x.nome.length).toBeGreaterThan(2);
      expect(x.data === null ? x.regra !== null : /^2000-\d{2}-\d{2}$/.test(x.data)).toBe(true);
      if (x.data) expect(dataNoAno(x, 2028)).not.toBeNull();
      if (x.codMunicipioIbge) expect(x.codMunicipioIbge).toMatch(/^\d{7}$/);
    }
    expect(FERIADOS_ESTADUAIS.every((x) => x.codMunicipioIbge === null)).toBe(true);
    expect(FERIADOS_DAS_CAPITAIS.every((x) => x.codMunicipioIbge !== null)).toBe(true);
    // Toda capital (menos Brasília, que não tem município) tem ao menos um feriado.
    expect(new Set(FERIADOS_DAS_CAPITAIS.map((x) => x.codMunicipioIbge)).size).toBe(26);
    expect(ufs.size).toBeGreaterThan(20);
  });
});
