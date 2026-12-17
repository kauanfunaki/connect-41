import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import { apurarCompetencia } from "./apuracao";
import { conferirMultaDoFgts, recusaDaConferencia } from "./conferenciaDoFgts";
import { faltasDasFerias, limiteDoAviso, pdfDoAvisoDeFerias, pdfDoReciboDeFerias, type DadosDasFerias } from "./feriasDocumentos";
import type { EmpresaDoMotor, VinculoDoMotor } from "./mensal";
import { calcularRescisaoDoDp2, type EntradaDaRescisao } from "./rescisao";
import { faltasDaRescisao, linhasDoSeguro, mesesTrabalhados, pdfDoAvisoPrevio, pdfDoSeguroDesemprego, pdfDoTrct, recusaDoAvisoPrevio, recusaDoSeguro, type DadosDaRescisao, type DadosDoSeguro } from "./rescisaoDocumentos";
import { rescisoesParaApurar } from "./rescisaoNaApuracao";
import { tabelasDaCompetencia } from "./tabelas";
import { categoriaNoTrct, dividirPelosAvos, quadroDoTrct } from "./trct";

const d = (s: string) => new Date(`${s}T00:00:00.000Z`);
const tab = tabelasDaCompetencia("2026-06");
if (!tab.ok) throw new Error("tabelas");
const vinculo: VinculoDoMotor = { salarioBase: 3000, tipoSalario: "MENSAL", horasMensais: 220, dependentesIrrf: 0, filhosSalarioFamilia: 0, insalubridade: "NENHUM", periculosidade: false, valeTransporte: false, aprendiz: false };
const empresa: EmpresaDoMotor = { patronalNoDas: false, ratAliquota: 2, fap: 1, terceirosAliquota: 5.8 };

// Admissão 01/02/2024, desligamento 15/06/2026, sem justa causa, aviso indenizado: 2 anos completos = 36 dias, até 21/07/2026.
const entrada: EntradaDaRescisao = {
  motivo: "DISPENSA_SEM_JUSTA_CAUSA",
  admissao: d("2024-02-01"),
  desligamento: d("2026-06-15"),
  avisoIndenizado: true,
  avisoDispensado: false,
  vinculo,
  mediaVariaveis: 0,
  periodosVencidos: 1,
  faltas: 0,
  saldoFgts: 5000,
  decimoAdiantado: 0,
  tabelas: tab.tabelas,
};
const campo = (linhas: Parameters<typeof quadroDoTrct>[0], n: string) => {
  const q = quadroDoTrct(linhas);
  return [...q.verbas, ...q.deducoes].find((p) => p.campo === n)?.valor;
};

describe("campos do TRCT", () => {
  const c = calcularRescisaoDoDp2(entrada);
  it("separa a parte do aviso indenizado no 13º e nas férias", () => {
    expect(campo(c.linhas, "50")).toBe(1500); // 3.000 ÷ 30 × 15
    // 13º: jan a jun (15 dias) = 6/12 até o desligamento; até 21/07 = 7/12. 3.000 × 7/12 = 1.750
    expect(campo(c.linhas, "63")).toBe(1500);
    expect(campo(c.linhas, "70")).toBe(250);
    // Férias: de 01/02 a 15/06 = 4 meses + 15 dias = 5/12; até 21/07 = 5 meses + 21 dias = 6/12
    expect(campo(c.linhas, "65")).toBe(1250);
    expect(campo(c.linhas, "71")).toBe(250);
    expect(campo(c.linhas, "66.1")).toBe(3000);
    expect(campo(c.linhas, "68")).toBe(1500); // (3.000 + 1.500) ÷ 3
    expect(campo(c.linhas, "69")).toBe(3600); // 3.000 ÷ 30 × 36
  });
  it("as parcelas fecham com os totais do cálculo, e o FGTS fica fora do líquido", () => {
    const q = quadroDoTrct(c.linhas);
    expect(q.bruto).toBe(c.proventos);
    expect(q.totalDasDeducoes).toBe(c.descontos);
    expect(q.liquido).toBe(c.liquido);
    expect(q.verbas.map((p) => p.campo)).toEqual(["50", "63", "65", "66.1", "68", "69", "70", "71"]);
  });
  it("discrimina insalubridade, periculosidade e média dentro do saldo, com a soma igual (CLT art. 477, § 2º)", () => {
    const x = calcularRescisaoDoDp2({ ...entrada, mediaVariaveis: 200, vinculo: { ...vinculo, insalubridade: "MEDIO", periculosidade: true } });
    // Meio mês: insalubridade 1.621 × 20% ÷ 2 = 162,10; periculosidade 900 ÷ 2 = 450; média 100
    expect(campo(x.linhas, "53")).toBe(162.1);
    expect(campo(x.linhas, "54")).toBe(450);
    expect(campo(x.linhas, "95.1")).toBe(100);
    expect(campo(x.linhas, "50")).toBe(1500);
    expect(quadroDoTrct(x.linhas).bruto).toBe(x.proventos);
  });
  it("pedido de demissão: o aviso não cumprido vai no campo 103", () => {
    const x = calcularRescisaoDoDp2({ ...entrada, motivo: "PEDIDO_DEMISSAO" });
    expect(campo(x.linhas, "103")).toBe(3000);
    expect(campo(x.linhas, "69")).toBeUndefined();
    expect(campo(x.linhas, "70")).toBeUndefined();
  });
  it("rescisão gravada antes de separar sai nos campos inteiros", () => {
    const antigas = c.linhas.map((l) => ({ chave: l.chave, nome: l.nome, tipo: l.tipo, valor: l.valor }));
    expect(campo(antigas, "63")).toBe(1750);
    expect(quadroDoTrct(antigas).liquido).toBe(c.liquido);
  });
  it("a divisão pelos avos fecha com o total", () => {
    expect(dividirPelosAvos(1000, 5, 7)).toEqual({ semAviso: 714.29, doAviso: 285.71 });
    expect(dividirPelosAvos(1000, 7, 7)).toEqual({ semAviso: 1000, doAviso: 0 });
    expect(categoriaNoTrct("103", false).codigo).toBe("07");
  });
});

describe("rescisão: férias e 13º como o DP os deixou", () => {
  it("período vencido gozado em parte paga só o saldo", () => {
    const x = calcularRescisaoDoDp2({ ...entrada, vencidos: [{ inicio: d("2025-02-01"), fim: d("2026-01-31"), dias: 10 }] });
    expect(campo(x.linhas, "66.1")).toBe(1000); // 3.000 ÷ 30 × 10
  });
  it("trocada a quantidade à mão, os períodos conhecidos não valem", () => {
    const x = calcularRescisaoDoDp2({ ...entrada, periodosVencidos: 2, vencidos: [{ inicio: d("2025-02-01"), fim: d("2026-01-31"), dias: 10 }] });
    expect(x.linhas.find((l) => l.chave === "ferias_vencidas")?.valor).toBe(6000);
  });
  it("o período em curso começa onde as coletivas o puseram (CLT art. 140)", () => {
    // De 22/12/2025 a 21/07/2026: 7 meses = 7/12
    const x = calcularRescisaoDoDp2({ ...entrada, periodosVencidos: 0, inicioDoPeriodoEmCurso: d("2025-12-22") });
    expect(x.linhas.find((l) => l.chave === "ferias_proporcionais")?.valor).toBe(1750);
  });
  it("o FGTS do 13º é só sobre o que falta pagar (Lei 8.036/1990, art. 15)", () => {
    const sem = calcularRescisaoDoDp2(entrada);
    expect(sem.fgts).toBe(548); // (1.500 + 1.750 + 3.600) × 8%
    const com = calcularRescisaoDoDp2({ ...entrada, decimoAdiantado: 1500 });
    expect(com.fgts).toBe(428); // (1.500 + 250 + 3.600) × 8%
    expect(com.inssDecimo.valor).toBe(sem.inssDecimo.valor);
    expect(campo(com.linhas, "102")).toBe(1500);
  });
  it("adiantamento maior que o 13º devido avisa", () => {
    const x = calcularRescisaoDoDp2({ ...entrada, decimoAdiantado: 2000 });
    expect(x.fgts).toBe(408); // (1.500 + 0 + 3.600) × 8%
    expect(x.alertas.join(" ")).toContain("passa do devido");
  });
});

describe("multa do FGTS como no FGTS Digital (manual 1.70, item 4.1.1.2)", () => {
  const base = { motivo: "DISPENSA_SEM_JUSTA_CAUSA" as const, base: 5000, fgtsDasVerbas: 548, incluiVerbas: false, mesAnterior: 240, multaNaGuia: 2315.2 };
  it("soma as verbas e o mês anterior à base e aplica 40%", () => {
    const c = conferirMultaDoFgts(base);
    expect(c.totalDaBase).toBe(5788);
    expect(c.esperada).toBe(2315.2);
    expect(c.bate).toBe(true);
  });
  it("não soma as verbas quando já estão na base, e mostra a diferença", () => {
    const c = conferirMultaDoFgts({ ...base, incluiVerbas: true, mesAnterior: 0 });
    expect(c.esperada).toBe(2000);
    expect(c).toMatchObject({ diferenca: 315.2, bate: false });
  });
  it("20% no acordo; sem multa no pedido de demissão e no doméstico", () => {
    expect(conferirMultaDoFgts({ ...base, motivo: "ACORDO_MUTUO" }).esperada).toBe(1157.6);
    expect(recusaDaConferencia("PEDIDO_DEMISSAO", false)).not.toBeNull();
    expect(recusaDaConferencia("DISPENSA_SEM_JUSTA_CAUSA", true)).not.toBeNull();
    expect(recusaDaConferencia("DISPENSA_SEM_JUSTA_CAUSA", false)).toBeNull();
  });
});

describe("rescisões na apuração da competência", () => {
  const c = calcularRescisaoDoDp2(entrada);
  const r = rescisoesParaApurar([{ personId: "p", nome: "Pessoa", linhas: c.linhas, fgts: c.fgts, desligamento: "2026-06-25", pagamento: "2026-07-05", grauExposicao: null }], empresa, 2026);
  it("segurado do saldo e do 13º; patronal, RAT e terceiros sobre os dois, sem as indenizações", () => {
    expect(r.resumo.inss).toBe(Math.round((c.inssMes.valor + c.inssDecimo.valor) * 100) / 100);
    const e = r.calculos[0].encargos;
    expect(e.inssEmpresa).toBe(650); // (1.500 + 1.750) × 20%
    expect(e.rat).toBe(65); // 2%
    expect(e.terceiros).toBe(188.5); // 5,8%
    expect(r.calculos[0].proventos).toBe(3250);
    expect(r.resumo.fgts).toBe(548);
    expect(r.resumo.pagasEmOutroMes).toEqual(["Pessoa"]);
  });
  it("soma no DARF da competência, mesmo sem ninguém na folha", () => {
    const a = apurarCompetencia({ calculos: r.calculos, informacoes: [], pisSobreFolha: true });
    expect(a.inssARecolher).toBeCloseTo(r.resumo.inss + 650 + 65 + 188.5, 2);
    expect(a.irrfRetido).toBe(r.resumo.irrf);
    expect(a.basePis).toBe(3250);
  });
  it("Simples com a patronal no DAS: só o INSS do segurado", () => {
    const s = rescisoesParaApurar([{ personId: "p", nome: "P", linhas: c.linhas, fgts: c.fgts, desligamento: "2026-06-15", pagamento: "2026-06-25", grauExposicao: null }], { ...empresa, patronalNoDas: true }, 2026);
    expect(s.resumo.encargos).toBe(0);
    expect(s.resumo.pagasEmOutroMes).toEqual([]);
  });
});

// ─── PDFs ───────────────────────────────────────────────────────────────────

const c = calcularRescisaoDoDp2(entrada);
const termo: DadosDaRescisao = {
  empresa: { documento: "00.000.000/0001-91", nome: "Empresa de Teste Ltda", endereco: "Rua Um, 10", bairro: "Centro", municipio: "Curitiba", uf: "PR", cep: "80000-000", cnae: "6920-6/01" },
  trabalhador: { pis: "00000000000", nome: "Pessoa de Teste", endereco: "Rua Dois, 20", bairro: "Centro", municipio: "Curitiba", uf: "PR", cep: "80000-001", ctps: "123 série 1", cpf: "000.000.000-00", nascimento: "1990-01-01", cargo: "Auxiliar" },
  contrato: { tipo: "1. Contrato de trabalho por prazo indeterminado", causa: "Despedida sem justa causa, pelo empregador", codigo: "SJ2", motivoEsocial: "02", motivo: "DISPENSA_SEM_JUSTA_CAUSA", aviso: "INDENIZADO", diasDeAviso: 36, remuneracaoAnterior: 3000, admissao: "2024-02-01", dataAviso: "2026-06-15", desligamento: "2026-06-15", categoria: { codigo: "01", nome: "Empregado" }, sindicato: "Sindicato de Teste" },
  linhas: c.linhas,
  liquido: c.liquido,
  dataPagamento: null,
};
const paginas = async (pdf: Uint8Array) => (await PDFDocument.load(pdf)).getPageCount();

describe("documentos da rescisão", () => {
  it("o TRCT sai com o termo de quitação na folha seguinte", async () => {
    expect(await paginas(await pdfDoTrct(termo))).toBe(2);
    expect(faltasDaRescisao("TRCT", termo)).toEqual([]);
    expect(faltasDaRescisao("TRCT", { ...termo, liquido: c.liquido + 1 }).join()).toContain("conferência");
  });
  it("a carta do aviso, do empregador e do empregado, e a recusa dos outros motivos", async () => {
    for (const aviso of ["INDENIZADO", "TRABALHADO", "DISPENSADO"] as const) {
      for (const motivo of ["DISPENSA_SEM_JUSTA_CAUSA", "PEDIDO_DEMISSAO"] as const) expect(await paginas(await pdfDoAvisoPrevio({ ...termo, contrato: { ...termo.contrato, aviso, motivo } }))).toBe(1);
    }
    expect(recusaDoAvisoPrevio("DISPENSA_SEM_JUSTA_CAUSA")).toBeNull();
    expect(recusaDoAvisoPrevio("DISPENSA_JUSTA_CAUSA")).not.toBeNull();
    expect(recusaDoAvisoPrevio("ACORDO_MUTUO")).not.toBeNull();
  });
  it("aviso trabalhado menor que o devido aparece nas faltas (Lei 12.506/2011)", () => {
    const curto = { ...termo, contrato: { ...termo.contrato, aviso: "TRABALHADO" as const, dataAviso: "2026-05-16" } };
    expect(faltasDaRescisao("AVISO_PREVIO", curto).join()).toContain("30 dias, e o aviso devido é de 36");
    expect(faltasDaRescisao("AVISO_PREVIO", { ...curto, contrato: { ...curto.contrato, motivo: "PEDIDO_DEMISSAO" } })).toEqual([]);
  });

  const seguro: DadosDoSeguro = { nome: "Pessoa de Teste", pis: null, cpf: null, nascimento: null, sexo: null, grauDeInstrucao: null, logradouro: null, complemento: null, uf: null, cep: null, telefone: null, empregador: "Empresa", inscricaoDoEmpregador: null, tipoDeInscricao: "CNPJ", ctps: null, ctpsSerie: null, admissao: "2024-02-01", demissao: "2026-06-15", horasPorSemana: 44, salarios: [{ competencia: "2026-05", valor: 3000 }, { competencia: "2026-04", valor: null }], cbo: null, mesesTrabalhados: 29, recebeuSeisUltimos: null, avisoIndenizado: true };
  it("os dados do seguro-desemprego seguem a Resolução Codefat 957/2022, e o que falta sai como conferir", async () => {
    const l = new Map(linhasDoSeguro(seguro));
    expect(l.get("XXI. Último salário")).toContain("05/2026");
    expect(l.get("XXII. Penúltimo salário")).toBe("04/2026: conferir");
    expect(l.get("XXIII. Antepenúltimo salário")).toBe("conferir");
    expect(await paginas(await pdfDoSeguroDesemprego(seguro))).toBe(1);
  });
  it("só a dispensa sem justa causa e a indireta têm requerimento", () => {
    expect(recusaDoSeguro("DISPENSA_SEM_JUSTA_CAUSA")).toBeNull();
    expect(recusaDoSeguro("RESCISAO_INDIRETA")).toBeNull();
    expect(recusaDoSeguro("ACORDO_MUTUO")).toContain("484-A");
    expect(recusaDoSeguro("PEDIDO_DEMISSAO")).not.toBeNull();
  });
  it("meses trabalhados: completos, mais um com fração de 15 dias", () => {
    expect(mesesTrabalhados("2024-02-01", "2026-06-15")).toBe(29); // 28 meses + 15 dias
    expect(mesesTrabalhados("2024-02-01", "2026-06-14")).toBe(28);
    expect(mesesTrabalhados("2026-01-31", "2026-02-28")).toBe(1);
  });
});

describe("documentos das férias", () => {
  const ferias: DadosDasFerias = { empresa: "Empresa de Teste Ltda", documentoDaEmpresa: null, enderecoDaEmpresa: null, cidade: "Curitiba", colaborador: "Pessoa de Teste", cpf: "000.000.000-00", ctps: null, matricula: null, cargo: "Auxiliar", admissao: "2024-02-01", aquisitivoInicio: "2025-02-01", aquisitivoFim: "2026-01-31", inicio: "2026-07-06", dias: 20, abono: 10, coletiva: false, dataAviso: "2026-06-06", dataPagamento: "2026-07-03", remuneracao: 3000, linhas: [{ nome: "Férias", referencia: "20 dias", valor: 2000, tipo: "PROVENTO", memoria: "" }, { nome: "INSS sobre férias", referencia: "", valor: 180, tipo: "DESCONTO", memoria: "" }], liquido: 1820 };
  it("o aviso e o recibo cabem em uma folha cada", async () => {
    expect(await paginas(await pdfDoAvisoDeFerias(ferias))).toBe(1);
    expect(await paginas(await pdfDoReciboDeFerias(ferias))).toBe(1);
  });
  it("30 dias de antecedência do aviso (CLT art. 135)", () => {
    expect(limiteDoAviso("2026-07-06")).toBe("2026-06-06");
    expect(faltasDasFerias("AVISO", ferias)).toEqual([]);
    expect(faltasDasFerias("AVISO", { ...ferias, dataAviso: "2026-06-07" }).join()).toContain("antecedência");
    expect(faltasDasFerias("AVISO", { ...ferias, dataAviso: null }).join()).toContain("data do aviso");
  });
});
