import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { ItemDoRecebimento, Recebimento } from "@/lib/integracoes/omie/recebimentos";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: () => {}, replace: () => {}, refresh: () => {} }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/notas-a-receber",
}));
vi.mock("next/link", () => ({ default: (p: { href: string; children: React.ReactNode } & Record<string, unknown>) => React.createElement("a", p, p.children) }));
vi.mock("@/app/(app)/notas-a-receber/actions", () => ({ lerNotasDeNovo: vi.fn() }));

beforeAll(() => vi.stubGlobal("React", React));
afterAll(() => vi.unstubAllGlobals());

const { lerRecorteDasNotas, notasNaTela, resumoDasNotas } = await import("@/lib/integracoes/omie/recebimentos");
const { ResumoDasNotas, alertasDasNotas } = await import("./ResumoDasNotas");
const { ListaDasNotas } = await import("./ListaDasNotas");
const { NotaRecebida } = await import("./NotaRecebida");
const { SelosDaNota } = await import("./SelosDaNota");
const { hrefDasNotas, cfopBr } = await import("./formato");
const { AtualizarNotasDoOmie } = await import("../AtualizarNotasDoOmie");

// As telas das Notas a receber (08/12/2026, módulo 5 do plano do BPO), com dados fictícios.

const item = (extra: Partial<ItemDoRecebimento> = {}): ItemDoRecebimento => ({
  id: "1",
  sequencia: 1,
  produtoId: "P1",
  codigo: "CH-3MM",
  descricao: "Chapa de aço 3 mm",
  ncm: "72085200",
  cfop: "5102",
  cfopDeEntrada: "1102",
  unidade: "UN",
  quantidade: 12,
  precoUnitario: 245.5,
  valor: 2946,
  categoria: "2.04.01",
  pedidoId: null,
  pedidoNumero: null,
  ignorado: false,
  ...extra,
});

const nota = (extra: Partial<Recebimento> = {}): Recebimento => ({
  id: "61",
  etapa: "40",
  situacao: "a-conferir",
  fornecedorId: "F1",
  fornecedor: "Aços Exemplo (simulado)",
  documento: "99999999000100",
  chave: "3".repeat(44),
  numero: "4101",
  serie: "1",
  modelo: "55",
  emissao: "2026-12-05",
  valor: 2946,
  totalDosProdutos: 2946,
  natureza: "Venda de mercadoria",
  categoria: "2.04.01",
  registro: null,
  incluidaEm: "2026-12-06",
  recebidaEm: null,
  parcelas: [{ vencimento: "2027-01-05", centavos: 294600 }],
  itens: [item()],
  itensVieram: true,
  ...extra,
});

const recebimentos = [
  nota({ itens: [item({ produtoId: null, pedidoId: "8801", pedidoNumero: "PC-0315" })] }),
  nota({ id: "62", numero: "4102", etapa: "50", emissao: "2026-11-20", chave: null, valor: 1280 }),
  nota({ id: "63", numero: "4103", etapa: "80", situacao: "concluido", emissao: "2026-11-10", recebidaEm: "2026-11-12", chave: null, valor: 5410 }),
  nota({ id: "64", numero: "4104", situacao: "cancelado", chave: null }),
];
const notas = notasNaTela(recebimentos, {
  hojeKey: "2026-12-08",
  acervo: new Map([["3".repeat(44), { documentoId: "doc-1", contasDoConnect: 1 }]]),
  empresaLidaDoOmie: true,
  pedidosEmAberto: new Map([["8801", "PC-0315"]]),
});
const resumo = resumoDasNotas(notas, "2026-12-08");
const html = (el: React.ReactElement) => renderToStaticMarkup(el);
const params = { empresa: "e1" };

describe("endereços das Notas a receber", () => {
  it("a situação padrão e a página 1 não vão na URL", () => {
    expect(hrefDasNotas({ empresa: "e1", situacao: "a-conferir", pagina: "1" })).toBe("/notas-a-receber?empresa=e1");
    expect(hrefDasNotas({ empresa: "e1" }, { situacao: "todas", alerta: "dobro" })).toBe("/notas-a-receber?empresa=e1&situacao=todas&alerta=dobro");
    expect(hrefDasNotas({ empresa: "e1", nota: "61" }, { nota: null })).toBe("/notas-a-receber?empresa=e1");
    expect(cfopBr("1102")).toBe("1.102");
    expect(cfopBr(null)).toBe("—");
  });
});

describe("resumo das Notas a receber", () => {
  it("um cartão por etapa da fila e o das concluídas, com o atalho de cada um", () => {
    const h = html(React.createElement(ResumoDasNotas, { resumo, params, recorte: lerRecorteDasNotas({}) }));
    expect(h).toContain("Etapa 40");
    expect(h).toContain("Etapa 50");
    expect(h).toContain("Concluídas");
    expect(h).toContain('href="/notas-a-receber?empresa=e1&amp;etapa=40"');
    expect(h).toContain('href="/notas-a-receber?empresa=e1&amp;situacao=concluido"');
    expect(h).toContain("Pedem atenção");
  });

  it("o cartão da etapa escolhida fica marcado e volta a todas no clique", () => {
    const h = html(React.createElement(ResumoDasNotas, { resumo, params, recorte: lerRecorteDasNotas({ etapa: "40" }) }));
    expect(h).toContain("mostrando só estas");
    expect(h).toContain('aria-current="true"');
  });

  it("os alertas: conta em dobro em vermelho (todas as situações), sem produto e parada em âmbar", () => {
    const a = alertasDasNotas(resumo, params, lerRecorteDasNotas({}));
    expect(a.map((x) => [x.chave, x.tom, x.href])).toEqual([
      ["dobro", "perigo", "/notas-a-receber?empresa=e1&situacao=todas&alerta=dobro"],
      ["sem-produto", "atencao", "/notas-a-receber?empresa=e1&alerta=sem-produto"],
      ["parada", "atencao", "/notas-a-receber?empresa=e1&alerta=parada"],
    ]);
  });

  it("sem nota na fila: um cartão A conferir com zero", () => {
    const vazio = resumoDasNotas([], "2026-12-08");
    const h = html(React.createElement(ResumoDasNotas, { resumo: vazio, params, recorte: lerRecorteDasNotas({}) }));
    expect(h).toContain("A conferir");
    expect(h).toContain("nenhuma nota na fila");
    expect(h).not.toContain("Pedem atenção");
  });
});

describe("lista das Notas a receber", () => {
  it("abre na fila a conferir, com a etapa em selo, os itens sem produto e o pedido; a linha abre a gaveta", () => {
    const h = html(React.createElement(ListaDasNotas, { notas, params, busca: "", pedida: 1, recorte: lerRecorteDasNotas({}) }));
    expect(h).toContain("2 notas");
    expect(h).toContain("4101");
    expect(h).toContain("4102");
    expect(h).not.toContain("4103");
    expect(h).toContain("1 item · 1 sem produto");
    expect(h).toContain("PC-0315");
    expect(h).toContain("Conta em dobro");
    expect(h).toContain('href="/notas-a-receber?empresa=e1&amp;nota=61"');
    expect(h).toContain("after:absolute after:inset-0");
    // A situação em abas no topo do painel, com a contagem.
    expect(h).toContain("Filtros");
  });

  it("a fila vazia diz que está em dia; a busca sem nada diz nada encontrado", () => {
    const so = notas.filter((n) => n.situacao !== "a-conferir");
    expect(html(React.createElement(ListaDasNotas, { notas: so, params, busca: "", pedida: 1, recorte: lerRecorteDasNotas({}) }))).toContain("Nenhuma nota a conferir");
    expect(html(React.createElement(ListaDasNotas, { notas, params, busca: "zzz", pedida: 1, recorte: lerRecorteDasNotas({}) }))).toContain("Nada encontrado");
    expect(html(React.createElement(ListaDasNotas, { notas: [], params, busca: "", pedida: 1, recorte: lerRecorteDasNotas({}) }))).toContain("Nenhuma nota de entrada no Omie");
  });
});

describe("gaveta da nota", () => {
  const categorias = new Map([["2.04.01", "Compra de matéria-prima - aço"]]);

  it("a nota a conferir: o aviso de dobro com o link do Documentos fiscais, os itens, o pedido e as parcelas", () => {
    const h = html(
      React.createElement(NotaRecebida, { nota: notas.find((n) => n.id === "61")!, categorias, hrefDoPedido: "/pedidos-de-compra?empresa=e1", hrefDoDocumento: (id: string) => `/documentos-fiscais/${id}` })
    );
    expect(h).toContain('role="alert"');
    expect(h).toContain("sairia em dobro");
    expect(h).toContain('href="/documentos-fiscais/doc-1"');
    expect(h).toContain("Chapa de aço 3 mm");
    expect(h).toContain("CFOP 5.102 → 1.102");
    expect(h).toContain("Compra de matéria-prima - aço");
    expect(h).toContain("Sem produto do Omie");
    expect(h).toContain("Pedido PC-0315");
    expect(h).toContain("Em aberto");
    expect(h).toContain('href="/pedidos-de-compra?empresa=e1"');
    expect(h).toContain("05/01/2027");
    expect(h).toContain("99.999.999/0001-00");
    // Os títulos dos blocos em caixa alta, como o rótulo do painel do FilterButton.
    expect(h).toContain("uppercase tracking-wide");
  });

  it("sem acesso aos Documentos fiscais e aos Pedidos: sem os links", () => {
    const h = html(React.createElement(NotaRecebida, { nota: notas.find((n) => n.id === "61")!, categorias }));
    expect(h).not.toContain("/documentos-fiscais/");
    expect(h).not.toContain("Ver nos Pedidos de compra");
  });

  it("nota sem itens na leitura e sem pedido", () => {
    const n = notasNaTela([nota({ id: "70", itens: [], chave: null })], { hojeKey: "2026-12-08", acervo: new Map(), empresaLidaDoOmie: true, pedidosEmAberto: new Map() })[0]!;
    const h = html(React.createElement(NotaRecebida, { nota: { ...n, semItens: true }, categorias }));
    expect(h).toContain("O Omie não mandou os itens desta nota");
    expect(h).toContain("Nenhum item da nota está ligado a pedido de compra");
  });
});

describe("selos da nota", () => {
  it("a conferir mostra a etapa; fora da fila, a situação; a conta em dobro ganha o selo", () => {
    expect(html(React.createElement(SelosDaNota, { situacao: "a-conferir", etapa: "40", aviso: null }))).toContain("Etapa 40");
    const h = html(React.createElement(SelosDaNota, { situacao: "concluido", etapa: "80", aviso: { tom: "atencao", texto: "confira" } }));
    expect(h).toContain("Concluída");
    expect(h).toContain("Conta em dobro");
  });
});

describe("Atualizar do Omie das notas", () => {
  it("a mesma peça do Estoque e da Produção", () => {
    const h = html(React.createElement(AtualizarNotasDoOmie, { companyId: "e1", leitura: null, agoraDoServidor: Date.parse("2026-12-08T13:00:00Z") }));
    expect(h).toContain("Atualizar do Omie");
  });
});
