import { describe, expect, it } from "vitest";
import { cpfConfere, lerData, MODELO_DE_CADASTROS, MODELO_DE_LANCAMENTOS, preverCadastros, preverLancamentos, tabelaDoTexto, textoDaCelula } from "./importacaoPorPlanilha";
import type { RubricaParaImportar } from "./importacaoDeEventos";

const rubrica = (id: string, codigo: string, nome: string, papel: RubricaParaImportar["papel"], lancamento: RubricaParaImportar["lancamento"], tipo: RubricaParaImportar["tipo"] = "PROVENTO"): RubricaParaImportar => ({ id, codigo, nome, tipo, papel, lancamento, ativa: true });
const RUBRICAS = [rubrica("r2", "1100", "Horas extras 50%", "HE50", "HORAS"), rubrica("r9", "1020", "Comissões", null, "VALOR"), rubrica("r50", "5060", "Faltas", "FALTA", "DIAS", "DESCONTO"), rubrica("r53", "5180", "INSS", "INSS", "VALOR", "DESCONTO")];
const PESSOAS = [
  { id: "p1", nome: "Joana Ribeiro", cpf: "123.456.789-09", matricula: "15" },
  { id: "p2", nome: "Carlos Lima", cpf: "529.982.247-25", matricula: null },
];

describe("importação por planilha (funcionalidade-860)", () => {
  it("lê CSV com ; ou , e aspas, e o colado do Excel", () => {
    expect(tabelaDoTexto("CPF;Rubrica;Valor\n123;009;\"1.250,00\"")).toEqual([["CPF", "Rubrica", "Valor"], ["123", "009", "1.250,00"]]);
    expect(tabelaDoTexto("a,b\n\"x, y\",z")).toEqual([["a", "b"], ["x, y", "z"]]);
    expect(tabelaDoTexto("a\tb\n1\t2\n\n")).toEqual([["a", "b"], ["1", "2"]]);
    expect(textoDaCelula(new Date("2027-03-01T00:00:00Z"))).toBe("2027-03-01");
    expect(textoDaCelula(10.5)).toBe("10,5");
    expect(textoDaCelula({ result: 7 })).toBe("7");
    expect(lerData("01/03/2027")).toBe("2027-03-01");
    expect(lerData("31/02/2027")).toBeNull();
    expect(lerData("2027-03-01")).toBe("2027-03-01");
  });

  it("formato de linhas: casa pessoa por CPF, matrícula ou nome; quantidade ou valor pela rubrica; soma repetidos", () => {
    const t = tabelaDoTexto(
      ["CPF;Matrícula;Nome;Rubrica;Quantidade;Valor", "12345678909;;;1100;10:30;", ";15;;1020;;250,00", ";;Carlos Lima;5060;1;", ";;Carlos Lima;5060;2;", "99999999999;;;1100;1;", "12345678909;;;777;1;", "12345678909;;;5180;;10", ";15;;1100;;"].join("\n")
    );
    const p = preverLancamentos(t, RUBRICAS, PESSOAS);
    expect(p.formato).toBe("LINHAS");
    expect(p.eventos).toEqual([
      { personId: "p1", rubricaId: "r2", quantidade: 10.5, valor: null },
      { personId: "p1", rubricaId: "r9", quantidade: null, valor: 250 },
      { personId: "p2", rubricaId: "r50", quantidade: 3, valor: null },
    ]);
    const problemas = p.linhas.filter((l) => l.problema).map((l) => [l.linha, l.problema]);
    expect(problemas).toEqual([
      [6, "Colaborador não encontrado nesta empresa (com contrato no DP)."],
      [7, "Rubrica não encontrada ou que não se lança no mês."],
      [8, "Rubrica não encontrada ou que não se lança no mês."],
      [9, "Informe a quantidade (horas)."],
    ]);
  });

  it("sem a coluna Rubrica, vale o formato largo de sempre", () => {
    const p = preverLancamentos(tabelaDoTexto("Nome\tCPF\tHE 50%\tComissões\tBônus X\nJoana Ribeiro\t123.456.789-09\t10:30\t250,00\t1"), RUBRICAS, PESSOAS);
    expect(p.formato).toBe("COLUNAS");
    expect(p.eventos).toHaveLength(2);
    expect(p.linhas.some((l) => l.rubrica === "Bônus X" && l.problema)).toBe(true);
  });

  it("cadastros: confere CPF, datas, salário e os que já existem", () => {
    expect(cpfConfere("529.982.247-25")).toBe(true);
    expect(cpfConfere("111.111.111-11")).toBe(false);
    const t = tabelaDoTexto(
      [
        MODELO_DE_CADASTROS.colunas.join(";"),
        MODELO_DE_CADASTROS.exemplos[0].join(";"),
        "Fulano de Tal;123.456.789-09;;01/03/2027;;2000;;;;;;;",
        "Sem CPF;111.111.111-11;;01/03/2027;;2000;;;;;;;",
        "Data ruim;111.444.777-35;;31/02/2027;;2000;;;;;;;",
        "Repetida;529.982.247-25;;01/03/2027;;2000;;;;;;;",
        "Horista Um;111.444.777-35;;02/03/2027;;15,50;;Horista;180;;;;",
      ].join("\n")
    );
    const linhas = preverCadastros(t, new Map([["12345678909", "Joana Ribeiro"]]));
    expect(linhas.map((l) => l.problema)).toEqual([null, "CPF já cadastrado (Joana Ribeiro).", "CPF inválido.", "Admissão: use DD/MM/AAAA.", "CPF repetido na planilha.", null]);
    expect(linhas[0].cadastro).toMatchObject({ nome: "Maria da Silva", cpf: "52998224725", nascimento: "1990-05-10", admissao: "2027-03-01", salario: 2300, categoria: "101", tipoSalario: "MENSAL", horasMensais: 220, dependentesIrrf: 1 });
    expect(linhas[5].cadastro).toMatchObject({ tipoSalario: "HORISTA", horasMensais: 180, salario: 15.5 });
    expect(preverCadastros(tabelaDoTexto("Nome;CPF\nX;1"), new Map())[0].problema).toMatch(/cabeçalho/);
  });

  it("os modelos têm as colunas que a leitura entende", () => {
    const l = preverLancamentos(tabelaDoTexto([MODELO_DE_LANCAMENTOS.colunas, ...MODELO_DE_LANCAMENTOS.exemplos].map((x) => x.join(";")).join("\n")), RUBRICAS, PESSOAS);
    expect(l.formato).toBe("LINHAS");
    expect(l.eventos.length).toBeGreaterThanOrEqual(2);
  });
});

describe("o arquivo da importação (funcionalidade-860)", () => {
  it("lê o .xlsx (datas, números e texto) e o CSV em Windows-1252", async () => {
    const ExcelJS = (await import("exceljs")).default;
    const { tabelaDoArquivo } = await import("./importacaoPorPlanilhaArquivo");
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("Lançamentos");
    ws.addRow(["CPF", "Rubrica", "Quantidade", "Valor", "Admissão"]);
    ws.addRow(["123.456.789-09", "009", null, 250.5, new Date(Date.UTC(2027, 2, 1))]);
    const t = await tabelaDoArquivo("planilha.xlsx", Buffer.from(await wb.xlsx.writeBuffer()));
    expect(t).toEqual([["CPF", "Rubrica", "Quantidade", "Valor", "Admissão"], ["123.456.789-09", "009", "", "250,5", "2027-03-01"]]);
    const latin1 = Buffer.from([0x4e, 0x6f, 0x6d, 0x65, 0x3b, 0x53, 0x61, 0x6c, 0xe1, 0x72, 0x69, 0x6f, 0x0a, 0x4a, 0x6f, 0xe3, 0x6f, 0x3b, 0x31]);
    expect(await tabelaDoArquivo("x.csv", latin1)).toEqual([["Nome", "Salário"], ["João", "1"]]);
    expect(await tabelaDoArquivo("x.pdf", Buffer.from("a"))).toMatch(/xlsx/);
  });
});
