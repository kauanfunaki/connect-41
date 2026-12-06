import { describe, expect, it } from "vitest";
import type { AuthContext } from "@/lib/auth/context";
import { alcancaModulo } from "@/lib/auth/modulo";
import type { Prazo } from "./processo";
import {
  numerosDoAcompanhamento,
  ordenarAcompanhamento,
  situacaoNoAcompanhamento,
  textoDoPrazo,
  usoDoPrazo,
  type LinhaDoAcompanhamento,
} from "./acompanhamento";

// O acompanhamento dos processos para sócios e diretoria (06/12/2026, MEL-1147).

const prazo = (dias: number, previstoMin: number | null, previstoMax: number | null, situacao?: Prazo["situacao"]): Prazo => ({
  dias,
  previstoMin,
  previstoMax,
  situacao: situacao ?? (previstoMax === null ? "sem_previsao" : dias > previstoMax ? "estourado" : dias === previstoMax ? "no_limite" : "dentro"),
});

describe("a situação da linha", () => {
  it("fora do prazo vem antes da exigência e da pausa", () => {
    expect(situacaoNoAcompanhamento("EM_EXIGENCIA", prazo(9, 4, 7))).toBe("fora_do_prazo");
    expect(situacaoNoAcompanhamento("AGUARDANDO_CLIENTE", prazo(9, 4, 7))).toBe("fora_do_prazo");
  });

  it("depois a exigência, a pausa e o prazo do tipo", () => {
    expect(situacaoNoAcompanhamento("EM_EXIGENCIA", prazo(12, 15, 20))).toBe("em_exigencia");
    expect(situacaoNoAcompanhamento("AGUARDANDO_CLIENTE", prazo(2, 4, 7))).toBe("aguardando_cliente");
    expect(situacaoNoAcompanhamento("SUSPENSO", prazo(2, 4, 7))).toBe("suspenso");
    expect(situacaoNoAcompanhamento("AGUARDANDO_ORGAO", prazo(7, 4, 7))).toBe("no_limite");
    expect(situacaoNoAcompanhamento("EM_ANDAMENTO", prazo(5, 10, 15))).toBe("no_prazo");
    expect(situacaoNoAcompanhamento("EM_ANDAMENTO", prazo(30, null, null))).toBe("sem_previsao");
  });
});

describe("o prazo em texto e na barra", () => {
  it("o texto: usado de previsto", () => {
    expect(textoDoPrazo(prazo(9, 4, 7))).toBe("9 de 4–7");
    expect(textoDoPrazo(prazo(5, 10, 10))).toBe("5 de 10");
    expect(textoDoPrazo(prazo(5, null, 10))).toBe("5 de 10");
    expect(textoDoPrazo(prazo(12, null, null))).toBe("12 dias úteis");
    expect(textoDoPrazo(prazo(1, null, null))).toBe("1 dia útil");
  });

  it("a barra: quanto do previsto máximo já foi, cheia quando passou", () => {
    expect(usoDoPrazo(prazo(5, 10, 15))).toBe(33);
    expect(usoDoPrazo(prazo(9, 4, 7))).toBe(100);
    expect(usoDoPrazo(prazo(0, 4, 7))).toBe(0);
    expect(usoDoPrazo(prazo(12, null, null))).toBeNull();
  });
});

describe("a ordem e os números", () => {
  const dia = (d: number) => new Date(Date.UTC(2026, 10, d, 12));
  const linha = (id: string, situacao: LinhaDoAcompanhamento["situacao"], p: Prazo, inicio: number) => ({
    id,
    situacao,
    situacaoNoAcompanhamento: situacaoNoAcompanhamento(situacao, p),
    prazo: p,
    iniciadoEm: dia(inicio),
  });
  const linhas = [
    linha("no-prazo", "EM_ANDAMENTO", prazo(5, 10, 15), 20),
    linha("exigencia", "EM_EXIGENCIA", prazo(12, 15, 20), 5),
    linha("fora-pouco", "AGUARDANDO_ORGAO", prazo(8, 4, 7), 10),
    linha("fora-muito", "EM_EXIGENCIA", prazo(14, 4, 7), 2),
  ];

  it("fora do prazo primeiro, o que mais passou antes; depois exigência e no prazo", () => {
    expect(ordenarAcompanhamento(linhas).map((l) => l.id)).toEqual(["fora-muito", "fora-pouco", "exigencia", "no-prazo"]);
  });

  it("abertos, fora do prazo, em exigência (pela fila, mesmo fora do prazo), concluídos e tempo médio", () => {
    expect(numerosDoAcompanhamento(linhas, [10, 15, 20])).toEqual({ abertos: 4, foraDoPrazo: 2, emExigencia: 2, concluidosNoMes: 3, tempoMedio: 15 });
    expect(numerosDoAcompanhamento([], [])).toEqual({ abertos: 0, foraDoPrazo: 0, emExigencia: 0, concluidosNoMes: 0, tempoMedio: null });
  });
});

// Quem abre a tela (06/12/2026): o gate é o "ver" do módulo, nos setores dele
// (o Societário por padrão). Conferido com perfis de 1 e 2 setores, e não só
// com o administrador, que vê tudo.
describe("quem vê o acompanhamento", () => {
  const quem = (role: AuthContext["role"], sectors: string[]) => ({ role, sectors, subscriptionReadOnly: false }) as unknown as AuthContext;
  const ve = (ctx: AuthContext, ligado = true) => alcancaModulo(ctx, ["societario"], ligado, "ver");

  it("o setor e a diretoria veem", () => {
    expect(ve(quem("SECTOR_USER", ["societario"]))).toBe(true);
    expect(ve(quem("SECTOR_ADMIN", ["societario", "fiscal"]))).toBe(true);
    expect(ve(quem("READONLY", []))).toBe(true);
    expect(ve(quem("ADMIN", []))).toBe(true);
  });

  it("quem é só de outros setores não vê", () => {
    expect(ve(quem("SECTOR_USER", ["fiscal"]))).toBe(false);
    expect(ve(quem("SECTOR_USER", ["bpo", "contabil"]))).toBe(false);
    expect(ve(quem("SECTOR_ADMIN", ["dp", "fiscal"]))).toBe(false);
  });

  it("ninguém vê com o módulo desligado", () => {
    expect(ve(quem("ADMIN", []), false)).toBe(false);
    expect(ve(quem("READONLY", []), false)).toBe(false);
  });

  it("só de leitura: a diretoria não age", () => {
    expect(alcancaModulo(quem("READONLY", []), ["societario"], true, "agir")).toBe(false);
  });
});
