import { describe, expect, it } from "vitest";
import { dec } from "@/lib/contabil-core/motor/decimal";
import type { FornecedorDoRazao, LancamentoDoRazao, RazaoDeFornecedores } from "@/lib/contabil-core/concilpro/leitor";
import { conciliarFornecedor, SENTIDO_FORNECEDOR, type LancamentoDaFifo } from "@/lib/contabil-core/concilpro/servico";
import { conciliarCliente, conciliarClientes } from "./clientes";

const l = (data: string, d: string, c: string, nf: string | null = null): LancamentoDoRazao => ({
  dataLancamento: `${data} 00:00:00`,
  lote: "",
  historico: nf ? `VENDA NF ${nf}` : "RECEBIMENTO",
  contaPartida: null,
  valorDebito: dec(d),
  valorCredito: dec(c),
  saldoAposLancamento: dec("0"),
  saldoTipo: "",
  tipoOperacao: "OUTRO",
  numeroNf: nf,
  cnpjHistorico: null,
  classificacaoIncerta: false,
  classificadoPorIa: false,
});

const cliente = (lancamentos: LancamentoDoRazao[], extra: Partial<FornecedorDoRazao> = {}): FornecedorDoRazao => ({
  codigoConta: "1120",
  contaContabil: "1.1.2.01",
  nomeFornecedor: "Cliente Exemplo",
  saldoAnterior: dec("0"),
  saldoAnteriorTipo: "",
  totalDebito: dec("0"),
  totalCredito: dec("0"),
  lancamentos,
  conciliacaoIa: [],
  resumoIa: new Map(),
  validacaoIa: new Map(),
  ...extra,
});

describe("conciliação de clientes (FIFO com o sentido trocado)", () => {
  it("o recebimento abate a venda mais antiga", () => {
    const r = conciliarCliente(cliente([l("2026-01-05", "100.00", "0", "1"), l("2026-01-10", "50.00", "0", "2"), l("2026-01-20", "0", "120.00")]));
    expect(r.saldoFinal).toBe(3000);
    expect(r.status).toBe("EM_ABERTO");
    expect(r.emAberto).toEqual([{ data: "2026-01-10", historico: "VENDA NF 2", documento: "2", valor: 5000, recebido: 2000, saldo: 3000, status: "PARCIAL" }]);
    expect(r.divergencias).toEqual([]);
  });

  it("recebido a mais vira adiantamento e abate a venda seguinte", () => {
    const r = conciliarCliente(cliente([l("2026-01-01", "0", "80.00"), l("2026-01-05", "100.00", "0", "1")]));
    expect(r.emAberto[0]).toMatchObject({ recebido: 8000, saldo: 2000 });
    expect(r.saldoFinal).toBe(2000);
  });

  it("aponta o saldo anterior sem título e o total declarado que não bate", () => {
    const r = conciliarCliente(
      cliente([l("2026-01-05", "100.00", "0", "1")], { saldoAnterior: dec("40.00"), saldoAnteriorTipo: "D", totalDebito: dec("90.00") }),
    );
    expect(r.saldoFinal).toBe(14000);
    expect(r.divergencias).toHaveLength(2);
  });

  it("saldo credor é recebido a mais", () => {
    const r = conciliarCliente(cliente([l("2026-01-05", "100.00", "0", "1"), l("2026-01-06", "0", "150.00")]));
    expect(r.status).toBe("ADIANTADO");
    expect(r.divergencias.some((d) => d.startsWith("Recebido a mais"))).toBe(true);
  });

  it("os totais do arquivo", () => {
    const razao: RazaoDeFornecedores = {
      hashArquivo: "h",
      empresa: "",
      cnpj: "",
      periodoInicio: "2026-01-01 00:00:00",
      periodoFim: "2026-01-31 00:00:00",
      totalFornecedores: 2,
      totalLancamentos: 3,
      fornecedores: [cliente([l("2026-01-05", "100.00", "0", "1")]), cliente([l("2026-01-05", "10.00", "0", "1"), l("2026-01-06", "0", "10.00")], { nomeFornecedor: "Outro" })],
    };
    const r = conciliarClientes(razao);
    expect(r.totais).toEqual({ aReceber: 10000, recebidoAMais: 0, comDivergencia: 0, titulosEmAberto: 1 });
    expect(r.periodo).toEqual({ inicio: "2026-01-01", fim: "2026-01-31" });
  });

  it("o sentido do fornecedor continua o padrão do ConcilPro", () => {
    const compra: LancamentoDaFifo = { ordem: 0, dataLancamento: "2026-01-01", tipoOperacao: "COMPRA", valorDebito: dec("0"), valorCredito: dec("100.00"), valorPagoParcial: null, valorSaldo: null, statusPagamento: null };
    const pagamento: LancamentoDaFifo = { ...compra, ordem: 1, dataLancamento: "2026-01-02", tipoOperacao: "PAGAMENTO", valorDebito: dec("100.00"), valorCredito: dec("0") };
    expect(conciliarFornecedor([compra, pagamento], SENTIDO_FORNECEDOR)).toEqual([0, 0]);
    expect(compra.statusPagamento).toBe("PAGO");
  });
});
