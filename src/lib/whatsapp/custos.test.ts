import { describe, expect, it } from "vitest";
import { CODIGOS_COM_WEBHOOK, ehDoAtendimento } from "./provedores";
import {
  CODIGOS_DO_WHATSAPP,
  agruparPorUso,
  apurarCusto,
  categoriaDaMeta,
  ehDaMeta,
  formatarPreco,
  lerCobrancas,
  lerPrecoDigitado,
  precoNoCampo,
  precosParaGravar,
  precoVigente,
  saiuNaJanela,
  somarCustos,
  tabelaVigente,
  totaisDoMes,
  trechosDeVigencia,
  type PrecoGravado,
} from "./custos";

const status = (id: string, pricing?: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
  id,
  status: "delivered",
  ...(pricing ? { pricing } : {}),
  ...extra,
});
const webhook = (...statuses: unknown[]) => ({ object: "whatsapp_business_account", entry: [{ changes: [{ value: { statuses } }] }] });

describe("leitura do pricing do status", () => {
  it("lê categoria, tipo e cobrável de cada status com preço", () => {
    const r = lerCobrancas(
      webhook(
        status("wamid.1", { billable: true, pricing_model: "PMP", type: "regular", category: "marketing" }),
        status("wamid.2", { billable: false, pricing_model: "PMP", type: "free_customer_service", category: "utility" })
      )
    );
    expect(r).toEqual([
      { waMessageId: "wamid.1", categoria: "marketing", tipo: "regular", cobravel: true },
      { waMessageId: "wamid.2", categoria: "utility", tipo: "free_customer_service", cobravel: false },
    ]);
  });

  it("status sem pricing (lida, falhou) não entra; o mesmo id duas vezes fica uma, com a última leitura", () => {
    const r = lerCobrancas(
      webhook(
        status("wamid.1", { billable: true, type: "regular", category: "utility" }),
        status("wamid.1", { billable: true, type: "regular", category: "marketing" }),
        status("wamid.3", undefined, { status: "read" })
      )
    );
    expect(r).toEqual([{ waMessageId: "wamid.1", categoria: "marketing", tipo: "regular", cobravel: true }]);
  });

  it("sem `billable`, vale o tipo: regular é cobrada, o grátis não", () => {
    const r = lerCobrancas(webhook(status("a", { type: "regular", category: "marketing" }), status("b", { type: "free_entry_point", category: "service" })));
    expect(r.map((c) => c.cobravel)).toEqual([true, false]);
  });

  it("lixo e mensagem recebida devolvem lista vazia, sem lançar", () => {
    expect(lerCobrancas(null)).toEqual([]);
    expect(lerCobrancas("texto")).toEqual([]);
    expect(lerCobrancas({ entry: [{ changes: [{ value: { messages: [{ id: "x", type: "text" }] } }] }] })).toEqual([]);
    expect(lerCobrancas(webhook({ pricing: { billable: true } }))).toEqual([]);
  });

  it("a categoria da Meta vira a da tabela, com as variantes na família; a desconhecida fica sem", () => {
    expect(categoriaDaMeta("marketing")).toBe("marketing");
    expect(categoriaDaMeta("marketing_lite")).toBe("marketing");
    expect(categoriaDaMeta("utility")).toBe("utilidade");
    expect(categoriaDaMeta("authentication")).toBe("autenticacao");
    expect(categoriaDaMeta("authentication-international")).toBe("autenticacao");
    expect(categoriaDaMeta("service")).toBe("servico");
    expect(categoriaDaMeta("referral_conversion")).toBe("servico");
    expect(categoriaDaMeta("outra")).toBeNull();
    expect(categoriaDaMeta(null)).toBeNull();
  });
});

describe("janela de 24 h", () => {
  const enviadaEm = new Date("2026-12-02T15:00:00Z");
  it("dentro quando o cliente escreveu nas 24 h anteriores", () => {
    expect(saiuNaJanela({ tipo: "regular", enviadaEm, ultimaEntradaAntes: new Date("2026-12-01T16:00:00Z") })).toBe(true);
    expect(saiuNaJanela({ tipo: "regular", enviadaEm, ultimaEntradaAntes: new Date("2026-12-01T14:59:00Z") })).toBe(false);
    expect(saiuNaJanela({ tipo: "regular", enviadaEm, ultimaEntradaAntes: null })).toBe(false);
  });
  it("o free_customer_service da Meta já diz que estava na janela", () => {
    expect(saiuNaJanela({ tipo: "free_customer_service", enviadaEm, ultimaEntradaAntes: null })).toBe(true);
  });
});

const preco = (categoria: string, dentro: number, fora: number, desde: string): PrecoGravado => ({
  categoria,
  dentroDaJanela: dentro,
  foraDaJanela: fora,
  vigenteDesde: new Date(desde),
});

describe("preço vigente e trechos do mês", () => {
  const precos = [
    preco("marketing", 0.35, 0.35, "2026-10-01T03:00:00Z"),
    preco("marketing", 0.4, 0.4, "2026-12-15T12:00:00Z"),
    preco("utilidade", 0, 0.05, "2026-10-01T03:00:00Z"),
  ];

  it("vale a linha mais nova que já tinha começado", () => {
    expect(precoVigente(precos, "marketing", new Date("2026-12-10T00:00:00Z"))?.foraDaJanela).toBe(0.35);
    expect(precoVigente(precos, "marketing", new Date("2026-12-20T00:00:00Z"))?.foraDaJanela).toBe(0.4);
    expect(precoVigente(precos, "marketing", new Date("2026-09-01T00:00:00Z"))).toBeNull();
    expect(precoVigente(precos, "autenticacao", new Date("2026-12-20T00:00:00Z"))).toBeNull();
  });

  it("a tabela de agora tem as quatro categorias, com null na nunca preenchida", () => {
    const t = tabelaVigente(precos, new Date("2026-12-20T00:00:00Z"));
    expect(Object.keys(t)).toEqual(["marketing", "utilidade", "autenticacao", "servico"]);
    expect(t.marketing?.dentroDaJanela).toBe(0.4);
    expect(t.servico).toBeNull();
  });

  it("um reajuste no meio do mês parte o mês em dois trechos; sem reajuste, um só", () => {
    const inicio = new Date("2026-12-01T03:00:00Z");
    const fim = new Date("2027-01-01T03:00:00Z");
    expect(trechosDeVigencia(precos, inicio, fim)).toEqual([
      { de: inicio, ate: new Date("2026-12-15T12:00:00Z") },
      { de: new Date("2026-12-15T12:00:00Z"), ate: fim },
    ]);
    expect(trechosDeVigencia(precos, new Date("2026-11-01T03:00:00Z"), inicio)).toEqual([{ de: new Date("2026-11-01T03:00:00Z"), ate: inicio }]);
  });
});

describe("custo apurado", () => {
  const precos = [
    preco("marketing", 0.35, 0.35, "2026-10-01T03:00:00Z"),
    preco("utilidade", 0.01, 0.0625, "2026-10-01T03:00:00Z"),
  ];
  const em = new Date("2026-12-10T00:00:00Z");

  it("quantidade × preço da categoria, dentro ou fora da janela, em centavos", () => {
    const c = apurarCusto(
      [
        { categoria: "marketing", naJanela: false, quantidade: 10, em },
        { categoria: "utility", naJanela: true, quantidade: 3, em },
        { categoria: "utility", naJanela: false, quantidade: 4, em },
      ],
      precos
    );
    // 10 × 0,35 + 3 × 0,01 + 4 × 0,0625 = 3,50 + 0,03 + 0,25
    expect(c.centavos).toBe(378);
    expect(c.cobradas).toBe(17);
    expect(c.semPreco).toBe(0);
    expect(c.porCategoria.marketing).toEqual({ cobradas: 10, centavos: 350 });
    expect(c.porCategoria.utilidade).toEqual({ cobradas: 7, centavos: 28 });
  });

  it("a soma é feita antes de arredondar: 3 × R$ 0,0625 dá 19 centavos, não 18", () => {
    expect(apurarCusto([{ categoria: "utility", naJanela: false, quantidade: 3, em }], precos).centavos).toBe(19);
  });

  it("janela desconhecida paga o preço de fora", () => {
    expect(apurarCusto([{ categoria: "utility", naJanela: null, quantidade: 1, em }], precos).centavos).toBe(6);
  });

  it("categoria sem preço ou desconhecida conta em 'sem preço', sem valor", () => {
    const c = apurarCusto(
      [
        { categoria: "authentication", naJanela: false, quantidade: 2, em },
        { categoria: "nova_categoria", naJanela: false, quantidade: 1, em },
      ],
      precos
    );
    expect(c).toMatchObject({ centavos: 0, cobradas: 3, semPreco: 3 });
    expect(c.porCategoria.autenticacao.cobradas).toBe(2);
  });

  it("soma os custos dos números", () => {
    const a = apurarCusto([{ categoria: "marketing", naJanela: false, quantidade: 1, em }], precos);
    const b = apurarCusto([{ categoria: "marketing", naJanela: false, quantidade: 2, em }], precos);
    const s = somarCustos([a, b]);
    expect(s.centavos).toBe(105);
    expect(s.porCategoria.marketing.cobradas).toBe(3);
  });
});

describe("preço digitado", () => {
  it("lê reais com vírgula, com ou sem R$, até 4 casas", () => {
    expect(lerPrecoDigitado("0,35")).toEqual({ ok: true, valor: 0.35 });
    expect(lerPrecoDigitado("R$ 0,0625")).toEqual({ ok: true, valor: 0.0625 });
    expect(lerPrecoDigitado("0.5")).toEqual({ ok: true, valor: 0.5 });
    expect(lerPrecoDigitado("1.000,00")).toEqual({ ok: true, valor: 1000 });
    expect(lerPrecoDigitado("  ")).toEqual({ ok: true, valor: null });
  });

  it("recusa texto, negativo e valor absurdo", () => {
    expect(lerPrecoDigitado("abc")).toEqual({ ok: false });
    expect(lerPrecoDigitado("-1")).toEqual({ ok: false });
    expect(lerPrecoDigitado("5000")).toEqual({ ok: false });
  });

  it("só grava a categoria que mudou; a em branco não grava; um lado em branco vale zero", () => {
    const vigente = tabelaVigente([preco("marketing", 0.35, 0.35, "2026-10-01T03:00:00Z")], new Date("2026-12-02T00:00:00Z"));
    const r = precosParaGravar(vigente, {
      marketing: { dentro: "0,35", fora: "0,3500" },
      utilidade: { dentro: "", fora: "0,05" },
      autenticacao: { dentro: "", fora: "" },
    });
    expect(r).toEqual({ ok: true, novas: [{ categoria: "utilidade", dentroDaJanela: 0, foraDaJanela: 0.05 }] });
  });

  it("valor inválido devolve o erro com o nome da categoria", () => {
    const vigente = tabelaVigente([], new Date());
    expect(precosParaGravar(vigente, { servico: { dentro: "x", fora: "" } })).toEqual({ ok: false, erro: "Serviço: digite o valor em reais, como 0,35." });
  });

  it("o preço na tela e no campo", () => {
    expect(formatarPreco(0.35).replace(/\s/g, " ")).toBe("R$ 0,35");
    expect(formatarPreco(0.0625).replace(/\s/g, " ")).toBe("R$ 0,0625");
    expect(precoNoCampo(0.5)).toBe("0,50");
    expect(precoNoCampo(1234.5)).toBe("1234,50");
    expect(precoNoCampo(null)).toBe("");
  });
});

describe("números por uso", () => {
  const conexoes = [
    { integrationCode: "whatsapp_recrutamento_evolution", id: "r-evo" },
    { integrationCode: "whatsapp_atendimento", id: "e-meta" },
    { integrationCode: "omie", id: "omie" },
  ];

  it("o Escritório tem a Meta e um lugar vazio para a Evolution; outro código não entra", () => {
    expect(agruparPorUso(conexoes, "escritorio")).toEqual([
      { codigo: "whatsapp_atendimento", provedor: "meta", conexao: { integrationCode: "whatsapp_atendimento", id: "e-meta" } },
      { codigo: "whatsapp_atendimento_evolution", provedor: "evolution", conexao: null },
    ]);
  });

  it("o Recrutamento põe a Meta (vazia) antes da Evolution conectada", () => {
    expect(agruparPorUso(conexoes, "recrutamento").map((l) => [l.codigo, l.conexao?.id ?? null])).toEqual([
      ["whatsapp_recrutamento", null],
      ["whatsapp_recrutamento_evolution", "r-evo"],
    ]);
  });

  it("dois números do mesmo código aparecem os dois", () => {
    const dois = [
      { integrationCode: "whatsapp_atendimento", id: "a" },
      { integrationCode: "whatsapp_atendimento", id: "b" },
    ];
    expect(agruparPorUso(dois, "escritorio").map((l) => l.conexao?.id ?? null)).toEqual(["a", "b", null]);
  });

  it("os códigos da tela são os do webhook, e o uso bate com o desvio do Atendimento", () => {
    expect(CODIGOS_DO_WHATSAPP.map((c) => c.codigo).sort()).toEqual([...CODIGOS_COM_WEBHOOK].sort());
    for (const c of CODIGOS_DO_WHATSAPP) expect(ehDoAtendimento(c.codigo), c.codigo).toBe(c.uso === "escritorio");
  });

  it("só a Meta é oficial", () => {
    expect(ehDaMeta("whatsapp_atendimento")).toBe(true);
    expect(ehDaMeta("whatsapp_recrutamento")).toBe(true);
    expect(ehDaMeta("whatsapp_atendimento_evolution")).toBe(false);
    expect(ehDaMeta("omie")).toBe(false);
  });

  it("os totais do topo contam ligados, enviadas, gasto e problemas", () => {
    expect(
      totaisDoMes([
        { ligada: true, problema: false, enviadas: 10, centavos: 350 },
        { ligada: false, problema: true, enviadas: 0, centavos: 0 },
        { ligada: true, problema: true, enviadas: 5, centavos: 0 },
      ])
    ).toEqual({ conectados: 2, enviadas: 15, centavos: 350, comProblema: 2 });
  });
});
