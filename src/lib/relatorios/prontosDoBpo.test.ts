import { existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  RELATORIOS_DO_BPO,
  abaDasParcelas,
  abaDoFaturamento,
  abaDoResumoDosPedidos,
  blocosDoFaturamento,
  blocosDosPedidos,
  cfopsPorExtenso,
  ehEntrada,
  filtrarParcelas,
  lerFiltrosDoFaturamento,
  lerFiltrosDosPedidos,
  lerParcelasGravadas,
  montarFaturamento,
  ordenarParcelas,
  paramsDoFaturamento,
  paramsDosPedidos,
  parcelasAFaturar,
  periodoPorExtenso,
  resumirPedidos,
  situacaoDoPedido,
  type NotaDoFaturamento,
  type PedidoAFaturar,
} from "./prontosDoBpo";

// Os relatórios prontos dos modelos do BPO (08/12/2026, MEL-1150). Tudo
// inventado: clientes, etapas, números de pedido e valores.

const HOJE = "2026-12-08";
const ETAPAS = new Map([
  ["10", "Orçamento"],
  ["20", "Venda efetivada"],
  ["50", "Em produção"],
]);

const pedido = (p: Partial<PedidoAFaturar> & { id: string }): PedidoAFaturar => ({
  numero: p.id.toUpperCase(),
  cliente: "Cliente Alfa",
  etapaCodigo: "20",
  inclusao: "2026-11-02",
  previsao: "2026-12-20",
  totalCentavos: 100000,
  parcelas: [{ vencimento: null, dias: 0, centavos: 100000 }],
  ...p,
});

describe("situação do pedido", () => {
  it("como o Omie: atrasado antes de hoje, previsto para hoje, aguardando depois ou sem previsão", () => {
    expect(situacaoDoPedido("2026-12-07", HOJE)).toBe("atrasado");
    expect(situacaoDoPedido(HOJE, HOJE)).toBe("hoje");
    expect(situacaoDoPedido("2026-12-09", HOJE)).toBe("aguardando");
    expect(situacaoDoPedido(null, HOJE)).toBe("aguardando");
  });
});

describe("parcelas a faturar", () => {
  it("uma linha por parcela, com o vencimento escrito ou a previsão mais os dias", () => {
    const linhas = parcelasAFaturar(
      [
        pedido({
          id: "p1",
          totalCentavos: 90000,
          parcelas: [
            { vencimento: "2026-12-28", dias: null, centavos: 30000 },
            { vencimento: null, dias: 30, centavos: 60000 },
          ],
        }),
      ],
      ETAPAS,
      HOJE
    );
    expect(linhas.map((l) => [l.parcela, l.vencimento, l.centavos])).toEqual([
      ["1/2", "2026-12-28", 30000],
      ["2/2", "2027-01-19", 60000],
    ]);
    expect(linhas[0]).toMatchObject({ etapa: "Venda efetivada", situacao: "aguardando", inclusao: "2026-11-02" });
  });

  it("sem parcela gravada, uma só do total; JSON estranho não derruba; etapa sem nome vai pelo código", () => {
    expect(lerParcelasGravadas("lixo")).toEqual([]);
    expect(lerParcelasGravadas([{ centavos: "10" }, null, { centavos: 500, vencimento: "31/12/2026", dias: 2.4 }])).toEqual([{ vencimento: null, dias: 2, centavos: 500 }]);
    const [l] = parcelasAFaturar([pedido({ id: "p2", etapaCodigo: "70", parcelas: null, totalCentavos: 1234 })], ETAPAS, HOJE);
    expect(l).toMatchObject({ parcela: "1/1", centavos: 1234, etapa: "Etapa 70", vencimento: "2026-12-20" });
    expect(parcelasAFaturar([pedido({ id: "p3", parcelas: [], totalCentavos: 0 })], ETAPAS, HOJE)).toEqual([]);
  });
});

describe("filtros dos pedidos", () => {
  it("lê o endereço, ignora o que não vale e põe o período em ordem; o endereço antigo por mês abre os meses inteiros (MEL-1291)", () => {
    expect(lerFiltrosDosPedidos({})).toEqual({ etapa: null, situacao: null, de: null, ate: null });
    expect(lerFiltrosDosPedidos({ etapa: "50", situacao: "atrasado", de: "2027-01", ate: "2026-11" })).toEqual({
      etapa: "50",
      situacao: "atrasado",
      de: "2026-11-01",
      ate: "2027-01-31",
    });
    expect(lerFiltrosDosPedidos({ de: "2026-12-05", ate: "2026-12-20" })).toMatchObject({ de: "2026-12-05", ate: "2026-12-20" });
    expect(lerFiltrosDosPedidos({ etapa: "<script>", situacao: "faturado", de: "2026-13" })).toEqual({ etapa: null, situacao: null, de: null, ate: null });
    expect(paramsDosPedidos({ etapa: "50", situacao: null, de: "2026-12-01", ate: "2026-12-31" }, "emp-1").toString()).toBe("empresa=emp-1&etapa=50&de=2026-12-01&ate=2026-12-31");
  });

  it("recorta pela etapa, pela situação e pelo dia da previsão; sem previsão sai quando há período", () => {
    const linhas = parcelasAFaturar(
      [
        pedido({ id: "a", etapaCodigo: "20", previsao: "2026-11-30" }),
        pedido({ id: "b", etapaCodigo: "50", previsao: "2026-12-20" }),
        pedido({ id: "c", etapaCodigo: "50", previsao: null }),
      ],
      ETAPAS,
      HOJE
    );
    const ids = (f: Parameters<typeof filtrarParcelas>[1]) => filtrarParcelas(linhas, f).map((l) => l.pedidoId);
    const nada = { etapa: null, situacao: null, de: null, ate: null };
    expect(ids(nada)).toEqual(["a", "b", "c"]);
    expect(ids({ ...nada, etapa: "50" })).toEqual(["b", "c"]);
    expect(ids({ ...nada, situacao: "atrasado" })).toEqual(["a"]);
    expect(ids({ ...nada, de: "2026-12-01", ate: "2026-12-31" })).toEqual(["b"]);
    expect(ids({ ...nada, de: "2026-12-01", ate: null })).toEqual(["b"]);
    // Por dia: a previsão de 20/12 fica fora de 01 a 19/12, e a de 30/11 entra no dia exato.
    expect(ids({ ...nada, de: "2026-12-01", ate: "2026-12-19" })).toEqual([]);
    expect(ids({ ...nada, de: "2026-11-30", ate: "2026-11-30" })).toEqual(["a"]);
  });
});

describe("ordem e resumo dos pedidos", () => {
  const linhas = ordenarParcelas(
    parcelasAFaturar(
      [
        pedido({ id: "z", cliente: "Cliente Beta", etapaCodigo: "50", previsao: "2027-01-10", totalCentavos: 50000, parcelas: [{ vencimento: null, dias: 0, centavos: 50000 }] }),
        pedido({
          id: "y",
          cliente: "Cliente Alfa",
          etapaCodigo: "50",
          previsao: "2026-12-20",
          totalCentavos: 30000,
          parcelas: [
            { vencimento: null, dias: 0, centavos: 10000 },
            { vencimento: null, dias: 30, centavos: 20000 },
          ],
        }),
        pedido({ id: "x", cliente: "Cliente Gama", etapaCodigo: "20", previsao: "2026-12-01", totalCentavos: 70000, parcelas: [{ vencimento: null, dias: 0, centavos: 70000 }] }),
        pedido({ id: "w", cliente: "Cliente Alfa", etapaCodigo: "20", previsao: null, totalCentavos: 5000, parcelas: [{ vencimento: null, dias: 0, centavos: 5000 }] }),
      ],
      ETAPAS,
      HOJE
    )
  );

  it("situação (atrasado primeiro), etapa pelo código, cliente, previsão", () => {
    expect(linhas.map((l) => `${l.pedidoId}${l.parcela}`)).toEqual(["x1/1", "w1/1", "y1/2", "y2/2", "z1/1"]);
  });

  it("o total, por situação e o quadro etapa × mês da previsão, com o pedido contado uma vez", () => {
    const r = resumirPedidos(linhas);
    expect(r.total).toEqual({ pedidos: 4, parcelas: 5, centavos: 155000 });
    expect(r.porSituacao).toEqual({ atrasado: { pedidos: 1, centavos: 70000 }, hoje: { pedidos: 0, centavos: 0 }, aguardando: { pedidos: 3, centavos: 85000 } });
    expect(r.meses).toEqual(["2026-12", "2027-01", null]);
    expect(r.porEtapa).toEqual([
      { codigo: "20", etapa: "Venda efetivada", pedidos: 2, valores: [70000, 0, 5000], centavos: 75000 },
      { codigo: "50", etapa: "Em produção", pedidos: 2, valores: [30000, 50000, 0], centavos: 80000 },
    ]);
    expect(r.totalPorMes).toEqual([100000, 50000, 5000]);
    // As colunas do quadro somam o total, como a aba de observações do modelo.
    expect(r.totalPorMes.reduce((s, v) => s + v, 0)).toBe(r.total.centavos);
  });

  it("vazio dá tudo zero", () => {
    const r = resumirPedidos([]);
    expect(r.total).toEqual({ pedidos: 0, parcelas: 0, centavos: 0 });
    expect(r.meses).toEqual([]);
    expect(r.porEtapa).toEqual([]);
  });

  it("o Excel: as parcelas com data e valor, e o quadro com uma coluna por mês", () => {
    const aba = abaDasParcelas(linhas);
    expect(aba.colunas.map((c) => c.nome)).toEqual([
      "Situação",
      "Etapa",
      "Cliente",
      "Pedido",
      "Parcela",
      "Data de inclusão",
      "Data de vencimento",
      "Previsão de faturamento",
      "Valor da parcela",
    ]);
    expect(aba.linhas[0]).toEqual(["Faturamento atrasado", "Venda efetivada", "Cliente Gama", "X", "1/1", "2026-11-02", "2026-12-01", "2026-12-01", 70000]);
    const quadro = abaDoResumoDosPedidos(resumirPedidos(linhas));
    expect(quadro.colunas.map((c) => c.nome)).toEqual(["Etapa", "Pedidos", "Dez/26", "Jan/27", "Sem previsão", "Total a faturar"]);
    expect(quadro.linhas[1]).toEqual(["Em produção", 2, 30000, 50000, 0, 80000]);
  });

  it("o PDF: os filtros, o quadro com o total e as parcelas com o total geral", () => {
    const blocos = blocosDosPedidos(linhas, resumirPedidos(linhas), [["Empresa", "Empresa Teste"]]);
    const tabelas = blocos.filter((b) => b.tipo === "tabela");
    expect(tabelas).toHaveLength(2);
    const ultima = tabelas[1]!.tipo === "tabela" ? tabelas[1]!.linhas.at(-1)! : null;
    expect(ultima?.negrito).toBe(true);
    expect(ultima?.celulas[0]).toBe("Total geral");
    expect(String(ultima?.celulas.at(-1))).toMatch(/1\.550,00$/);
  });
});

describe("faturamento do mês", () => {
  const nota = (n: Partial<NotaDoFaturamento> & { id: string }): NotaDoFaturamento => ({
    tipo: "NFE",
    numero: "100",
    serie: "1",
    emissao: "2026-11-10",
    cliente: "Cliente Alfa",
    cfops: "6101",
    situacao: "AUTORIZADA",
    centavos: 100000,
    ...n,
  });

  it("abre no mês passado, em dias; o período vem do endereço, em ordem, e o endereço antigo por mês ainda vale (MEL-1291)", () => {
    expect(lerFiltrosDoFaturamento({}, HOJE)).toEqual({ tipo: null, de: "2026-11-01", ate: "2026-11-30" });
    expect(lerFiltrosDoFaturamento({}, "2026-01-15")).toEqual({ tipo: null, de: "2025-12-01", ate: "2025-12-31" });
    expect(lerFiltrosDoFaturamento({ tipo: "NFSE", de: "2026-10", ate: "2026-09" }, HOJE)).toEqual({ tipo: "NFSE", de: "2026-09-01", ate: "2026-10-31" });
    expect(lerFiltrosDoFaturamento({ tipo: "CTE", ate: "2026-07" }, HOJE)).toEqual({ tipo: null, de: "2026-07-01", ate: "2026-07-31" });
    expect(lerFiltrosDoFaturamento({ de: "2026-11-10", ate: "2026-11-20" }, HOJE)).toEqual({ tipo: null, de: "2026-11-10", ate: "2026-11-20" });
    expect(paramsDoFaturamento({ tipo: null, de: "2026-11-01", ate: "2026-11-30" }, "emp-1").toString()).toBe("empresa=emp-1&de=2026-11-01&ate=2026-11-30");
  });

  it("entrada é o CFOP que começa por 1, 2 ou 3; sem CFOP é saída", () => {
    expect(ehEntrada("2949")).toBe(true);
    expect(ehEntrada("1202,5102")).toBe(true);
    expect(ehEntrada("5101,6101")).toBe(false);
    expect(ehEntrada(null)).toBe(false);
    expect(ehEntrada("")).toBe(false);
    expect(cfopsPorExtenso("5101,6114")).toBe("5.101, 6.114");
    expect(cfopsPorExtenso(null)).toBe("");
  });

  it("saídas menos entradas; a cancelada sai do total e da lista; em ordem de emissão", () => {
    const f = montarFaturamento([
      nota({ id: "n3", numero: "103", emissao: "2026-11-20", centavos: 250000 }),
      nota({ id: "n1", numero: "101", emissao: "2026-11-03", centavos: 100000 }),
      nota({ id: "n2", numero: "102", emissao: "2026-11-05", situacao: "CANCELADA" }),
      nota({ id: "d1", numero: "7", emissao: "2026-11-12", cfops: "2949", centavos: -40000 }),
      nota({ id: "s1", tipo: "NFSE", numero: "9", serie: null, emissao: "2026-11-12", cfops: null, centavos: null }),
    ]);
    expect(f.linhas.map((l) => l.id)).toEqual(["n1", "d1", "s1", "n3"]);
    expect(f.saidas).toEqual({ n: 3, centavos: 350000 });
    expect(f.entradas).toEqual({ n: 1, centavos: 40000 });
    expect(f.total).toBe(310000);
    expect(f.canceladas).toBe(1);
    expect(f.semValor).toBe(1);
    expect(f.linhas.find((l) => l.id === "d1")).toMatchObject({ entrada: true, centavosNoTotal: -40000 });
  });

  it("o Excel e o PDF levam a entrada em negativo e o total geral", () => {
    const f = montarFaturamento([nota({ id: "n1" }), nota({ id: "d1", numero: "7", emissao: "2026-11-25", cfops: "2949", centavos: 30000 })]);
    const aba = abaDoFaturamento(f);
    expect(aba.colunas.map((c) => c.nome)).toEqual(["Data de emissão", "Tipo", "Nota fiscal", "Cliente", "CFOP", "Operação", "Total da nota fiscal"]);
    expect(aba.linhas.map((l) => [l[5], l[6]])).toEqual([
      ["Saída", 100000],
      ["Entrada", -30000],
    ]);
    const blocos = blocosDoFaturamento(f, [["Empresa", "Empresa Teste"]]);
    const tabela = blocos.find((b) => b.tipo === "tabela");
    const total = tabela?.tipo === "tabela" ? tabela.linhas.at(-1) : null;
    expect(total?.celulas[0]).toBe("Total geral");
    expect(String(total?.celulas.at(-1))).toMatch(/700,00$/);
  });
});

describe("catálogo e período por extenso", () => {
  it("os cartões apontam para telas dos Relatórios, um por modelo", () => {
    expect(RELATORIOS_DO_BPO.map((r) => r.caminho)).toEqual([
      "/tabela-dinamica/pedidos-a-faturar",
      "/tabela-dinamica/faturamento-do-mes",
      "/tabela-dinamica/faturamento-das-notas",
      "/tabela-dinamica/compras-por-categoria",
      "/tabela-dinamica/notas-de-compra",
      "/tabela-dinamica/produtos-e-estoque",
    ]);
    // Compras por categoria (08/12/2026, módulo 5 do plano do BPO) na seção
    // própria; os três de 09/12/2026 (MEL-1291), cada um na sua.
    expect(RELATORIOS_DO_BPO.map((r) => r.secao)).toEqual(["vendas", "vendas", "vendas", "compras", "compras", "estoque"]);
  });

  it("todo cartão tem a tela e a exportação (rota sem page.tsx quebra a navegação)", () => {
    const raiz = path.resolve(__dirname, "../../app/(app)");
    for (const r of RELATORIOS_DO_BPO) {
      expect(existsSync(path.join(raiz, r.caminho, "page.tsx")), r.caminho).toBe(true);
      expect(existsSync(path.join(raiz, r.caminho, "exportar", "route.ts")), r.caminho).toBe(true);
    }
  });

  it("período por extenso", () => {
    expect(periodoPorExtenso(null, null, "Todos os meses")).toBe("Todos os meses");
    expect(periodoPorExtenso("2026-11", "2026-11", "")).toBe("Nov/26");
    expect(periodoPorExtenso("2026-11", null, "")).toBe("Nov/26 em diante");
    expect(periodoPorExtenso(null, "2026-11", "")).toBe("até Nov/26");
    expect(periodoPorExtenso("2026-10", "2026-11", "")).toBe("Out/26 a Nov/26");
  });
});
