import { describe, expect, it } from "vitest";
import { cnpjValido, cpfValido, cnaeDoEsocial, idDoEvento } from "./documentos";
import { el, serializar, decimal } from "./xml";
import {
  classificacaoTributaria,
  comoAlteracaoDeValidade,
  eventoS1000,
  validadeAceita,
  eventoS1005,
  eventoS1010,
  eventoS1020,
  eventoS1200,
  eventoS1210,
  eventoS1280,
  eventoS1299,
  geradorDeId,
  incidencias,
  loteParaConferencia,
  type EmpregadorEsocial,
  type RubricaEsocial,
  type TrabalhadorEsocial,
} from "./eventos";

const empregador: EmpregadorEsocial = {
  cnpj: "48.291.730/0001-15",
  nome: "Panificadora",
  classTrib: "01",
  cnae: "1091-1/02",
  ratAliquota: 2,
  fap: 1,
  fpas: "507",
  codTercs: "0079",
  iniValid: "2026-11",
};
const quando = new Date("2026-12-03T14:05:09Z");
const trabalhador: TrabalhadorEsocial = {
  personId: "p1",
  nome: "Joana Ribeiro",
  cpf: "529.982.247-25",
  matricula: "000123",
  categoria: "101",
  itens: [
    { codigo: "001", tipo: "PROVENTO", referencia: "30 dias", valor: 3000, quantidade: null },
    { codigo: "002", tipo: "PROVENTO", referencia: "10 h", valor: 204.55, quantidade: 10 },
    { codigo: "053", tipo: "DESCONTO", referencia: "", valor: 277.87, quantidade: null },
  ],
  liquido: 2926.68,
};
const rubrica = (extra: Partial<RubricaEsocial>): RubricaEsocial => ({
  codigo: "001",
  nome: "Salário",
  tipo: "PROVENTO",
  papel: "SALARIO",
  incideInss: true,
  incideFgts: true,
  incideIrrf: true,
  naturezaEsocial: "1000",
  codIncCP: null,
  codIncIRRF: null,
  codIncFGTS: null,
  ...extra,
});

describe("documentos", () => {
  it("valida CPF e CNPJ pelos dígitos", () => {
    expect(cpfValido("529.982.247-25")).toBe(true);
    expect(cpfValido("529.982.247-26")).toBe(false);
    expect(cpfValido("111.111.111-11")).toBe(false);
    expect(cnpjValido("48.291.730/0001-15")).toBe(true);
    expect(cnpjValido("48.291.730/0001-16")).toBe(false);
  });

  it("CNAE com 7 dígitos e Id com 36 caracteres a partir da raiz do CNPJ", () => {
    expect(cnaeDoEsocial("1091-1/02")).toBe("1091102");
    expect(cnaeDoEsocial("1091")).toBeNull();
    const id = idDoEvento("48.291.730/0001-15", quando, 7);
    expect(id).toBe("ID14829173000000020261203140509" + "00007");
    expect(id).toHaveLength(36);
  });
});

describe("xml", () => {
  it("omite vazio, escapa e mantém a ordem", () => {
    expect(serializar(el("a", [el("b", "x & y"), el("c", null), el("d", [el("e", "")])]))).toBe("<a><b>x &amp; y</b></a>");
    expect(decimal(1234.5)).toBe("1234.50");
    expect(decimal(1, 4)).toBe("1.0000");
  });
});

describe("classificação e incidências", () => {
  it("classificação tributária pelo regime", () => {
    expect(classificacaoTributaria("SIMPLES_NACIONAL", true, null)).toBe("01");
    expect(classificacaoTributaria("SIMPLES_NACIONAL", false, null)).toBe("02");
    expect(classificacaoTributaria("LUCRO_PRESUMIDO", false, null)).toBe("99");
    expect(classificacaoTributaria("IMUNE_ISENTA", false, null)).toBeNull();
    expect(classificacaoTributaria("IMUNE_ISENTA", false, "85")).toBe("85");
  });

  it("incidências sugeridas pelo papel, com o que conferir", () => {
    expect(incidencias(rubrica({}))).toEqual({ cp: "11", irrf: "11", fgts: "11", conferir: [] });
    expect(incidencias(rubrica({ papel: "INSS", tipo: "DESCONTO", incideInss: false, incideFgts: false, incideIrrf: false }))).toMatchObject({ cp: "31", fgts: "00", conferir: ["IRRF"] });
    expect(incidencias(rubrica({ papel: "IRRF", tipo: "DESCONTO", incideInss: false, incideFgts: false, incideIrrf: false })).irrf).toBe("31");
    expect(incidencias(rubrica({ papel: "DECIMO_SEGUNDA" }))).toMatchObject({ cp: "12", fgts: "12" });
    expect(incidencias(rubrica({ papel: "INSS", codIncIRRF: "41", tipo: "DESCONTO" })).conferir).toEqual([]);
  });
});

describe("eventos de tabela", () => {
  it("S-1000 com namespace, Id e classificação", () => {
    const ev = eventoS1000(empregador, geradorDeId(empregador.cnpj, quando));
    expect(ev.xml).toContain('<eSocial xmlns="http://www.esocial.gov.br/schema/evt/evtInfoEmpregador/v_S_01_03_00">');
    expect(ev.xml).toContain(`<evtInfoEmpregador Id="${ev.idEvento}">`);
    expect(ev.xml).toContain("<ideEmpregador><tpInsc>1</tpInsc><nrInsc>48291730</nrInsc></ideEmpregador>");
    expect(ev.xml).toContain("<classTrib>01</classTrib>");
    // Pessoa jurídica informa indCoop e indConstr, na ordem do leiaute (recusa da produção restrita, 07/12/2026).
    expect(ev.xml).toContain("<infoCadastro><classTrib>01</classTrib><indCoop>0</indCoop><indConstr>0</indConstr><indDesFolha>0</indDesFolha></infoCadastro>");
    expect(ev.xml).not.toContain("indOptRegEletron");
    expect(eventoS1000({ ...empregador, domestico: true }, geradorDeId(empregador.cnpj, quando)).xml).not.toContain("indCoop");
    expect(ev.pendencias).toEqual([]);
  });

  it("S-1000 sem classificação vira pendência que bloqueia", () => {
    const ev = eventoS1000({ ...empregador, classTrib: null }, geradorDeId(empregador.cnpj, quando));
    expect(ev.pendencias[0]).toMatchObject({ onde: "empresa", bloqueia: true });
    expect(ev.xml).not.toContain("classTrib");
  });

  it("S-1005 com CNAE e RAT/FAP; S-1020 pede FPAS e terceiros", () => {
    const s1005 = eventoS1005(empregador, geradorDeId(empregador.cnpj, quando));
    // RAT e FAP só com processo: o eSocial usa os da tabela (recusa da produção restrita, 07/12/2026).
    expect(s1005.xml).toContain("<cnaePrep>1091102</cnaePrep><aliqGilrat></aliqGilrat>");
    const s1020 = eventoS1020({ ...empregador, fpas: null }, geradorDeId(empregador.cnpj, quando));
    expect(s1020.pendencias.some((p) => p.texto.includes("FPAS"))).toBe(true);
    // Simples (classTrib 01 a 04): terceiros 0000 mesmo com outro configurado (ocorrência 247, 07/12/2026).
    const simples = eventoS1020({ ...empregador, fpas: "515", codTercs: "0115" }, geradorDeId(empregador.cnpj, quando));
    expect(simples.xml).toContain("<fpas>515</fpas><codTercs>0000</codTercs>");
    const lucro = eventoS1020({ ...empregador, classTrib: "99", fpas: "515", codTercs: "0115" }, geradorDeId(empregador.cnpj, quando));
    expect(lucro.xml).toContain("<codTercs>0115</codTercs>");
  });

  it("rubrica sem IRRF vai com 09: o 00 saiu da Tabela 21 (ocorrência 1352, 07/12/2026)", () => {
    expect(incidencias(rubrica({ papel: "SALARIO_FAMILIA", tipo: "PROVENTO", incideInss: false, incideFgts: false, incideIrrf: false })).irrf).toBe("09");
    expect(incidencias(rubrica({ papel: "SALARIO", incideIrrf: true })).irrf).toBe("11");
  });

  it("consignado (natureza 9253) vai com o FGTS 31 (ocorrência 1917, 07/12/2026)", () => {
    expect(incidencias(rubrica({ papel: "CONSIGNADO", tipo: "DESCONTO", naturezaEsocial: "9253", incideInss: false, incideFgts: false, incideIrrf: false })).fgts).toBe("31");
    expect(incidencias(rubrica({ papel: null, tipo: "DESCONTO", naturezaEsocial: "9299", incideFgts: false })).fgts).toBe("00");
  });

  it("S-1010 exige a natureza e manda conferir o IRRF sugerido do INSS", () => {
    const sem = eventoS1010(empregador, rubrica({ naturezaEsocial: null }), geradorDeId(empregador.cnpj, quando));
    expect(sem.pendencias.some((p) => p.bloqueia && p.texto.includes("natureza"))).toBe(true);
    const inss = eventoS1010(empregador, rubrica({ codigo: "053", nome: "INSS", tipo: "DESCONTO", papel: "INSS", naturezaEsocial: "9201", incideInss: false, incideFgts: false, incideIrrf: false }), geradorDeId(empregador.cnpj, quando));
    expect(inss.xml).toContain("<tpRubr>2</tpRubr><codIncCP>31</codIncCP>");
    expect(inss.pendencias).toEqual([expect.objectContaining({ bloqueia: false })]);
  });
});

describe("eventos periódicos", () => {
  it("S-1200 com os itens, quantidade só quando há, e matrícula", () => {
    const ev = eventoS1200(empregador, "2026-11", trabalhador, geradorDeId(empregador.cnpj, quando));
    expect(ev.pendencias).toEqual([]);
    expect(ev.xml).toContain("<perApur>2026-11</perApur>");
    expect(ev.xml).toContain("<cpfTrab>52998224725</cpfTrab>");
    expect(ev.xml).toContain("<ideDmDev>FOLHA202611</ideDmDev><codCateg>101</codCateg>");
    expect(ev.xml).toContain("<itensRemun><codRubr>002</codRubr><ideTabRubr>DP2</ideTabRubr><qtdRubr>10.00</qtdRubr><vrRubr>204.55</vrRubr><indApurIR>0</indApurIR></itensRemun>");
    expect(ev.xml).toContain("<itensRemun><codRubr>001</codRubr><ideTabRubr>DP2</ideTabRubr><vrRubr>3000.00</vrRubr>");
  });

  it("S-1200 soma a mesma rubrica que veio de duas origens", () => {
    const t = { ...trabalhador, itens: [...trabalhador.itens, { codigo: "002", tipo: "PROVENTO", referencia: "2,5 h", valor: 51.14, quantidade: 2.5 }] };
    const ev = eventoS1200(empregador, "2026-11", t, geradorDeId(empregador.cnpj, quando));
    expect(ev.xml.match(/<codRubr>002<\/codRubr>/g)).toHaveLength(1);
    expect(ev.xml).toContain("<qtdRubr>12.50</qtdRubr><vrRubr>255.69</vrRubr>");
  });

  it("S-1200 de quem tem mais de um vínculo leva o infoMV logo depois do CPF (funcionalidade-769)", () => {
    const t = { ...trabalhador, infoMV: { indMV: 2 as const, outras: [{ tpInsc: 1 as const, nrInsc: "11.222.333/0001-81", codCateg: "101", valor: 4000 }] } };
    const ev = eventoS1200(empregador, "2026-11", t, geradorDeId(empregador.cnpj, quando));
    expect(ev.xml).toContain(
      "<cpfTrab>52998224725</cpfTrab><infoMV><indMV>2</indMV><remunOutrEmpr><tpInsc>1</tpInsc><nrInsc>11222333000181</nrInsc><codCateg>101</codCateg><vlrRemunOE>4000.00</vlrRemunOE></remunOutrEmpr></infoMV>"
    );
    expect(eventoS1200(empregador, "2026-11", trabalhador, geradorDeId(empregador.cnpj, quando)).xml).not.toContain("infoMV");
  });

  it("S-1200 sem CPF válido e sem matrícula bloqueia", () => {
    const ev = eventoS1200(empregador, "2026-11", { ...trabalhador, cpf: null, matricula: null }, geradorDeId(empregador.cnpj, quando));
    expect(ev.pendencias.filter((p) => p.bloqueia)).toHaveLength(2);
  });

  it("S-1210 liga ao demonstrativo e pede a data de pagamento", () => {
    const ev = eventoS1210(empregador, "2026-11", "2026-12-05", trabalhador, geradorDeId(empregador.cnpj, quando));
    expect(ev.xml).toContain("<infoPgto><dtPgto>2026-12-05</dtPgto><tpPgto>1</tpPgto><perRef>2026-11</perRef><ideDmDev>FOLHA202611</ideDmDev><vrLiq>2926.68</vrLiq></infoPgto>");
    expect(eventoS1210(empregador, "2026-11", null, trabalhador, geradorDeId(empregador.cnpj, quando)).pendencias.some((p) => p.texto.includes("data do pagamento"))).toBe(true);
  });

  it("S-1299 fecha com a remuneração informada; Ids diferentes no mesmo segundo", () => {
    const novoId = geradorDeId(empregador.cnpj, quando);
    const a = eventoS1299(empregador, "2026-11", true, novoId);
    const b = eventoS1299(empregador, "2026-11", false, novoId);
    expect(a.xml).toContain("<evtRemun>S</evtRemun>");
    expect(b.xml).toContain("<evtRemun>N</evtRemun>");
    expect(a.idEvento).not.toBe(b.idEvento);
    // evtPgtos obrigatório no S-1.3, logo depois do evtRemun (recusa de esquema, 07/12/2026).
    expect(a.xml).toContain("<evtRemun>S</evtRemun><evtPgtos>N</evtPgtos><evtComProd>");
    expect(eventoS1299(empregador, "2026-12", true, novoId, true).xml).toContain("<evtPgtos>S</evtPgtos>");
  });

  it("lote de conferência com grupo, empregador e transmissor", () => {
    const ev = eventoS1299(empregador, "2026-11", true, geradorDeId(empregador.cnpj, quando));
    const lote = loteParaConferencia(empregador.cnpj, "11.222.333/0001-81", "3", [ev]);
    expect(lote).toContain('<envioLoteEventos grupo="3">');
    expect(lote).toContain("<ideTransmissor><tpInsc>1</tpInsc><nrInsc>11222333000181</nrInsc></ideTransmissor>");
    expect(lote).toContain(`<evento Id="${ev.idEvento}"><eSocial`);
  });
});

describe("S-1200 com diferenças de meses anteriores (funcionalidade-760)", () => {
  it("infoPerAnt: um ideADC por instrumento e um idePeriodo por mês, depois do infoPerApur", () => {
    const comDiferencas: TrabalhadorEsocial = {
      ...trabalhador,
      perAnt: [
        {
          instrumento: "C",
          dataInstrumento: "2027-05-20",
          descricao: "Convenção 2027",
          periodos: [
            { perRef: "2027-03", itens: [{ codigo: "012", tipo: "PROVENTO", referencia: "", valor: 150, quantidade: null }, { codigo: "066", tipo: "DESCONTO", referencia: "", valor: 18, quantidade: null }] },
            { perRef: "2027-04", itens: [{ codigo: "012", tipo: "PROVENTO", referencia: "", valor: 150, quantidade: null }] },
          ],
        },
      ],
    };
    const ev = eventoS1200(empregador, "2027-06", comDiferencas, geradorDeId(empregador.cnpj, quando));
    expect(ev.xml).toContain("<infoPerAnt><ideADC><dtAcConv>2027-05-20</dtAcConv><tpAcConv>C</tpAcConv><dsc>Convenção 2027</dsc><remunSuc>N</remunSuc><idePeriodo><perRef>2027-03</perRef>");
    expect(ev.xml.match(/<idePeriodo>/g)).toHaveLength(2);
    expect(ev.xml).toContain("<remunPerAnt><matricula>");
    expect(ev.xml.indexOf("</infoPerApur>")).toBeLessThan(ev.xml.indexOf("<infoPerAnt>"));
    expect(ev.pendencias.some((p) => !p.bloqueia && p.texto.includes("infoPerAnt"))).toBe(true);
  });

  it("tabela aceita com outro início vira alteração com novaValidade (07/12/2026)", () => {
    const inc = eventoS1000({ ...empregador, iniValid: "2024-05" }, geradorDeId(empregador.cnpj, quando));
    const alt = comoAlteracaoDeValidade(inc, "2026-12");
    expect(alt.xml).toContain("<alteracao><idePeriodo><iniValid>2026-12</iniValid></idePeriodo>");
    expect(alt.xml).toContain("<novaValidade><iniValid>2024-05</iniValid></novaValidade></alteracao>");
    expect(alt.xml).not.toContain("inclusao");
    expect(validadeAceita(alt.xml)).toBe("2024-05");
    expect(comoAlteracaoDeValidade(inc, "2024-05")).toBe(inc);
    const rub = comoAlteracaoDeValidade(eventoS1010({ ...empregador, iniValid: "2024-05" }, rubrica({ naturezaEsocial: "1000" }), geradorDeId(empregador.cnpj, quando)), "2026-12");
    expect(rub.xml).toMatch(/<alteracao><ideRubrica>.*<iniValid>2026-12<\/iniValid><\/ideRubrica><dadosRubrica>.*<\/dadosRubrica><novaValidade><iniValid>2024-05<\/iniValid><\/novaValidade><\/alteracao>/);
  });
});

describe("Id do evento gerado no servidor", () => {
  it("dois geradores do mesmo CNPJ no mesmo segundo não repetem o Id", async () => {
    const { geradorDeIdAgora } = await import("./eventos");
    const ids = new Set<string>();
    for (let i = 0; i < 5; i++) {
      const novoId = geradorDeIdAgora("31.052.957/0001-05");
      ids.add(novoId());
      ids.add(novoId());
    }
    expect(ids.size).toBe(10);
  });
});

describe("documento do empregador no envio (funcionalidade-777)", () => {
  it("CNPJ da pessoa jurídica e CPF da pessoa física, só dígitos", async () => {
    const { documentoDoEmpregador } = await import("./documentos");
    expect(documentoDoEmpregador({ kind: "PESSOA_JURIDICA", cnpj: "31.052.957/0001-05", cpf: null })).toBe("31052957000105");
    expect(documentoDoEmpregador({ kind: "PESSOA_FISICA", cnpj: null, cpf: "529.982.247-25" })).toBe("52998224725");
    expect(documentoDoEmpregador({ kind: "PESSOA_FISICA", cnpj: "31.052.957/0001-05", cpf: null })).toBeNull();
  });
  it("o certificado da empresa pessoa física é o e-CPF dela", async () => {
    const { certificadoDaEmpresa } = await import("./assinador");
    const certs = [
      { thumbprint: "A", documento: "31052957000105", chaveAcessivel: true },
      { thumbprint: "B", documento: "52998224725", chaveAcessivel: true },
    ] as Parameters<typeof certificadoDaEmpresa>[0];
    expect(certificadoDaEmpresa(certs, "52998224725")?.thumbprint).toBe("B");
    expect(certificadoDaEmpresa(certs, "31052957000105")?.thumbprint).toBe("A");
  });
});

describe("S-1280 e S-1000 desonerado (funcionalidade-769, parte 3)", () => {
  it("desonerada: infoSubstPatr com indSubstPatr 1 e percRedContrib 0; S-1000 com indDesFolha 1", () => {
    const e = { ...empregador, classTrib: "99", desonerada: true };
    const ev = eventoS1280(e, "2026-11", { desonerada: true, concomitante: null }, geradorDeId(e.cnpj, quando));
    expect(ev.xml).toContain("<evtInfoComplPer");
    expect(ev.xml).toContain("<indRetif>1</indRetif><indApuracao>1</indApuracao><perApur>2026-11</perApur>");
    expect(ev.xml).toContain("<infoSubstPatr><indSubstPatr>1</indSubstPatr><percRedContrib>0.00</percRedContrib></infoSubstPatr>");
    expect(ev.xml).not.toContain("infoAtivConcom");
    expect(ev.pendencias.filter((p) => p.bloqueia)).toEqual([]);
    expect(eventoS1000(e, geradorDeId(e.cnpj, quando)).xml).toContain("<indDesFolha>1</indDesFolha>");
    // Desonerada com classTrib 01 não pode.
    expect(eventoS1280({ ...e, classTrib: "01" }, "2026-11", { desonerada: true, concomitante: null }, geradorDeId(e.cnpj, quando)).pendencias.some((p) => p.bloqueia)).toBe(true);
  });

  it("concomitante: infoAtivConcom com os fatores; retificação leva o recibo; S-1299 avisa", () => {
    const e = { ...empregador, classTrib: "03" };
    const ev = eventoS1280(e, "2026", { desonerada: false, concomitante: { fatorMes: 40, fator13: 37.5 } }, geradorDeId(e.cnpj, quando), "1.2.0000000000000000001");
    expect(ev.xml).toContain("<indRetif>2</indRetif><nrRecibo>1.2.0000000000000000001</nrRecibo><indApuracao>2</indApuracao><perApur>2026</perApur>");
    expect(ev.xml).toContain("<infoAtivConcom><fatorMes>40.00</fatorMes><fator13>37.50</fator13></infoAtivConcom>");
    expect(eventoS1299(e, "2026-11", true, geradorDeId(e.cnpj, quando), false, true).xml).toContain("<evtInfoComplPer>S</evtInfoComplPer>");
  });
});
