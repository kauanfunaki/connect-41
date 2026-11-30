import { describe, expect, it } from "vitest";
import {
  centavosDoTexto,
  descricaoDaGuiaDoPortal,
  lerLinhaDigitavel,
  lerPedidoDaGuiaDoPortal,
  lerTextoDaGuia,
  nomeDoArquivoDaGuia,
  nomeDoDocumento,
  ondeGerar,
} from "./doPortal";

// Exemplo público de conta de arrecadação (módulo 10, valor efetivo R$ 133,12).
const ARRECADACAO_MOD10 = "83640000001-1 33120138000-2 81288462711-6 08013618155-1";
// Montada para o teste: órgão público (5), módulo 11 (id 8), R$ 1.234,56.
const ARRECADACAO_MOD11 = "858900000123 345601234560 789012345675 890123456785";
// Exemplo público de boleto (Banco do Brasil, R$ 1,00).
const BOLETO = "00190.50095 40144.816069 06809.350314 3 37370000000100";

describe("lerLinhaDigitavel", () => {
  it("lê a de arrecadação com módulo 10 e tira o valor do código", () => {
    const l = lerLinhaDigitavel(ARRECADACAO_MOD10);
    expect(l).toMatchObject({ formato: "ARRECADACAO", valorCentavos: 13312, vencimento: null });
    expect(l?.formatada).toBe("83640000001-1 33120138000-2 81288462711-6 08013618155-1");
  });

  it("lê a de arrecadação com módulo 11 (a das guias de órgão público)", () => {
    expect(lerLinhaDigitavel(ARRECADACAO_MOD11)).toMatchObject({ formato: "ARRECADACAO", valorCentavos: 123456 });
  });

  it("recusa um dígito trocado em qualquer bloco", () => {
    expect(lerLinhaDigitavel(ARRECADACAO_MOD11.replace("345601234560", "345601234569"))).toBeNull();
    expect(lerLinhaDigitavel(ARRECADACAO_MOD10.replace("81288462711-6", "81288462712-6"))).toBeNull();
  });

  it("valor de referência (id 7 ou 9) não vira valor", () => {
    // Mesmos blocos, mas com o id de referência a conta não fecha: não aceita nada inventado.
    expect(lerLinhaDigitavel("85" + "9" + ARRECADACAO_MOD11.replace(/\D/g, "").slice(3))).toBeNull();
  });

  it("lê o boleto: valor no fim e vencimento pelo fator", () => {
    const l = lerLinhaDigitavel(BOLETO);
    expect(l).toMatchObject({ formato: "BOLETO", valorCentavos: 100 });
    expect(l?.vencimento).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it("o fator 1000 é 22/02/2025", () => {
    // Campo 1 (banco 001, moeda 9) com DV; os outros campos zerados com DV; fator 1000 e R$ 10,00.
    const montar = (geral: number) => `0019000009 00000000000 00000000000 ${geral} 10000000001000`;
    const certa = [...Array(10).keys()].map(montar).map(lerLinhaDigitavel).find(Boolean);
    expect(certa?.vencimento).toBe("2025-02-22");
    expect(certa?.valorCentavos).toBe(1000);
  });

  it("número que não é linha digitável volta nulo", () => {
    expect(lerLinhaDigitavel("123")).toBeNull();
    expect(lerLinhaDigitavel("")).toBeNull();
  });
});

describe("lerTextoDaGuia", () => {
  it("acha a linha no meio do texto, o vencimento e a referência", () => {
    const texto = [
      "GR-PR - Guia de Recolhimento do Estado do Paraná",
      "Período de referência: 10/2026",
      "Data de vencimento: 12/11/2026",
      "Valor total R$ 1.234,56",
      ARRECADACAO_MOD11,
    ].join("\n");
    expect(lerTextoDaGuia(texto)).toMatchObject({ vencimento: "2026-11-12", competencia: "2026-10", valorCentavos: 123456, linha: { formato: "ARRECADACAO" } });
  });

  it("sem linha que confira, o valor vem do rótulo", () => {
    const r = lerTextoDaGuia("Vencimento\n15/12/2026\nTotal a recolher: 987,65\n12345 67890");
    expect(r).toMatchObject({ linha: null, valorCentavos: 98765, vencimento: "2026-12-15", competencia: null });
  });

  it("data impossível não vira vencimento", () => {
    expect(lerTextoDaGuia("Vencimento: 31/02/2026").vencimento).toBeNull();
  });
});

describe("lerPedidoDaGuiaDoPortal", () => {
  const base = { tipo: "ICMS", competencia: "2026-10", vencimento: "2026-11-12", valor: "1.234,56" };

  it("aceita o pedido completo e confere o valor com a linha", () => {
    const r = lerPedidoDaGuiaDoPortal({ ...base, linhaDigitavel: ARRECADACAO_MOD11 }, "2026-11-30");
    expect(r.ok && r.pedido).toMatchObject({ tipo: "ICMS", valorCentavos: 123456, linha: { valorCentavos: 123456 } });
  });

  it("recusa valor diferente do da linha", () => {
    const r = lerPedidoDaGuiaDoPortal({ ...base, valor: "1.234,50", linhaDigitavel: ARRECADACAO_MOD11 }, "2026-11-30");
    expect(r).toEqual({ ok: false, erro: "O valor informado (R$ 1.234,50) não bate com o da linha digitável (R$ 1.234,56)." });
  });

  it("recusa linha que não confere, competência futura, sem valor e sem vencimento", () => {
    expect(lerPedidoDaGuiaDoPortal({ ...base, linhaDigitavel: "8589 0000" }, "2026-11-30").ok).toBe(false);
    expect(lerPedidoDaGuiaDoPortal({ ...base, competencia: "2026-12" }, "2026-11-30").ok).toBe(false);
    expect(lerPedidoDaGuiaDoPortal({ ...base, valor: "0,00" }, "2026-11-30").ok).toBe(false);
    expect(lerPedidoDaGuiaDoPortal({ ...base, vencimento: "2026-02-31" }, "2026-11-30").ok).toBe(false);
    expect(lerPedidoDaGuiaDoPortal({ ...base, tipo: "IPTU" }, "2026-11-30").ok).toBe(false);
  });

  it("a GNRE pede a UF favorecida; o ISS guarda o município", () => {
    expect(lerPedidoDaGuiaDoPortal({ ...base, tipo: "GNRE" }, "2026-11-30")).toEqual({ ok: false, erro: "Na GNRE, escolha a UF a quem o ICMS é devido." });
    const gnre = lerPedidoDaGuiaDoPortal({ ...base, tipo: "GNRE", ufFavorecida: "sp" }, "2026-11-30");
    expect(gnre.ok && gnre.pedido.ufFavorecida).toBe("SP");
    const iss = lerPedidoDaGuiaDoPortal({ ...base, tipo: "ISS_RETIDO", municipio: " Curitiba ", ufFavorecida: "SP" }, "2026-11-30");
    expect(iss.ok && [iss.pedido.municipio, iss.pedido.ufFavorecida]).toEqual(["Curitiba", null]);
  });
});

describe("nomes e descrição", () => {
  it("o documento depende da UF e do tipo", () => {
    expect(nomeDoDocumento("ICMS", "PR")).toBe("GR-PR");
    expect(nomeDoDocumento("ICMS_ST", "sp")).toBe("DARE-SP");
    expect(nomeDoDocumento("ICMS", "AM")).toBe("Guia estadual");
    expect(nomeDoDocumento("GNRE", "PR")).toBe("GNRE");
    expect(nomeDoDocumento("ISS", "PR")).toBe("Guia do ISS");
  });

  it("a descrição da lista e o nome do arquivo", () => {
    const r = lerPedidoDaGuiaDoPortal({ tipo: "GNRE", competencia: "2026-10", vencimento: "2026-11-09", valor: "50,00", ufFavorecida: "SC" }, "2026-11-30");
    if (!r.ok) throw new Error(r.erro);
    expect(descricaoDaGuiaDoPortal(r.pedido, "PR")).toBe("GNRE para SC · ICMS de outra UF · 10/2026");
    expect(nomeDoArquivoDaGuia(r.pedido, "PR", "Loja / Matriz")).toBe("GNRE GNRE 10-2026 - Loja Matriz.pdf");
    const iss = lerPedidoDaGuiaDoPortal({ tipo: "ISS", competencia: "2026-10", vencimento: "2026-11-10", valor: "50,00", municipio: "Curitiba" }, "2026-11-30");
    if (!iss.ok) throw new Error(iss.erro);
    expect(descricaoDaGuiaDoPortal(iss.pedido, "PR")).toBe("Guia do ISS de Curitiba · ISS próprio · 10/2026");
  });

  it("onde gerar só traz link conferido", () => {
    expect(ondeGerar("ICMS", "PR", null).url).toBe("https://receita.pr.gov.br");
    expect(ondeGerar("GNRE", "SP", null).url).toBe("https://www.gnre.pe.gov.br");
    expect(ondeGerar("ICMS", "SP", null)).toEqual({ texto: "Portal da SEFAZ de SP", url: null });
    expect(ondeGerar("ISS", "PR", "Curitiba")).toEqual({ texto: "Portal da prefeitura de Curitiba", url: null });
  });

  it("centavosDoTexto", () => {
    expect(centavosDoTexto("R$ 1.234,56")).toBe(123456);
    expect(centavosDoTexto("12,5")).toBeNull();
    expect(centavosDoTexto("1234.56")).toBeNull();
  });
});
