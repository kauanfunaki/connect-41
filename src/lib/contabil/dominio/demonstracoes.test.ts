// As demonstrações do balancete da Domínio (FUN-1467), com um plano fictício pequeno e números
// redondos: as somas das sintéticas, o mapeamento para o Balanço e a DRE, a análise vertical e a
// horizontal, a DFC e a DLPA.

import { describe, expect, test } from "vitest";
import {
  balanceteComSinteticas,
  compararClassificacao,
  montarBalanco,
  montarDemonstracoes,
  montarDfc,
  montarDlpa,
  montarDre,
  porcentagem,
  valorDaDemonstracao,
  variacao,
} from "./demonstracoes";
import { linhaDaConta, linhaPeloNome } from "./mapeamento";
import type { ContaDoBalancete } from "./regras";

const R = 100; // um real em centavos

/** Conta com saldo anterior e atual; débito e crédito do mês saem da diferença. */
function conta(classificacao: string, descricao: string, anterior: number, atual: number): ContaDoBalancete {
  const d = (atual - anterior) * R;
  return { codigo: null, classificacao, descricao, saldoAnterior: anterior * R, debito: Math.max(d, 0), credito: Math.max(-d, 0), saldoAtual: atual * R };
}

/** As analíticas do plano fictício (D +, C −). Começo fecha em zero; o fim também. */
const ANALITICAS: ContaDoBalancete[] = [
  conta("1.1.1.01", "Caixa", 1000, 2800),
  conta("1.1.2.01", "Clientes", 2000, 2500),
  conta("1.2.1.01", "Máquinas e equipamentos", 5000, 6000),
  conta("1.2.1.02", "(-) Depreciação acumulada", -500, -600),
  conta("2.1.1.01", "Fornecedores", -1500, -1800),
  conta("2.2.1.01", "Empréstimos de longo prazo", -2000, -2500),
  conta("2.3.1.01", "Capital social", -4000, -4000),
  conta("2.3.2.01", "Lucros acumulados", 0, 0),
  conta("3.1.1.01", "Receita de vendas", 0, -10000),
  conta("3.1.2.01", "ICMS sobre vendas", 0, 1000),
  conta("3.2.1.01", "Custo das mercadorias vendidas", 0, 4000),
  conta("3.3.1.01", "Salários", 0, 2000),
  conta("3.3.1.02", "Depreciação", 0, 100),
  conta("3.4.1.01", "Juros pagos", 0, 200),
  conta("3.5.1.01", "IRPJ", 0, 300),
];

/** Os nomes das sintéticas, como a Domínio escreve. */
const NOMES: Record<string, string> = {
  "1": "ATIVO",
  "1.1": "ATIVO CIRCULANTE",
  "1.1.1": "DISPONÍVEL",
  "1.1.2": "CLIENTES",
  "1.2": "ATIVO NÃO CIRCULANTE",
  "1.2.1": "IMOBILIZADO",
  "2": "PASSIVO",
  "2.1": "PASSIVO CIRCULANTE",
  "2.1.1": "FORNECEDORES",
  "2.2": "PASSIVO NÃO CIRCULANTE",
  "2.2.1": "EMPRÉSTIMOS",
  "2.3": "PATRIMÔNIO LÍQUIDO",
  "2.3.1": "CAPITAL SOCIAL",
  "2.3.2": "LUCROS OU PREJUÍZOS ACUMULADOS",
  "3": "CONTAS DE RESULTADO",
  "3.1": "RECEITAS",
  "3.1.1": "RECEITA BRUTA",
  "3.1.2": "(-) DEDUÇÕES DA RECEITA BRUTA",
  "3.2": "CUSTOS",
  "3.2.1": "CUSTO DAS VENDAS",
  "3.3": "DESPESAS OPERACIONAIS",
  "3.3.1": "DESPESAS ADMINISTRATIVAS",
  "3.4": "RESULTADO FINANCEIRO",
  "3.4.1": "DESPESAS FINANCEIRAS",
  "3.5": "PROVISÃO PARA IR E CSLL",
  "3.5.1": "IR E CSLL",
};

/** O balancete completo, com as sintéticas somadas como a Domínio exporta (na ordem do plano). */
function comSinteticasDoArquivo(analiticas = ANALITICAS): ContaDoBalancete[] {
  const sinteticas = Object.entries(NOMES).map(([classificacao, descricao]) => {
    const filhas = analiticas.filter((c) => c.classificacao.startsWith(classificacao + "."));
    const s = (k: "saldoAnterior" | "debito" | "credito" | "saldoAtual") => filhas.reduce((t, c) => t + c[k], 0);
    return { codigo: null, classificacao, descricao, saldoAnterior: s("saldoAnterior"), debito: s("debito"), credito: s("credito"), saldoAtual: s("saldoAtual") };
  });
  return [...sinteticas, ...analiticas].sort((a, b) => compararClassificacao(a.classificacao, b.classificacao));
}

const linha = (linhas: { chave: string; valor: number }[], chave: string) => linhas.find((l) => l.chave === chave)?.valor;

describe("balancete com sintéticas", () => {
  test("só analíticas: cria cada nível e soma todas as analíticas abaixo", () => {
    const b = balanceteComSinteticas(ANALITICAS);
    expect(b.trouxeSinteticas).toBe(false);
    const ac = b.contas.find((c) => c.chave === "1.1")!;
    expect(ac).toMatchObject({ criada: true, sintetica: true, nivel: 2, descricao: "Ativo circulante", saldoAnterior: 3000 * R, saldoAtual: 5300 * R });
    expect(b.contas.find((c) => c.chave === "1")!.saldoAtual).toBe(10700 * R);
    expect(b.contas.find((c) => c.chave === "1.1.1")!.descricao).toBe("Grupo 1.1.1");
    // 1, 1.1, 1.1.1, 1.1.2, 1.2, 1.2.1, 2, 2.1, 2.1.1, 2.2, 2.2.1, 2.3, 2.3.1, 2.3.2, 3, 3.1..3.5 e os seus terceiros níveis
    expect(b.criadas).toBe(Object.keys(NOMES).length);
    // A sintética vem antes das filhas, na ordem do plano.
    const ordem = b.contas.map((c) => c.chave);
    // A chave é a classificação sem zero à esquerda ("1.1.1.01" → "1.1.1.1").
    expect(ordem.indexOf("1.1")).toBeLessThan(ordem.indexOf("1.1.1.1"));
    expect(ordem.indexOf("1.1.2.1")).toBeLessThan(ordem.indexOf("1.2"));
    expect(b.avisos).toEqual([]);
  });

  test("o arquivo já com as sintéticas: confere a soma e não duplica", () => {
    const b = balanceteComSinteticas(comSinteticasDoArquivo());
    expect(b.trouxeSinteticas).toBe(true);
    expect(b.criadas).toBe(0);
    expect(b.diferencas).toEqual([]);
    expect(b.contas).toHaveLength(Object.keys(NOMES).length + ANALITICAS.length);
  });

  test("sintética do arquivo que não bate vira diferença e aviso, e fica como veio", () => {
    const contas = comSinteticasDoArquivo().map((c) => (c.classificacao === "1.1" ? { ...c, saldoAtual: c.saldoAtual + 50 * R } : c));
    const b = balanceteComSinteticas(contas);
    expect(b.diferencas).toEqual([{ classificacao: "1.1", descricao: "ATIVO CIRCULANTE", campo: "saldoAtual", noArquivo: 5350 * R, soma: 5300 * R }]);
    expect(b.contas.find((c) => c.chave === "1.1")!.saldoAtual).toBe(5350 * R);
    expect(b.avisos.join(" ")).toMatch(/não bate com a soma/);
    // As demonstrações usam a soma das analíticas, não o valor errado do arquivo.
    expect(montarBalanco(b).totalAtivo).toBe(10700 * R);
  });

  test("zero à esquerda na classificação é o mesmo nível", () => {
    const b = balanceteComSinteticas([conta("1.01.001", "Caixa", 0, 10), conta("2.01.001", "Fornecedores", 0, -10)]);
    expect(b.contas.find((c) => c.chave === "1.1")!.saldoAtual).toBe(10 * R);
    expect(compararClassificacao("1.1.10", "1.1.9")).toBeGreaterThan(0);
  });

  test("balancete que não fecha e conta sem classificação viram aviso", () => {
    const b = balanceteComSinteticas([conta("1.1.1", "Caixa", 0, 10), conta("", "Sem lugar", 0, 5)]);
    expect(b.avisos.join(" ")).toMatch(/sem classificação/);
    expect(b.avisos.join(" ")).toMatch(/não fecha/);
    expect(b.contas.at(-1)!.descricao).toBe("Sem lugar");
  });
});

describe("mapeamento para a DRE", () => {
  test("pelo nome da conta, e a ordem das regras decide o nome que serve a duas", () => {
    expect(linhaPeloNome("Receitas financeiras")).toBe("resultadoFinanceiro");
    expect(linhaPeloNome("(-) Deduções da receita bruta")).toBe("deducoes");
    expect(linhaPeloNome("Provisão para IRPJ")).toBe("irCsll");
    expect(linhaPeloNome("Custos e despesas")).toBe("custos");
    expect(linhaPeloNome("Despesas com vendas")).toBe("despesasOperacionais");
    expect(linhaPeloNome("Salários")).toBeNull();
  });

  test("sem nome que diga, o grupo mais próximo acima decide; o prefixo da empresa vence tudo", () => {
    expect(linhaDaConta("3.3.1.01", "Salários", ["DESPESAS ADMINISTRATIVAS", "DESPESAS OPERACIONAIS", "CONTAS DE RESULTADO"])).toBe("despesasOperacionais");
    expect(linhaDaConta("3.1.2.01", "ICMS", ["(-) DEDUÇÕES DA RECEITA BRUTA", "RECEITAS"])).toBe("deducoes");
    expect(linhaDaConta("9.1", "Algo", ["Outro grupo"])).toBe("semClassificacao");
    const mapa = { porPrefixo: [{ prefixo: "3.3", linha: "custos" as const }, { prefixo: "3.3.1", linha: "outrasOperacionais" as const }] };
    expect(linhaDaConta("3.3.1.01", "Despesa com aluguel", [], mapa)).toBe("outrasOperacionais");
    expect(linhaDaConta("3.3.2.01", "Despesa com aluguel", [], mapa)).toBe("custos");
  });
});

describe("Balanço e DRE", () => {
  const b = balanceteComSinteticas(comSinteticasDoArquivo());

  test("Balanço: grupos pelo plano padrão, resultado não encerrado no PL, total fecha", () => {
    const bp = montarBalanco(b);
    expect(linha(bp.ativo, "ativoCirculante")).toBe(5300 * R);
    expect(linha(bp.ativo, "ativoNaoCirculante")).toBe(5400 * R);
    expect(linha(bp.passivo, "passivoCirculante")).toBe(1800 * R);
    expect(linha(bp.passivo, "passivoNaoCirculante")).toBe(2500 * R);
    expect(linha(bp.passivo, "patrimonioLiquido")).toBe(6400 * R);
    expect(linha(bp.passivo, "resultadoNaoEncerrado")).toBe(2400 * R);
    expect(bp.totalAtivo).toBe(bp.totalPassivo);
    expect(bp.avisos).toEqual([]);
    // Subgrupos logo abaixo, com a soma.
    expect(linha(bp.ativo, "sub:1.1.1")).toBe(2800 * R);
    // Análise vertical sobre o total do lado.
    expect(bp.ativo.find((l) => l.chave === "ativoCirculante")!.av).toBe(porcentagem(5300, 10700));
    expect(bp.passivo.find((l) => l.chave === "totalPassivo")!.av).toBe(100);
  });

  test("o PL pelo nome quando o código não é o padrão", () => {
    const contas = comSinteticasDoArquivo().map((c) => (c.classificacao.startsWith("2.3") ? { ...c, classificacao: "2.4" + c.classificacao.slice(3) } : c));
    const bp = montarBalanco(balanceteComSinteticas(contas));
    expect(linha(bp.passivo, "patrimonioLiquido")).toBe(6400 * R);
    expect(linha(bp.passivo, "passivoNaoCirculante")).toBe(2500 * R);
  });

  test("DRE: linhas pelo nome, totais e análise vertical sobre a receita líquida", () => {
    const dre = montarDre(b);
    expect(linha(dre.linhas, "receitaBruta")).toBe(10000 * R);
    expect(linha(dre.linhas, "deducoes")).toBe(-1000 * R);
    expect(linha(dre.linhas, "receitaLiquida")).toBe(9000 * R);
    expect(linha(dre.linhas, "custos")).toBe(-4000 * R);
    expect(linha(dre.linhas, "lucroBruto")).toBe(5000 * R);
    expect(linha(dre.linhas, "despesasOperacionais")).toBe(-2100 * R);
    expect(linha(dre.linhas, "resultadoFinanceiro")).toBe(-200 * R);
    expect(linha(dre.linhas, "resultadoAntesDoIr")).toBe(2700 * R);
    expect(linha(dre.linhas, "irCsll")).toBe(-300 * R);
    expect(dre.lucroLiquido).toBe(2400 * R);
    expect(dre.linhas.find((l) => l.chave === "receitaLiquida")!.av).toBe(100);
    expect(dre.linhas.find((l) => l.chave === "lucroLiquido")!.av).toBe(26.7);
    expect(dre.avisos).toEqual([]);
  });

  test("conta de resultado sem nome que classifique entra antes do IR e avisa; o lucro não muda", () => {
    const contas = [...comSinteticasDoArquivo(ANALITICAS.filter((c) => c.classificacao !== "3.3.1.01")), conta("4.1.1", "Item avulso", 0, 2000)];
    const dre = montarDre(balanceteComSinteticas(contas));
    expect(linha(dre.linhas, "semClassificacao")).toBe(-2000 * R);
    expect(dre.lucroLiquido).toBe(2400 * R);
    expect(dre.avisos.join(" ")).toMatch(/sem linha na DRE/);
  });

  test("balancete com o resultado encerrado no período avisa", () => {
    const contas = ANALITICAS.map((c) => (c.classificacao.startsWith("3") ? { ...c, saldoAtual: 0, debito: 500 * R, credito: 500 * R } : c));
    expect(montarDre(balanceteComSinteticas(contas)).avisos.join(" ")).toMatch(/encerramento/);
  });
});

describe("análise horizontal", () => {
  test("variação contra a competência anterior importada", () => {
    expect(variacao(125, 100)).toBe(25);
    expect(variacao(-50, -100)).toBe(50);
    expect(variacao(10, 0)).toBeNull();
    expect(variacao(10, null)).toBeNull();
    const anterior = ANALITICAS.map((c) => (c.classificacao === "3.1.1.01" ? conta("3.1.1.01", "Receita de vendas", 0, -8000) : c));
    const d = montarDemonstracoes(comSinteticasDoArquivo(), { competencia: "2026-10", contas: comSinteticasDoArquivo(anterior) });
    expect(d.comparadoCom).toBe("2026-10");
    const rb = d.dre.linhas.find((l) => l.chave === "receitaBruta")!;
    expect(rb).toMatchObject({ valor: 10000 * R, anterior: 8000 * R, ah: 25 });
    // O Balanço compara o fim de cada competência.
    expect(d.balanco.ativo.find((l) => l.chave === "totalAtivo")!.ah).toBe(0);
  });

  test("sem anterior, nada de horizontal", () => {
    const d = montarDemonstracoes(ANALITICAS, null);
    expect(d.comparadoCom).toBeNull();
    expect(d.dre.linhas[0].ah).toBeUndefined();
  });
});

describe("DFC e DLPA", () => {
  test("DFC indireta: as três atividades dão a variação do caixa", () => {
    const b = balanceteComSinteticas(comSinteticasDoArquivo());
    const dfc = montarDfc(b, 2400 * R);
    if ("motivo" in dfc) throw new Error(dfc.motivo);
    expect(linha(dfc.linhas, "depreciacao")).toBe(100 * R);
    expect(linha(dfc.linhas, "ativosCirculantes")).toBe(-500 * R);
    expect(linha(dfc.linhas, "passivosCirculantes")).toBe(300 * R);
    expect(linha(dfc.linhas, "operacionais")).toBe(2300 * R);
    expect(linha(dfc.linhas, "investimentos")).toBe(-1000 * R);
    expect(linha(dfc.linhas, "financiamento")).toBe(500 * R);
    expect(linha(dfc.linhas, "variacaoDoCaixa")).toBe(1800 * R);
    expect(linha(dfc.linhas, "caixaNoInicio")).toBe(1000 * R);
    expect(linha(dfc.linhas, "caixaNoFim")).toBe(2800 * R);
    expect(dfc.avisos).toEqual([]);
  });

  test("DFC sem o grupo das disponibilidades ou sem saldo anterior mostra o motivo", () => {
    expect(montarDfc(balanceteComSinteticas(ANALITICAS), 0)).toMatchObject({ motivo: expect.stringMatching(/disponibilidades/) });
    const semComeco = ANALITICAS.map((c) => ({ ...c, saldoAnterior: 0 }));
    expect(montarDfc(balanceteComSinteticas(comSinteticasDoArquivo(semComeco)), 0)).toMatchObject({ motivo: expect.stringMatching(/saldo anterior/) });
  });

  test("DLPA: o resultado não encerrado é parte dos lucros acumulados", () => {
    const b = balanceteComSinteticas(comSinteticasDoArquivo());
    const dlpa = montarDlpa(b, 2400 * R);
    if ("motivo" in dlpa) throw new Error(dlpa.motivo);
    expect(dlpa.linhas.map((l) => [l.chave, l.valor])).toEqual([
      ["inicio", 0],
      ["lucro", 2400 * R],
      ["outras", 0],
      ["fim", 2400 * R],
    ]);
  });

  test("DLPA sem conta de lucros acumulados mostra o motivo", () => {
    const sem = ANALITICAS.filter((c) => c.classificacao !== "2.3.2.01");
    const nomes = comSinteticasDoArquivo(sem).filter((c) => !c.classificacao.startsWith("2.3.2"));
    expect(montarDlpa(balanceteComSinteticas(nomes), 0)).toMatchObject({ motivo: expect.stringMatching(/lucros ou prejuízos acumulados/) });
  });
});

test("valor das demonstrações: negativo entre parênteses", () => {
  expect(valorDaDemonstracao(-123456)).toBe("(1.234,56)");
  expect(valorDaDemonstracao(500)).toBe("5,00");
});
