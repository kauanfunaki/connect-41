import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { OmieDaFaixa } from "@/lib/integracoes/omie/estadoDaLeitura";

let caminho = "/pagar";
vi.mock("next/navigation", () => ({ usePathname: () => caminho, useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/ui/Toast", () => ({ useToast: () => ({ error: vi.fn(), success: vi.fn() }) }));
vi.mock("@/app/(app)/leitura-do-omie-actions", () => ({ lerOmieAgora: vi.fn() }));

import { OmieNaFaixa } from "./OmieNaFaixa";

beforeAll(() => ((globalThis as { React?: typeof React }).React = React));
afterAll(() => delete (globalThis as { React?: typeof React }).React);

// O estado do Omie na faixa "Trabalhando em" (06/12/2026, MEL-1150).
const consultadoEm = "2026-12-06T17:30:00Z";
const lida = (extra: Partial<Extract<OmieDaFaixa["estado"], { tipo: "lida" }>> = {}): OmieDaFaixa => ({
  consultadoEm,
  estado: { tipo: "lida", em: new Date("2026-12-06T12:12:00Z"), erro: null, incompleta: false, lendo: false, ...extra },
});
const html = (omie: OmieDaFaixa, onde = "/pagar") => {
  caminho = onde;
  return renderToStaticMarkup(React.createElement(OmieNaFaixa, { omie }));
};

describe("OmieNaFaixa", () => {
  it("nas contas: a hora da leitura e o Ler agora", () => {
    const h = html(lida());
    expect(h).toContain("Omie · lido às 09:12");
    expect(h).toContain("Ler agora");
    expect(h).toContain('role="status"');
  });

  it("fora das telas das contas, nada", () => {
    expect(html(lida(), "/documentos-fiscais")).toBe("");
    expect(html(lida(), "/dp2/competencia")).toBe("");
  });

  it("lendo: sem o botão", () => {
    const h = html(lida({ lendo: true }));
    expect(h).toContain("Omie · lendo…");
    expect(h).not.toContain("Ler agora");
  });

  it("empresa sem Omie: nada", () => {
    expect(html({ consultadoEm, estado: { tipo: "sem_conta" } })).toBe("");
  });
});
