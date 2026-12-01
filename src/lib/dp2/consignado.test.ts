import { describe, expect, it } from "vitest";
import { descontosDentroDaMargem, descontosNaRescisao, lerContrato, parcelaNoMes, parcelasDoMes, remuneracaoDisponivel, saldoDevedor, type ContratoConsignado } from "./consignado";
import { calcularExemplos } from "./formulas";
import { tabelasDaCompetencia } from "./tabelas";
import { eventoS1200, geradorDeId } from "./esocial/eventos";
import { eventoS2299 } from "./esocial/naoPeriodicos";

const C: ContratoConsignado = { id: "c1", instituicao: "001", nomeDaInstituicao: "Banco do Brasil", contrato: "CT1", valorParcela: 450, parcelas: 24, primeira: "2027-04", encerrado: false };

function exemplos() {
  const t = tabelasDaCompetencia("2026-11");
  if (!t.ok) throw new Error("faltam tabelas");
  return calcularExemplos("2026-11", t.tabelas);
}

describe("empréstimo consignado (funcionalidade-750)", () => {
  it("a parcela do mês e o saldo devedor", () => {
    expect(parcelaNoMes(C, 2027, 3)).toBeNull();
    expect(parcelaNoMes(C, 2027, 4)).toEqual({ numero: 1, valor: 450 });
    expect(parcelaNoMes(C, 2028, 3)).toEqual({ numero: 12, valor: 450 });
    expect(parcelaNoMes(C, 2029, 3)).toEqual({ numero: 24, valor: 450 });
    expect(parcelaNoMes(C, 2029, 4)).toBeNull();
    expect(parcelaNoMes({ ...C, encerrado: true }, 2027, 6)).toBeNull();
    expect(saldoDevedor(C, 2027, 6)).toEqual({ parcelas: 22, valor: 9900 });
    expect(saldoDevedor(C, 2027, 1)).toEqual({ parcelas: 24, valor: 10800 });
    expect(saldoDevedor(C, 2029, 4)).toEqual({ parcelas: 0, valor: 0 });
  });

  it("desconta até 35% da remuneração disponível, na ordem dos contratos", () => {
    const parcelas = parcelasDoMes([C, { ...C, id: "c2", contrato: "CT2", valorParcela: 600 }], 2027, 6);
    // Disponível 2.400 → margem 840: a 1ª parcela inteira (450), da 2ª só 390.
    const d = descontosDentroDaMargem(parcelas, 2400);
    expect(d.map((x) => x.descontado)).toEqual([450, 390]);
    expect(d[1].memoria).toContain("descontado só");
    expect(remuneracaoDisponivel([{ tipo: "PROVENTO", papel: "SALARIO", valor: 3000 }, { tipo: "DESCONTO", papel: "INSS", valor: 250 }, { tipo: "DESCONTO", papel: "IRRF", valor: 50 }, { tipo: "DESCONTO", papel: "VALE_TRANSPORTE", valor: 180 }])).toBe(2700);
  });

  it("na rescisão, o saldo até 35% do líquido das verbas", () => {
    const r = descontosNaRescisao([{ instituicao: "001", nomeDaInstituicao: "Banco do Brasil", contrato: "CT1", saldo: 9900, parcelas: 22 }], 10000);
    expect(r[0].descontado).toBe(3500);
    expect(r[0].resta).toBe(6400);
  });

  it("lê o cadastro do contrato", () => {
    expect(lerContrato({ instituicao: "1", nomeDaInstituicao: "Banco do Brasil", contrato: "CT 1", valorParcela: 450, parcelas: 24, primeira: "2027-04" })).toMatchObject({ ok: true, contrato: { instituicao: "001", contrato: "CT1" } });
    expect(lerContrato({ instituicao: "1234", nomeDaInstituicao: "X", contrato: "1", valorParcela: 1, parcelas: 1, primeira: "2027-04" })).toMatchObject({ ok: false });
    expect(lerContrato({ instituicao: "001", nomeDaInstituicao: "BB", contrato: "1", valorParcela: 450, parcelas: 200, primeira: "2027-04" })).toMatchObject({ ok: false });
  });

  it("no motor e no eSocial: a parcela com o descFolha no S-1200 e no S-2299", () => {
    const x = exemplos().consignado;
    const item = x.itens.find((i) => i.papel === "CONSIGNADO")!;
    expect(item.valor).toBe(450);
    expect(item.referencia).toBe("3/24");
    expect(item.descFolha).toEqual({ instFinanc: "001", nrDoc: "CT123456" });
    expect(item.incideInss || item.incideIrrf || item.incideFgts).toBe(false);

    const empregador = { cnpj: "12345678000195", nome: "Empresa", classTrib: "99", cnae: null, ratAliquota: 1, fap: 1, fpas: null, codTercs: null, iniValid: "2026-11" };
    const novoId = geradorDeId("12345678000195", new Date("2026-12-01T12:00:00Z"));
    const t = { personId: "p", nome: "Joana", cpf: "52998224725", matricula: "1", categoria: "101", itens: [{ codigo: "078", tipo: "DESCONTO", referencia: "3/24", valor: 450, quantidade: null, descFolha: { instFinanc: "001", nrDoc: "CT123456" } }], liquido: 2000, nascimento: null } as unknown as Parameters<typeof eventoS1200>[2];
    const xml1200 = eventoS1200(empregador, "2026-11", t, novoId).xml;
    expect(xml1200).toMatch(/<codRubr>078<\/codRubr>.*<descFolha><tpDesc>1<\/tpDesc><instFinanc>001<\/instFinanc><nrDoc>CT123456<\/nrDoc><\/descFolha>/);
    const s2299 = eventoS2299(empregador, { personId: "p", nome: "Joana", cpf: "52998224725", matricula: "1" }, { motivo: "DISPENSA_SEM_JUSTA_CAUSA", data: "2026-11-30", avisoIndenizado: false, fimProjetado: null, verbas: [{ codigo: "078", valor: 3500, descFolha: { instFinanc: "001", nrDoc: "CT123456" } }] }, novoId);
    expect(s2299.xml).toMatch(/<detVerbas><codRubr>078<\/codRubr>.*<descFolha><tpDesc>1<\/tpDesc>/);
  });
});
