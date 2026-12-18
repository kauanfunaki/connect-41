import { describe, expect, it } from "vitest";
import { arquivoDaEcd, conferirEcd, dataDaEcd, naturezaDaEcd, qualificacaoDoResponsavel, registrosDaEcd, saldosMensais, valorDaEcd, type ContaDaEcd, type EntradaDaEcd, type LoteDaEcd } from "./ecd";
import { gruposDeResultado } from "./encerramento";

// Empresa fictícia, plano pequeno: caixa, estoque, fornecedores, capital, lucros, vendas e custo.
const conta = (id: string, classificacao: string, descricao: string, analitica = true, referencial: string | null = null): ContaDaEcd => ({ id, classificacao, descricao, analitica, nivel: classificacao.split(".").length, referencial });
const contas: ContaDaEcd[] = [
  conta("a", "1", "ATIVO", false),
  conta("ac", "1.1", "ATIVO CIRCULANTE", false),
  conta("cx", "1.1.01", "Caixa", true, "1.01.01.01.01"),
  conta("p", "2", "PASSIVO", false),
  conta("pl", "2.3", "PATRIMÔNIO LÍQUIDO", false),
  conta("cap", "2.3.01", "Capital social", true, "2.03.01.01.01"),
  conta("lucros", "2.3.02", "Lucros acumulados", true, "2.03.04.01.01"),
  conta("r", "3", "RECEITAS", false),
  conta("vendas", "3.1.01", "Vendas de mercadorias", true, "3.01.01.01.01"),
  conta("d", "4", "CUSTOS E DESPESAS", false),
  conta("cmv", "4.1.01", "Custo das mercadorias vendidas", true, null),
];
const lote = (numero: string, dataKey: string, partidas: [string, "D" | "C", number][], encerramento = false): LoteDaEcd => ({
  numero, dataKey, encerramento, partidas: partidas.map(([contaId, natureza, centavos]) => ({ contaId, natureza, centavos, historico: `Lote ${numero} | teste` })),
});
const lotes: LoteDaEcd[] = [
  lote("1", "2026-01-10", [["cx", "D", 50000], ["vendas", "C", 50000]]),
  lote("2", "2026-02-05", [["cmv", "D", 20000], ["cx", "C", 20000]]),
  lote("3", "2026-12-31", [["vendas", "D", 50000], ["cmv", "C", 20000], ["lucros", "C", 30000]], true),
];
const entrada = (mudar: Partial<EntradaDaEcd> = {}): EntradaDaEcd => ({
  ano: 2026, numeroLivro: 3, planoReferencial: "2",
  empresa: { nome: "Empresa Teste Ltda", cnpj: "00.000.000/0001-91", uf: "SP", ie: "", codMunicipio: "3550308", im: "", nire: "35200000000", dataArquivamento: "2020-05-04", cidade: "São Paulo" },
  contas, saldosIniciais: new Map([["cx", 100000], ["cap", -100000]]), lotes, resultadoAnterior: new Map(),
  signatarios: [
    { nome: "Contadora Teste", cpf: "00000000191", qualificacao: "Contador", codigo: "900", crc: "SP000000O0", ufCrc: "SP", email: "", fone: "", responsavelLegal: false },
    { nome: "Responsável Teste", cpf: "00000000272", qualificacao: "Sócio administrador", codigo: "205", crc: "", ufCrc: "", email: "", fone: "", responsavelLegal: true },
  ],
  gruposDeResultado: gruposDeResultado(null), mesesAbertos: [],
  ...mudar,
});

const doRegistro = (linhas: string[], reg: string) => linhas.filter((l) => l.startsWith(`|${reg}|`)).map((l) => l.slice(1, -1).split("|"));

describe("formatação da ECD", () => {
  it("valor com vírgula sem milhar, data DDMMAAAA", () => {
    expect(valorDaEcd(123456)).toBe("1234,56");
    expect(valorDaEcd(-5)).toBe("0,05");
    expect(valorDaEcd(0)).toBe("0,00");
    expect(dataDaEcd("2026-03-31")).toBe("31032026");
  });

  it("natureza pelo grupo, PL pela descrição de cima e resultado pelos grupos", () => {
    const porCls = new Map(contas.map((c) => [c.classificacao, c]));
    const g = gruposDeResultado(null);
    expect(naturezaDaEcd(contas[2], porCls, g)).toBe("01");
    expect(naturezaDaEcd({ classificacao: "2.1.01", descricao: "Fornecedores" }, porCls, g)).toBe("02");
    expect(naturezaDaEcd(contas[5], porCls, g)).toBe("03");
    expect(naturezaDaEcd(contas[8], porCls, g)).toBe("04");
    expect(naturezaDaEcd({ classificacao: "9.1", descricao: "Contas de compensação" }, porCls, g)).toBe("05");
  });
});

describe("registros da ECD de um caso pequeno", () => {
  const { linhas, contagem } = registrosDaEcd(entrada());

  it("abre e fecha os blocos na ordem e conta as linhas", () => {
    expect(linhas[0]).toBe("|0000|LECD|01012026|31122026|Empresa Teste Ltda|00000000000191|SP||3550308|||0|1|0||0|0||N|N|0|0|2|");
    expect(linhas.at(-1)).toBe(`|9999|${linhas.length}|`);
    expect(doRegistro(linhas, "0990")[0][1]).toBe(String(linhas.filter((l) => l.startsWith("|0")).length));
    expect(doRegistro(linhas, "I990")[0][1]).toBe(String(linhas.filter((l) => l.startsWith("|I")).length));
    expect(doRegistro(linhas, "J990")[0][1]).toBe(String(linhas.filter((l) => l.startsWith("|J")).length));
    expect(doRegistro(linhas, "9990")[0][1]).toBe(String(linhas.filter((l) => l.startsWith("|9")).length));
    expect(doRegistro(linhas, "I030")[0][4]).toBe(String(linhas.length));
    expect(doRegistro(linhas, "J900")[0][5]).toBe(String(linhas.length));
  });

  it("o bloco 9 bate com a contagem real de cada registro", () => {
    const reais = new Map<string, number>();
    for (const l of linhas) reais.set(l.slice(1, 5), (reais.get(l.slice(1, 5)) ?? 0) + 1);
    const nove = doRegistro(linhas, "9900");
    expect(nove.length).toBe(reais.size);
    for (const [, reg, qtd] of nove) expect(Number(qtd)).toBe(reais.get(reg));
    expect(contagem.find((c) => c.registro === "I250")?.quantidade).toBe(7);
  });

  it("plano com referencial só nas analíticas mapeadas e conta de cima que existe", () => {
    const i050 = doRegistro(linhas, "I050");
    expect(i050.map((r) => r[5])).toEqual(["1", "1.1", "1.1.01", "2", "2.3", "2.3.01", "2.3.02", "3", "3.1.01", "4", "4.1.01"]);
    expect(i050.find((r) => r[5] === "3.1.01")).toEqual(["I050", "01012026", "04", "A", "3", "3.1.01", "3.1", "Vendas de mercadorias"]);
    expect(doRegistro(linhas, "I051").map((r) => r[2])).toEqual(["1.01.01.01.01", "2.03.01.01.01", "2.03.04.01.01", "3.01.01.01.01"]);
    expect(linhas.indexOf("|I051||1.01.01.01.01|")).toBe(linhas.indexOf("|I050|01012026|01|A|3|1.1.01|1.1|Caixa|") + 1);
  });

  it("saldos mensais com o encerramento junto, e o I355 antes dele", () => {
    expect(linhas).toContain("|I155|1.1.01||1000,00|D|500,00|0,00|1500,00|D|");
    expect(linhas).toContain("|I155|2.3.01||1000,00|C|0,00|0,00|1000,00|C|");
    expect(linhas).toContain("|I155|3.1.01||500,00|C|500,00|0,00|0,00|D|");
    expect(doRegistro(linhas, "I150")).toHaveLength(12);
    expect(linhas).toContain("|I200|3|31122026|500,00|E||");
    expect(linhas).toContain("|I250|1.1.01||500,00|D|||Lote 1 teste||");
    expect(doRegistro(linhas, "I350")).toEqual([["I350", "31122026"]]);
    expect(doRegistro(linhas, "I355").map((r) => [r[1], r[3], r[4]])).toEqual([["3.1.01", "500,00", "C"], ["4.1.01", "200,00", "D"]]);
  });

  it("balanço fecha e a DRE sai antes do encerramento", () => {
    const j100 = doRegistro(linhas, "J100");
    expect(j100.find((r) => r[1] === "1")).toEqual(["J100", "1", "T", "1", "", "A", "ATIVO", "1000,00", "D", "1300,00", "D", ""]);
    expect(j100.find((r) => r[1] === "2.3.02")?.slice(2, 11)).toEqual(["D", "3", "2.3", "P", "Lucros acumulados", "0,00", "D", "300,00", "C"]);
    const j150 = doRegistro(linhas, "J150");
    expect(j150.map((r) => [r[2], r[3], r[4], r[5], r[9], r[10], r[11]])).toEqual([
      ["3", "T", "1", "", "500,00", "C", "R"],
      ["3.1.01", "D", "2", "3", "500,00", "C", "R"],
      ["4", "T", "1", "", "200,00", "D", "D"],
      ["4.1.01", "D", "2", "4", "200,00", "D", "D"],
    ]);
    expect(doRegistro(linhas, "I052").map((r) => r[2])).toEqual(["1.1.01", "2.3.01", "2.3.02", "3.1.01", "4.1.01"]);
    expect(doRegistro(linhas, "J930").map((r) => [r[4], r[11]])).toEqual([["900", "N"], ["205", "S"]]);
  });

  it("arquivo em ISO-8859-1 com CRLF", () => {
    const b = arquivoDaEcd(["|0000|São Paulo|", "|9999|2|"]);
    expect(b.toString("latin1")).toBe("|0000|São Paulo|\r\n|9999|2|\r\n");
    expect(b.indexOf(0xe3)).toBeGreaterThan(0);
  });
});

describe("conferência antes de baixar", () => {
  it("caso certo só avisa a conta sem referencial", () => {
    const p = conferirEcd(entrada());
    expect(p.filter((x) => x.tom === "erro")).toEqual([]);
    expect(p.find((x) => x.titulo.includes("sem conta referencial"))?.itens).toEqual(["4.1.01 Custo das mercadorias vendidas"]);
  });

  it("lote desbalanceado, mês aberto e balanço que não fecha impedem o arquivo", () => {
    const p = conferirEcd(entrada({ lotes: [...lotes.slice(0, 2), lote("9", "2026-03-01", [["cx", "D", 100], ["vendas", "C", 90]])], mesesAbertos: ["12/2026 na matriz"] }));
    const erros = p.filter((x) => x.tom === "erro").map((x) => x.titulo);
    expect(erros.some((t) => t.includes("débitos diferentes"))).toBe(true);
    expect(erros.some((t) => t.includes("meses do ano ainda abertos"))).toBe(true);
    expect(erros.some((t) => t.includes("balanço não fecha"))).toBe(true);
    expect(p.some((x) => x.titulo.includes("Nenhum zeramento"))).toBe(true);
  });

  it("sem contador e sem responsável, avisa o J930 em branco", () => {
    const p = conferirEcd(entrada({ signatarios: [] }));
    expect(p.find((x) => x.titulo.includes("J930"))?.itens).toHaveLength(2);
  });
});

describe("saldos mensais", () => {
  it("leva o saldo de um mês ao seguinte, mesmo sem movimento", () => {
    const s = saldosMensais(new Map([["cx", 100]]), [lote("1", "2026-03-02", [["cx", "D", 50], ["vendas", "C", 50]])]);
    expect(s.filter((x) => x.contaId === "cx")).toHaveLength(12);
    expect(s.find((x) => x.contaId === "cx" && x.mes === 4)).toMatchObject({ inicial: 150, final: 150 });
  });
});

describe("signatários", () => {
  it("qualificação do responsável pelo cargo", () => {
    expect(qualificacaoDoResponsavel("Sócio administrador").codigo).toBe("205");
    expect(qualificacaoDoResponsavel("Diretor").codigo).toBe("203");
    expect(qualificacaoDoResponsavel("Tesoureiro")).toEqual({ codigo: "999", qualificacao: "Tesoureiro" });
  });
});
