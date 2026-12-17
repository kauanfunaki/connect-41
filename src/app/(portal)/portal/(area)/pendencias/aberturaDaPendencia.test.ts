import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// BUG-1308: no portal, o pedido que a equipe abriu saía como "cliente · abriu o
// pedido", do lado das mensagens do próprio cliente.

vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  useRouter: () => ({ push: () => {}, refresh: () => {}, back: () => {} }),
  usePathname: () => "/portal/pendencias/p1",
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("next/link", () => ({ default: (p: { href: string; children: React.ReactNode } & Record<string, unknown>) => React.createElement("a", p, p.children) }));
vi.mock("@/app/(portal)/financeiro", () => ({
  contextoFinanceiroDoPortal: async () => ({ sessao: { sub: "conta" }, escopo: { tenantId: "t1", companyIds: ["e1"] }, modulos: new Set(["bpo_pendencias"]) }),
}));
vi.mock("@/lib/portal/telasBloqueadas", () => ({ telaBloqueadaNoPortal: async () => false }));
vi.mock("@/lib/financeiro/pendencias/setor", () => ({
  pedidosAoClienteNoConjunto: () => true,
  setorDaPendencia: () => "bpo",
  setorPadraoDasPendencias: async () => "bpo",
}));
vi.mock("@/lib/sectors", () => ({ getSectorMaps: async () => ({ labels: { bpo: "BPO" } }) }));
vi.mock("./actions", () => ({ responderPendenciaCliente: async () => null }));
vi.mock("@/components/pendencias/ResponderPendencia", () => ({ ResponderPendencia: () => null }));
vi.mock("@/lib/financeiro/pendencias/consultas", () => ({
  carregarPendencia: async () => ({
    id: "p1",
    titulo: "Extrato de novembro",
    descricao: "Envie o extrato do mês",
    anexosDaAbertura: [],
    abertaPor: "Pessoa da Equipe",
    abertaEm: new Date("2026-12-10T12:00:00Z"),
    empresaNome: "Empresa de Exemplo",
    tipo: "DOCUMENTO",
    setor: "bpo",
    prazo: null,
    situacaoDoPrazo: "SEM_PRAZO",
    status: "ABERTA",
    mensagens: [
      { id: "m1", corpo: "Segue o extrato", lado: "CLIENTE", autorNome: "Pessoa do Cliente", criadaEm: new Date("2026-12-10T13:00:00Z"), anexos: [] },
      { id: "m2", corpo: "Recebido", lado: "EQUIPE", autorNome: "Pessoa da Equipe", criadaEm: new Date("2026-12-10T14:00:00Z"), anexos: [] },
    ],
  }),
}));

beforeAll(() => vi.stubGlobal("React", React));
afterAll(() => vi.unstubAllGlobals());

const { default: Pagina } = await import("./[id]/page");

/** As classes do `<li>` da bolha que tem o texto: dizem de que lado ela fica. */
function classesDaBolha(html: string, texto: string): string {
  const li = html.split("<li").find((p) => p.includes(texto));
  return /class="([^"]*)"/.exec(li ?? "")?.[1] ?? "";
}

describe("a conversa da pendência no portal", () => {
  it("o pedido que a equipe abriu é da equipe, do lado das mensagens dela", async () => {
    const html = renderToStaticMarkup(await Pagina({ params: Promise.resolve({ id: "p1" }) }));
    expect(html).toContain("Pessoa da Equipe · equipe · abriu o pedido");
    expect(html).not.toContain("cliente · abriu o pedido");
    const abertura = classesDaBolha(html, "Envie o extrato do mês");
    expect(abertura).not.toBe("");
    expect(abertura).toBe(classesDaBolha(html, "Recebido"));
    expect(abertura).not.toBe(classesDaBolha(html, "Segue o extrato"));
  });
});
