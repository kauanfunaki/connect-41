import { describe, expect, it } from "vitest";
import { eventoS1000, eventoS1020, eventoS1200, eventoS1210, eventoS1299, estabDoEmpregador, geradorDeId, ideEmpregador, type EmpregadorEsocial } from "./esocial/eventos";
import { eventoS2200, eventoS2299, type TrabalhadorCompleto } from "./esocial/naoPeriodicos";
import { DADOS_VAZIOS } from "./esocial/cadastro";
import { serializar } from "./esocial/xml";
import { calcularRescisaoDoDp2 } from "./rescisao";
import { tabelasDaCompetencia } from "./tabelas";
import { contasDaFolha } from "./contasAPagarDaFolha";
import type { VinculoDoMotor } from "./mensal";

// Funcionalidade-777: o empregador doméstico (pessoa física com empregado de categoria 104).
const DOMESTICO: EmpregadorEsocial = {
  cnpj: "52998224725",
  nome: "Maria Souza",
  classTrib: "21",
  cnae: null,
  ratAliquota: 0.8,
  fap: 1,
  fpas: "868",
  codTercs: "0000",
  iniValid: "2027-01",
  domestico: true,
  enderecoDomestico: { logradouro: "Rua das Palmeiras", numero: "45", complemento: null, bairro: "Batel", cep: "80420-000", codMunic: "4106902", uf: "PR" },
};
const novoId = () => geradorDeId("52998224725", new Date("2027-06-01T12:00:00Z"));
const bloqueios = (p: { bloqueia: boolean; texto: string }[]) => p.filter((x) => x.bloqueia).map((x) => x.texto);

const empregada = (extra: Partial<TrabalhadorCompleto> = {}): TrabalhadorCompleto => ({
  personId: "p1",
  nome: "Ana Lima",
  cpf: "111.444.777-35",
  nascimento: "1985-04-12",
  endereco: { logradouro: "Rua A", numero: "10", complemento: null, bairro: "Centro", cep: "80010-000", uf: "PR" },
  dados: { ...DADOS_VAZIOS, sexo: "F", racaCor: "3", estadoCivil: "1", grauInstrucao: "07", codigoMunicipio: "4106902", cbo: "512105", tipoContrato: "1", tipoJornada: "3", descricaoJornada: "Segunda a sexta, 08:00 às 17:00" },
  matricula: "D001",
  categoria: "104",
  admissao: "2027-01-04",
  salario: 1800,
  tipoSalario: "MENSAL",
  horasMensais: 220,
  nomeDoCargo: "Empregada doméstica",
  aprendiz: false,
  dependentes: [],
  ...extra,
});

describe("empregador doméstico no eSocial (funcionalidade-777)", () => {
  it("identifica pelo CPF; o estabelecimento é o CAEPF do CPF", () => {
    expect(serializar(ideEmpregador("52998224725"))).toBe("<ideEmpregador><tpInsc>2</tpInsc><nrInsc>52998224725</nrInsc></ideEmpregador>");
    expect(serializar(ideEmpregador("48.291.730/0001-15"))).toBe("<ideEmpregador><tpInsc>1</tpInsc><nrInsc>48291730</nrInsc></ideEmpregador>");
    expect(estabDoEmpregador(DOMESTICO)).toEqual({ tpInsc: "3", nrInsc: "52998224700000" });
  });

  it("tabelas: S-1000 com classTrib 21 e S-1020 com a lotação 24 e o FPAS 868", () => {
    const s1000 = eventoS1000(DOMESTICO, novoId());
    expect(bloqueios(s1000.pendencias)).toEqual([]);
    expect(s1000.xml).toMatch(/<ideEmpregador><tpInsc>2<\/tpInsc><nrInsc>52998224725<\/nrInsc><\/ideEmpregador>.*<classTrib>21<\/classTrib>/);
    const s1020 = eventoS1020(DOMESTICO, novoId());
    expect(bloqueios(s1020.pendencias)).toEqual([]);
    expect(s1020.xml).toMatch(/<dadosLotacao><tpLotacao>24<\/tpLotacao><fpasLotacao><fpas>868<\/fpas><codTercs>0000<\/codTercs><\/fpasLotacao><\/dadosLotacao>/);
  });

  it("periódicos: indGuia 1 na posição do leiaute e o CAEPF no ideEstabLot", () => {
    const t = { personId: "p1", nome: "Ana", cpf: "11144477735", matricula: "D001", categoria: "104", itens: [{ codigo: "001", tipo: "PROVENTO", referencia: "30 dias", valor: 1800, quantidade: null }], liquido: 1650, nascimento: null } as unknown as Parameters<typeof eventoS1200>[2];
    const s1200 = eventoS1200(DOMESTICO, "2027-06", t, novoId());
    expect(s1200.xml).toMatch(/<ideEvento><indRetif>1<\/indRetif><indApuracao>1<\/indApuracao><perApur>2027-06<\/perApur><indGuia>1<\/indGuia><tpAmb>/);
    expect(s1200.xml).toMatch(/<ideEstabLot><tpInsc>3<\/tpInsc><nrInsc>52998224700000<\/nrInsc><codLotacao>LOT001<\/codLotacao>/);
    expect(eventoS1210(DOMESTICO, "2027-06", "2027-07-05", t, novoId()).xml).toMatch(/<perApur>2027-06<\/perApur><indGuia>1<\/indGuia><tpAmb>/);
    expect(eventoS1299(DOMESTICO, "2027-06", true, novoId()).xml).toMatch(/<perApur>2027-06<\/perApur><indGuia>1<\/indGuia><tpAmb>/);
    // A empresa comum continua sem o indGuia.
    expect(eventoS1299({ ...DOMESTICO, cnpj: "48291730000115", domestico: false, classTrib: "99" }, "2027-06", true, novoId()).xml).not.toContain("indGuia");
  });

  it("S-2200 com o local do doméstico (localTempDom) e S-2299 com o indGuia", () => {
    const sind = { cnpj: null, mesDataBase: null };
    const s2200 = eventoS2200(DOMESTICO, empregada(), sind, novoId());
    expect(s2200.xml).toMatch(/<localTrabalho><localTempDom><dscLograd>Rua das Palmeiras<\/dscLograd><nrLograd>45<\/nrLograd><bairro>Batel<\/bairro><cep>80420000<\/cep><codMunic>4106902<\/codMunic><uf>PR<\/uf><\/localTempDom><\/localTrabalho>/);
    expect(s2200.xml).not.toContain("localTrabGeral");
    expect(bloqueios(eventoS2200({ ...DOMESTICO, enderecoDomestico: null }, empregada(), sind, novoId()).pendencias).join(" ")).toMatch(/endereço do local de trabalho/);
    const s2299 = eventoS2299(DOMESTICO, { personId: "p1", nome: "Ana", cpf: "11144477735", matricula: "D001" }, { motivo: "DISPENSA_SEM_JUSTA_CAUSA", data: "2027-06-30", avisoIndenizado: false, fimProjetado: null, verbas: [{ codigo: "001", valor: 1800 }] }, novoId());
    expect(s2299.xml).toMatch(/<ideEvento><indRetif>1<\/indRetif><indGuia>1<\/indGuia><tpAmb>/);
    expect(s2299.xml).toMatch(/<ideEstabLot><tpInsc>3<\/tpInsc><nrInsc>52998224700000<\/nrInsc>/);
  });
});

describe("rescisão e guias do doméstico (funcionalidade-777)", () => {
  const VINCULO: VinculoDoMotor = { salarioBase: 1800, tipoSalario: "MENSAL", horasMensais: 220, dependentesIrrf: 0, filhosSalarioFamilia: 0, insalubridade: "NENHUM", periculosidade: false, valeTransporte: false, aprendiz: false, categoria: "104" };
  const rescisao = (motivo: "DISPENSA_SEM_JUSTA_CAUSA" | "PEDIDO_DEMISSAO") => {
    const t = tabelasDaCompetencia("2027-06");
    if (!t.ok) throw new Error("tabelas");
    return calcularRescisaoDoDp2({
      motivo,
      admissao: new Date("2026-01-05T00:00:00Z"),
      desligamento: new Date("2027-06-30T00:00:00Z"),
      avisoIndenizado: false,
      avisoDispensado: true,
      vinculo: VINCULO,
      mediaVariaveis: 0,
      periodosVencidos: 0,
      faltas: 0,
      saldoFgts: 5000,
      decimoAdiantado: 0,
      tabelas: t.tabelas,
    });
  };

  it("sem a multa de 40%: a indenização compensatória de 3,2% e o DAE rescisório", () => {
    const c = rescisao("DISPENSA_SEM_JUSTA_CAUSA");
    const linha = (k: string) => c.linhas.find((l) => l.chave === k)!;
    expect(c.multaFgts).toBeNull();
    expect(linha("fgts_multa")).toMatchObject({ valor: 0, motivo: expect.stringContaining("3,2%") });
    expect(linha("indenizacao_compensatoria").valor).toBeCloseTo((c.baseFgts * 3.2) / 100, 2);
    expect(linha("inss_patronal_domestico").valor).toBeGreaterThan(0);
    expect(c.alertas.join(" ")).toMatch(/DAE rescisório do doméstico/);
    expect(c.alertas.join(" ")).toMatch(/liberada ao empregado/);
    expect(c.faltando.some((f) => /fgts/i.test(String(f)))).toBe(false);
    expect(rescisao("PEDIDO_DEMISSAO").alertas.join(" ")).toMatch(/volta ao empregador/);
  });

  it("contas a pagar: o DAE no dia 7 (antecipado), fora do DARF e da GFD", () => {
    const contas = contasDaFolha({ ano: 2027, mes: 2, liquido: 1500, inssARecolher: 0, irrfARecolher: 0, pisARecolher: 0, fgts: 0, dae: 600 });
    expect(contas.map((c) => c.tipo)).toEqual(["LIQUIDOS", "DAE"]);
    // 07/03/2027 é domingo: antecipa para sexta, 05/03.
    expect(contas.find((c) => c.tipo === "DAE")).toMatchObject({ valor: 600, vencimento: "2027-03-05" });
  });
});
