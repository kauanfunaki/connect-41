// A conciliação de clientes (18/12/2026, FUN-1471), no molde do ConcilPro de
// fornecedores: o Razão da conta de clientes, lido pelo mesmo leitor
// (`contabil-core/concilpro`), e o mesmo motor FIFO (`conciliarFornecedor`)
// com o sentido trocado — o título é a venda no débito, e o recebimento no
// crédito abate o título mais antigo em aberto. Puro: a rota lê o arquivo e
// entrega o Razão aqui.
//
// Premissas (o Contábil não respondeu; escolhido o padrão mais seguro):
// - Todo débito na conta do cliente é título (venda); todo crédito é baixa
//   (recebimento, devolução ou estorno abatem o título mais antigo do mesmo jeito).
// - O saldo anterior não vira título: a diferença entre o saldo da conta e a
//   soma dos títulos em aberto aparece como divergência, para o analista olhar.
// - Natureza devedora: saldo positivo é a receber; negativo é recebido a mais.

import { compara, deCentavos, ehZero, modulo, oposto, somaTodos, subtrai, centavosDoBanco, type Dec } from "@/lib/contabil-core/motor/decimal";
import { conciliarFornecedor, moeda, SENTIDO_CLIENTE, type LancamentoDaFifo } from "@/lib/contabil-core/concilpro/servico";
import type { FornecedorDoRazao, RazaoDeFornecedores } from "@/lib/contabil-core/concilpro/leitor";

const ZERO = deCentavos(BigInt(0));
const centavos = (d: Dec | null | undefined) => Number(centavosDoBanco(moeda(d ?? ZERO)));

export type TituloDoCliente = { data: string; historico: string; documento: string | null; valor: number; recebido: number; saldo: number; status: "RECEBIDO" | "PARCIAL" | "PENDENTE" };

export type ClienteConciliado = {
  conta: string;
  nome: string;
  saldoAnterior: number;
  totalDebito: number;
  totalCredito: number;
  /** Positivo: a receber; negativo: recebido a mais. */
  saldoFinal: number;
  status: "QUITADO" | "EM_ABERTO" | "ADIANTADO" | "SEM_MOVIMENTO";
  emAberto: TituloDoCliente[];
  titulos: number;
  divergencias: string[];
};

export type ResultadoDosClientes = {
  periodo: { inicio: string | null; fim: string | null };
  clientes: ClienteConciliado[];
  totais: { aReceber: number; recebidoAMais: number; comDivergencia: number; titulosEmAberto: number };
};

const reais = (c: number) => (c / 100).toFixed(2).replace(".", ",");

/** O saldo anterior com sinal na natureza devedora: D aumenta o que o cliente deve, C reduz. */
function aberturaDevedora(valor: Dec, tipo: string): Dec {
  const m = modulo(moeda(valor));
  return tipo.trim().toUpperCase() === "C" ? oposto(m) : m;
}

export function conciliarCliente(f: FornecedorDoRazao): ClienteConciliado {
  const lancs: (LancamentoDaFifo & { historico: string; documento: string | null })[] = f.lancamentos.map((l, ordem) => ({
    ordem,
    dataLancamento: l.dataLancamento,
    tipoOperacao: compara(l.valorDebito, ZERO) > 0 ? SENTIDO_CLIENTE.titulo : compara(l.valorCredito, ZERO) > 0 ? SENTIDO_CLIENTE.baixa : "OUTRO",
    valorDebito: l.valorDebito,
    valorCredito: l.valorCredito,
    valorPagoParcial: null,
    valorSaldo: null,
    statusPagamento: null,
    historico: l.historico,
    documento: l.numeroNf,
  }));
  conciliarFornecedor(lancs, SENTIDO_CLIENTE);

  const debitos = somaTodos(f.lancamentos.map((l) => l.valorDebito));
  const creditos = somaTodos(f.lancamentos.map((l) => l.valorCredito));
  const abertura = aberturaDevedora(f.saldoAnterior, f.saldoAnteriorTipo);
  const saldo = moeda(subtrai(somaTodos([abertura, debitos]), creditos));
  const vendas = lancs.filter((l) => l.tipoOperacao === SENTIDO_CLIENTE.titulo);
  const emAberto = vendas
    .filter((l) => compara(moeda(l.valorSaldo), ZERO) > 0)
    .map(
      (l): TituloDoCliente => ({
        data: l.dataLancamento.slice(0, 10),
        historico: l.historico,
        documento: l.documento,
        valor: centavos(l.valorDebito),
        recebido: centavos(l.valorPagoParcial),
        saldo: centavos(l.valorSaldo),
        status: l.statusPagamento === "PARCIAL" ? "PARCIAL" : "PENDENTE",
      }),
    );

  const divergencias: string[] = [];
  const declarados: [string, Dec, Dec][] = [
    ["débito", debitos, f.totalDebito],
    ["crédito", creditos, f.totalCredito],
  ];
  for (const [rotulo, calc, declarado] of declarados) {
    if (compara(declarado, ZERO) > 0 && Math.abs(centavos(calc) - centavos(declarado)) > 1) {
      divergencias.push(`Total de ${rotulo}: o Razão declara R$ ${reais(centavos(declarado))}, os lançamentos somam R$ ${reais(centavos(calc))}.`);
    }
  }
  const saldoFinal = centavos(saldo);
  const somaEmAberto = emAberto.reduce((s, t) => s + t.saldo, 0);
  // O que o FIFO não explica: saldo anterior sem detalhe, ou recebimento sem título (adiantamento).
  if (saldoFinal > 0 && Math.abs(saldoFinal - somaEmAberto) > 1) {
    divergencias.push(`O saldo da conta (R$ ${reais(saldoFinal)}) difere da soma dos títulos em aberto (R$ ${reais(somaEmAberto)}): confira o saldo anterior e os recebimentos sem título.`);
  }
  if (saldoFinal < 0) divergencias.push(`Recebido a mais: saldo credor de R$ ${reais(-saldoFinal)} na conta do cliente.`);

  const semMovimento = f.lancamentos.length === 0 && ehZero(abertura);
  const status = semMovimento ? "SEM_MOVIMENTO" : saldoFinal === 0 ? "QUITADO" : saldoFinal < 0 ? "ADIANTADO" : "EM_ABERTO";
  return {
    conta: f.codigoConta || f.contaContabil,
    nome: f.nomeFornecedor,
    saldoAnterior: centavos(abertura),
    totalDebito: centavos(debitos),
    totalCredito: centavos(creditos),
    saldoFinal,
    status,
    emAberto,
    titulos: vendas.length,
    divergencias,
  };
}

export function conciliarClientes(razao: RazaoDeFornecedores): ResultadoDosClientes {
  const clientes = razao.fornecedores.map(conciliarCliente).sort((a, b) => b.saldoFinal - a.saldoFinal || a.nome.localeCompare(b.nome, "pt-BR"));
  return {
    periodo: { inicio: razao.periodoInicio?.slice(0, 10) ?? null, fim: razao.periodoFim?.slice(0, 10) ?? null },
    clientes,
    totais: {
      aReceber: clientes.reduce((s, c) => s + Math.max(0, c.saldoFinal), 0),
      recebidoAMais: clientes.reduce((s, c) => s + Math.max(0, -c.saldoFinal), 0),
      comDivergencia: clientes.filter((c) => c.divergencias.length > 0).length,
      titulosEmAberto: clientes.reduce((s, c) => s + c.emAberto.length, 0),
    },
  };
}
