import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { LeituraNaTela } from "@/lib/integracoes/omie/atualizacaoDoEstoque";

vi.mock("@/app/(app)/estoque-do-omie/actions", () => ({ lerEstoqueDeNovo: vi.fn() }));

beforeAll(() => vi.stubGlobal("React", React));
afterAll(() => vi.unstubAllGlobals());

const { AtualizarEstoqueDoOmie } = await import("./AtualizarEstoqueDoOmie");

// "Atualizado há X" e "Atualizar do Omie" (08/12/2026, BUG-1200, escolha E2 = A).
const AGORA = new Date("2026-12-08T13:42:00.000Z").getTime(); // 10:42 em São Paulo
const MADRUGADA = new Date("2026-12-08T06:12:00.000Z").getTime(); // 03:12
const leitura = (extra: Partial<LeituraNaTela> = {}): LeituraNaTela => ({
  lendo: false,
  comecouEm: MADRUGADA,
  lidaEm: MADRUGADA,
  terminouEm: MADRUGADA + 80_000,
  falhou: false,
  gatilho: "madrugada",
  ...extra,
});
const html = (l: LeituraNaTela | null) => renderToStaticMarkup(React.createElement(AtualizarEstoqueDoOmie, { companyId: "e1", leitura: l, agoraDoServidor: AGORA }));
const botao = (h: string) => h.slice(h.indexOf("<button"));
// O atributo, não a classe `disabled:` do Button.
const travado = (h: string) => /<button[^>]*\sdisabled=""/.test(h);

describe("AtualizarEstoqueDoOmie", () => {
  it("parada: 'Atualizado há 7 h · hoje às 03:12, automática' e o botão 'Atualizar do Omie'", () => {
    const h = html(leitura());
    expect(h).toContain("Atualizado há 7 h");
    expect(h).toContain(" · hoje às 03:12, automática");
    expect(botao(h)).toContain("Atualizar do Omie");
    expect(travado(h)).toBe(false);
    expect(h).toContain("bg-success");
    expect(h).toContain("toda madrugada");
  });

  it("o minuto do Omie aparece antes do clique, no próprio botão travado", () => {
    const h = html(leitura({ lidaEm: AGORA - 30_000, terminouEm: AGORA - 10_000, gatilho: "botao" }));
    expect(h).toContain("Atualizado agora");
    expect(botao(h)).toContain("Pode atualizar às 10:42");
    expect(travado(h)).toBe(true);
  });

  it("atualizando: o tempo contando e o botão travado", () => {
    const h = html(leitura({ lendo: true, comecouEm: AGORA - 40_000 }));
    expect(h).toContain("Atualizando do Omie");
    expect(h).toContain("começou há 40 s");
    expect(botao(h)).toContain("Atualizando…");
    expect(travado(h)).toBe(true);
  });

  it("falhou ou mais de um dia: amarelo, com 'Tentar de novo'", () => {
    const h = html(leitura({ lidaEm: MADRUGADA - 24 * 3600_000, falhou: true, terminouEm: MADRUGADA }));
    expect(h).toContain("text-warning-fg");
    expect(h).toContain("bg-warning");
    expect(h).toContain("a de hoje não deu certo");
    expect(botao(h)).toContain("Tentar de novo");
    expect(travado(h)).toBe(false);
  });

  it("sem leitura nenhuma, só o botão", () => {
    const h = html(null);
    expect(h).not.toContain("Atualizado");
    expect(botao(h)).toContain("Atualizar do Omie");
  });
});
