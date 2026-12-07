import { describe, expect, it } from "vitest";
import { eventoS1070, eventoS2190, eventoS2231, eventoS2500, eventoS2501, lerCalculos, lerPeriodos, lerSuspensoes, periodosDoXmlDoS2500, processoJudicialValido, type ProcessoDaEmpresa, type ProcessoTrabalhista } from "./processosECessao";
import { geradorDeId } from "./eventos";

const E = { cnpj: "12345678000195", nome: "Empresa", classTrib: "99", cnae: null, ratAliquota: 1, fap: 1, fpas: null, codTercs: null, iniValid: "2027-01" };
const novoId = () => geradorDeId("12345678000195", new Date("2027-06-01T12:00:00Z"));
const HOJE = "2027-06-15";
const bloqueios = (p: { bloqueia: boolean; texto: string }[]) => p.filter((x) => x.bloqueia).map((x) => x.texto);

const PROC: ProcessoDaEmpresa = {
  operacao: "INCLUSAO",
  tpProc: "2",
  nrProc: "0001234-95.2027.5.09.0001",
  iniValid: "2027-01",
  fimValid: null,
  indAutoria: "1",
  indMatProc: "1",
  observacao: null,
  vara: { uf: "PR", codMunic: "4106902", idVara: "1" },
  suspensoes: [{ codSusp: "1", indSusp: "01", dtDecisao: "2027-03-10", indDeposito: "N" }],
};

describe("processos, registro preliminar e cessão no eSocial (funcionalidade-756)", () => {
  it("S-1070: inclusão na ordem do leiaute, com a vara e a suspensão", () => {
    const ev = eventoS1070(E, PROC, novoId());
    expect(bloqueios(ev.pendencias)).toEqual([]);
    expect(ev.xml).toContain("<evtTabProcesso");
    expect(ev.xml).toMatch(
      /<infoProcesso><inclusao><ideProcesso><tpProc>2<\/tpProc><nrProc>00012349520275090001<\/nrProc><iniValid>2027-01<\/iniValid><\/ideProcesso><dadosProc><indAutoria>1<\/indAutoria><indMatProc>1<\/indMatProc><dadosProcJud><ufVara>PR<\/ufVara><codMunic>4106902<\/codMunic><idVara>1<\/idVara><\/dadosProcJud><infoSusp><codSusp>1<\/codSusp><indSusp>01<\/indSusp><dtDecisao>2027-03-10<\/dtDecisao><indDeposito>N<\/indDeposito><\/infoSusp><\/dadosProc><\/inclusao><\/infoProcesso>/
    );
    expect(ev.xml).not.toContain("indRetif");
    expect(eventoS1070(E, { ...PROC, operacao: "EXCLUSAO" }, novoId()).xml).toMatch(/<exclusao><ideProcesso>.*<\/ideProcesso><\/exclusao>/);
  });

  it("S-1070: as regras do leiaute viram pendência", () => {
    expect(bloqueios(eventoS1070(E, { ...PROC, nrProc: "123" }, novoId()).pendencias).join(" ")).toMatch(/20 algarismos/);
    expect(bloqueios(eventoS1070(E, { ...PROC, suspensoes: [{ ...PROC.suspensoes[0], indSusp: "03" }] }, novoId()).pendencias).join(" ")).toMatch(/não vale para este tipo/);
    expect(bloqueios(eventoS1070(E, { ...PROC, suspensoes: [{ ...PROC.suspensoes[0], indSusp: "02", indDeposito: "N" }] }, novoId()).pendencias).join(" ")).toMatch(/depósito = S/);
    expect(bloqueios(eventoS1070(E, { ...PROC, vara: null }, novoId()).pendencias).join(" ")).toMatch(/vara/);
    expect(lerSuspensoes("1;1;10/03/2027;n")).toEqual({ ok: true, suspensoes: [{ codSusp: "1", indSusp: "01", dtDecisao: "2027-03-10", indDeposito: "N" }] });
    expect(lerSuspensoes("1;77;10/03/2027;N")).toMatchObject({ ok: false });
  });

  it("S-2190: o registro preliminar com o infoRegCTPS do empregado admitido a partir de 2026", () => {
    const r = { personId: "p", nome: "Joana", cpf: "52998224725", nascimento: "1990-05-10", admissao: "2027-03-01", matricula: "15", categoria: "101", natAtividade: "1", ctps: { cbo: "411010", salario: 2300, undSalFixo: "5", tpContr: "1", dtTerm: null } };
    const ev = eventoS2190(E, r, novoId());
    expect(bloqueios(ev.pendencias)).toEqual([]);
    expect(ev.xml).toMatch(
      /<infoRegPrelim><cpfTrab>52998224725<\/cpfTrab><dtNascto>1990-05-10<\/dtNascto><dtAdm>2027-03-01<\/dtAdm><matricula>15<\/matricula><codCateg>101<\/codCateg><natAtividade>1<\/natAtividade><infoRegCTPS><CBOCargo>411010<\/CBOCargo><vrSalFx>2300.00<\/vrSalFx><undSalFixo>5<\/undSalFixo><tpContr>1<\/tpContr><\/infoRegCTPS><\/infoRegPrelim>/
    );
    expect(bloqueios(eventoS2190(E, { ...r, ctps: { ...r.ctps, cbo: null } }, novoId()).pendencias).join(" ")).toMatch(/CBO/);
    expect(eventoS2190(E, { ...r, categoria: "901", ctps: null }, novoId()).xml).not.toContain("natAtividade");
    expect(bloqueios(eventoS2190(E, { ...r, categoria: "103" }, novoId()).pendencias).join(" ")).toMatch(/aprendiz/);
  });

  it("S-2231: início e fim da cessão", () => {
    const t = { personId: "p", nome: "Joana", cpf: "52998224725", matricula: "15" };
    const ini = eventoS2231(E, t, { inicio: { data: "2027-06-01", cnpjCess: "11222333000181", respRemun: "S" }, fim: null }, novoId(), HOJE);
    expect(bloqueios(ini.pendencias)).toEqual([]);
    expect(ini.xml).toMatch(/<ideVinculo><cpfTrab>52998224725<\/cpfTrab><matricula>15<\/matricula><\/ideVinculo><infoCessao><iniCessao><dtIniCessao>2027-06-01<\/dtIniCessao><cnpjCess>11222333000181<\/cnpjCess><respRemun>S<\/respRemun><\/iniCessao><\/infoCessao>/);
    const fim = eventoS2231(E, t, { inicio: null, fim: { data: "2027-06-10" } }, novoId(), HOJE);
    expect(fim.xml).toMatch(/<infoCessao><fimCessao><dtTermCessao>2027-06-10<\/dtTermCessao><\/fimCessao><\/infoCessao>/);
    expect(bloqueios(eventoS2231(E, t, { inicio: { data: "2027-07-01", cnpjCess: "11222333000181", respRemun: "N" }, fim: null }, novoId(), HOJE).pendencias).join(" ")).toMatch(/posterior a hoje/);
  });

  const PT: ProcessoTrabalhista = {
    origem: "1",
    nrProcTrab: "00012349520275090001",
    observacao: "Acordo homologado",
    judicial: { dtSent: "2027-05-20", uf: "PR", codMunic: "4106902", idVara: "1" },
    ccp: null,
    trabalhador: { personId: "p", nome: "Joana", cpf: "52998224725", matricula: "15", categoria: "101", grauExp: "1" },
    reintegracao: false,
    estabelecimento: "12345678000195",
    compIni: "2027-01",
    compFim: "2027-02",
    indReperc: "1",
    periodos: [
      { perRef: "2027-01", vrBcCpMensal: 1500, vrBcCp13: 0, vrBcFGTSProcTrab: 1500 },
      { perRef: "2027-02", vrBcCpMensal: 1500, vrBcCp13: 0, vrBcFGTSProcTrab: 1500 },
    ],
  };

  it("S-2500: processo judicial com as bases de cada mês, na ordem do leiaute", () => {
    const ev = eventoS2500(E, PT, novoId(), HOJE);
    expect(bloqueios(ev.pendencias)).toEqual([]);
    expect(ev.xml).toContain("<evtProcTrab");
    expect(ev.xml).toMatch(
      /<infoProcesso><origem>1<\/origem><nrProcTrab>00012349520275090001<\/nrProcTrab><obsProcTrab>Acordo homologado<\/obsProcTrab><dadosCompl><infoProcJud><dtSent>2027-05-20<\/dtSent><ufVara>PR<\/ufVara><codMunic>4106902<\/codMunic><idVara>1<\/idVara><\/infoProcJud><\/dadosCompl><\/infoProcesso>/
    );
    expect(ev.xml).toMatch(
      /<infoContr><tpContr>1<\/tpContr><indContr>S<\/indContr><indReint>N<\/indReint><indCateg>N<\/indCateg><indNatAtiv>N<\/indNatAtiv><indMotDeslig>N<\/indMotDeslig><matricula>15<\/matricula><ideEstab><tpInsc>1<\/tpInsc><nrInsc>12345678000195<\/nrInsc><infoVlr><compIni>2027-01<\/compIni><compFim>2027-02<\/compFim><indReperc>1<\/indReperc><idePeriodo><perRef>2027-01<\/perRef><baseCalculo><vrBcCpMensal>1500.00<\/vrBcCpMensal><infoAgNocivo><grauExp>1<\/grauExp><\/infoAgNocivo><\/baseCalculo><infoFGTS><vrBcFGTSProcTrab>1500.00<\/vrBcFGTSProcTrab><\/infoFGTS><\/idePeriodo>/
    );
    expect(periodosDoXmlDoS2500(ev.xml)).toEqual(["2027-01", "2027-02"]);
  });

  it("S-2500: as regras do número, da CCP e dos meses", () => {
    expect(bloqueios(eventoS2500(E, { ...PT, nrProcTrab: "00012347920274090001" }, novoId(), HOJE).pendencias).join(" ")).toMatch(/14º algarismo do número é 5/);
    const ccp = eventoS2500(E, { ...PT, origem: "2", nrProcTrab: "123456789012345", judicial: null, ccp: { dtCCP: "2027-05-20", tpCCP: "2", cnpjCCP: "11222333000181" } }, novoId(), HOJE);
    expect(bloqueios(ccp.pendencias)).toEqual([]);
    expect(ccp.xml).toMatch(/<infoCCP><dtCCP>2027-05-20<\/dtCCP><tpCCP>2<\/tpCCP><cnpjCCP>11222333000181<\/cnpjCCP><\/infoCCP>/);
    expect(eventoS2500(E, { ...PT, periodos: PT.periodos.slice(0, 1) }, novoId(), HOJE).pendencias.some((p) => !p.bloqueia && /um mês para cada competência/.test(p.texto))).toBe(true);
    expect(lerPeriodos("01/2027;1.500,00;;1500")).toEqual({ ok: true, periodos: [{ perRef: "2027-01", vrBcCpMensal: 1500, vrBcCp13: 0, vrBcFGTSProcTrab: 1500 }] });
    expect(lerPeriodos("2027-13;1;1;1")).toMatchObject({ ok: false });
  });

  it("S-2501: os campos de ideTrab, calcTrib, infoCRContrib e infoCRIRRF vão como atributos", () => {
    const calc = lerCalculos("2027-01;1500,00;0;113851=165,00 113858=300,00");
    expect(calc.ok).toBe(true);
    const ev = eventoS2501(
      E,
      { nrProcTrab: "00012349520275090001", perApurPgto: "2027-06", observacao: null, trabalhador: { personId: "p", nome: "Joana", cpf: "52998224725" }, calculos: calc.ok ? calc.calculos : [], irrf: { tpCR: "593656", vrCR: 120, vrCR13: null } },
      ["2027-01", "2027-02"],
      novoId()
    );
    expect(bloqueios(ev.pendencias)).toEqual([]);
    expect(ev.xml).toMatch(
      /<ideProc><nrProcTrab>00012349520275090001<\/nrProcTrab><perApurPgto>2027-06<\/perApurPgto><\/ideProc><ideTrab cpfTrab="52998224725"><calcTrib perRef="2027-01" vrBcCpMensal="1500.00" vrBcCp13="0.00"><infoCRContrib tpCR="113851" vrCR="165.00"><\/infoCRContrib><infoCRContrib tpCR="113858" vrCR="300.00"><\/infoCRContrib><\/calcTrib><infoCRIRRF tpCR="593656" vrCR="120.00"><\/infoCRIRRF><\/ideTrab>/
    );
    expect(bloqueios(eventoS2501(E, { nrProcTrab: "00012349520275090001", perApurPgto: "2027-06", observacao: null, trabalhador: { personId: "p", nome: "Joana", cpf: "52998224725" }, calculos: [], irrf: null }, null, novoId()).pendencias).join(" ")).toMatch(/Gere antes o S-2500/);
    expect(lerCalculos("2027-01;1500;0;113851:165")).toMatchObject({ ok: false });
  });
});

describe("dígito verificador do processo judicial (CNJ)", () => {
  it("confere o módulo 97 e recusa o número com dígito errado", () => {
    expect(processoJudicialValido("0001234-95.2027.5.09.0001")).toBe(true);
    expect(processoJudicialValido("00012345620275090001")).toBe(false);
    expect(processoJudicialValido("123")).toBe(false);
  });
});
