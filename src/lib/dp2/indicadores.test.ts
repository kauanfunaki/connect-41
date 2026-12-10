import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { indicadoresDoMes, planilhaDosIndicadores, quantidadeDaReferencia, resumoDoPeriodo, ultimasFechadas, type CompetenciaDoPainel } from "./indicadores";
import { colunaDaRubrica, descreverFiltros, lerPedido, montarRelatorio, parametrosDoPedido, planilhaDoRelatorio, totaisDoRelatorio, type PessoaDoRelatorio } from "./relatorioMontado";

// Funcionalidade-865: o painel gerencial e o relatório montado do DP 2.

const comp = (mes: number, extra: Partial<CompetenciaDoPainel> = {}): CompetenciaDoPainel => ({
  id: `c${mes}`,
  ano: 2027,
  mes,
  tipo: "MENSAL",
  situacao: "FECHADA",
  totais: { pessoas: 2, proventos: 10000, descontos: 1500, liquido: 8500, inss: 900, irrf: 600, fgts: 800, encargos: 3000, provisoes: 2000 },
  calculos: [],
  admissoes: 0,
  desligamentos: 0,
  ...extra,
});

describe("indicadores do mês (funcionalidade-865)", () => {
  it("lê a quantidade da referência do holerite", () => {
    expect(quantidadeDaReferencia("10 h")).toBe(10);
    expect(quantidadeDaReferencia("10,5 h")).toBe(10.5);
    expect(quantidadeDaReferencia("1.234,5 h")).toBe(1234.5);
    expect(quantidadeDaReferencia("2 dias")).toBe(2);
    expect(quantidadeDaReferencia("1 dia")).toBe(1);
    expect(quantidadeDaReferencia("30/22")).toBe(0);
    expect(quantidadeDaReferencia("")).toBe(0);
  });

  it("os valores em dinheiro são os totais gravados na competência; o custo soma encargos e provisões", () => {
    const m = indicadoresDoMes(comp(6));
    expect(m).toMatchObject({ competencia: "2027-06", pessoas: 2, proventos: 10000, liquido: 8500, encargos: 3000, provisoes: 2000, custoTotal: 15000, custoPorPessoa: 7500 });
  });

  it("horas extras, faltas, atrasos e absenteísmo saem das linhas do holerite", () => {
    const m = indicadoresDoMes(
      comp(6, {
        admissoes: 1,
        desligamentos: 1,
        calculos: [
          {
            horasMensais: 220,
            itens: [
              { papel: "SALARIO", referencia: "30 dias", valor: 3000 },
              { papel: "HE50", referencia: "10 h", valor: 204.55 },
              { papel: "HE100", referencia: "2,5 h", valor: 68.18 },
              { papel: "FALTA", referencia: "3 dias", valor: 300 },
              { papel: "DSR_FALTA", referencia: "1 dias", valor: 100 },
            ],
          },
          { horasMensais: 180, itens: [{ papel: "ATRASO", referencia: "4 h", valor: 50 }] },
        ],
      })
    );
    expect(m.horasExtras).toBe(12.5);
    expect(m.valorHorasExtras).toBe(272.73);
    // O DSR perdido não conta como falta.
    expect(m.diasDeFalta).toBe(3);
    expect(m.horasDeAtraso).toBe(4);
    // (3 × 220/30 + 4) ÷ (220 + 180) = 26 ÷ 400 = 6,5%.
    expect(m.absenteismo).toBe(6.5);
    // (1 + 1) ÷ 2 ÷ 2 pessoas = 50%.
    expect(m.rotatividade).toBe(50);
  });

  it("os 12 últimos meses fechados, do mais antigo para o mais recente; sem 13º nem abertas", () => {
    const lista = [
      ...Array.from({ length: 12 }, (_, i) => comp(i + 1)),
      { ...comp(1), ano: 2026, id: "velha" },
      comp(12, { id: "d2", tipo: "DECIMO_2" }),
      { ...comp(1), ano: 2028, id: "aberta", situacao: "CALCULADA" },
    ];
    const ultimas = ultimasFechadas(lista);
    expect(ultimas.map((c) => c.id)).toEqual(Array.from({ length: 12 }, (_, i) => `c${i + 1}`));
  });

  it("o resumo do período e a planilha", async () => {
    const meses = [indicadoresDoMes(comp(5)), indicadoresDoMes(comp(6, { totais: { pessoas: 3, proventos: 12000, encargos: 3600, provisoes: 2400 }, admissoes: 1 }))];
    const r = resumoDoPeriodo(meses);
    expect(r).toMatchObject({ meses: 2, custoTotal: 33000, pessoasNoFim: 3, mediaDePessoas: 2.5, admissoes: 1, variacaoDoCusto: 20 });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await planilhaDosIndicadores("Indicadores · Teste", meses)) as unknown as ArrayBuffer);
    const ws = wb.getWorksheet("Indicadores")!;
    expect(ws.getRow(4).getCell(1).value).toBe("Competência");
    expect(ws.getRow(5).getCell(1).value).toBe("05/2027");
    expect(ws.getRow(6).getCell(1).value).toBe("06/2027");
    const custo = (ws.getRow(4).values as unknown[]).indexOf("Custo total");
    expect(ws.getRow(6).getCell(custo).value).toBe(18000);
    expect(ws.getRow(7).getCell(1).value).toBe("Total");
    expect(ws.getRow(7).getCell(custo).value).toBe(33000);
  });
});

const pessoa = (nome: string, extra: Partial<PessoaDoRelatorio> = {}): PessoaDoRelatorio => ({
  id: nome,
  nome,
  cpf: "11144477735",
  nascimento: "1990-05-10",
  email: null,
  telefone: null,
  pis: null,
  admissao: "2026-02-01",
  desligamento: null,
  ativo: true,
  cidade: "Curitiba",
  uf: "PR",
  escolaridade: null,
  cargo: null,
  departamento: null,
  vinculo: {
    matricula: "001",
    categoria: "101",
    salario: 3000,
    tipoSalario: "MENSAL",
    horasMensais: 220,
    dependentesIrrf: 0,
    filhosSalarioFamilia: 0,
    insalubridade: "NENHUM",
    periculosidade: false,
    valeTransporte: true,
    funcaoId: "f1",
    funcao: "Vendedor",
    centroDeCustoId: "cc1",
    centroDeCusto: "Loja",
    departamento: "Vendas",
    banco: "001",
    agencia: "1234-5",
    conta: "99887-1",
  },
  calculo: { proventos: 3500, descontos: 500, liquido: 3000, baseInss: 3500, inss: 300, baseIrrf: 3200, irrf: 50, baseFgts: 3500, fgts: 280, encargos: 1000, provisoes: 700, itens: [{ codigo: "001", valor: 3000 }, { codigo: "010", valor: 300 }, { codigo: "010", valor: 200 }] },
  ...extra,
});

describe("relatório montado (funcionalidade-865)", () => {
  const PESSOAS = [
    pessoa("Bruna"),
    pessoa("Ana", { admissao: "2027-03-10", vinculo: { ...pessoa("x").vinculo!, salario: 5000, categoria: "103", centroDeCustoId: "cc2", funcaoId: "f2", departamento: "Fábrica" } }),
    pessoa("Carlos", { ativo: false, desligamento: "2027-05-31", calculo: null }),
  ];
  const nomes = new Map([["010", "Horas extras 50%"]]);

  it("lê o pedido do endereço, ignora colunas desconhecidas e volta ao mesmo endereço", () => {
    const p = lerPedido({ col: ["nome", "salario", "r:010", "nada", "nome"], sit: "TODOS", comp: "2027-06", cc: "cc1", adDe: "2026-01-01", calc: "1", ordem: "salario" });
    expect(p).toMatchObject({ colunas: ["nome", "salario", "r:010"], situacao: "TODOS", competencia: "2027-06", centroDeCusto: "cc1", admitidosDe: "2026-01-01", soComCalculo: true, ordem: "salario" });
    expect(lerPedido(Object.fromEntries([...new Set(parametrosDoPedido(p).keys())].map((k) => [k, parametrosDoPedido(p).getAll(k)])))).toEqual(p);
    expect(lerPedido({}).colunas).toEqual(["nome", "admissao", "cargo", "salario", "liquido"]);
    expect(lerPedido({ comp: "2027-13", sit: "X", adDe: "ontem", ordem: "fgts" })).toMatchObject({ competencia: null, situacao: "ATIVOS", admitidosDe: null, ordem: null });
  });

  it("monta as colunas escolhidas, com a rubrica somada, e aplica os filtros", () => {
    const p = lerPedido({ col: ["nome", "cpf", "salario", "liquido", colunaDaRubrica("010"), "situacao"] });
    const r = montarRelatorio(PESSOAS, p, nomes);
    expect(r.colunas.map((c) => c.titulo)).toEqual(["Nome", "CPF", "Salário", "Líquido", "010 · Horas extras 50%", "Situação"]);
    // Só os ativos, por nome.
    expect(r.linhas).toEqual([
      ["Ana", "111.444.777-35", 5000, 3000, 500, "Ativo"],
      ["Bruna", "111.444.777-35", 3000, 3000, 500, "Ativo"],
    ]);
    expect(totaisDoRelatorio(r)).toEqual([null, null, 8000, 6000, 1000, null]);

    const todos = montarRelatorio(PESSOAS, { ...p, situacao: "TODOS" }, nomes);
    expect(todos.linhas.map((l) => l[0])).toEqual(["Ana", "Bruna", "Carlos"]);
    expect(todos.linhas[2].slice(3, 5)).toEqual([null, null]);
    expect(montarRelatorio(PESSOAS, { ...p, situacao: "DESLIGADOS" }).linhas.map((l) => l[0])).toEqual(["Carlos"]);
    expect(montarRelatorio(PESSOAS, { ...p, situacao: "TODOS", soComCalculo: true }).pessoas).toBe(2);
    expect(montarRelatorio(PESSOAS, { ...p, categoria: "103" }).linhas.map((l) => l[0])).toEqual(["Ana"]);
    expect(montarRelatorio(PESSOAS, { ...p, centroDeCusto: "cc1" }).linhas.map((l) => l[0])).toEqual(["Bruna"]);
    expect(montarRelatorio(PESSOAS, { ...p, funcao: "f2" }).linhas.map((l) => l[0])).toEqual(["Ana"]);
    expect(montarRelatorio(PESSOAS, { ...p, departamento: "fáb" }).linhas.map((l) => l[0])).toEqual(["Ana"]);
    expect(montarRelatorio(PESSOAS, { ...p, admitidosDe: "2027-01-01" }).linhas.map((l) => l[0])).toEqual(["Ana"]);
    expect(montarRelatorio(PESSOAS, { ...p, admitidosAte: "2026-12-31" }).linhas.map((l) => l[0])).toEqual(["Bruna"]);
    // Ordem pela coluna escolhida.
    expect(montarRelatorio(PESSOAS, { ...p, ordem: "salario" }).linhas.map((l) => l[0])).toEqual(["Bruna", "Ana"]);
  });

  it("omite o total de salários com unidades diferentes na prévia e no Excel", async () => {
    const pedido = lerPedido({ col: ["nome", "salario", "liquido"] });
    const horista = pessoa("Diego", { vinculo: { ...pessoa("x").vinculo!, tipoSalario: "HORISTA", salario: 9.8 } });
    const pessoas = [...PESSOAS, horista];
    const relatorio = montarRelatorio(pessoas, pedido);
    expect(relatorio.linhas.at(-1)).toEqual(["Diego", 9.8, 3000]);
    expect(totaisDoRelatorio(relatorio)).toEqual([null, null, 9000]);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await planilhaDoRelatorio("Teste", [], relatorio)) as unknown as ArrayBuffer);
    const total = wb.getWorksheet("Relatório")!.lastRow!;
    expect(total.getCell(2).value).toBeNull();
    expect(total.getCell(3).value).toBe(9000);
    expect(totaisDoRelatorio(montarRelatorio(pessoas, { ...pedido, categoria: "103" }))).toEqual([null, 5000, 3000]);
  });

  it("descreve os filtros", () => {
    const p = lerPedido({ sit: "DESLIGADOS", cc: "cc1", dep: "Vendas", adDe: "2026-01-01", adAte: "2026-12-31", calc: "1" });
    expect(descreverFiltros(p, { centroDeCusto: "Loja", competencia: "Junho/2027" })).toEqual([
      "Colaboradores desligados",
      "Competência do cálculo: Junho/2027",
      "Centro de custo: Loja",
      'Departamento contém "Vendas"',
      "Admitidos de 01/01/2026 até 31/12/2026",
      "Só quem tem cálculo na competência",
    ]);
  });

  it("a planilha traz as colunas escolhidas, só quem passa no filtro, datas como data e o total", async () => {
    const p = lerPedido({ col: ["nome", "admissao", "salario"], cat: "101", sit: "TODOS" });
    const r = montarRelatorio(PESSOAS, p);
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load((await planilhaDoRelatorio("Relatório · Teste", descreverFiltros(p), r)) as unknown as ArrayBuffer);
    const ws = wb.getWorksheet("Relatório")!;
    expect(ws.getRow(2).getCell(1).value).toBe("Colaboradores ativos e desligados · Categoria 101");
    expect(ws.getRow(5).values).toEqual([undefined, "Nome", "Admissão", "Salário"]);
    expect(ws.getRow(6).getCell(1).value).toBe("Bruna");
    expect(ws.getRow(6).getCell(2).value).toEqual(new Date("2026-02-01T00:00:00Z"));
    expect(ws.getRow(6).getCell(2).numFmt).toBe("dd/mm/yyyy");
    expect(ws.getRow(7).getCell(1).value).toBe("Carlos");
    expect(ws.getRow(8).getCell(1).value).toBe("Total");
    expect(ws.getRow(8).getCell(3).value).toBe(6000);
  });
});

describe("relatório montado com o salário restrito (BUG-1273)", () => {
  it("tira as colunas em dinheiro e as rubricas; sem nenhuma, fica o padrão sem o salário", async () => {
    const { pedidoSemValores, COLUNAS_SEM_VALORES, ehColunaDeValor } = await import("./relatorioMontado");
    const pedido = lerPedido({ col: ["nome", "salario", "liquido", "r:1000", "cargo"], ordem: "salario" });
    const sem = pedidoSemValores(pedido);
    expect(sem.colunas).toEqual(["nome", "cargo"]);
    expect(sem.ordem).toBeNull();
    expect(pedidoSemValores(lerPedido({ col: ["salario", "r:1000"] })).colunas).toEqual(["nome", "admissao", "cargo"]);
    expect(pedidoSemValores(lerPedido({})).colunas).toEqual(["nome", "admissao", "cargo"]);
    expect(COLUNAS_SEM_VALORES.some((c) => ehColunaDeValor(c.chave))).toBe(false);
    expect(COLUNAS_SEM_VALORES.map((c) => c.chave)).toContain("horasMensais");
  });
});
