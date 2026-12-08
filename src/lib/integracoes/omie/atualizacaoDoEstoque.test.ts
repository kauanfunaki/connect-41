import { describe, expect, it } from "vitest";
import {
  diaEHora,
  duracaoDaAnterior,
  duracaoEmTexto,
  estadoDaAtualizacao,
  fraseDeQuemEspera,
  haQuanto,
  podeAtualizarEm,
  textoDaAtualizacao,
  type LeituraNaTela,
} from "./atualizacaoDoEstoque";

// "Atualizado há X" e "Atualizar do Omie" (08/12/2026, BUG-1200, escolha E2 = A).
// Horas em UTC; São Paulo é UTC−3.
const ms = (iso: string) => new Date(iso).getTime();
const AGORA = ms("2026-12-08T13:42:00.000Z"); // 10:42 em São Paulo
const MADRUGADA = ms("2026-12-08T06:12:00.000Z"); // 03:12

const leitura = (extra: Partial<LeituraNaTela> = {}): LeituraNaTela => ({
  lendo: false,
  comecouEm: MADRUGADA,
  lidaEm: MADRUGADA,
  terminouEm: MADRUGADA + 80_000,
  falhou: false,
  gatilho: "madrugada",
  ...extra,
});

describe("o estado da atualização", () => {
  it("atualizando, falhou, nunca, atrasada (mais de um dia) ou em dia", () => {
    expect(estadoDaAtualizacao(leitura({ lendo: true }), AGORA)).toBe("atualizando");
    expect(estadoDaAtualizacao(leitura({ falhou: true }), AGORA)).toBe("falhou");
    expect(estadoDaAtualizacao(leitura({ lidaEm: null, terminouEm: null }), AGORA)).toBe("nunca");
    expect(estadoDaAtualizacao(leitura({ lidaEm: AGORA - 25 * 3600_000 }), AGORA)).toBe("atrasada");
    expect(estadoDaAtualizacao(leitura(), AGORA)).toBe("em-dia");
  });
});

describe("as frases de tempo", () => {
  it("há quanto: agora, minutos, horas e dias; com segundos só quando conta", () => {
    expect(haQuanto(AGORA - 30_000, AGORA)).toBe("agora");
    expect(haQuanto(AGORA - 40_000, AGORA, true)).toBe("há 40 s");
    expect(haQuanto(AGORA - 5 * 60_000, AGORA)).toBe("há 5 min");
    expect(haQuanto(MADRUGADA, AGORA)).toBe("há 7 h");
    expect(haQuanto(AGORA - 30 * 3600_000, AGORA)).toBe("há 1 dia");
    expect(haQuanto(AGORA - 50 * 3600_000, AGORA)).toBe("há 2 dias");
  });

  it("o dia e a hora no fuso de São Paulo: hoje, ontem ou a data", () => {
    expect(diaEHora(MADRUGADA, AGORA)).toBe("hoje às 03:12");
    expect(diaEHora(MADRUGADA - 24 * 3600_000, AGORA)).toBe("ontem às 03:12");
    expect(diaEHora(ms("2026-12-05T06:12:00.000Z"), AGORA)).toBe("05/12 às 03:12");
    expect(diaEHora(ms("2025-12-05T06:12:00.000Z"), AGORA)).toBe("05/12/2025 às 03:12");
    // 01:00 UTC do dia 8 ainda é dia 7 em São Paulo.
    expect(diaEHora(ms("2026-12-08T01:00:00.000Z"), AGORA)).toBe("ontem às 22:00");
  });

  it("a duração: segundos, minutos e segundos, e só minutos a partir de 5", () => {
    expect(duracaoEmTexto(40_000)).toBe("40 s");
    expect(duracaoEmTexto(80_000)).toBe("1 min 20 s");
    expect(duracaoEmTexto(120_000)).toBe("2 min");
    expect(duracaoEmTexto(6 * 60_000 + 12_000)).toBe("6 min");
    expect(duracaoEmTexto(200)).toBe("1 s");
  });
});

describe("o que o banco permite dizer", () => {
  it("a duração da anterior só quando a conta é de uma leitura só (até 15 min)", () => {
    expect(duracaoDaAnterior(leitura())).toBe(80_000);
    expect(duracaoDaAnterior(leitura({ terminouEm: MADRUGADA + 3 * 3600_000 }))).toBeNull();
    expect(duracaoDaAnterior(leitura({ terminouEm: MADRUGADA - 1000 }))).toBeNull();
    expect(duracaoDaAnterior(leitura({ lidaEm: null }))).toBeNull();
  });

  it("o minuto do Omie conta do fim da leitura mais recente; atualizando, não conta", () => {
    const fim = AGORA - 20_000;
    expect(podeAtualizarEm(leitura({ terminouEm: fim }), AGORA)).toBe(fim + 60_000);
    expect(podeAtualizarEm(leitura({ terminouEm: AGORA - 61_000 }), AGORA)).toBeNull();
    expect(podeAtualizarEm(leitura({ terminouEm: null }), AGORA)).toBeNull();
    expect(podeAtualizarEm(leitura({ lendo: true, terminouEm: fim }), AGORA)).toBeNull();
  });
});

describe("o texto ao lado do botão", () => {
  it("em dia: há quanto, o dia e a hora, e se foi automática ou pedida", () => {
    expect(textoDaAtualizacao(leitura(), AGORA)).toEqual({
      estado: "em-dia",
      frase: "Atualizado há 7 h",
      detalhe: "hoje às 03:12, automática",
      botao: "Atualizar do Omie",
      travado: false,
    });
    expect(textoDaAtualizacao(leitura({ gatilho: "tela" }), AGORA).detalhe).toBe("hoje às 03:12, automática");
    expect(textoDaAtualizacao(leitura({ gatilho: "botao" }), AGORA).detalhe).toBe("hoje às 03:12, pedida");
  });

  it("logo depois de atualizar: 'agora' e o botão espera o minuto do Omie, com a hora", () => {
    const t = textoDaAtualizacao(leitura({ lidaEm: AGORA - 30_000, terminouEm: AGORA - 10_000, gatilho: "botao" }), AGORA);
    expect(t).toMatchObject({ frase: "Atualizado agora", detalhe: "hoje às 10:41, pedida", botao: "Pode atualizar às 10:42", travado: true });
  });

  it("atualizando: o tempo contando desde o começo, e o botão travado", () => {
    const t = textoDaAtualizacao(leitura({ lendo: true, comecouEm: AGORA - 40_000 }), AGORA);
    expect(t).toEqual({ estado: "atualizando", frase: "Atualizando do Omie", detalhe: "começou há 40 s", botao: "Atualizando…", travado: true });
  });

  it("de mais de um dia, ou que falhou: amarelo com 'Tentar de novo'", () => {
    const ontem = MADRUGADA - 24 * 3600_000;
    expect(textoDaAtualizacao(leitura({ lidaEm: ontem - 3600_000, terminouEm: ontem - 3500_000 }), AGORA)).toMatchObject({
      estado: "atrasada",
      frase: "Atualizado ontem às 02:12",
      detalhe: "faz mais de um dia",
      botao: "Tentar de novo",
    });
    expect(textoDaAtualizacao(leitura({ lidaEm: ontem, falhou: true, terminouEm: MADRUGADA }), AGORA)).toMatchObject({
      estado: "falhou",
      frase: "Atualizado ontem às 03:12",
      detalhe: "a de hoje não deu certo",
      botao: "Tentar de novo",
      travado: false,
    });
    expect(textoDaAtualizacao(leitura({ lidaEm: ontem - 24 * 3600_000, falhou: true, terminouEm: ontem }), AGORA).detalhe).toBe("a última não deu certo");
    expect(textoDaAtualizacao(leitura({ lidaEm: null, falhou: true }), AGORA)).toMatchObject({ frase: "Não deu para atualizar", detalhe: null });
  });

  it("nunca lida e parada", () => {
    expect(textoDaAtualizacao(leitura({ lidaEm: null, terminouEm: null }), AGORA)).toMatchObject({ estado: "nunca", botao: "Atualizar do Omie", travado: false });
  });
});

describe("a frase sob a barrinha", () => {
  it("os números são os de antes, e quanto a anterior levou", () => {
    expect(fraseDeQuemEspera(leitura({ lendo: true, comecouEm: AGORA - 40_000 }), AGORA)).toBe(
      "Pode continuar usando a tela: até terminar, os números são os de hoje às 03:12. A última atualização levou 1 min 20 s."
    );
    expect(fraseDeQuemEspera(leitura({ lendo: true, terminouEm: null }), AGORA)).toBe("Pode continuar usando a tela: até terminar, os números são os de hoje às 03:12.");
  });

  it("sem atualizar, ou na primeira leitura, nada", () => {
    expect(fraseDeQuemEspera(leitura(), AGORA)).toBeNull();
    expect(fraseDeQuemEspera(leitura({ lendo: true, lidaEm: null }), AGORA)).toBeNull();
  });
});
