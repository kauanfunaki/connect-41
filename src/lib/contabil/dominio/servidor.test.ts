// A regra de substituição da importação da Domínio (FUN-1463): reimportar a mesma empresa, competência
// e tipo troca a anterior, numa transação, sem duplicar. O banco é um falso em memória com a cascata
// da chave estrangeira.

import { describe, expect, test, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({}) }));
import { centavosDoDecimal, decimalDeCentavos, gravarImportacao, ignoradasParaGuardar, type BancoDaImportacao, type DadosDaImportacao } from "./servidor";
import type { BalanceteLido, RazaoLido } from "./leitores";

type Linha = Record<string, unknown>;

function bancoFalso(opcoes: { falharNoLancamento?: boolean } = {}) {
  const tabelas = { imp: [] as Linha[], bal: [] as Linha[], conta: [] as Linha[], lanc: [] as Linha[] };
  let seq = 0;
  let transacoes = 0;
  const casa = (l: Linha, where: Record<string, unknown>) => Object.entries(where).every(([k, v]) => l[k] === v);
  const db: BancoDaImportacao = {
    async $transaction(fn) {
      transacoes++;
      const copia = structuredClone(tabelas);
      const tx = {
        dominioImportacao: {
          async deleteMany({ where }: { where: Record<string, unknown> }) {
            const sai = copia.imp.filter((l) => casa(l, where));
            const ids = new Set(sai.map((l) => l.id));
            copia.imp = copia.imp.filter((l) => !ids.has(l.id));
            // A cascata da chave estrangeira.
            copia.bal = copia.bal.filter((l) => !ids.has(l.importacaoId));
            copia.conta = copia.conta.filter((l) => !ids.has(l.importacaoId));
            copia.lanc = copia.lanc.filter((l) => !ids.has(l.importacaoId));
            return { count: sai.length };
          },
          async create({ data }: { data: Linha }) {
            const id = `imp-${++seq}`;
            const chave = ["tenantId", "companyId", "competencia", "tipo"];
            if (copia.imp.some((l) => chave.every((k) => l[k] === data[k]))) throw new Error("unique");
            copia.imp.push({ ...data, id });
            return { id };
          },
        },
        dominioBalanceteConta: { createMany: async ({ data }: { data: Linha[] }) => (copia.bal.push(...data), { count: data.length }) },
        dominioRazaoConta: { createMany: async ({ data }: { data: Linha[] }) => (copia.conta.push(...data), { count: data.length }) },
        dominioRazaoLancamento: {
          createMany: async ({ data }: { data: Linha[] }) => {
            if (opcoes.falharNoLancamento) throw new Error("falha no meio");
            copia.lanc.push(...data);
            return { count: data.length };
          },
        },
      };
      const r = await fn(tx as never);
      Object.assign(tabelas, copia);
      return r;
    },
  };
  return { db, tabelas, transacoes: () => transacoes };
}

const balancete = (saldo: number): BalanceteLido => ({
  contas: [
    { codigo: "5", classificacao: "1.1.1.01.001", descricao: "CAIXA", saldoAnterior: 0, debito: saldo, credito: 0, saldoAtual: saldo },
    { codigo: "7", classificacao: "3.1.1.01.001", descricao: "RECEITA", saldoAnterior: 0, debito: 0, credito: saldo, saldoAtual: -saldo },
  ],
  ignoradas: [{ onde: "linha 9", motivo: "sem código nem classificação de conta (título, total ou rodapé)" }],
  avisos: [],
  periodo: null,
});

const razao: RazaoLido = {
  contas: [{ codigo: "5", classificacao: "1.1.1.01.001", descricao: "CAIXA", saldoAnterior: 100000, totalDebito: 50000, totalCredito: 0 }],
  lancamentos: [{ contaCodigo: "5", data: "2026-03-05", lote: "12", historico: "VENDA", contrapartida: "7", debito: 50000, credito: 0, saldo: 150000 }],
  ignoradas: [],
  avisos: [],
  periodo: null,
};

const base = { tenantId: "t1", companyId: "c1", competencia: "2026-03", arquivoNome: "b.csv", formato: "csv", periodo: null, usuarioId: "u1" };
const doBalancete = (lido: BalanceteLido, mudar: Partial<typeof base> = {}): DadosDaImportacao => ({ ...base, ...mudar, tipo: "balancete", lido });

describe("gravarImportacao", () => {
  test("reimportar a mesma competência substitui, sem duplicar, numa transação por importação", async () => {
    const { db, tabelas, transacoes } = bancoFalso();
    const primeira = await gravarImportacao(db, doBalancete(balancete(1000)));
    expect(primeira).toMatchObject({ linhasLidas: 2, substituiu: false });
    const segunda = await gravarImportacao(db, doBalancete(balancete(2500)));
    expect(segunda.substituiu).toBe(true);
    expect(transacoes()).toBe(2);
    expect(tabelas.imp).toHaveLength(1);
    expect(tabelas.bal).toHaveLength(2);
    expect(tabelas.bal.every((l) => l.importacaoId === segunda.id)).toBe(true);
    expect(tabelas.bal.map((l) => l.saldoAtual)).toEqual(["25.00", "-25.00"]);
    expect(tabelas.imp[0]).toMatchObject({ linhasLidas: 2, importadoPorId: "u1", ignoradas: [{ onde: "linha 9", motivo: expect.any(String) }] });
  });

  test("outra competência, outra empresa e o razão não substituem o balancete", async () => {
    const { db, tabelas } = bancoFalso();
    await gravarImportacao(db, doBalancete(balancete(1000)));
    await gravarImportacao(db, doBalancete(balancete(1000), { competencia: "2026-04" }));
    await gravarImportacao(db, doBalancete(balancete(1000), { companyId: "c2" }));
    await gravarImportacao(db, { ...base, tipo: "razao", lido: razao });
    expect(tabelas.imp).toHaveLength(4);
    expect(tabelas.bal).toHaveLength(6);
    expect(tabelas.conta).toHaveLength(1);
    expect(tabelas.lanc).toEqual([expect.objectContaining({ contaCodigo: "5", debito: "500.00", credito: "0.00", saldo: "1500.00", data: new Date("2026-03-05T00:00:00.000Z") })]);
  });

  test("falha no meio da gravação deixa a importação anterior como estava", async () => {
    const { db, tabelas } = bancoFalso();
    await gravarImportacao(db, { ...base, tipo: "razao", lido: razao });
    const antes = structuredClone(tabelas);
    const quebrado = bancoFalso({ falharNoLancamento: true });
    Object.assign(quebrado.tabelas, structuredClone(antes));
    await expect(gravarImportacao(quebrado.db, { ...base, tipo: "razao", lido: razao })).rejects.toThrow("falha no meio");
    expect(quebrado.tabelas).toEqual(antes);
  });
});

describe("dinheiro e ignoradas", () => {
  test("centavos ↔ Decimal(15,2) sem ponto flutuante", () => {
    expect(decimalDeCentavos(123456)).toBe("1234.56");
    expect(decimalDeCentavos(-5)).toBe("-0.05");
    expect(decimalDeCentavos(0)).toBe("0.00");
    expect(centavosDoDecimal("1234.56")).toBe(123456);
    expect(centavosDoDecimal("-0.05")).toBe(-5);
    expect(centavosDoDecimal("12")).toBe(1200);
    expect(centavosDoDecimal("9999999999999.99")).toBe(999999999999999);
  });

  test("guarda as 200 primeiras ignoradas e conta o resto", () => {
    expect(ignoradasParaGuardar([])).toBeNull();
    const muitas = Array.from({ length: 205 }, (_, i) => ({ onde: `linha ${i}`, motivo: "x" }));
    const guardadas = ignoradasParaGuardar(muitas)!;
    expect(guardadas).toHaveLength(201);
    expect(guardadas[200]).toEqual({ onde: "e mais", motivo: "5 linhas ignoradas" });
  });
});
